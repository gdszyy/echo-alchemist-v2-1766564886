import assert from 'node:assert/strict';

const RUN_SLOT = 'echo_alchemist_run_state';
const noop = () => {};
const storage = new Map();
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
};
globalThis.window = { showToast: noop, addEventListener: noop, removeEventListener: noop };
globalThis.showToast = noop;
globalThis.ImageData = class {
    constructor(data, width, height) {
        Object.assign(this, { data, width, height });
    }
};
const elements = new Map(['round-num', 'combat-message', 'toast'].map(id => [id, {
    style: {}, classList: { add: noop, remove: noop, toggle: noop },
}]));
const gradient = () => ({ addColorStop: noop });
const imageData = (width, height) => new ImageData(new Uint8ClampedArray(width * height * 4), width, height);
const context = new Proxy({
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createImageData: imageData,
    getImageData: (_x, _y, width, height) => imageData(width, height),
}, {
    get: (target, key) => target[key] ?? noop,
});
globalThis.document = {
    getElementById: id => elements.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, getContext: () => context }),
};

const [
    { game_system }, { game_phase }, { spawn_system }, { game_over_mixin }, { Enemy },
    { calcCampaignRoundBaseEnemyHp }, { CELL_TYPE }, { createCampaignWorldSession, openAlphaBreach, sealAlphaBreach, serializeCampaignSession },
    { CAMPAIGN_META_STORAGE_KEY, buyCampaignTalent, grantVolatileAlphaExtract, injectVolatileExtractToImprints,
        previewVolatileExtractInjection },
    { enqueueCampaignMarchRoute, saveCampaignMarchCheckpoint, stepCampaignMarchTurn },
    { SettlementTownController }, { showAlchemistWorkshopHall, closeAlchemistWorkshopHall },
    { Game }, { EventBus, eventBus, EVENT_TYPES },
    { run_shop }, { getSettlementMarketState },
] = await Promise.all([
    import('../src/game_system.js'),
    import('../src/game_phase.js'),
    import('../src/spawn_system.js'),
    import('../src/ui/game_over.js'),
    import('../src/entities/enemy.js'),
    import('../src/combat/damage_calc.js'),
    import('../src/world_sim/cell.js'),
    import('../src/world_sim/campaign/campaign_world_session.js'),
    import('../src/campaign/campaign_meta_economy.js'),
    import('../src/campaign/world_march_runtime.js'),
    import('../src/ui/settlement_town_controller.js'),
    import('../src/ui/workshop_hall_ui.js'),
    import('../src/core.js'),
    import('../src/event_bus.js'),
    import('../src/ui/run_shop.js'),
    import('../src/world_march/settlement_town_adapter.js'),
]);

function makeGame(campaignMode) {
    return {
        ...game_system,
        ...game_phase,
        ...game_over_mixin,
        campaignMode,
        phase: 'meta',
        round: 1,
        saveData: { temporaryUpgrades: {} },
        width: 360,
        height: 720,
        combatGridLeftX: 0,
        combatGridRightX: 360,
        combatGridTopY: 80,
        enemyWidth: 60,
        enemyHeight: 50,
        defeatLineY: 480,
        boardTilt: { current: { x: 0, y: 0 } },
        suppressCombatEffects: true,
        ui: { updateSkillPoints: noop, updateSkillBar: noop },
        meta_applyUpgrades: noop,
        sys_saveData: noop,
        sys_startRoundStartResolver() { this._roundStartCheckpointReady = false; },
        sys_scheduleLifecycleTimeout: noop,
        phase_switchPhase(phase) { this.phase = phase; },
        phase_gathering_initPachinko() { this.pegs = []; },
        ui_updateUI: noop,
        ui_updateRuneCountDisplay: noop,
        ui_updateMetaCurrency: noop,
        ui_updateMultiplierUI: noop,
        ui_renderRecipeHUD: noop,
        combat_recomputeActiveSkills: noop,
        combat_skillCharge_init: noop,
        combat_skillCharge_initUI: noop,
        combat_skillCharge_syncLegacyState: noop,
        spawn_spawnEnemyRowAt() { assert.fail('campaign also called the old row spawner'); },
        spawn_spawnEnemyRowOffScreen() { assert.fail('campaign also called the old reinforcements'); },
        spawn_checkBossRoundFor() { assert.fail('campaign also used the fixed boss schedule'); },
        spawn_calculateBossHP: () => 999,
        spawn_applyCompoundBossHp: hp => hp,
        spawn_spawnBoss: spawn_system.spawn_spawnBoss,
    };
}

// A real shop purchase uses the local route quote and remains consumed after journal recovery.
{
    const { game, world, resume } = makeRelayRun('m1a-market-journal');
    const city = world.settlements.find(item => item.isActive && !item.isUnderSiege
        && !getSettlementMarketState(world, item.settlementId).isolated);
    assert.ok(city);
    const connectedPrice = getSettlementMarketState(world, city.settlementId).priceMultiplier;
    for (const other of world.settlements) {
        if (other.settlementId !== city.settlementId) other.isUnderSiege = true;
    }
    const isolatedPrice = getSettlementMarketState(world, city.settlementId).priceMultiplier;
    assert.ok(isolatedPrice > connectedPrice, 'the actual shop must use the siege-disconnected quote');
    game.marchEngine.workshopCoord = world.playerCoord = { ...city.coord };
    game.marchEngine.workshopCampType = 'settlement_town';
    game._runShopReason = 'workshop_merchant';
    game._ui_buyRunShopResource = run_shop._ui_buyRunShopResource;
    game.ui_renderRunShop = noop;
    game.runFragments = 100;
    game._runShopItemSequence = 1;
    game.runShopInventory = [
        { kind: 'rune', runeId: 'rune_pyro_1', name: '烈焰符文', itemId: 'market-rune-1', price: 20 },
        { kind: 'campaign_market_receipt', marketId: city.settlementId, purchaseIds: [], deliveryCount: 0 },
    ];
    const before = world.tradeMarkets[city.settlementId].stock;
    const price = Math.ceil(20 * getSettlementMarketState(world, city.settlementId).priceMultiplier);
    saveFromPause(game);
    game._runShopSession = { active: true, id: 'market-test' };
    assert.equal(run_shop.ui_buyRunShopItem.call(game, 'market-rune-1', 'market-test'), true);
    assert.equal(game.runFragments, 100 - price);
    assert.equal(world.tradeMarkets[city.settlementId].stock, before - 1);
    const restored = resume();
    assert.equal(restored.runFragments, 100 - price);
    assert.equal(restored.worldSession.tradeMarkets[city.settlementId].stock, before - 1);
    assert.equal(resume().worldSession.tradeMarkets[city.settlementId].stock, before - 1);
    console.log(`PASS M1.A actual town shop quote ${price}, stock ${before}->${before - 1}, journal recovery once`);
}

const snapshot = () => JSON.parse(storage.get(RUN_SLOT));
const clearArena = game => {
    for (const enemy of game.enemies) {
        enemy.hp = 0;
        enemy.active = false;
    }
    game.ammoQueue = [];
};

function saveFromPause(game) {
    const token = game.sys_acquirePauseLease('pause-menu');
    game._pauseMenuLeaseToken = token;
    try { assert.equal(game.sys_saveRunState({ pauseMenu: true }), true); }
    finally {
        game.sys_releasePauseLease(token);
        game._pauseMenuLeaseToken = null;
    }
}

const campaign = makeGame('campaign_100f');
const world = createCampaignWorldSession({ seed: 'wp5a-runtime' });
campaign.campaignWorldSession = world;
campaign.sys_resetGame();
assert.equal(campaign.worldSession, world);
assert.equal(campaign.marchEngine, campaign.campaignMarchEngine);
assert.equal(campaign.marchEngine.session, world);
assert.equal(world.facilities.length, 48);

const firstCell = { gx: 9, gy: 25 };
const origin = { ...world.playerCoord };
assert.notDeepEqual(firstCell, origin);
assert.equal(enqueueCampaignMarchRoute(campaign, [firstCell, { gx: -1, gy: 0 }]), 1);
assert.equal(campaign.marchEngine.forwardSliceBuffer.length, 18);

// Put one Alpha vein in the incoming strip so the real combat hit can distinguish
// its source cell from the player's last completed macro cell.
world.engine.grid[firstCell.gy][firstCell.gx].crystalState = CELL_TYPE.ALPHA;
const firstSlice = campaign.marchEngine.forwardSliceBuffer[0];
firstSlice.brakeTag = 'none';
firstSlice.rowTiles = ['open_ground', 'open_ground', 'crystal_vein', 'open_ground', 'open_ground', 'open_ground'];
campaign.sys_initGameStart();
assert.equal(snapshot().resumePoint, 'round_start');
assert.ok(campaign.enemies.some(enemy => enemy instanceof Enemy));
assert.ok(campaign.enemies.every(enemy => enemy.hp === calcCampaignRoundBaseEnemyHp(1, 'campaign_100f')));
const firstWave = campaign.enemies.map(enemy => enemy.marchEnemyId);
assert.deepEqual(campaign.marchCombatPayload.spawnQueue.liveEnemies.map(enemy => enemy.id), firstWave);
const openingRows = campaign.marchEngine.totalRowsAdvanced;
assert.ok(openingRows > 0 && openingRows < 18);

campaign.phase = 'gathering';
campaign.ammoQueue = [{ damage: 5 }];
assert.equal(campaign.phase_startCombatPhase(), true);
assert.equal(campaign.marchEngine.totalRowsAdvanced, openingRows, 'combat entry must not roll a second opening wave');
assert.deepEqual(campaign.enemies.map(enemy => enemy.marchEnemyId), firstWave);
assert.equal(snapshot().resumePoint, 'combat_idle');
console.log('[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进');

