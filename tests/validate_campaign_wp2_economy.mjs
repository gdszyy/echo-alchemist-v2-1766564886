import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CELL_TYPE } from '../src/world_sim/cell.js';

const memory = new Map();
const accesses = [];
let failWrites = false;
globalThis.localStorage = {
    getItem(key) { accesses.push(['get', key]); return memory.get(key) ?? null; },
    setItem(key, value) {
        accesses.push(['set', key]);
        if (failWrites) throw new Error('simulated storage failure');
        memory.set(key, String(value));
    },
    removeItem(key) { accesses.push(['remove', key]); memory.delete(key); },
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
const toast = { dataset: {}, classList: { add() {}, remove() {} } };
globalThis.document = { getElementById: id => id === 'toast' ? toast : null };
globalThis.Image = class {};
globalThis.ImageData = class {};

const [economy, talents, { CONFIG, META_SHOP_CONFIG }, { game_system }, { game_over_mixin },
    { rune_launcher_system }, { ui_system }, { audio }, { createCampaignWorldSession },
    { getMetaProgressionDisclosure }, { Game }, { EventBus }, { calc_utils }, { Projectile }] = await Promise.all([
    import('../src/campaign/campaign_meta_economy.js'),
    import('../src/campaign/campaign_meta_talents.js'),
    import('../src/config.js'), import('../src/game_system.js'), import('../src/ui/game_over.js'),
    import('../src/ui/rune_launcher.js'), import('../src/ui_system.js'), import('../src/audio.js'),
    import('../src/world_sim/campaign/campaign_world_session.js'),
    import('../src/ui/progressive_disclosure.js'), import('../src/core.js'), import('../src/event_bus.js'),
    import('../src/calc_utils.js'), import('../src/entities/projectile.js'),
]);

const { CAMPAIGN_META_STORAGE_KEY, grantVolatileAlphaExtract, injectVolatileExtractToImprints,
    buildCampaignCrossEraSettlement, isCampaign100fMode,
    previewVolatileExtractInjection, syncCampaignExtractCheckpoint } = economy;
const configBefore = structuredClone(CONFIG);
const shopBefore = structuredClone(META_SHOP_CONFIG);
const originalTone = audio.playTone;
audio.playTone = () => {};
const bind = (game, system) => {
    for (const [name, method] of Object.entries(system)) {
        if (typeof method === 'function') game[name] = method.bind(game);
    }
    return game;
};
const campaign = (extra = {}) => ({ campaignMode: 'campaign_100f', runVolatileAlphaExtract: 0, ...extra });
const carrierWorld = createCampaignWorldSession({ seed: 'wp2-m0b-carriers' });
const intactRelay = carrierWorld.facilities.find(facility => facility.facilityId === 'fac_relay_tower'
    && facility.status === 'intact_base' && !economy.OUTER_FIRST_CARVE_RELAY_IDS.includes(facility.uid));
const damagedRelay = carrierWorld.facilities.find(facility => facility.facilityId === 'fac_relay_tower'
    && facility.uid !== intactRelay.uid && !economy.OUTER_FIRST_CARVE_RELAY_IDS.includes(facility.uid));
damagedRelay.status = 'damaged';
const activeRow = carrierWorld.engine.grid.findIndex(row =>
    row.some(cell => cell.exists && cell.crystalState === CELL_TYPE.ALPHA && !cell.dormantTicks));
const wildCoord = { gy: activeRow, gx: carrierWorld.engine.grid[activeRow].findIndex(cell =>
    cell.exists && cell.crystalState === CELL_TYPE.ALPHA && !cell.dormantTicks) };

// AC-3 exercises the production merge, run settlement, and game-over entry points.
const game = bind(bind(bind(campaign({
    phase: 'gathering', _runId: 'wp2-ac3', round: 5,
    runFragments: 19, runVolatileAlphaExtract: 23,
    saveData: { resources: { rune_fragments: 9, alchemy_essence: 3 }, temporaryUpgrades: {} },
    runeInventory: Array.from({ length: 3 }, () => ({ id: 'rune_cryo_1', level: 1 })),
    runeGrid: [], _selectedRuneIndices: new Set([0, 1, 2]), ownedRelics: [], bossDefeatedLog: [],
}), game_system), game_over_mixin), rune_launcher_system);
let legacyCredit = 0;
game.meta_addCurrency = amount => { legacyCredit += amount; };
game.ui_updateRuneGrid = () => {};
game.sys_saveRunState = () => true;
game._ui_showRuneActionResult = text => { game.lastRuneResult = text; };
game.ui_doRuneMerge();
assert.deepEqual(game.runeInventory, [{ id: 'rune_cryo_1', level: 2 }]);
assert.equal(legacyCredit, 0);
assert.ok(!game.lastRuneResult.includes('局外符文碎片'));
const receipt = game.sys_settleRunElementRunes({ round: 5, outcome: 'defeat', fragmentCredit: 19 });
assert.equal(receipt.receipt.fragmentsCredited, 0);
assert.equal(receipt.receipt.essenceCredited, 0);
assert.deepEqual(receipt.receipt.credited, []);
assert.equal(game.sys_checkGrantFirstRefineTicket(3), false);
assert.equal(isCampaign100fMode({ campaignMode: 'standard_20f', saveData: { campaignMode: 'campaign_100f' } }), false);
assert.equal(isCampaign100fMode({ saveData: { campaignMode: 'campaign_100f' } }), true);

// AC-4 covers all channels, caps, durable purchases and storage failure rollback.
const capGame = campaign();
assert.equal(grantVolatileAlphaExtract(capGame, 60), 40);
assert.equal(capGame.runVolatileAlphaExtract, 40);
for (const [channel, expected, relay] of [
    ['wild_node', 14, null], ['damaged_relay', 17, damagedRelay], ['intact_relay', 20, intactRelay],
]) {
    memory.clear();
    carrierWorld.playerCoord = { ...(relay?.coord ?? wildCoord) };
    const fixture = campaign({ runVolatileAlphaExtract: 20, campaignWorldSession: carrierWorld });
    const result = injectVolatileExtractToImprints(fixture, 20, channel, { relayId: relay?.uid });
    assert.equal(result.imprints, expected, channel);
    assert.equal(fixture.runVolatileAlphaExtract, 0);
    assert.equal(JSON.parse(memory.get(CAMPAIGN_META_STORAGE_KEY)).metaPhaseImprints, expected);
}
for (const relayId of economy.OUTER_FIRST_CARVE_RELAY_IDS) {
    memory.clear();
    carrierWorld.playerCoord = { ...carrierWorld.facilities.find(facility => facility.uid === relayId).coord };
    const fixture = bind(campaign({ runVolatileAlphaExtract: 20, campaignWorldSession: carrierWorld }), ui_system);
    fixture.ui_renderShop = () => {};
    const result = injectVolatileExtractToImprints(fixture, 20, 'intact_relay', { relayId });
    assert.equal(result.ok, true);
    assert.equal(result.lowBandwidthCap, 12);
    assert.equal(result.imprints, 12);
    assert.equal(fixture.runVolatileAlphaExtract, 8);
    assert.equal(getMetaProgressionDisclosure(fixture).metaGateState, 'carrier_touched');
    assert.equal(economy.buyCampaignTalent(fixture, 'defense_line').reason, 'meta_gate_locked');
    assert.equal(fixture.meta_buyUpgrade('defense_line'), false);
    assert.equal(fixture.campaignMeta.metaPhaseImprints, 12, 'a closed cognitive gate cannot deduct imprints');
    assert.deepEqual(fixture.campaignMeta.ownedLevels, {});
    fixture.cognitiveGateUnlocked = true;
    assert.equal(getMetaProgressionDisclosure(fixture).metaGateState, 'unlocked');
    assert.equal(economy.buyCampaignTalent(fixture, 'defense_line').ok, true);
    assert.equal(fixture.campaignMeta.metaPhaseImprints, 0);
}
for (const [cognitive, carrier] of [[false, false], [false, true], [true, false], [true, true]]) {
    memory.clear();
    const fixture = bind(campaign({
        metaGateState: { cognitiveGateUnlocked: cognitive, carrierGateUnlocked: carrier },
        campaignMeta: { metaPhaseImprints: 30, ownedLevels: {} },
    }), ui_system);
    fixture.ui_renderShop = () => {};
    const success = fixture.meta_buyUpgrade('defense_line');
    assert.equal(success, cognitive && carrier, `gate state ${cognitive}/${carrier}`);
    assert.equal(fixture.campaignMeta.metaPhaseImprints, success ? 18 : 30);
}
memory.clear();
carrierWorld.playerCoord = { ...intactRelay.coord };
const purchaseGame = bind(campaign({
    cognitiveGateUnlocked: true, campaignWorldSession: carrierWorld,
    saveData: { resources: { rune_fragments: 10000 }, temporaryUpgrades: { init_wind_peg: 1 } },
}), ui_system);
purchaseGame.ui_renderShop = () => {};
assert.equal(purchaseGame.meta_buyUpgrade('init_wind_peg'), false, 'legacy fragments cannot fund a blueprint');
assert.equal(purchaseGame.meta_buyUpgrade('temporaryUpgrades'), false);
assert.deepEqual(purchaseGame.saveData.temporaryUpgrades, { init_wind_peg: 1 });

// Switching from standard to campaign resets shared shop effects before compiling a real projectile.
const standardGame = { campaignMode: 'standard_20f', saveData: { upgrades: { base_damage_up: 5 } } };
ui_system.meta_applyUpgrades.call(standardGame);
assert.equal(CONFIG.gameplay.baseDamage, 7);
assert.equal(calc_utils.calc_compileCollectionToRecipe.call({}, { type: 'white' }, [], 0).damage, 7);
const isolatedGame = campaign({
    saveData: {}, campaignMeta: { metaPhaseImprints: 0, ownedLevels: {} },
    campaignWorldSession: { engine: { width: 0, height: 0, grid: [] }, alphaNetworkRef: { refAlphaCells: 1 } },
});
const modifiers = ui_system.meta_applyUpgrades.call(isolatedGame);
const recipe = calc_utils.calc_compileCollectionToRecipe.call({}, { type: 'white' }, [], 0);
const projectile = new Projectile(0, 0, { x: 0, y: -1 }, recipe);
assert.equal(CONFIG.gameplay.baseDamage, 2);
assert.equal(projectile.launchDamage, 2, 'the campaign projectile must use the factory base damage');
assert.equal(modifiers.talents.base_damage_up.effectiveValue, 0);
ui_system.meta_applyUpgrades.call(standardGame);
assert.equal(CONFIG.gameplay.baseDamage, 7, 'standard upgrades can still be reapplied');
ui_system.meta_applyUpgrades.call({ saveData: { upgrades: {} } });

// Emit the real event through the listener registered by Game._setupEventListeners.
function bossEventGame(mode = 'campaign_100f') {
    const fixture = {
        campaignMode: mode, eventBus: new EventBus(), round: 5, saveData: {}, runVolatileAlphaExtract: 0,
        ui_initEventListeners() {}, hud_initEventListeners() {}, tutorial_checkAndStart() {},
        spawn_scheduleNextBoss() {},
    };
    Game.prototype._setupEventListeners.call(fixture);
    return fixture;
}
const bossGame = bossEventGame();
const ignisEncounter = { marchBossEncounterId: 'boss_ignis@45,23', ringId: 'ring_outer', isBigBoss: false };
const glaciesEncounter = { marchBossEncounterId: 'boss_glacies@22,13', isBigBoss: false };
bossGame.eventBus.emit('boss:defeated', { bossId: 'ignis', boss: ignisEncounter });
assert.equal(bossGame.runVolatileAlphaExtract, 15);
bossGame.eventBus.emit('boss:defeated', {
    bossId: 'tesla', boss: { marchBossEncounterId: 'boss_tesla@20,34', ringId: 'ring_alpha', isBigBoss: true },
});
assert.equal(bossGame.runVolatileAlphaExtract, 40, 'boss rewards respect the cap');
const betaGame = bossEventGame();
betaGame.eventBus.emit('boss:defeated', { bossId: 'glacies', boss: { ...glaciesEncounter, ringId: 'ring_beta' } });
assert.equal(betaGame.runVolatileAlphaExtract, 30);
const alphaGame = bossEventGame();
alphaGame.campaignMarchEngine = { currentRingId: 'ring_alpha' };
alphaGame.eventBus.emit('boss:defeated', { bossId: 'glacies', boss: glaciesEncounter });
assert.equal(alphaGame.runVolatileAlphaExtract, 15);
const coreGame = bossEventGame();
coreGame.campaignMarchEngine = { currentRingId: 'ring_core' };
coreGame.eventBus.emit('boss:defeated', { bossId: 'glacies', boss: glaciesEncounter });
assert.equal(coreGame.runVolatileAlphaExtract, 30);
const laterRoundGame = bossEventGame();
laterRoundGame.round = 61;
laterRoundGame.eventBus.emit('boss:defeated', { bossId: 'glacies', boss: glaciesEncounter });
assert.equal(laterRoundGame.runVolatileAlphaExtract, 30);
const standardBossGame = bossEventGame('standard_20f');
standardBossGame.eventBus.emit('boss:defeated', { bossId: 'ignis', boss: ignisEncounter });
assert.equal(standardBossGame.runVolatileAlphaExtract, 0);
purchaseGame.runVolatileAlphaExtract = 30;
failWrites = true;
assert.equal(injectVolatileExtractToImprints(purchaseGame, 30, 'intact_relay', { relayId: intactRelay.uid }).ok, false);
assert.equal(purchaseGame.runVolatileAlphaExtract, 30);
failWrites = false;
assert.equal(injectVolatileExtractToImprints(purchaseGame, 30, 'intact_relay', { relayId: intactRelay.uid }).imprints, 30);
assert.equal(purchaseGame.meta_buyUpgrade('init_wind_peg'), true);
assert.equal(purchaseGame.campaignMeta.ownedLevels.init_wind_peg, 1);
assert.equal(purchaseGame.campaignMeta.metaPhaseImprints, 5);
assert.deepEqual(purchaseGame.saveData.temporaryUpgrades, { init_wind_peg: 1 });

// Attempt a real debit, fail the only durable write, then interrupt after that write on retry.
{
    memory.clear();
    const relayId = economy.OUTER_FIRST_CARVE_RELAY_IDS[0];
    const relay = carrierWorld.facilities.find(facility => facility.uid === relayId);
    const accountBefore = { metaPhaseImprints: 0, ownedLevels: {} };
    memory.set(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(accountBefore));
    const fixture = campaign({ _runId: 'wp2-m0b', campaignWorldSession: carrierWorld, cognitiveGateUnlocked: true });
    assert.equal(grantVolatileAlphaExtract(fixture, 10), 10);
    const record = (subject, id = relayId, channel = 'intact_relay', expectedReceiptId = null) =>
        injectVolatileExtractToImprints(subject, subject.runVolatileAlphaExtract, channel, {
            relayId: id, expectedReceiptId,
        });
    carrierWorld.playerCoord = { ...intactRelay.coord };
    assert.equal(record(fixture).reason, 'carrier_unavailable', 'a remote relay is not a carrier');
    carrierWorld.playerCoord = { ...relay.coord };
    assert.equal(record(fixture, relayId, 'damaged_relay').reason, 'carrier_unavailable', 'the channel must match the real relay');
    const wildCell = carrierWorld.engine.grid[wildCoord.gy][wildCoord.gx];
    const dormantTicks = wildCell.dormantTicks;
    carrierWorld.playerCoord = { ...wildCoord };
    wildCell.dormantTicks = 1;
    assert.equal(record(fixture, null, 'wild_node').reason, 'carrier_unavailable', 'a dormant cell cannot imprint');
    wildCell.dormantTicks = dormantTicks;
    carrierWorld.playerCoord = { ...relay.coord };
    assert.deepEqual(JSON.parse(memory.get(CAMPAIGN_META_STORAGE_KEY)), accountBefore);
    const staleBuyer = campaign({ ...fixture, _campaignExtractCursor: structuredClone(fixture._campaignExtractCursor),
        campaignMeta: structuredClone(accountBefore) });
    const originalWrite = localStorage.setItem;
    let attempted;
    let interruptAfterWrite = false;
    localStorage.setItem = (key, raw) => {
        assert.equal(key, CAMPAIGN_META_STORAGE_KEY, 'the run slot must not be a second write');
        attempted = JSON.parse(raw);
        if (interruptAfterWrite) originalWrite(key, raw);
        throw new Error(interruptAfterWrite ? 'interrupted after account commit' : 'write rejected after debit was prepared');
    };
    let firstReceipt;
    try {
        assert.equal(record(fixture).reason, 'storage_failed');
        assert.equal(attempted.metaPhaseImprints, 10);
        assert.equal(attempted.firstCarveReceipt.consumed, 10);
        assert.equal(attempted.firstCarveReceipt.remaining, 0);
        assert.equal(fixture.runVolatileAlphaExtract, 10);
        assert.deepEqual(JSON.parse(memory.get(CAMPAIGN_META_STORAGE_KEY)), accountBefore);
        interruptAfterWrite = true;
        firstReceipt = record(fixture);
        assert.equal(firstReceipt.ok, true);
        assert.equal(firstReceipt.imprints, 10);
        assert.equal(firstReceipt.firstCarve, true);
        assert.equal(firstReceipt.lowBandwidthCap, 12);
        assert.equal(firstReceipt.receiptId, attempted.firstCarveReceipt.receiptId);
        assert.equal(fixture.runVolatileAlphaExtract, 0);
    } finally {
        localStorage.setItem = originalWrite;
    }
    assert.equal(economy.buyCampaignTalent(staleBuyer, 'base_damage_up').ok, true);
    assert.equal(staleBuyer.campaignMeta.metaPhaseImprints, 0, 'the purchase spends exactly the receipt credit');
    assert.equal(staleBuyer.campaignMeta.firstCarveReceipt.receiptId, firstReceipt.receiptId);
    assert.deepEqual(record(staleBuyer), {
        ok: false, reason: 'already_recorded', receiptId: firstReceipt.receiptId, consumed: 0, imprints: 0,
    });
    assert.equal(staleBuyer.runVolatileAlphaExtract, 0);
    assert.equal(staleBuyer.campaignMeta.metaPhaseImprints, 0);
    assert.equal(grantVolatileAlphaExtract(staleBuyer, 20), 20);
    const secondReceipt = record(staleBuyer, relayId, 'intact_relay', firstReceipt.receiptId);
    assert.equal(secondReceipt.imprints, 20, 'new, unspent extract does not re-enter the once-only first-carve cap');
    assert.equal(secondReceipt.lowBandwidth, false);
    assert.equal(staleBuyer.campaignMeta.firstCarveReceipt.receiptId, firstReceipt.receiptId);
    console.log('PASS M0.B economy: invalid carriers rejected, rejected write left 10 intact, post-write interruption recovered one receipt, spend-to-zero replay added 0');
}

{
    memory.clear();
    const fixture = campaign({ _runId: 'wp2-m0b-interrupted', campaignWorldSession: carrierWorld });
    const relay = carrierWorld.facilities.find(facility => facility.uid === economy.OUTER_FIRST_CARVE_RELAY_IDS[0]);
    Object.defineProperty(fixture, 'runVolatileAlphaExtract', {
        configurable: true,
        get: () => 10,
        set: () => { throw new Error('interrupted before refreshing the in-memory pocket'); },
    });
    const record = () => injectVolatileExtractToImprints(fixture, 10, 'intact_relay', { relayId: relay.uid });
    assert.equal(record().ok, false);
    const committed = memory.get(CAMPAIGN_META_STORAGE_KEY);
    assert.equal(JSON.parse(committed).metaPhaseImprints, 10);
    Object.defineProperty(fixture, 'runVolatileAlphaExtract', { value: 10, writable: true });
    assert.equal(record().imprints, 0);
    assert.equal(fixture.runVolatileAlphaExtract, 0);
    assert.equal(memory.get(CAMPAIGN_META_STORAGE_KEY), committed);
    console.log('PASS M0.B interrupted live update: committed balance 10, same-instance retry credited 0');
}

// R2: reward amounts are offered amounts, not the amounts that actually entered a capped pocket.
{
    const withoutPickupIds = campaign({ _campaignExtractCursor: { spent: 0, unappliedDebit: 40 } });
    assert.deepEqual([30, 30].map(amount => grantVolatileAlphaExtract(withoutPickupIds, amount)), [0, 0]);
    assert.equal(withoutPickupIds.runVolatileAlphaExtract, 0);
    assert.equal(grantVolatileAlphaExtract(withoutPickupIds, 7), 7, 'the next fresh pickup must not be swallowed');
}
for (const [label, initial, batches, remaining] of [
    ['single-cap', 0, [[[30, 30], [30, 10], 40]], 0],
    ['two-caps', 0, [[[30, 30], [30, 10], 40], [[30, 30], [30, 10], 40]], 0],
    ['saved-15', 15, [[[30], [25], 40]], 0],
    ['partial-carve', 0, [[[15], [15], 10]], 5],
    ['fully-discarded-pickup', 0, [[[40, 30], [40, 0], 40]], 0],
    ['partial-carve-after-cap', 0, [[[20, 30], [20, 20], 10]], 30],
]) {
    memory.clear();
    carrierWorld.playerCoord = { ...intactRelay.coord };
    const makeFixture = () => campaign({ _runId: `wp2-r2-${label}`, campaignWorldSession: carrierWorld });
    const original = makeFixture();
    grantVolatileAlphaExtract(original, initial);
    const checkpoint = syncCampaignExtractCheckpoint(original);
    let banked = 0;
    for (const [rewards, admitted, consumed] of batches) {
        assert.deepEqual(rewards.map(amount => grantVolatileAlphaExtract(original, amount)), admitted, label);
        assert.equal(injectVolatileExtractToImprints(original, consumed, 'intact_relay', { relayId: intactRelay.uid }).imprints, consumed, label);
        banked += consumed;
    }
    assert.equal(original.runVolatileAlphaExtract, remaining, label);
    const committed = memory.get(CAMPAIGN_META_STORAGE_KEY);
    const replayed = makeFixture();
    syncCampaignExtractCheckpoint(replayed, JSON.parse(JSON.stringify(checkpoint)));
    for (const [rewards] of batches) {
        for (const amount of rewards) grantVolatileAlphaExtract(replayed, amount);
    }
    const quote = () => previewVolatileExtractInjection(replayed, intactRelay.uid).limit;
    assert.equal(replayed.runVolatileAlphaExtract, remaining, `${label}: replay pocket`);
    assert.equal(quote(), remaining, `${label}: replay quote`);
    assert.equal(grantVolatileAlphaExtract(replayed, 7), 7, `${label}: fresh pickup`);
    assert.equal(quote(), remaining + 7, `${label}: fresh quote`);
    assert.equal(memory.get(CAMPAIGN_META_STORAGE_KEY), committed, `${label}: restoring must not edit the bank`);
    assert.equal(replayed.campaignMeta.metaPhaseImprints, banked);
    console.log(`PASS R2 economy ${label}: bank ${banked}, replay pocket/quote ${remaining}/${remaining}, fresh pocket/quote ${remaining + 7}/${remaining + 7}`);
}

{
    carrierWorld.playerCoord = { ...intactRelay.coord };
    const make = id => campaign({ _runId: id, round: 1, campaignWorldSession: carrierWorld });
    const save = (game, version = 2) => {
        const slot = { ...structuredClone(syncCampaignExtractCheckpoint(game)), version };
        if (version === 1) delete slot.extractCursor;
        return slot;
    };
    const restore = (id, slot) => {
        const game = make(id);
        syncCampaignExtractCheckpoint(game, slot);
        return game;
    };
    const carve40 = game => {
        assert.equal(injectVolatileExtractToImprints(game, 40, 'intact_relay', { relayId: intactRelay.uid }).imprints, 40);
        return JSON.parse(memory.get(CAMPAIGN_META_STORAGE_KEY));
    };
    const balances = game => [game.runVolatileAlphaExtract, previewVolatileExtractInjection(game, intactRelay.uid).limit];
    const grantAll = (game, rewards) => rewards.map(amount => grantVolatileAlphaExtract(game, amount));

    memory.clear();
    const routeId = 'wp2-r3-route';
    const route = make(routeId);
    assert.deepEqual(grantAll(route, [30, 30]), [30, 10]);
    const full = save(route);
    assert.equal(grantVolatileAlphaExtract(route, 30), 0);
    assert.equal(carve40(route).extractCarvings[routeId].voidedOverflows.length, 1);
    const diverted = restore(routeId, full);
    assert.equal(diverted._campaignExtractCursor.unappliedDebit, 0);
    assert.equal(grantVolatileAlphaExtract(diverted, 15), 15);
    assert.equal(grantVolatileAlphaExtract(diverted, 30), 0, 'the voided pickup does not change new credit already in the pocket');
    assert.deepEqual(balances(restore(routeId, save(diverted))), [15, 15]);
    const sameRoute = restore(routeId, full);
    assert.equal(grantVolatileAlphaExtract(sameRoute, 30), 0);
    assert.deepEqual(balances(sameRoute), [0, 0]);
    const mismatchedSource = restore(routeId, full);
    assert.equal(grantVolatileAlphaExtract(mismatchedSource, 30, { sourceId: 'new-route-source' }), 0);
    assert.deepEqual(balances(mismatchedSource), [0, 0]);
    console.log('PASS R3 economy v2 reroute: new 15 survives save, same-state void 30 stays 0');

    const namedRouteId = 'wp2-r7-named-route';
    const namedRoute = make(namedRouteId);
    assert.equal(grantVolatileAlphaExtract(namedRoute, 30, { sourceId: 'boss_extract:boss_ignis@45,23' }), 30);
    assert.equal(grantVolatileAlphaExtract(namedRoute, 30, { sourceId: 'boss_extract:boss_glacies@22,13' }), 10);
    const namedSlot = save(namedRoute);
    carve40(namedRoute);
    const sameAmountNewSource = restore(namedRouteId, namedSlot);
    assert.deepEqual(balances(sameAmountNewSource), [0, 0]);
    assert.equal(grantVolatileAlphaExtract(sameAmountNewSource, 30, { sourceId: 'boss_extract:boss_arche@30,30' }), 30);
    assert.deepEqual(balances(sameAmountNewSource), [30, 30]);
    console.log('PASS R7 economy source isolation: anonymous ledger rejects a named pickup at 0/0, named ledger admits a different source at 30/30');

    memory.clear();
    const legacyId = 'wp2-r3-v1-new';
    const old = make(legacyId);
    const emptyV1 = save(old, 1);
    assert.deepEqual(grantAll(old, [30, 30]), [30, 10]);
    const fromFullV1 = restore(legacyId, save(old, 1));
    const newReceipt = carve40(fromFullV1).extractCarvings[legacyId];
    assert.equal(newReceipt.provenanceIncomplete, true);
    assert.equal(Object.hasOwn(newReceipt, 'replayBatches'), false);
    assert.equal(grantVolatileAlphaExtract(fromFullV1, 7), 7, 'the current v1-imported run is still playable');
    const staleV1 = restore(legacyId, emptyV1);
    assert.deepEqual(grantAll(staleV1, [30, 30]), [0, 0]);
    assert.deepEqual(balances(staleV1), [0, 0]);
    const lockedReload = restore(legacyId, save(staleV1));
    assert.equal(grantVolatileAlphaExtract(lockedReload, 7), 0, 'saving a locked pocket as v2 cannot unlock it');
    assert.deepEqual(balances(lockedReload), [0, 0]);
    assert.equal(lockedReload.campaignMeta.metaPhaseImprints, 40);
    console.log('PASS R3 economy v1 with new receipt: current run can play, old slot and its v2 resave stay locked at 0/0');

    memory.clear();
    const historicalId = 'wp2-r3-r1';
    const historical = make(historicalId);
    const historicalV1 = save(historical, 1);
    const historicalV2 = save(historical);
    assert.deepEqual(grantAll(historical, [15, 15, 15, 15]), [15, 15, 10, 0]);
    const r1Account = carve40(historical);
    r1Account.extractCarvings[historicalId] = r1Account.firstCarveReceipt;
    memory.set(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(r1Account));
    for (const slot of [historicalV1, historicalV2]) {
        const replay = restore(historicalId, slot);
        assert.deepEqual(grantAll(replay, [15, 15, 15, 15]), [0, 0, 0, 0]);
        assert.deepEqual(balances(replay), [0, 0]);
        assert.equal(replay.campaignMeta.metaPhaseImprints, 40);
    }
    console.log('PASS R3 economy R1 receipt: stale v1 and v2 slots cannot admit or quote any replayed reward');

    memory.clear();
    const repeatedId = 'wp2-r3-repeated';
    const repeated = make(repeatedId);
    const emptyV2 = save(repeated);
    assert.deepEqual(grantAll(repeated, [15, 15, 15, 15]), [15, 15, 10, 0]);
    const fullReceipt = carve40(repeated).extractCarvings[repeatedId];
    assert.deepEqual(Object.values(fullReceipt.pickupReceipts).map(({ admitted, spent }) => [admitted, spent]),
        [[15, 15], [15, 15], [10, 10]]);
    assert.equal(fullReceipt.voidedOverflows.length, 1);
    const exactReplay = restore(repeatedId, emptyV2);
    assert.deepEqual(grantAll(exactReplay, [15, 15, 15, 15]), [0, 0, 0, 0]);
    assert.deepEqual(balances(exactReplay), [0, 0]);
    assert.equal(grantVolatileAlphaExtract(exactReplay, 7), 7);
    assert.deepEqual(balances(exactReplay), [7, 7]);
    console.log('PASS R3 economy four identical v2 rewards: recorded contributions 15/15/10, the fourth stays void, next 7 is admitted');
}

// AC-5 checks every definition and all specified thresholds, including the 145% clamp.
assert.equal(talents.CAMPAIGN_TALENTS.length, 25);
assert.deepEqual(Object.fromEntries(['A1', 'A2', 'B', 'core'].map(category => [category,
    talents.CAMPAIGN_TALENTS.filter(item => item.category === category).length])), { A1: 5, A2: 4, B: 15, core: 1 });
const owned = Object.fromEntries(talents.CAMPAIGN_TALENTS.map(item => [item.id, item.maxLevel]));
for (const [ratio, a2, b] of [[0, 0, 0], [0.15, 0.5, 0.15], [0.2, 1, 0.2], [1.6, 1, 1.45]]) {
    const effects = talents.evaluateCampaignTalentEffects(owned, { alphaRatio: ratio, alphaNetworkFactor: ratio });
    assert.deepEqual(effects.multipliers, { A1: 1, A2: a2, B: b, core: 1 });
    assert.equal(effects.talents.relic_choice.effectiveValue, 2);
    assert.equal(effects.talents.base_damage_up.effectiveValue, Number((4 * b).toFixed(6)));
    assert.equal(effects.talents.plinko_slag_salvage.fragmentRefund, 0);
}
assert.equal(talents.evaluateCampaignTalentEffects(owned, { alphaRatio: 0.1 }).talents.combo_mastery.effectiveValue, -1);

// AC-6 uses an actual WP-1 world and the real death UI path.
memory.clear();
game.campaignWorldSession = createCampaignWorldSession({ seed: 'wp2-ac6' });
bind(game, ui_system);
game._runTemporaryGrant = { batch: 0, levels: { init_wind_peg: 1 } };
const configBeforeCampaignApply = structuredClone(CONFIG);
game.meta_applyUpgrades();
assert.equal(game._runTemporaryGrant, null, 'campaign checkpoints cannot consume a standard-run grant');
assert.deepEqual(CONFIG, configBeforeCampaignApply, 'campaign talent application must not change CONFIG');
failWrites = true;
const rejectedSettlement = buildCampaignCrossEraSettlement(game, { yearsDelta: 70 });
assert.equal(rejectedSettlement.ok, false);
assert.equal(game.campaignWorldSession.eraIndex, 1, 'failed save must not advance the live world');
assert.equal(game.runFragments, 19);
assert.equal(game.runVolatileAlphaExtract, 23);
assert.equal(memory.has(CAMPAIGN_META_STORAGE_KEY), false);
failWrites = false;
game.sys_clearRunState = () => { game.runStateCleared = true; };
game.phase_switchPhase = phase => { game.phase = phase; };
game.sys_scheduleLifecycleTimeout = callback => callback();
game.gameover_show = snapshot => { game.visibleSnapshot = snapshot; };
game._gameover_triggerPhase(5);
const settlement = game.visibleSnapshot.crossEraSettlement;
assert.equal(settlement.ok, true, settlement.error?.stack);
for (const name of ['step1', 'step2', 'step3', 'step4', 'step5']) assert.ok(settlement[name], name);
assert.ok(settlement.yearsDelta >= 70 && settlement.yearsDelta <= 150);
assert.equal(settlement.eraIndex, 2);
assert.equal(game.runFragments, 0);
assert.equal(game.runVolatileAlphaExtract, 0);
assert.equal(game.runStateCleared, true);
assert.equal(legacyCredit, 0);
assert.equal(game.visibleSnapshot.settledRuneFragments, 0);
assert.equal(game.visibleSnapshot.elementRuneSettlement.fragmentsCredited, 0);
assert.equal(game.visibleSnapshot.elementRuneSettlement.essenceCredited, 0);
assert.deepEqual(settlement.step1.lost, { runFragments: 19, runVolatileAlphaExtract: 23 });
assert.deepEqual(game.campaignWorldSession.playerCoord, settlement.step5.spawnCoord);
const stored = JSON.parse(memory.get(CAMPAIGN_META_STORAGE_KEY));
assert.equal(stored.worldSave.eraIndex, 2);
assert.equal(buildCampaignCrossEraSettlement(game).eraIndex, 2, 'retry does not advance a second era');
assert.equal(game.campaignWorldSession.eraIndex, 2);
const reload = campaign({ _runId: 'wp2-ac3', runFragments: 7, runVolatileAlphaExtract: 8 });
assert.equal(buildCampaignCrossEraSettlement(reload).eraIndex, 2, 'reload reuses the committed receipt');
assert.equal(reload.runFragments, 0);
assert.equal(reload.runVolatileAlphaExtract, 0);
assert.equal(accesses.some(([, key]) => key === 'echo_alchemist_save'), false, 'WP-2 never reads or writes the old account');
assert.ok(!fs.readFileSync(new URL('../src/campaign/campaign_meta_economy.js', import.meta.url), 'utf8').includes('echo_alchemist_save'));

const standardEnd = bind(bind(bind({
    campaignMode: 'standard_20f', _runId: 'wp2-standard-end', round: 5, runFragments: 19,
    saveData: { resources: { rune_fragments: 9, alchemy_essence: 3 } },
    phase_switchPhase() {},
}, game_system), game_over_mixin), ui_system);
standardEnd.sys_scheduleLifecycleTimeout = callback => callback();
standardEnd.gameover_show = snapshot => { standardEnd.visibleSnapshot = snapshot; };
standardEnd.sys_clearRunState = () => {};
standardEnd.sys_saveData = next => {
    globalThis.localStorage.setItem('echo_alchemist_save', JSON.stringify(next));
    return true;
};
const campaignAccountBeforeStandardEnd = memory.get(CAMPAIGN_META_STORAGE_KEY);
standardEnd._gameover_triggerPhase(5);
assert.equal(standardEnd.visibleSnapshot.settledRuneFragments, 19);
assert.equal(standardEnd.visibleSnapshot.elementRuneSettlement.fragmentsCredited, 19);
assert.equal(JSON.parse(memory.get('echo_alchemist_save')).resources.rune_fragments, 28);
assert.equal(standardEnd.runFragments, 0);
assert.equal(memory.get(CAMPAIGN_META_STORAGE_KEY), campaignAccountBeforeStandardEnd);
console.log('PASS M0.B settlement: standard balance 9 → 28 (+19); campaign legacy fragment and essence credits 0');
assert.deepEqual(CONFIG, configBefore);
assert.deepEqual(META_SHOP_CONFIG, shopBefore);
audio.playTone = originalTone;
console.log('PASS AC-3: merge, L1/L2 and true-death balances');
console.log('PASS AC-4: 40 cap, fidelity, outer relays, purchase isolation and storage failure');
console.log('PASS AC-5: 25 talents and all signal thresholds');
console.log('PASS AC-6: real WP-1 death evolution, five steps, persistence and replay');
console.log('ALL WP-2 ACCEPTANCE CHECKS PASSED (4/4).');
