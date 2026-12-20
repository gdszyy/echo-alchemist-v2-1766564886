import assert from 'node:assert/strict';

const runKey = 'echo_alchemist_run_state';
const noOp = () => {};
const memory = new Map();
globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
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
    { game_system }, { combat_system }, { ui_system }, { game_over_mixin },
    { run_shop, refreshRunShelf }, { shop_system }, { buyFurnaceUpgrade }, { rerollForgedRune },
    { buyPaidPegInfusion }, { getActiveModuleSlots, createModuleInstance, MODULE_DEFS },
    { rollMarbleShopDraw, MARBLE_SHOP_RARITIES }, { generateStageShopInventory, createGrindMaterialPackItem },
    { RUNE_DB }, economics, { MarbleDefinition }, { getEffectiveSelectionReq },
] = await Promise.all([
    import('../src/game_system.js'), import('../src/combat_system.js'), import('../src/ui_system.js'), import('../src/ui/game_over.js'),
    import('../src/ui/run_shop.js'), import('../src/ui/shop.js'), import('../src/ui/plinko_fusion_ui.js'), import('../src/ui/rune_anvil_ui.js'),
    import('../src/ui/marble_shop_pinboards.js'), import('../src/pinboard_modules.js'),
    import('../src/marble_shop_data.js'), import('../src/data/stage_shop_catalog.js'),
    import('../src/rune_config.js'), import('../src/data/run_economy_config.js'),
    import('../src/entities.js'), import('../src/game_phase.js'),
]);

const plain = { damage: 10, bounce: 0, pierce: 0, pyro: 0, cryo: 0, lightning: 0, scatter: 0,
    multicast: 0, wind: 0, isLaser: false, type: 'damage' };
const restored = () => JSON.parse(localStorage.getItem(runKey));
function clearFixtureRuntime() {
    Object.assign(this, {
        phase: 'meta', gameOver: false, projectiles: [], burstQueue: [], pendingShots: [],
        enemies: [], pegs: [], specialSlots: [], bottomRewardZones: [], _roundStartCheckpointReady: false,
        _shopChargeUsedRound: null, _shopChargeCheckpoint: null, _shopChargeShots: null,
    });
}
function fixture() {
    const game = {
        phase: 'combat', _runId: 'economy', round: 1, width: 400, height: 700, score: 0,
        _roundFirstShotId: null, shotIdCounter: 0, shotDamageMap: new Map(), currentShotDamage: 0, currentShotDamageByAttr: {},
        enemies: [], projectiles: [], burstQueue: [], pendingShots: [], activeSkills: [],
        skillPoints: 0, skillChargeActualValue: 0, skillChargeTempValue: 0, skillChargeLevel: 0,
        ownedRelics: [], ammoQueue: [{ ...plain }], runeInventory: [],
        ui: { updateSkillPoints: noOp, updateSkillBar: noOp },
        saveData: { resources: {}, upgrades: {}, runeInventory: [] },
    };
    for (const system of [game_system, combat_system, ui_system, game_over_mixin, run_shop, shop_system]) {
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
        ui_renderRunShop: noOp, ui_showRelicSelection: noOp, workshop_publishAvailability: noOp, ui_updateRunFragments: noOp,
    });
    game.runFragments = 2000;
    globalThis.game = game;
    return game;
}

assert.deepEqual(MARBLE_SHOP_RARITIES.map(r => r.chance), [35, 48, 14, 3]);
assert.deepEqual(economics.SHOP_ALLOWED_ATTR_TYPES, ['damage', 'bounce', 'pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom']);
assert.equal(getEffectiveSelectionReq({ runMagazineBonusSlots: 2 }), 3);
assert.deepEqual([0, 1, 20].map(economics.getPaidPreHeatPrice), [14, 20, 36]);
assert.deepEqual([0, 1, 20].map(economics.getPaidFurnaceFloorPrice), [24, 34, 54]);
assert.deepEqual([0, 1, 20].map(economics.getPaidPegInfusionPrice), [14, 19, 44]);