const wounded = campaign.enemies[0];
wounded.hp -= 1;
const pauseToken = campaign.sys_acquirePauseLease('pause-menu');
campaign._pauseMenuLeaseToken = pauseToken;
assert.equal(campaign.sys_saveRunState({ pauseMenu: true }), true);
const pausedRun = makeGame('campaign_100f');
assert.equal(pausedRun.sys_loadRunState(), true);
assert.equal(pausedRun.phase, 'combat');
assert.equal(pausedRun.marchEngine.totalRowsAdvanced, openingRows);
assert.equal(pausedRun.enemies.find(enemy => enemy.marchEnemyId === wounded.marchEnemyId)?.hp, wounded.hp);
assert.equal(pausedRun.marchEngine.enemies.find(enemy => enemy.id === wounded.marchEnemyId)?.hp, wounded.hp);
campaign.sys_releasePauseLease(pauseToken);
campaign._pauseMenuLeaseToken = null;

const prism = campaign.crystalTerrains.find(terrain => terrain.marchVein && terrain.col === 2
    && terrain.marchWorldCoord.gx === firstCell.gx && terrain.marchWorldCoord.gy === firstCell.gy);
assert.equal(prism?.typeId, 'alpha_resonant_prism');
assert.ok(campaign._ecaState?.history?.some(event => event.event === 'carrier_cut_preview'),
    'the combat board must issue the ECA warning before the first projectile hit');
const projectile = { damage: 7, pos: { x: prism.cx, y: prism.cy }, vel: { x: 1, y: -2 } };
assert.equal(campaign.phase_resolveCrystalTerrainHit(projectile, prism).overloaded, false);
assert.equal(world.engine.grid[firstCell.gy][firstCell.gx].crystalState, CELL_TYPE.ALPHA);
prism.turnHitCount = prism.overloadThreshold - 1;
assert.equal(campaign.phase_resolveCrystalTerrainHit(projectile, prism).overloaded, true);
assert.equal(world.engine.grid[firstCell.gy][firstCell.gx].crystalState, CELL_TYPE.ALPHA);
assert.ok(world.engine.grid[firstCell.gy][firstCell.gx].dormantTicks > 0);
assert.deepEqual(world.playerCoord, origin);
assert.equal(world.microTick, 0, 'a crystal hit must not advance world time');

clearArena(campaign);
campaign.runVolatileAlphaExtract = 7;
campaign.phase_finalizeRound();
assert.equal(campaign.round, 2);
assert.ok(campaign.marchEngine.totalRowsAdvanced > openingRows);
assert.equal(stepCampaignMarchTurn(campaign, { round: 2 }), null, 'a replayed step must not roll a second wave');
assert.equal(snapshot().worldMarch.lastSteppedRound, 2);
assert.ok(snapshot().worldMarch.engine.forwardSliceBuffer.length > 0);
const saved = snapshot();
const previousRaw = storage.get(RUN_SLOT);
campaign.projectiles.push({ active: true });
assert.equal(campaign.sys_saveRunState({ pauseMenu: true }), false);
assert.equal(storage.get(RUN_SLOT), previousRaw, 'unsafe exit must not replace the durable checkpoint');
campaign.projectiles.length = 0;

const resumed = makeGame('standard_20f');
assert.equal(resumed.sys_loadRunState(), true);
assert.equal(resumed.campaignMode, 'campaign_100f');
assert.equal(resumed.round, saved.round);
assert.equal(resumed.worldSession, resumed.campaignWorldSession);
assert.equal(resumed.marchEngine.session, resumed.worldSession);
assert.notEqual(resumed.worldSession, world);
assert.equal(resumed.runVolatileAlphaExtract, 7);
assert.deepEqual(resumed.worldSession.playerCoord, world.playerCoord);
assert.equal(resumed.worldSession.engine.grid[firstCell.gy][firstCell.gx].crystalState, CELL_TYPE.ALPHA);
assert.ok(resumed.worldSession.engine.grid[firstCell.gy][firstCell.gx].dormantTicks > 0);
assert.deepEqual(resumed.marchEngine.forwardSliceBuffer, saved.worldMarch.engine.forwardSliceBuffer);
assert.deepEqual(resumed.crystalTerrains.map(terrain => terrain.uid), saved.worldMarch.terrain.map(terrain => terrain.uid));
assert.deepEqual(resumed.enemies.map(enemy => enemy.marchEnemyId), saved.enemies.map(enemy => enemy.marchEnemyId));
assert.equal(resumed.marchEngine.rng(), campaign.marchEngine.rng(), 'suspend must not reroll the march RNG');
console.log('[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列');

for (let i = 0; i < 6 && resumed.worldSession.microTick === 0; i++) {
    clearArena(resumed);
    resumed.phase_finalizeRound();
}
assert.equal(resumed.marchEngine.totalRowsAdvanced, 18);
assert.equal(resumed.worldSession.microTick, 1, '18 rows must advance the world exactly once');
assert.deepEqual(resumed.worldSession.playerCoord, firstCell);

const bossId = 'boss_ignis';
const bossPlacement = resumed.worldSession.bossDirector.placements[bossId];
assert.ok(bossPlacement.active);
assert.equal(enqueueCampaignMarchRoute(resumed, [bossPlacement.coord]), 1);
for (let i = 0; i < 8 && !resumed.enemies.some(enemy => enemy.active && enemy.type === 'boss'); i++) {
    clearArena(resumed);
    resumed.phase_finalizeRound();
}
const boss = resumed.enemies.find(enemy => enemy.active && enemy.marchTemplateId === bossId);
assert.ok(boss instanceof Enemy && boss.bossType === 'ignis', 'march must spawn a real boss with its combat behavior');
const bossTick = resumed.worldSession.microTick;
assert.equal(resumed.phase_recordCampaignBossDefeated(boss), false, 'a live boss is not a kill');
boss.hp = 0;
boss.active = false;
boss._marblePackQueued = true;
resumed.sys_dispatchEnemyDeathLoot(boss);
resumed.sys_dispatchEnemyDeathLoot(boss);
assert.ok(resumed.worldSession.slainBossIdsThisRun.has(bossId));
assert.equal(resumed.worldSession.slainBossHistory[bossId], 1);
assert.equal(bossPlacement.active, false);
assert.equal(resumed.worldSession.microTick, bossTick);
console.log('[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次');

// Exercise the existing defeat entry, not an invented second era transition.
const previousEra = resumed.worldSession.eraIndex;
resumed.runFragments = 23;
resumed.gameOver = true;
resumed._gameover_collectSnapshot = () => ({});
resumed._gameover_triggerPhase(resumed.round, boss, { victory: false });
assert.equal(storage.has(RUN_SLOT), false);
assert.equal(resumed.sys_hasRunState(), false);
assert.equal(resumed.worldSession, null);
assert.equal(resumed.marchEngine, null);
assert.equal(resumed.campaignMarchEngine, null);
assert.equal(resumed.runFragments, 0);
assert.equal(resumed.runVolatileAlphaExtract, 0);
const nextWorld = resumed.campaignWorldSession;
assert.equal(nextWorld.eraIndex, previousEra + 1);
assert.equal(JSON.parse(storage.get(CAMPAIGN_META_STORAGE_KEY)).worldSave.eraIndex, nextWorld.eraIndex);
storage.set(RUN_SLOT, previousRaw);
assert.equal(makeGame('campaign_100f').sys_loadRunState(), false, 'a restored old slot cannot undo true death');
storage.delete(RUN_SLOT);
resumed.sys_resetGame();
assert.equal(resumed.worldSession, nextWorld);
assert.equal(resumed.marchEngine.totalRowsAdvanced, 0);
assert.equal(resumed.worldSession.slainBossIdsThisRun.size, 0);
resumed.phase = 'meta';
resumed.sys_initGameStart();
assert.ok(resumed.enemies.some(enemy => enemy.active), 'new era must generate a playable opening without a manually queued route');
assert.equal(snapshot().worldMarch.world.eraIndex, nextWorld.eraIndex);
console.log('[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界');

function assertCampaignRuntimeCleared(game) {
    assert.equal(game.runVolatileAlphaExtract, 0);
    assert.ok(!game.worldSession && !game.marchEngine && !game._campaignMarchRuntime && !game.marchCombatPayload);
    assert.ok(!game.campaignWorldSession && !game.campaignMarchEngine);
}

const campaignAccount = resumed.campaignMeta;
campaignAccount.metaPhaseImprints = 12;
localStorage.setItem(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(campaignAccount));
const bankedAccountBefore = storage.get(CAMPAIGN_META_STORAGE_KEY);
const campaignSaveBefore = storage.get(RUN_SLOT);
resumed.runVolatileAlphaExtract = 15;
assert.equal(snapshot().worldMarch.volatileAlphaExtract, 0, 'the 15 extract must not come from the saved slot');
const staleCampaignFields = {
    worldSession: resumed.worldSession,
    marchEngine: resumed.marchEngine,
    _campaignMarchRuntime: resumed._campaignMarchRuntime,
    marchCombatPayload: resumed.marchCombatPayload,
    campaignWorldSession: resumed.campaignWorldSession,
    campaignMarchEngine: resumed.campaignMarchEngine,
    runVolatileAlphaExtract: resumed.runVolatileAlphaExtract,
};
assert.ok(staleCampaignFields.worldSession && staleCampaignFields.marchEngine
    && staleCampaignFields._campaignMarchRuntime && staleCampaignFields.marchCombatPayload);

assert.equal(resumed.meta_setCampaignMode('standard_20f'), 'standard_20f');
assertCampaignRuntimeCleared(resumed);
assert.equal(storage.get(RUN_SLOT), campaignSaveBefore, 'selecting standard mode must not discard a campaign checkpoint');
resumed.sys_clearRunState();
assertCampaignRuntimeCleared(resumed);
assert.equal(storage.has(RUN_SLOT), false);
resumed.sys_resetGame();
assertCampaignRuntimeCleared(resumed);
assert.equal(resumed.campaignMeta, campaignAccount);
assert.equal(resumed.campaignMeta.metaPhaseImprints, 12);
assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), bankedAccountBefore, 'the inscribed account must not change');

// The terminal entry points must also clean remnants when mode was assigned directly.
for (const entry of ['sys_resetGame', 'sys_clearRunState']) {
    const staleStandard = Object.assign(makeGame('standard_20f'), staleCampaignFields);
    localStorage.setItem(RUN_SLOT, campaignSaveBefore);
    staleStandard[entry]();
    assertCampaignRuntimeCleared(staleStandard);
    assert.equal(storage.get(RUN_SLOT), entry === 'sys_resetGame' ? campaignSaveBefore : undefined);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), bankedAccountBefore);
}
console.log('[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记');

const standard = makeGame('standard_20f');
standard.saveData.campaignMode = 'campaign_100f';
const legacyWaves = [];
standard.spawn_spawnEnemyRowAt = (y, options) => legacyWaves.push({ y, options });
standard.spawn_checkBossRoundFor = round => {
    assert.equal(round, 2);
    return { shouldSpawn: false };
};
standard.sys_resetGame();
standard.sys_initGameStart();
assert.ok(legacyWaves.length > 0 && legacyWaves.every(wave => wave.options.openingWave));
assert.equal(standard.worldSession, undefined);
assert.equal(standard.marchEngine, undefined);
assert.equal(Object.hasOwn(snapshot(), 'worldMarch'), false);
standard.phase = 'combat';
standard.ammoQueue = [];
standard.phase_finalizeRound();
assert.equal(standard.round, 2);
assert.ok(legacyWaves.some(wave => wave.options.spawnRound === 2));
const standardResume = makeGame('standard_20f');
assert.equal(standardResume.sys_loadRunState(), true);
assert.equal(standardResume.worldSession, undefined);
assert.equal(standardResume.marchEngine, undefined);
assert.equal(standardResume.campaignMode, 'standard_20f');
standardResume.sys_clearRunState();
assert.equal(storage.has(RUN_SLOT), false);
assert.ok(storage.has(CAMPAIGN_META_STORAGE_KEY));
console.log('[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军');

// Use the real pause checkpoint and both rendered relay actions, without canvas or a browser.
{
    storage.clear();
    const current = makeGame('campaign_100f');
    const world = createCampaignWorldSession({ seed: 'wp5a-m0b-checkpoint' });
    const relay = world.facilities.find(facility => facility.uid === 'Y0-RELAY-11');
    current.campaignWorldSession = world;
    current.sys_resetGame();
    current._runId = 'wp5a-m0b';
    current.phase = 'combat';
    current.ammoQueue = [{ damage: 5 }];
    current.marchEngine.mode = 'settlement_town';
    current.marchEngine.workshopCoord = world.playerCoord = { ...relay.coord };
    grantVolatileAlphaExtract(current, 10);
    saveFromPause(current);
    const v2Raw = storage.get(RUN_SLOT);
    const oldCheckpoint = snapshot();
    assert.equal(oldCheckpoint.worldMarch.volatileAlphaExtract, 10);
    oldCheckpoint.worldMarch.version = 1;
    delete oldCheckpoint.worldMarch.extractCursor; // Existing v1 march snapshots carry no debit cursor.
    const oldRaw = JSON.stringify(oldCheckpoint);
    storage.set(RUN_SLOT, oldRaw);
    const resume = () => {
        const game = makeGame('campaign_100f');
        assert.equal(game.sys_loadRunState(), true);
        return game;
    };
    const rival = resume();
    assert.equal(rival.runVolatileAlphaExtract, 10);

    const originalDocument = globalThis.document;
    const originalNavigator = window.navigator;
    const requestedLocks = [];
    let previousLock = Promise.resolve();
    window.navigator = { locks: {
        request(name, action) {
            requestedLocks.push(name);
            const result = previousLock.then(action);
            previousLock = result.catch(noop);
            return result;
        },
    } };
    let renderedHall;
    function host() {
        const handlers = new Map();
        let relayButton;
        return {
            dataset: {}, style: {}, classList: { add: noop, remove: noop, toggle: noop },
            setAttribute: noop, remove: noop, contains: () => true,
            addEventListener: (name, handler) => handlers.set(name, handler),
            removeEventListener: (name) => handlers.delete(name),
            click: (target, detail = 1) => handlers.get('click')?.({ target, detail, stopPropagation: noop }),
            querySelectorAll: () => [],
            querySelector(selector) {
                if (selector !== '[data-awh-relay-inject]') return null;
                const markup = this.innerHTML?.match(/<button\b[^>]*data-awh-relay-inject[^>]*>/)?.[0];
                if (!markup) return null;
                relayButton ??= { ...host(), disabled: /\bdisabled\b/.test(markup) };
                return relayButton;
            },
        };
    }
    globalThis.document = {
        ...originalDocument,
        createElement: host,
        body: { appendChild(node) { renderedHall = node; } },
    };
    const openRelayInHall = game => {
        assert.equal(showAlchemistWorkshopHall(game), true);
        const button = renderedHall.querySelector('[data-awh-relay-inject]');
        assert.ok(button, 'the workshop renders the actual local relay action');
        return button;
    };
    let resumed;
    try {
        const hall = openRelayInHall(current);
        const town = new SettlementTownController(rival, null, { relayId: relay.uid });
        const townAction = { dataset: { townAction: 'inject' }, closest() { return this; } };
        assert.equal(hall.disabled, false);
        assert.match(town.root.innerHTML, /data-town-action="inject">/);
        const [, rejectedRace] = await Promise.all([hall.click(), town.root.click(townAction)]);
        assert.deepEqual(requestedLocks, [CAMPAIGN_META_STORAGE_KEY, CAMPAIGN_META_STORAGE_KEY],
            'both real handlers serialize through the same cross-page lock');
        assert.match(hall.textContent, /已刻录 10/);
        assert.equal(rejectedRace.reason, 'already_recorded');
        assert.equal(rejectedRace.imprints, 0);
        assert.equal(rival.runVolatileAlphaExtract, 0);
        assert.equal(storage.get(RUN_SLOT), oldRaw, 'committing does not replace the safe pause point');
        const committedAccount = storage.get(CAMPAIGN_META_STORAGE_KEY);
        const receipt = JSON.parse(committedAccount).firstCarveReceipt;
        assert.equal(receipt.receiptId, rejectedRace.receiptId);
        assert.equal(receipt.spent, 10);

        resumed = resume();
        assert.equal(resumed.phase, 'combat');
        assert.equal(resumed.runVolatileAlphaExtract, 0, 'restoring the old snapshot cannot recreate its spent extract');
        assert.equal(resumed.campaignMeta.metaPhaseImprints, 10);
        const restoredHall = openRelayInHall(resumed);
        const restoredTown = new SettlementTownController(resumed, null, { relayId: relay.uid });
        assert.equal(restoredHall.disabled, true);
        assert.match(restoredTown.root.innerHTML, /data-town-action="inject" disabled/);
        const [, replay] = await Promise.all([
            Promise.resolve().then(() => restoredHall.click()),
            Promise.resolve().then(() => restoredTown.perform('inject')),
        ]);
        assert.equal(replay.imprints, 0);
        assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), committedAccount);
        console.log('PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10');

        current.cognitiveGateUnlocked = true;
        assert.equal(buyCampaignTalent(current, 'base_damage_up').ok, true);
        const spentAccount = storage.get(CAMPAIGN_META_STORAGE_KEY);
        const afterPurchase = resume();
        assert.equal(afterPurchase.runVolatileAlphaExtract, 0);
        assert.equal(afterPurchase.campaignMeta.metaPhaseImprints, 0);
        assert.equal(afterPurchase.campaignMeta.firstCarveReceipt.receiptId, receipt.receiptId);
        assert.equal(injectVolatileExtractToImprints(afterPurchase, 10, 'intact_relay', { relayId: relay.uid }).imprints, 0);
        assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), spentAccount);
        console.log('PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged');
    } finally {
        closeAlchemistWorkshopHall(current);
        if (resumed) closeAlchemistWorkshopHall(resumed);
        window.navigator = originalNavigator;
        globalThis.document = originalDocument;
    }

    // The original slot predates the next pickup. Catching up from it must also account for that debit.
    storage.set(RUN_SLOT, v2Raw);
    const v2Resumed = resume();
    assert.equal(grantVolatileAlphaExtract(v2Resumed, 15), 15);
    assert.equal(injectVolatileExtractToImprints(v2Resumed, 15, 'intact_relay', { relayId: relay.uid }).imprints, 15);
    const behind = resume();
    assert.equal(behind.runVolatileAlphaExtract, 0);
    assert.equal(grantVolatileAlphaExtract(behind, 15), 0, 'a pickup replay cannot restore a debit beyond the old pocket');
    assert.equal(grantVolatileAlphaExtract(behind, 7), 7);
    saveFromPause(behind);
    assert.equal(snapshot().worldMarch.extractCursor.spent, 25);
    assert.equal(resume().runVolatileAlphaExtract, 7, 'a current checkpoint does not charge its applied debit a second time');
    assert.equal(JSON.parse(storage.get(CAMPAIGN_META_STORAGE_KEY)).metaPhaseImprints, 15);
    console.log('PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume');
}

function makeRelayRun(label, seed = `wp5a-${label}`) {
    storage.clear();
    const game = makeGame('campaign_100f');
    const world = createCampaignWorldSession({ seed });
    const relay = world.facilities.find(facility => facility.uid === 'Y0-RELAY-01');
    assert.equal(relay.status, 'intact_base');
    game.campaignWorldSession = world;
    game.sys_resetGame();
    game._runId = `wp5a-${label}`;
    game.phase = 'combat';
    game.ammoQueue = [{ damage: 5 }];
    game.marchEngine.mode = 'settlement_town';
    game.marchEngine.workshopCoord = world.playerCoord = { ...relay.coord };
    const resume = raw => {
        if (raw !== undefined) storage.set(RUN_SLOT, raw);
        const restored = makeGame('campaign_100f');
        assert.equal(restored.sys_loadRunState(), true, label);
        return restored;
    };
    return { game, world, relay, resume };
}