const game = fixture();
assert.deepEqual(MARBLE_SHOP_RARITIES.map(tier => tier.choices.map(c => c.type).sort()), [
    ['white'], ['bounce', 'cryo', 'lightning', 'pierce', 'pyro', 'scatter', 'venom'], ['echo', 'explosive'], ['laser'],
]);
game.sys_initRunShopSchedule();
for (let round = 1; round <= 4; round++) {
    game.round = round;
    const oldStock = game.runShopInventory;
    game.sys_updateRunShopScheduleForRound();
    assert.ok(game.sys_isRunShopActive());
    const stock = game.runShopInventory;
    assert.notEqual(stock, oldStock);
    assert.equal(game.runShopRefreshes, 0);
    assert.equal(stock.some(it => it.kind === 'starter_boost'), round === 3);
    assert.ok(stock.some(it => it.kind === 'shop_relic'));
    assert.equal(stock.length, round <= 2 ? 3 : 5);
    game.runShopRefreshes = 3;
    game.sys_updateRunShopScheduleForRound();
    assert.equal(game.runShopRefreshes, 3);
    assert.equal(game.runShopInventory, stock);
}
let seed = 13;
const rng = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
const drawn = new Set();
for (let i = 0; i < 1000; i++) {
    const round = i % 100 + 1;
    const shelf = generateStageShopInventory({ round, runRng: rng });
    const kinds = shelf.map(item => item.kind);
    assert.ok(!kinds.includes('magazine_expand'));
    assert.ok(kinds.includes(round === 3 ? 'starter_boost' : 'combat_potion'));
    assert.ok(kinds.includes('targeted_marble'));
    assert.equal(kinds.includes('rune'), round >= 3);
    assert.equal(kinds.includes('reforge_ticket'), round >= 6);
    assert.equal(kinds.includes('refinement_catalyst'), round >= 11);
    const roll = rollMarbleShopDraw(rng);
    const forced = createGrindMaterialPackItem('elements', 'legendary', rng, { forceTranscendent: true, isBigBoss: true });
    assert.equal(forced.transcendentChance, 0);
    for (const item of [...shelf, ...roll, forced]) {
        assert.ok(!item.hasTranscendent && !item.transcendentForm && !JSON.stringify(item).includes('transcendent:'));
    }
    for (const bead of roll) drawn.add(bead.type);
}
assert.equal(drawn.size, 11);
console.log('PASS R1–R4 stock, R3 aid, 1000 shelves + 1000 draws + 1000 forced packs: 0 transcendent');

game.runShopRefreshes = 0;
game._combatCheckpointReady = true;
assert.equal(game.sys_saveRunState(), true);
game._combatCheckpointReady = false;
game._runShopSession = { active: true, id: 'merchant' };
function spend(label, price, buy) {
    const balance = game.runFragments;
    const disk = localStorage.getItem(runKey);
    game.runFragments = price - 1;
    assert.equal(buy(), false, label + ' insufficient funds');
    assert.equal(game.runFragments, price - 1);
    assert.equal(localStorage.getItem(runKey), disk);
    game.runFragments = balance;
    const save = game.sys_saveRunState;
    game.sys_saveRunState = () => false;
    assert.equal(buy(), false, label + ' rollback');
    assert.equal(game.runFragments, balance);
    game.sys_saveRunState = save;
    assert.equal(buy(), true, label);
    assert.equal(game.runFragments, balance - price, label);
    assert.equal(restored().runFragments, game.runFragments, label + ' durable balance');
}
for (const fake of [{ hasTranscendent: true }, { marbleTypes: ['transcendent:wind'] },
    { marbleType: 'transcendent:pyro' }, { pack: { transcendentForm: 'wind' } }]) {
    game.runShopInventory = [{ kind: 'grind_material_pack', price: 1, ...fake }];
    assert.equal(game.ui_buyRunShopItem(0), false);
}
spend('refresh', 6, () => refreshRunShelf(game));
spend('refresh', 12, () => refreshRunShelf(game));
function purchase(item) {
    game.runShopInventory = [item];
    spend(item.kind, item.price, () => game.ui_buyRunShopItem(0));
    assert.equal(game.runShopInventory.length, 0);
}
const relic = game.runShopInventory.find(it => it.kind === 'shop_relic');
// The material pack now rotates into the equipment slot starting at R6.
const material = generateStageShopInventory({ round: 6, runRng: () => 0.999 }).find(it => it.kind === 'grind_material_pack');
purchase(material);
assert.deepEqual(restored().pendingGrindMaterialPacks[0].marbleTypes, material.marbleTypes);
purchase(relic);
assert.ok(game.ownedRelics.includes(relic.relicId));
game.wallHp = 5;
game.wallMaxHp = 5;
const salve = { kind: 'combat_potion', potionId: 'vital_salve', price: 20 };
game.runShopInventory = [salve];
assert.equal(game.ui_buyRunShopItem(0), false);
game.wallHp = 2;
purchase(salve);
assert.equal(game.wallHp, 4);
purchase({ kind: 'combat_potion', potionId: 'blade_elixir', price: 18 });
purchase({ kind: 'combat_potion', potionId: 'iron_ward_tonic', price: 16 });
assert.equal(getEffectiveSelectionReq(game), 3);
game.runShopInventory = [{ kind: 'magazine_expand', price: 45 }];
assert.equal(game.ui_buyRunShopItem(0), false);
purchase({ kind: 'targeted_marble', price: 14, marbleType: 'pyro' });
purchase({ kind: 'targeted_marble', price: 18, marbleType: 'cryo' });
spend('extra grind', 18, () => game.workshop_buyExtraGrind());
spend('extra grind', 34, () => game.workshop_buyExtraGrind());
assert.equal(game.workshop_buyExtraGrind(), false);
spend('preheat', 14, () => buyFurnaceUpgrade(game, 'heat'));
spend('floor', 24, () => buyFurnaceUpgrade(game, 'floor'));
assert.equal(buyFurnaceUpgrade(game, 'floor'), false);
const primary = { ...plain, pyro: 50 };
game.ammoVault = [primary];
primary.hasTranscendent = true;
assert.equal(buyFurnaceUpgrade(game, 'catalyst', primary), false);
delete primary.hasTranscendent;
spend('catalyst', 35, () => buyFurnaceUpgrade(game, 'catalyst', primary));
assert.equal(Object.values(primary._condensed)[0].rank, 1);
game._runShopSession.active = false;
game._relicOverlaySession = { active: true, id: 'offer', choiceIds: [] };
game._lastRelicSelectionOptions = {};
spend('relic reroll', 8, () => game.ui_paidRelicReroll('offer'));
spend('relic reroll', 14, () => game.ui_paidRelicReroll('offer'));
assert.ok(!game.relicOverlayReturnState.choiceIds.includes(relic.relicId));
game._relicOverlaySession.active = false;
const forge = { phase: 'forged_ready', canClaim: true, currentRune: { ...RUNE_DB[0], level: 1 },
    catalysts: [], fuelPaid: 12, fuelCost: 12, overforgeTier: 0, totalStrikes: 3, usedFreeWorkshopFuel: false };