for (const [label, initial, batches, remaining] of [
    ['empty-slot', 0, [[[30, 30], [30, 10], 40]], 0],
    ['two-carves', 0, [[[30, 30], [30, 10], 40], [[30, 30], [30, 10], 40]], 0],
    ['partial-slot', 15, [[[30], [25], 40]], 0],
    ['partial-carve', 0, [[[15], [15], 10]], 5],
]) {
    const { game, relay, resume } = makeRelayRun(`r2-${label}`);
    grantVolatileAlphaExtract(game, initial);
    saveFromPause(game);
    assert.equal(snapshot().worldMarch.volatileAlphaExtract, initial);
    const originalCheckpoint = storage.get(RUN_SLOT);
    let banked = 0;
    for (const [rewards, admitted, carve] of batches) {
        assert.deepEqual(rewards.map(reward => grantVolatileAlphaExtract(game, reward)), admitted, label);
        assert.equal(injectVolatileExtractToImprints(game, carve, 'intact_relay', { relayId: relay.uid }).imprints, carve, label);
        banked += carve;
    }
    assert.equal(game.runVolatileAlphaExtract, remaining);
    const bankBeforeReplay = storage.get(CAMPAIGN_META_STORAGE_KEY);
    let restored = resume(originalCheckpoint);
    let replayed = 0;
    for (const [rewards] of batches) {
        for (const amount of rewards) {
            grantVolatileAlphaExtract(restored, amount);
            if (++replayed === 1 && rewards.length > 1) {
                // Save and reload while the original pocket would still be filling.
                assert.equal(restored.runVolatileAlphaExtract, 0, label);
                saveFromPause(restored);
                restored = resume();
            }
        }
    }
    const quote = () => previewVolatileExtractInjection(restored, relay.uid).limit;
    assert.equal(restored.runVolatileAlphaExtract, remaining, `${label}: replay pocket`);
    assert.equal(quote(), remaining, `${label}: replay quote`);
    assert.equal(grantVolatileAlphaExtract(restored, 7), 7, `${label}: fresh pickup`);
    saveFromPause(restored);
    restored = resume();
    assert.equal(restored.runVolatileAlphaExtract, remaining + 7, `${label}: fresh pocket survives pause`);
    assert.equal(quote(), remaining + 7, `${label}: fresh quote survives pause`);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), bankBeforeReplay);
    assert.equal(restored.campaignMeta.metaPhaseImprints, banked);
    console.log(`PASS R2 pause ${label}: bank ${banked}, replay pocket/quote ${remaining}/${remaining}, fresh pocket/quote ${remaining + 7}/${remaining + 7}`);
}

{
    const { game, relay, resume } = makeRelayRun('r3-reroute');
    assert.deepEqual([30, 30].map(amount => grantVolatileAlphaExtract(game, amount)), [30, 10]);
    saveFromPause(game);
    const full = storage.get(RUN_SLOT);
    assert.equal(grantVolatileAlphaExtract(game, 30), 0);
    assert.equal(injectVolatileExtractToImprints(game, 40, 'intact_relay', { relayId: relay.uid }).imprints, 40);
    const bank = storage.get(CAMPAIGN_META_STORAGE_KEY);
    const balances = subject => [subject.runVolatileAlphaExtract, previewVolatileExtractInjection(subject, relay.uid).limit];
    const rerouted = resume(full);
    assert.deepEqual(balances(rerouted), [0, 0]);
    assert.equal(rerouted._campaignExtractCursor.locked, false, 'a versioned anonymous pickup must not lock the pocket');
    assert.equal(rerouted._campaignExtractCursor.unappliedDebit, 0);
    rerouted._campaignMarchRuntime.randomDraws++;
    assert.equal(grantVolatileAlphaExtract(rerouted, 15), 15);
    saveFromPause(rerouted);
    assert.deepEqual(balances(resume()), [15, 15]);
    const sameRoute = resume(full);
    assert.equal(grantVolatileAlphaExtract(sameRoute, 30), 0);
    assert.deepEqual(balances(sameRoute), [0, 0]);
    const differentAnchor = resume(full);
    differentAnchor._campaignMarchRuntime.randomDraws++;
    assert.equal(grantVolatileAlphaExtract(differentAnchor, 30), 30);
    assert.deepEqual(balances(differentAnchor), [30, 30]);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), bank);
    console.log('PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load');
}

for (const [label, rewards, admitted, oldReceipt] of [
    ['v1-new-receipt', [30, 30], [30, 10], false],
    ['v1-r1-receipt', [15, 15, 15, 15], [15, 15, 10, 0], true],
    ['v2-four-pickups', [15, 15, 15, 15], [15, 15, 10, 0], false],
]) {
    const { game, relay, resume } = makeRelayRun(`r3-${label}`);
    const v1 = label.startsWith('v1');
    const readSlot = version1 => {
        const checkpoint = snapshot();
        if (version1) {
            checkpoint.worldMarch.version = 1;
            delete checkpoint.worldMarch.extractCursor;
        }
        return JSON.stringify(checkpoint);
    };
    saveFromPause(game);
    const empty = readSlot(v1);
    assert.deepEqual(rewards.map(amount => grantVolatileAlphaExtract(game, amount)), admitted);
    saveFromPause(game);
    const carver = v1 && !oldReceipt ? resume(readSlot(true)) : game;
    assert.equal(injectVolatileExtractToImprints(carver, 40, 'intact_relay', { relayId: relay.uid }).imprints, 40);
    const account = JSON.parse(storage.get(CAMPAIGN_META_STORAGE_KEY));
    const runId = carver._runId;
    if (oldReceipt) {
        account.extractCarvings[runId] = account.firstCarveReceipt;
        storage.set(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(account));
    } else {
        assert.equal(account.extractCarvings[runId].provenanceIncomplete, v1);
    }
    const bank = storage.get(CAMPAIGN_META_STORAGE_KEY);
    const balances = subject => [subject.runVolatileAlphaExtract, previewVolatileExtractInjection(subject, relay.uid).limit];
    let replayed = resume(empty);
    for (const [index, amount] of rewards.entries()) {
        assert.equal(grantVolatileAlphaExtract(replayed, amount), 0, label);
        if (index === 0) {
            saveFromPause(replayed);
            replayed = resume();
        }
    }
    assert.deepEqual(balances(replayed), [0, 0], label);
    const fresh = v1 ? 0 : 7;
    assert.equal(grantVolatileAlphaExtract(replayed, 7), fresh, label);
    saveFromPause(replayed);
    assert.deepEqual(balances(resume()), [fresh, fresh], label);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), bank);
    assert.equal(replayed.campaignMeta.metaPhaseImprints, 40);
    console.log(`PASS R3 pause ${label}: replay pocket/quote 0/0, next pickup pocket/quote ${fresh}/${fresh}, bank 40`);
}

const BOSS_ROUTE_SEED = 'wp5a-r4-boss-replay';
const liveBoss = (run, templateId) => run.enemies.find(enemy =>
    enemy.active && enemy.hp > 0 && enemy.marchTemplateId === templateId);

function useRoute(run, templateId, detour = []) {
    const placement = run.worldSession.bossDirector.placements[templateId];
    assert.ok(placement?.active, templateId);
    run.marchEngine.mode = 'march_combat';
    assert.equal(enqueueCampaignMarchRoute(run, [...detour, placement.coord]), detour.length + 1);
}

function listenForBoss(run) {
    run.eventBus = new EventBus();
    run.ui_initEventListeners = run.hud_initEventListeners = run.tutorial_checkAndStart = noop;
    run.spawn_scheduleNextBoss = noop;
    Game.prototype._setupEventListeners.call(run);
}

function dispatchBossDeath(run, boss, onDefeated) {
    assert.ok(boss instanceof Enemy && boss.active && boss.hp > 0);
    // The loot dispatcher emits on the singleton. Route that real event to only the active fixture.
    let event;
    const unsubscribe = eventBus.on(EVENT_TYPES.BOSS_DEFEATED, payload => {
        event = payload;
        onDefeated(payload);
    });
    try {
        boss.hp = 0;
        boss.active = false;
        boss._marblePackQueued = true;
        run.sys_dispatchEnemyDeathLoot(boss);
    } finally {
        unsubscribe();
    }
    assert.equal(event?.boss, boss, 'the real death dispatcher must carry the Boss entity');
    assert.equal(event?.round, run.round);
    return event;
}

function defeat(run, boss) {
    listenForBoss(run);
    const event = dispatchBossDeath(run, boss, payload => run.eventBus.emit(EVENT_TYPES.BOSS_DEFEATED, payload));
    assert.equal(run.bossDefeatedLog.at(-1).round, run.round, 'the production listener must actually run');
    return event;
}

function marchToBoss(run, templateId, detour) {
    useRoute(run, templateId, detour);
    assert.ok(run.marchEngine.forwardSliceBuffer.some(slice => slice.spawns.some(spawn => spawn.templateId === templateId)));
    stepCampaignMarchTurn(run, { opening: true });
    for (let step = 0; step < 12 && !liveBoss(run, templateId); step++) {
        clearArena(run);
        run.phase_finalizeRound();
    }
    const boss = liveBoss(run, templateId);
    assert.ok(boss instanceof Enemy && boss.marchEnemyId, 'the march must spawn a real, identifiable Boss');
    assert.ok(!run.gameOver);
    return boss;
}

function bossRewardBalances(run, relay) {
    const local = run.worldSession.facilities.find(entry => entry.uid === relay.uid);
    run.marchEngine.workshopCoord = run.worldSession.playerCoord = { ...local.coord };
    return [run.runVolatileAlphaExtract, previewVolatileExtractInjection(run, relay.uid).limit];
}

function saveWithLiveBoss(run, boss) {
    // Settle the entrance before taking the regular combat pause checkpoint.
    boss.pos.y = boss.dropTargetY;
    boss._pendingEntrance = false;
    boss.entranceTimer = 0;
    run.ammoQueue = [{ damage: 5 }];
    saveFromPause(run);
}

// R4: a later round after loading the same arena must not pay again for the saved live Boss.
{
    const { game, relay, resume } = makeRelayRun('r4-boss-replay');
    game._campaignMarchRuntime.autoRoute = false;
    const originalBoss = marchToBoss(game, 'boss_ignis');
    assert.equal(game.round, 4);
    const entityId = originalBoss.marchEnemyId;
    const encounterId = originalBoss.marchBossEncounterId;
    assert.equal(encounterId, 'boss_ignis@45,23');
    saveWithLiveBoss(game, originalBoss);
    const saved = snapshot();
    assert.equal(saved.round, 4);
    assert.ok(saved.enemies.some(enemy => enemy.marchEnemyId === entityId && enemy.active && enemy.hp > 0));
    assert.ok(saved.worldMarch.engine.enemies.some(enemy =>
        enemy.id === entityId && enemy.hp > 0 && enemy.worldBossKey === encounterId));
    const checkpoint = storage.get(RUN_SLOT);

    defeat(game, originalBoss);
    assert.deepEqual(bossRewardBalances(game, relay), [15, 15]);
    assert.equal(injectVolatileExtractToImprints(game, 15, 'intact_relay', { relayId: relay.uid }).imprints, 15);
    const committed = storage.get(CAMPAIGN_META_STORAGE_KEY);
    const account = JSON.parse(committed);
    assert.equal(account.metaPhaseImprints, 15);
    const fingerprint = JSON.stringify(['source', `boss_extract:${encounterId}`]);
    const receipt = account.extractCarvings[game._runId];
    assert.equal(receipt.sourceProvenanceVersion, 2);
    assert.deepEqual(receipt.pickupReceipts[fingerprint], { admitted: 15, spent: 15 });

    const sameRound = resume(checkpoint);
    assert.equal(sameRound.round, 4);
    const sameBoss = liveBoss(sameRound, 'boss_ignis');
    assert.equal(sameBoss?.marchEnemyId, entityId);
    assert.equal(defeat(sameRound, sameBoss).boss.marchBossEncounterId, encounterId);
    const sameRoundBalance = bossRewardBalances(sameRound, relay);

    const laterRound = resume(checkpoint);
    assert.equal(laterRound.round, 4);
    assert.equal(liveBoss(laterRound, 'boss_ignis')?.marchEnemyId, entityId);
    laterRound.phase_finalizeRound();
    assert.equal(laterRound.round, 5, 'use the actual end-of-round transition');
    assert.equal(laterRound._campaignMarchRuntime.lastSteppedRound, 5);
    const survivingBoss = liveBoss(laterRound, 'boss_ignis');
    assert.equal(survivingBoss?.marchEnemyId, entityId, 'round advancement must keep the saved Boss entity');
    assert.equal(defeat(laterRound, survivingBoss).boss.marchBossEncounterId, encounterId);
    const laterRoundBalance = bossRewardBalances(laterRound, relay);

    useRoute(sameRound, 'boss_glacies');
    for (let step = 0; step < 6 && !liveBoss(sameRound, 'boss_glacies'); step++) {
        clearArena(sameRound);
        sameRound.phase_finalizeRound();
    }
    const differentBoss = liveBoss(sameRound, 'boss_glacies');
    assert.ok(differentBoss?.marchEnemyId);
    assert.notEqual(differentBoss.marchEnemyId, entityId);
    defeat(sameRound, differentBoss);
    const differentBalance = bossRewardBalances(sameRound, relay);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), committed, 'no replay writes or rolls back the original account');

    console.log('CHECK R4_BOSS', JSON.stringify({
        entity: entityId, differentEntity: differentBoss.marchEnemyId,
        rounds: [saved.round, laterRound.round], bank: 15,
        sameRound: sameRoundBalance, laterRound: laterRoundBalance, different: differentBalance,
    }));
    assert.deepEqual(sameRoundBalance, [0, 0], 'same save, same round: the Boss reward is already carved');
    assert.deepEqual(laterRoundBalance, [0, 0], 'one saved Boss must not yield two spendable rewards across rounds');
    assert.deepEqual(differentBalance, [15, 15], 'a different Boss still grants its full 15');
    console.log('PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss');
}