spend('rune reroll', 20, () => rerollForgedRune(game, forge));
spend('rune reroll', 40, () => rerollForgedRune(game, forge));
assert.equal(forge.paidRerolls, 2);
const slot = getActiveModuleSlots(3, 12)[0];
game.currentModuleLayout = Array(12).fill(null);
game.currentModuleLayout[slot] = createModuleInstance(Object.keys(MODULE_DEFS)[0]);
const peg = { moduleSlotIdx: slot, modulePegIdx: 0, type: 'normal', level: 1, pos: { x: 80, y: 80 } };
game.pegs = [peg];
game.phase = 'gathering';
game.ammoQueue = [];
game.marbleQueue = [new MarbleDefinition('white')];
assert.equal(game.sys_getRunSavePoint(), 'gathering_idle');
spend('peg infusion', 14, () => buyPaidPegInfusion(game, peg, 'pyro'));
spend('peg upgrade', 19, () => buyPaidPegInfusion(game, peg, 'pyro'));
assert.equal(peg.level, 2);
assert.equal(restored().currentModuleLayout[slot].pegStates[0].level, 2);
assert.equal(restored().resumePoint, 'gathering_idle');
console.log('PASS purchases, escalating prices, limits, insufficient funds and failed-write rollback');

const loaded = fixture();
assert.equal(loaded.sys_loadRunState(), true);
assert.equal(loaded.runFragments, game.runFragments);
assert.deepEqual(economics.readRunEconomy(loaded), economics.readRunEconomy(game));
assert.equal(loaded.runMagazineBonusSlots, 0);
assert.equal(getEffectiveSelectionReq(loaded), 3);
assert.equal(loaded.runShopRefreshes, 2);
assert.equal(loaded._runPreCombatBuffs.damageMultBonus, 0.35);
assert.equal(loaded._runPreCombatBuffs.shieldGrant, 3);
assert.equal(loaded.plinkoFever.persistentFever, 4);
assert.equal(loaded._runFurnaceFloorPaid, true);
assert.equal(loaded.relicOverlayReturnState.paidRerolls, 2);
assert.equal(loaded._paidRuneOffer.currentRune.id, forge.currentRune.id);
assert.equal(loaded.currentModuleLayout[slot].pegStates[0].level, 2);
assert.equal(loaded.pendingRoundStartRewards.length, 2);
assert.deepEqual(loaded.pendingGrindMaterialPacks[0].marbleTypes, material.marbleTypes);
assert.equal(loaded.pendingWorkshopPacks.length, 2);
assert.deepEqual(loaded.pendingWorkshopPacks.map(pack => pack.marbleTypes), [['pyro'], ['cryo']]);
assert.deepEqual(loaded.ammoVault, game.ammoVault);
loaded.round++;
loaded.sys_updateRunShopScheduleForRound();
assert.equal(loaded.runShopRefreshes, 0);
assert.equal(loaded.runShopPaidExtraGrindsThisRound, 0);
assert.equal(loaded.runShopTargetedMarblesBoughtThisRound, 0);
assert.equal(loaded.runShopPotionsBoughtThisRound, 0);
assert.equal(loaded._runPreCombatBuffs.damageMultBonus, 0);
assert.equal(getEffectiveSelectionReq(loaded), 3);
assert.equal(loaded.runPaidPegInfusions, 2);
console.log('PASS sys_saveRunState → sys_loadRunState and next-round reset');