let storedEmptyResult;
{
    // The slot is taken before any encounter has an arena ID.
    const { game, world, relay, resume } = makeRelayRun('r5-route-fork', BOSS_ROUTE_SEED);
    game._campaignMarchRuntime.autoRoute = false;
    assert.deepEqual(world.bossDirector.placements.boss_ignis.coord, { gx: 45, gy: 23 });
    saveFromPause(game);
    const beforeSpawn = storage.get(RUN_SLOT);
    const beforeEngine = snapshot().worldMarch.engine;
    assert.ok(!beforeEngine.enemies.some(enemy => enemy.isBoss));
    assert.ok(!beforeEngine.forwardSliceBuffer.some(slice => slice.spawns.some(spawn => spawn.isBoss)));

    const ignis = marchToBoss(game, 'boss_ignis');
    assert.equal(ignis.marchEnemyId, 'boss_11');
    assert.equal(ignis.marchBossEncounterId, 'boss_ignis@45,23');
    defeat(game, ignis);
    assert.deepEqual(bossRewardBalances(game, relay), [15, 15]);
    assert.equal(injectVolatileExtractToImprints(game, 15, 'intact_relay', { relayId: relay.uid }).imprints, 15);
    const committed = storage.get(CAMPAIGN_META_STORAGE_KEY);

    const detourRun = resume(beforeSpawn);
    const detourIgnis = marchToBoss(detourRun, 'boss_ignis', [{ gx: 28, gy: 29 }]);
    assert.equal(detourIgnis.marchEnemyId, 'boss_26');
    assert.equal(detourIgnis.marchBossEncounterId, ignis.marchBossEncounterId);
    defeat(detourRun, detourIgnis);
    const sameLandmark = bossRewardBalances(detourRun, relay);

    const otherRun = resume(beforeSpawn);
    const glacies = marchToBoss(otherRun, 'boss_glacies');
    assert.equal(glacies.marchEnemyId, ignis.marchEnemyId);
    const glaciesCoord = JSON.parse(beforeSpawn).worldMarch.world.bossPlacements.boss_glacies.coord;
    assert.equal(glacies.marchBossEncounterId, `boss_glacies@${glaciesCoord.gx},${glaciesCoord.gy}`);
    defeat(otherRun, glacies);
    const differentLandmark = bossRewardBalances(otherRun, relay);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), committed);

    const missingIdentity = [
        { boss: { id: 'boss_11', marchTemplateId: 'boss_ignis' } },
        {},
    ].map(payload => {
        const run = resume(beforeSpawn);
        listenForBoss(run);
        run.eventBus.emit(EVENT_TYPES.BOSS_DEFEATED, payload);
        assert.equal(run.bossDefeatedLog.at(-1).round, run.round);
        return bossRewardBalances(run, relay);
    });

    // R4 saved only an arena serial. It also cannot prove which encounter an older slot has paid.
    const r4Account = JSON.parse(committed);
    const r4Receipt = r4Account.extractCarvings[game._runId];
    delete r4Receipt.sourceProvenanceVersion;
    r4Receipt.pickupReceipts = { '["source","boss_extract:boss_11"]': { admitted: 15, spent: 15 } };
    storage.set(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(r4Account));
    const r4Replay = resume(beforeSpawn);
    defeat(r4Replay, marchToBoss(r4Replay, 'boss_ignis', [{ gx: 28, gy: 29 }]));
    const r4ReceiptReplay = bossRewardBalances(r4Replay, relay);

    const legacy = makeRelayRun('r5-r3-anonymous', BOSS_ROUTE_SEED);
    legacy.game._campaignMarchRuntime.autoRoute = false;
    const recordedBoss = marchToBoss(legacy.game, 'boss_ignis');
    assert.equal(legacy.game.round, 4);
    saveWithLiveBoss(legacy.game, recordedBoss);
    const legacySaved = snapshot();
    for (const enemy of legacySaved.worldMarch.engine.enemies) delete enemy.worldBossKey;
    const legacyCheckpoint = JSON.stringify(legacySaved);
    // Keep the real death event and emulate only the historical listener's anonymous grant.
    dispatchBossDeath(legacy.game, recordedBoss, () => assert.equal(grantVolatileAlphaExtract(legacy.game, 15), 15));
    legacy.game.ammoQueue = [];
    legacy.game.phase_finalizeRound();
    assert.equal(legacy.game.round, 5);
    const legacyEarnedCheckpoint = storage.get(RUN_SLOT);
    const uncarved = snapshot();
    const r3PickupKey = '[4,28,30,144,0,15]:1';
    assert.equal(uncarved.round, 5);
    assert.equal(uncarved.resumePoint, 'round_start');
    assert.equal(uncarved.worldMarch.extractCursor.spent, 0);
    assert.equal(uncarved.worldMarch.extractCursor.pickups[r3PickupKey]?.available, 15);

    const carver = legacy.resume();
    assert.equal(carver.campaignMeta.extractCarvings?.[carver._runId], undefined);
    assert.deepEqual(bossRewardBalances(carver, legacy.relay), [15, 15]);
    assert.equal(injectVolatileExtractToImprints(carver, 15, 'intact_relay', { relayId: legacy.relay.uid }).imprints, 15);
    const modernCommitted = storage.get(CAMPAIGN_META_STORAGE_KEY);
    const legacyAccount = JSON.parse(modernCommitted);
    const legacyReceipt = legacyAccount.extractCarvings[legacy.game._runId];
    const receiptVersion = legacyReceipt.sourceProvenanceVersion;
    assert.equal(receiptVersion, 2);
    assert.deepEqual(legacyReceipt.pickupReceipts, { [r3PickupKey]: { admitted: 15, spent: 15 } });
    assert.equal(legacyAccount.metaPhaseImprints, 15);
    const firstCarveReplay = legacy.resume(legacyCheckpoint);
    assert.equal(firstCarveReplay.round, 4);
    assert.equal(firstCarveReplay._campaignExtractCursor.locked, false, 'the named reward must be rejected independently of a pocket lock');
    assert.equal(defeat(firstCarveReplay, liveBoss(firstCarveReplay, 'boss_ignis')).boss.marchBossEncounterId, 'boss_ignis@45,23');
    const firstCarveReplayBalances = bossRewardBalances(firstCarveReplay, legacy.relay);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), modernCommitted);

    delete legacyReceipt.sourceProvenanceVersion;
    const legacyCommitted = JSON.stringify(legacyAccount);
    storage.set(CAMPAIGN_META_STORAGE_KEY, legacyCommitted);
    const migrated = legacy.resume(legacyCheckpoint);
    assert.equal(migrated.round, 4);
    assert.equal(migrated._campaignExtractCursor.locked, true);
    const migratedBoss = liveBoss(migrated, 'boss_ignis');
    assert.equal(migratedBoss?.marchEnemyId, recordedBoss.marchEnemyId);
    assert.equal(defeat(migrated, migratedBoss).boss.marchBossEncounterId, 'boss_ignis@45,23');
    const r3ReceiptReplay = bossRewardBalances(migrated, legacy.relay);
    assert.equal(grantVolatileAlphaExtract(migrated, 15, { sourceId: 'boss_extract:boss_glacies@22,13' }), 0);

    // Isolate named reward rejection from the stale-slot lock, both before and after advancing a round.
    legacySaved.worldMarch.extractCursor.spent = 15;
    const alignedCheckpoint = JSON.stringify(legacySaved);
    const aligned = legacy.resume(alignedCheckpoint);
    assert.equal(aligned._campaignExtractCursor.locked, false);
    assert.equal(grantVolatileAlphaExtract(aligned, 15, { sourceId: 'boss_extract:boss_ignis@45,23' }), 0);
    const alignedSameRound = bossRewardBalances(aligned, legacy.relay);

    const alignedLater = legacy.resume(alignedCheckpoint);
    const slotSpent = alignedLater._campaignExtractCursor.spent;
    assert.equal(slotSpent, legacyReceipt.spent);
    assert.equal(alignedLater._campaignExtractCursor.locked, false);
    alignedLater.phase_finalizeRound();
    assert.equal(alignedLater.round, 5);
    assert.equal(alignedLater._campaignMarchRuntime.lastSteppedRound, 5);
    assert.equal(alignedLater._campaignExtractCursor.locked, false);
    const delayedBoss = liveBoss(alignedLater, 'boss_ignis');
    assert.equal(delayedBoss?.marchEnemyId, recordedBoss.marchEnemyId);
    assert.equal(defeat(alignedLater, delayedBoss).boss.marchBossEncounterId, 'boss_ignis@45,23');
    const alignedLaterBalances = bossRewardBalances(alignedLater, legacy.relay);
    assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), legacyCommitted);

    console.log('CHECK R5_BOSS', JSON.stringify({
        sameLandmark: { entities: [ignis.marchEnemyId, detourIgnis.marchEnemyId], balances: sameLandmark },
        differentLandmark: { entities: [ignis.marchEnemyId, glacies.marchEnemyId], balances: differentLandmark },
        missingIdentity, r3ReceiptReplay, r3PickupKey, alignedSameRound, r4ReceiptReplay,
    }));
    assert.deepEqual(sameLandmark, [0, 0], 'the same landmark cannot pay twice after allocating a different arena ID');
    assert.deepEqual(differentLandmark, [15, 15], 'a different landmark pays even if it reuses an arena ID');
    assert.deepEqual(missingIdentity, [[0, 0], [0, 0]], 'the listener must not grant extract without encounter identity');
    assert.deepEqual(r3ReceiptReplay, [0, 0], 'an old anonymous paid Boss pickup cannot be replayed as a named source');
    assert.deepEqual(alignedSameRound, [0, 0], 'an aligned slot still cannot repay an unattributed Boss reward');
    assert.deepEqual(r4ReceiptReplay, [0, 0], 'unversioned arena IDs cannot turn into an extra world encounter reward');
    console.log('PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration');

    console.log('CHECK R6_BOSS_MIGRATION', JSON.stringify({
        firstCarve: { receiptVersion, legacyPaid: legacyReceipt.pickupReceipts[r3PickupKey].spent, balances: firstCarveReplayBalances },
        alignedLater: { round: alignedLater.round, slotSpent, receiptSpent: legacyReceipt.spent, balances: alignedLaterBalances },
        bank: legacyAccount.metaPhaseImprints,
    }));
    assert.deepEqual(firstCarveReplayBalances, [0, 0], 'writing a modern receipt does not attribute an anonymous R3 Boss pickup');
    assert.deepEqual(alignedLaterBalances, [0, 0], 'an aligned debit cannot make an anonymous Boss reward repeatable next round');
    console.log('PASS R6 first carve from an R3 pickup and aligned R3 cross-round replay both stay at 0/0');

    const carve15 = run => injectVolatileExtractToImprints(run, 15, 'intact_relay', { relayId: legacy.relay.uid });
    const accountRaw = () => storage.get(CAMPAIGN_META_STORAGE_KEY);
    const readCommitted = () => JSON.parse(accountRaw());
    const defeatIgnis = run => {
        const boss = liveBoss(run, 'boss_ignis');
        assert.equal(boss?.marchEnemyId, recordedBoss.marchEnemyId);
        assert.equal(defeat(run, boss).boss.marchBossEncounterId, 'boss_ignis@45,23');
    };

    storage.delete(CAMPAIGN_META_STORAGE_KEY);
    const namedCarver = legacy.resume(legacyCheckpoint);
    defeatIgnis(namedCarver);
    assert.deepEqual(bossRewardBalances(namedCarver, legacy.relay), [15, 15]);
    assert.equal(carve15(namedCarver).imprints, 15);
    const namedCommitted = accountRaw();
    const namedReceipt = readCommitted().extractCarvings[namedCarver._runId];
    assert.deepEqual(namedReceipt.pickupReceipts, {
        '["source","boss_extract:boss_ignis@45,23"]': { admitted: 15, spent: 15 },
    });

    const restoredEarned = legacy.resume(legacyEarnedCheckpoint);
    assert.equal(restoredEarned.round, 5);
    assert.equal(restoredEarned._campaignExtractCursor.spent, namedReceipt.spent);
    const restoreOldEarned = bossRewardBalances(restoredEarned, legacy.relay);
    const anonymousReplay = legacy.resume(legacyCheckpoint);
    const reverseGrant = grantVolatileAlphaExtract(anonymousReplay, 15);
    const reverseGrantBalances = bossRewardBalances(anonymousReplay, legacy.relay);
    assert.equal(accountRaw(), namedCommitted);

    storage.delete(CAMPAIGN_META_STORAGE_KEY);
    const alreadyOpen = legacy.resume(legacyCheckpoint);
    const emptyAccountReader = legacy.resume(legacyCheckpoint);
    const heldSlotSpent = alreadyOpen._campaignExtractCursor.spent;
    assert.equal(heldSlotSpent, 0);
    assert.equal(alreadyOpen.campaignMeta.extractCarvings?.[alreadyOpen._runId], undefined);
    const anonymousCarver = legacy.resume(legacyEarnedCheckpoint);
    assert.deepEqual(bossRewardBalances(anonymousCarver, legacy.relay), [15, 15]);
    assert.equal(carve15(anonymousCarver).imprints, 15);
    const anonymousCommitted = accountRaw();
    const anonymousReceipt = readCommitted().extractCarvings[anonymousCarver._runId];
    assert.deepEqual(anonymousReceipt.pickupReceipts, { [r3PickupKey]: { admitted: 15, spent: 15 } });
    assert.equal(alreadyOpen.campaignMeta.extractCarvings?.[alreadyOpen._runId], undefined);
    defeatIgnis(alreadyOpen);
    const refreshed = alreadyOpen.campaignMeta.extractCarvings?.[alreadyOpen._runId]?.receiptId === anonymousReceipt.receiptId;
    const alreadyOpenBalances = bossRewardBalances(alreadyOpen, legacy.relay);
    assert.equal(previewVolatileExtractInjection(alreadyOpen, legacy.relay.uid).receiptId, anonymousReceipt.receiptId);
    assert.equal(accountRaw(), anonymousCommitted);

    let emptyImmediate;
    storage.set(CAMPAIGN_META_STORAGE_KEY, '');
    try {
        defeatIgnis(emptyAccountReader);
        emptyImmediate = bossRewardBalances(emptyAccountReader, legacy.relay);
    } finally {
        storage.set(CAMPAIGN_META_STORAGE_KEY, anonymousCommitted);
    }
    const emptyRecoveredQuote = previewVolatileExtractInjection(emptyAccountReader, legacy.relay.uid);
    storedEmptyResult = {
        immediate: emptyImmediate, recovered: [emptyAccountReader.runVolatileAlphaExtract, emptyRecoveredQuote.limit],
        pickupRecorded: Object.hasOwn(emptyAccountReader._campaignExtractCursor.pickups, '["source","boss_extract:boss_ignis@45,23"]'),
        bank: readCommitted().metaPhaseImprints,
    };

    const overlapping = ['named', 'anonymous'].map(first => {
        storage.delete(CAMPAIGN_META_STORAGE_KEY);
        const named = legacy.resume(legacyCheckpoint);
        defeatIgnis(named);
        const anonymous = legacy.resume(legacyEarnedCheckpoint);
        assert.deepEqual(bossRewardBalances(named, legacy.relay), [15, 15]);
        assert.deepEqual(bossRewardBalances(anonymous, legacy.relay), [15, 15]);
        const [writer, reader] = first === 'named' ? [named, anonymous] : [anonymous, named];
        const firstCarve = carve15(writer);
        assert.equal(firstCarve.imprints, 15);
        const beforeRetry = previewVolatileExtractInjection(reader, legacy.relay.uid);
        assert.equal(beforeRetry.receiptId, firstCarve.receiptId);
        const afterQuote = reader.runVolatileAlphaExtract;
        const rejected = carve15(reader);
        const afterRetry = bossRewardBalances(reader, legacy.relay);
        const retried = carve15(reader);
        return {
            first, beforeRetry: [beforeRetry.available, beforeRetry.limit], afterQuote, afterRetry,
            firstRejection: rejected.reason, firstCredit: rejected.imprints ?? 0, secondCredit: retried.imprints ?? 0,
            bank: readCommitted().metaPhaseImprints,
        };
    });

    console.log('CHECK R7 RESTORE_OLD_EARNED', JSON.stringify({
        slotSpent: uncarved.worldMarch.extractCursor.spent, loadedSpent: restoredEarned._campaignExtractCursor.spent,
        receiptSpent: namedReceipt.spent, balances: restoreOldEarned, reverseGrant, reverseGrantBalances,
        bank: JSON.parse(namedCommitted).metaPhaseImprints,
    }));
    console.log('CHECK R7 ALREADY_OPEN_RUN', JSON.stringify({
        heldSlotSpent, receiptSpent: anonymousReceipt.spent, refreshed, balances: alreadyOpenBalances,
        bank: JSON.parse(anonymousCommitted).metaPhaseImprints,
    }));
    console.log('CHECK R7 BOTH_PICKED_BEFORE_CARVE', JSON.stringify(overlapping));
    assert.deepEqual(restoreOldEarned, [0, 0], 'a named carve invalidates the unmatched balance in the old anonymous slot');
    assert.equal(reverseGrant, 0, 'an unmatched anonymous grant is rejected after a named carve');
    assert.deepEqual(reverseGrantBalances, [0, 0]);
    assert.deepEqual(alreadyOpenBalances, [0, 0], 'an already open run must see the newly committed anonymous debit at grant time');
    assert.equal(refreshed, true);
    for (const result of overlapping) {
        assert.deepEqual(result.beforeRetry, [0, 0], result.first);
        assert.equal(result.afterQuote, 0, result.first);
        assert.deepEqual(result.afterRetry, [0, 0], result.first);
        assert.equal(result.firstRejection, 'insufficient_extract', result.first);
        assert.equal(result.firstCredit, 0, result.first);
        assert.equal(result.secondCredit, 0, result.first);
        assert.equal(result.bank, 15, result.first);
    }
    console.log('PASS R7 symmetric receipt reconciliation and live persisted account refresh');
}

{
    const { game: writer, relay, resume } = makeRelayRun('r8-cap', BOSS_ROUTE_SEED);
    writer._campaignMarchRuntime.autoRoute = false;
    defeat(writer, marchToBoss(writer, 'boss_ignis'));
    defeat(writer, marchToBoss(writer, 'boss_tesla'));
    assert.equal(writer.runVolatileAlphaExtract, 30);
    const glaciesPlacement = { ...writer.worldSession.bossDirector.placements.boss_glacies.coord };
    const glacies = marchToBoss(writer, 'boss_glacies');
    const encounter = `boss_glacies@${glaciesPlacement.gx},${glaciesPlacement.gy}`;
    assert.equal(glacies.marchBossEncounterId, encounter);
    writer.ammoQueue = [];
    writer.phase_finalizeRound();
    const checkpoint = storage.get(RUN_SLOT);
    const saved = snapshot();
    assert.equal(saved.round, writer.round);
    assert.equal(saved.resumePoint, 'round_start');
    assert.equal(saved.worldMarch.volatileAlphaExtract, 30);
    assert.ok(saved.enemies.some(enemy => enemy.marchEnemyId === glacies.marchEnemyId && enemy.active && enemy.hp > 0));

    const alreadyOpen = resume(checkpoint);
    assert.deepEqual(bossRewardBalances(alreadyOpen, relay), [30, 30]);

    const brokenReads = [
        ['getItem throws', () => { throw new Error('simulated persisted account read failure'); }],
        ['invalid JSON', () => '{'],
    ];
    const withBrokenAccount = (readBrokenAccount, observe) => {
        const getItem = localStorage.getItem;
        localStorage.getItem = key => key === CAMPAIGN_META_STORAGE_KEY ? readBrokenAccount() : getItem(key);
        try {
            return observe();
        } finally {
            localStorage.getItem = getItem;
        }
    };

    // Start these instances before the writer's debit reaches the account.
    const paidReaders = brokenReads.map(fault => ({ fault, run: resume(checkpoint) }));
    const unpaid = resume(checkpoint);
    const unpaidPickups = JSON.stringify(unpaid._campaignExtractCursor.pickups);
    const unpaidQuote = withBrokenAccount(brokenReads[0][1], () => {
        previewVolatileExtractInjection(unpaid, relay.uid);
        return previewVolatileExtractInjection(unpaid, relay.uid);
    });
    const unpaidMasked = [unpaid.runVolatileAlphaExtract, unpaidQuote.limit];
    const unpaidRetained = unpaid._campaignExtractCursor.unverifiedAvailable ?? null;
    const unpaidRecoveredQuote = previewVolatileExtractInjection(unpaid, relay.uid);
    const unpaidResult = {
        immediate: unpaidMasked, quotedAvailable: unpaidQuote.available, retained: unpaidRetained,
        recovered: [unpaid.runVolatileAlphaExtract, unpaidRecoveredQuote.limit],
        pickupsPreserved: JSON.stringify(unpaid._campaignExtractCursor.pickups) === unpaidPickups,
        unverifiedCleared: unpaid._campaignExtractCursor.storageUnverified === false
            && unpaid._campaignExtractCursor.unverifiedAvailable === 0,
    };

    assert.deepEqual(bossRewardBalances(writer, relay), [30, 30]);
    assert.equal(injectVolatileExtractToImprints(writer, 30, 'intact_relay', { relayId: relay.uid }).imprints, 30);
    const committed = storage.get(CAMPAIGN_META_STORAGE_KEY);
    const bank = JSON.parse(committed).metaPhaseImprints;
    assert.equal(bank, 30);

    const fingerprint = JSON.stringify(['source', `boss_extract:${encounter}`]);
    const capResults = [
        ['already_open', alreadyOpen, 30],
        ['reload_after_carve', resume(checkpoint), 0],
    ].map(([mode, run, expectedCache]) => {
        const cacheBefore = run.runVolatileAlphaExtract;
        assert.equal(cacheBefore, expectedCache, mode);
        // A quote now updates the pocket. The grant must handle stale capacity on its own.
        assert.equal(defeat(run, liveBoss(run, 'boss_glacies')).boss.marchBossEncounterId, encounter);
        const newAdmitted = run._campaignExtractCursor.pickups[fingerprint]?.admitted ?? 0;
        const immediate = bossRewardBalances(run, relay);
        const round = run.round;
        run.ammoQueue = [];
        run.phase_finalizeRound();
        assert.equal(snapshot().round, round + 1, mode);
        const after = bossRewardBalances(resume(), relay);
        assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), committed);
        return { mode, bank, cacheBefore, encounter, newAdmitted, immediate, after };
    });

    const observeReadFailure = ([mode, readBrokenAccount], run) => {
        const cacheBefore = run.runVolatileAlphaExtract;
        let afterGrant;
        const quote = withBrokenAccount(readBrokenAccount, () => {
            assert.equal(defeat(run, liveBoss(run, 'boss_glacies')).boss.marchBossEncounterId, encounter);
            afterGrant = run.runVolatileAlphaExtract;
            return previewVolatileExtractInjection(run, relay.uid);
        });
        const immediate = [run.runVolatileAlphaExtract, quote.limit];
        const retained = run._campaignExtractCursor.unverifiedAvailable ?? null;
        const pickupRecorded = Object.hasOwn(run._campaignExtractCursor.pickups, fingerprint);
        const recoveredQuote = previewVolatileExtractInjection(run, relay.uid);
        const afterRecovery = [run.runVolatileAlphaExtract, recoveredQuote.limit];
        assert.equal(storage.get(CAMPAIGN_META_STORAGE_KEY), committed);
        return { mode, cacheBefore, afterGrant, immediate, quotedAvailable: quote.available, retained, pickupRecorded, afterRecovery, bank };
    };
    const readFailures = brokenReads.map(fault => observeReadFailure(fault, resume(checkpoint)));
    const paidFailures = paidReaders.map(({ fault, run }) => observeReadFailure(fault, run));

    console.log('CHECK R8 R7_CAP', JSON.stringify(capResults));
    console.log('CHECK R8 ACCOUNT_READ_FAILURE', JSON.stringify(readFailures));
    console.log('CHECK R9 STORED_EMPTY', JSON.stringify(storedEmptyResult));
    console.log('CHECK R9 PAID_CACHE_READ_FAILURE', JSON.stringify(paidFailures));
    console.log('CHECK R9 UNPAID_CACHE_READ_FAILURE', JSON.stringify(unpaidResult));
    for (const { mode, newAdmitted, immediate, after } of capResults) {
        assert.equal(newAdmitted, 15, mode);
        assert.deepEqual(immediate, [15, 15], mode);
        assert.deepEqual(after, [15, 15], mode);
    }
    for (const { mode, immediate, pickupRecorded, afterRecovery } of readFailures) {
        assert.deepEqual(immediate, [0, 0], mode);
        assert.equal(pickupRecorded, false, mode);
        assert.deepEqual(afterRecovery, [0, 0], mode);
    }
    console.log('PASS R8 committed debits clear capacity before grant, and unreadable accounts admit no reward');

    assert.deepEqual(storedEmptyResult, { immediate: [0, 0], recovered: [0, 0], pickupRecorded: false, bank: 15 });
    for (const result of paidFailures) {
        assert.equal(result.cacheBefore, 30, result.mode);
        assert.equal(result.afterGrant, 0, result.mode);
        assert.deepEqual(result.immediate, [0, 0], result.mode);
        assert.equal(result.quotedAvailable, 0, result.mode);
        assert.equal(result.retained, 30, result.mode);
        assert.equal(result.pickupRecorded, false, result.mode);
        assert.deepEqual(result.afterRecovery, [0, 0], result.mode);
    }
    assert.deepEqual(unpaidResult, {
        immediate: [0, 0], quotedAvailable: 0, retained: 30, recovered: [30, 30],
        pickupsPreserved: true, unverifiedCleared: true,
    });
    console.log('PASS R9 invalid account data masks the pocket until valid storage reconciles the retained pickups');
}

// Exercise the production death dispatcher and the installed core event listener.
{
    const { game, world } = makeRelayRun('m1a-arche-legal', 'm1a-arche-legal');
    game._campaignMarchRuntime.autoRoute = false;
    const arche = marchToBoss(game, 'boss_arche');
    const deathRound = game.round;
    assert.ok(deathRound < 100, 'the legal encounter must not depend on R100');
    let settlements = 0;
    let renderedSnapshot = null;
    game._gameover_collectSnapshot = () => ({ totalRounds: deathRound });
    game.gameover_show = snapshot => { renderedSnapshot = snapshot; };
    game.sys_scheduleLifecycleTimeout = callback => callback();
    const trigger = game._gameover_triggerPhase;
    game._gameover_triggerPhase = function (...args) {
        settlements++;
        return trigger.apply(this, args);
    };
    defeat(game, arche);
    assert.equal(game.gameOver, true);
    assert.equal(settlements, 1);
    assert.equal(renderedSnapshot?.isCampaignArcheVictory, true);
    assert.equal(renderedSnapshot?.victory, true);
    assert.match(game._gameover_renderHeader(renderedSnapshot), /战役胜利/);
    assert.equal(game._gameover_renderCampaignEndings(renderedSnapshot), '', 'M4.A owns ending choices and world consequences');
    assert.equal(world.slainBossHistory.boss_arche, 1);
    game.eventBus.emit(EVENT_TYPES.BOSS_DEFEATED, { boss: arche, bossId: 'arche' });
    assert.equal(settlements, 1, 'a duplicate defeat event cannot settle twice');
    assert.equal(world.slainBossHistory.boss_arche, 1);
    console.log('PASS M1.A real Arche at core ends the campaign before R100, with one settlement and no M4 ending');
}

{
    const { game, world } = makeRelayRun('m1a-arche-wrong-landmark', 'm1a-arche-wrong-landmark');
    game._campaignMarchRuntime.autoRoute = false;
    const arche = marchToBoss(game, 'boss_arche');
    const encounter = game.marchEngine.enemies.find(entry => entry.id === arche.marchEnemyId);
    arche.marchBossEncounterId = encounter.worldBossKey = 'boss_arche@29,30';
    defeat(game, arche);
    assert.equal(game.gameOver, false, 'a namesake at a different landmark is not victory');
    assert.equal(world.slainBossIdsThisRun.has('boss_arche'), false);
    assert.equal(world.bossDirector.placements.boss_arche.active, true);
    console.log('PASS M1.A a real Arche namesake with the wrong encounter landmark cannot win');
}

{
    const phaseFixture = mode => ({
        campaignMode: mode, round: 101, enemies: [], gameOver: false, _bossSpawnCount: 4,
        ammoQueue: [{}], input_findBreachingEnemy: () => null, sys_invalidateRunLifecycle: noop,
        _phase_triggerGameOverWithCeremony(_round, _breach, victory) { this.outcome = victory; },
    });
    const campaignAt101 = phaseFixture('campaign_100f');
    game_phase.phase_continueFinalizeRoundAfterRelicHooks.call(campaignAt101);
    assert.equal(campaignAt101.gameOver, false, 'R100 without Arche is not victory');
    assert.equal(campaignAt101.outcome, undefined);
    const standardAt41 = phaseFixture('standard_20f');
    standardAt41.round = 41;
    game_phase.phase_continueFinalizeRoundAfterRelicHooks.call(standardAt41);
    assert.equal(standardAt41.outcome, true);
    const campaignAt41 = phaseFixture('campaign_100f');
    campaignAt41.round = 41;
    game_phase.phase_continueFinalizeRoundAfterRelicHooks.call(campaignAt41);
    assert.equal(campaignAt41.gameOver, false);
    assert.equal(campaignAt41.outcome, undefined);
    console.log('PASS M1.A R100 without a kill and R40 campaign/standard separation');
}

{
    const { game, resume } = makeRelayRun('m1a-three-rng-fork', 'm1a-three-rng-fork');
    saveFromPause(game);
    const initial = storage.get(RUN_SLOT);
    const continuous = resume(initial);
    const resumedFork = resume(initial);
    const capture = subject => {
        const checkpoint = saveCampaignMarchCheckpoint(subject);
        delete checkpoint.world.savedAtIso;
        return { world: checkpoint.world, engine: checkpoint.engine, randomDraws: checkpoint.randomDraws,
            rowOrigins: checkpoint.rowOrigins, terrain: checkpoint.terrain };
    };
    let firstDifference = null;
    for (let tick = 1; tick <= 12; tick++) {
        clearArena(continuous);
        clearArena(resumedFork);
        continuous.phase_finalizeRound();
        resumedFork.phase_finalizeRound();
        const left = capture(continuous);
        const right = capture(resumedFork);
        try { assert.deepEqual(left, right); } catch (error) {
            firstDifference = { tick, march: [left.randomDraws, right.randomDraws],
                world: [left.world.engine.randomState, right.world.engine.randomState],
                session: [left.world.randomState, right.world.randomState], detail: error.message.slice(0, 1200) };
            break;
        }
    }
    console.log('M1A_THREE_RNG_FIRST_DIFFERENCE', JSON.stringify(firstDifference));
    assert.equal(firstDifference, null, 'world, session, march, terrain, enemies and drops must continue identically');
    console.log('PASS M1.A three RNGs across twelve real march turns, terrain, enemies, drops and world events');
}

// A follower that crossed before sealing must survive a real pause, then return at the city.
{
    const { game, world, resume } = makeRelayRun('m1a-follower-pause', 'm1a-natural-follow-probe');
    const city = world.settlements.find(item => item.isActive && !item.isUnderSiege);
    const breach = { gx: city.coord.gx + 1, gy: city.coord.gy };
    world.engine.grid[breach.gy][breach.gx].exists = true;
    world.playerCoord = game.marchEngine.workshopCoord = { ...breach };
    world.tuningKeyNoiseField.set(`${breach.gx},${breach.gy}`, { intensity: 1, remainingTicks: 4 });
    assert.ok(openAlphaBreach(world, breach).ok);
    const engine = game.marchEngine;
    engine.forwardSliceBuffer = [];
    engine.prevRow7Mask = Array(6).fill(true);
    engine.gridWorldCoords = Array.from({ length: 9 }, () => ({ ...breach }));
    engine.enqueueRouteCells([breach, city.coord]);
    engine.enemies = [{ id: 'saved-follower', templateId: 'alpha_crystal_stalker', hp: 20,
        maxHp: 20, row: 0, col: 1, enemyElement: 'alpha_resonant' }];
    engine.executeTurnMarchStep();
    assert.ok(engine.detachedFollowerIds.includes('saved-follower'));
    assert.ok(sealAlphaBreach(world, breach).ok);
    game.enemies = [];
    saveFromPause(game);
    const resumed = resume();
    assert.ok(resumed.marchEngine.detachedFollowerIds.includes('saved-follower'));
    const capture = subject => {
        const world = serializeCampaignSession(subject.worldSession);
        delete world.savedAtIso;
        const engine = subject.marchEngine;
        return JSON.parse(JSON.stringify({ world, randomDraws: subject._campaignMarchRuntime.randomDraws,
            rows: engine.totalRowsAdvanced, pending: engine.pendingCellRows, mode: engine.mode,
            workshopCoord: engine.workshopCoord, enemies: engine.enemies, detached: engine.detachedFollowerIds,
            gridWorldCoords: engine.gridWorldCoords, queue: engine.forwardSliceBuffer }));
    };
    for (let turn = 0; turn < 12; turn++) {
        for (const subject of [game, resumed]) {
            subject.marchEngine.enemies = [];
            subject.marchEngine.executeTurnMarchStep({ overkillBonus: 2 });
        }
        assert.deepEqual(capture(game), capture(resumed), `follower pause diverged on turn ${turn + 1}`);
        if (game.worldSession.breachCells.get(`${breach.gx},${breach.gy}`).followers[0].reachedSettlementId) break;
    }
    const follower = resumed.worldSession.breachCells.get(`${breach.gx},${breach.gy}`).followers[0];
    assert.equal(follower.reachedSettlementId, city.settlementId);
    assert.equal(resumed.worldSession.settlements.find(item => item.settlementId === city.settlementId).isUnderSiege, true);
    console.log('M1A_FOLLOWER_RESUMED', JSON.stringify({ follower, mode: resumed.marchEngine.mode,
        enemies: resumed.marchEngine.enemies.map(item => ({ id: item.id, hp: item.hp })),
        detached: resumed.marchEngine.detachedFollowerIds }));
    assert.ok(resumed.marchEngine.enemies.some(enemy => enemy.id === follower.id && enemy.hp === 20));
    console.log('PASS M1.A pre-seal follower identity, route and city combat survive a real pause without divergence');
}
