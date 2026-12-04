import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const load = file => import(new URL(file, root));
const noop = () => {};
const storage = new Map();
const runKey = 'echo_alchemist_run_state';
let rejectKey = null;
let beforePut = null;
const writes = [];
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem(key, value) {
        beforePut?.(key, value);
        writes.push({ key, accepted: key !== rejectKey });
        if (key === rejectKey) throw new Error('injected storage write failure');
        storage.set(key, String(value));
    },
    removeItem: key => storage.delete(key),
};
const node = { getContext: () => ({ createLinearGradient: () => ({ addColorStop: noop }) }) };
globalThis.document = { getElementById: () => null, createElement: () => node };
globalThis.window = globalThis;
globalThis.Image = class {};
globalThis.ImageData = class {};

const [
    { game_system }, { workshop_system }, { marble_shop_system }, data, flow,
    { calc_utils }, { MarbleDefinition }, { PINBOARD_SHOP_PRICE },
] = await Promise.all([
    'src/game_system.js', 'src/ui/workshop_hud.js', 'src/ui/marble_shop.js', 'src/marble_shop_data.js',
    'src/workshop_flow.js', 'src/calc_utils.js', 'src/entities.js', 'src/ui/marble_shop_pinboards.js',
].map(load));
const journalKey = flow.WORKSHOP_PURCHASE_JOURNAL_KEY;
const plain = { damage: 10, bounce: 0, pierce: 0, pyro: 0, cryo: 0, lightning: 0, scatter: 0,
    multicast: 0, wind: 0, isLaser: false, type: 'damage' };

function fixture(fragments = 72) {
    storage.clear();
    writes.length = 0;
    const game = {
        phase: 'combat', _runId: 'marble-shop-fixture', round: 4, width: 400, height: 700, score: 0,
        projectiles: [], enemies: [], pegs: [], ownedRelics: [], ammoQueue: [plain], runFragments: fragments,
        runeInventory: [], saveData: { resources: {}, upgrades: {}, runeInventory: [] },
        pinboardPacks: [], pinboardCleaners: 0, ui_updateMetaCurrency: noop,
        runShopInventory: [{ kind: 'rune', itemId: 'merchant-rune-1', price: 40 }],
        pendingRoundStartRewards: [{ id: 'existing-reward', type: 'marble_pack', packId: 'mixed', source: 'run_start' }],
        pendingWorkshopPacks: [flow.workshopNormalizePack({
            id: 'old-sealed', source: 'run_shop_purchase', round: 3, marbleTypes: ['white', 'pierce', 'scatter'],
        })],
    };
    for (const system of [game_system, workshop_system, marble_shop_system]) {
        for (const [name, fn] of Object.entries(system)) if (typeof fn === 'function') game[name] = fn.bind(game);
    }
    if (!game.ui_updateMetaCurrency) game.ui_updateMetaCurrency = noop;
    game._combatCheckpointReady = true;
    assert.equal(game.sys_saveRunState(), true);
    game._combatCheckpointReady = false;
    assert.equal(game.sys_getRunStateSummary({ discardInvalid: false }).valid, true);
    return game;
}

const disk = () => JSON.parse(localStorage.getItem(runKey));
const sequence = values => () => {
    assert.ok(values.length, 'random sequence was read more than expected');
    return values.shift();
};
const fixed = () => sequence([0.01, 0.61, 0.51, 0.991]);
let checks = 0;
function checked(note) { checks++; console.log('PASS', note); }

assert.equal(data.MARBLE_SHOP_RARITIES.reduce((sum, tier) => sum + tier.chance, 0), 100);
assert.deepEqual(data.rollMarbleShopDraw(fixed()).map(choice => [choice.rarity, choice.type]),
    [['common', 'white'], ['rare', 'cryo'], ['legendary', 'laser']]);
assert.deepEqual(data.rollMarbleShopDraw(sequence([0.60, 0, 0.88, 0.98])).map(choice => choice.type),
    ['pyro', 'explosive', 'laser']);
const recipes = Object.fromEntries(['white', 'pyro', 'cryo', 'explosive', 'laser'].map(type => {
    const marble = new MarbleDefinition(type);
    return [type, calc_utils.calc_compileCollectionToRecipe.call({ ownedRelics: [] }, marble, marble.collected, 0)];
}));
assert.deepEqual(['white', 'pyro', 'cryo', 'explosive', 'laser'].map(type =>
    [recipes[type].pyro, recipes[type].cryo, recipes[type].explosive, recipes[type].isLaser, recipes[type].laser]),
[[0, 0, false, false, 0], [1, 0, false, false, 0], [0, 1, false, false, 0],
[0, 0, true, false, 0], [0, 0, false, true, 1]]);
checked('fixed boundary rolls cover all four rarity classes and empty-board recipes have their real mechanical difference');

{
    const game = fixture();
    const base = localStorage.getItem(runKey);
    game.projectiles = [{ active: true }];
    assert.equal(game.sys_getRunSavePoint(), null);
    beforePut = key => {
        if (key === journalKey) {
            assert.equal(game.runFragments, 72);
            assert.deepEqual(game.pendingWorkshopPacks.map(pack => pack.id), ['old-sealed']);
        }
    };
    const purchase = game.ui_buyMarbleShopPack({ rng: fixed() });
    beforePut = null;
    assert.ok(purchase.ok, purchase.reason);
    assert.equal(game.runFragments, 54);
    assert.equal(game.pendingWorkshopPacks.length, 2);
    assert.equal(game.phase, 'combat');
    assert.equal(localStorage.getItem(runKey), base);
    assert.equal(game.projectiles.length, 1);
    const rawJournal = localStorage.getItem(journalKey);
    const journal = JSON.parse(rawJournal);
    assert.deepEqual(journal.operations[0].pack, purchase.pack);
    assert.deepEqual(purchase.pack.marbleTypes, ['white', 'cryo', 'laser']);
    assert.deepEqual(purchase.pack.marbleRarities, ['common', 'rare', 'legendary']);
    assert.deepEqual(flow.workshopBuildActiveState(purchase.pack).marbleRarities, purchase.pack.marbleRarities);
    assert.deepEqual(flow.workshopNormalizePersistedState(flow.workshopBuildActiveState(purchase.pack)).marbleRarities, purchase.pack.marbleRarities);
    checked('purchase writes a fixed pack before any live change and leaves the unsafe combat checkpoint untouched');

    rejectKey = runKey;
    const recoveredButNotWritten = game.sys_applyWorkshopPurchaseJournal(disk());
    rejectKey = null;
    assert.ok(recoveredButNotWritten.persistenceWarning);
    assert.deepEqual(recoveredButNotWritten.state.pendingWorkshopPacks[1], purchase.pack);
    assert.equal(disk().runFragments, 72);
    const recovered = game.sys_applyWorkshopPurchaseJournal(disk());
    assert.ok(recovered.applied, recovered.reason);
    assert.equal(recovered.state.runFragments, 54);
    assert.deepEqual(recovered.state.pendingWorkshopPacks.map(pack => pack.id), ['old-sealed', purchase.pack.id]);
    assert.deepEqual(recovered.state.runShopInventory, game.runShopInventory);
    assert.deepEqual(recovered.state.pendingRoundStartRewards, game.pendingRoundStartRewards);
    assert.equal(localStorage.getItem(journalKey), null);
    const anotherLoad = game.sys_applyWorkshopPurchaseJournal(disk());
    assert.equal(anotherLoad.applied, false);
    assert.equal(anotherLoad.state.runFragments, 54);
    localStorage.setItem(journalKey, rawJournal);
    const duplicateReplay = game.sys_applyWorkshopPurchaseJournal(disk());
    assert.equal(duplicateReplay.applied, false);
    assert.equal(duplicateReplay.state.pendingWorkshopPacks.length, 2);
    assert.equal(duplicateReplay.state.runFragments, 54);
    checked('denied checkpoint merge, two refreshes and injected duplicate replay preserve FIFO, exact payload and one debit');
}

{
    const game = fixture(17);
    assert.deepEqual(game.ui_buyMarbleShopPack({ rng: () => assert.fail('unaffordable draw') }), { ok: false, reason: 'funds' });
    game.runFragments = 18;
    game.projectiles = [{ active: true }];
    assert.deepEqual(game.ui_buyMarbleShopPack({ rng: fixed() }), { ok: false, reason: 'checkpoint_funds' });
    assert.equal(game.runFragments, 18);
    assert.equal(localStorage.getItem(journalKey), null);
    game.projectiles = [];
    game._combatCheckpointReady = true;
    assert.equal(game.sys_saveRunState(), true);
    game._combatCheckpointReady = false;
    game.projectiles = [{ active: true }];
    rejectKey = journalKey;
    assert.deepEqual(game.ui_buyMarbleShopPack({ rng: fixed() }), { ok: false, reason: 'storage_failed' });
    rejectKey = null;
    assert.equal(game.runFragments, 18);
    assert.equal(game.pendingWorkshopPacks.length, 1);
    assert.equal(localStorage.getItem(journalKey), null);
    const accepted = game.ui_buyMarbleShopPack({ rng: fixed() });
    assert.ok(accepted.ok, accepted.reason);
    assert.equal(game.runFragments, 0);
    assert.equal(game.pendingWorkshopPacks.length, 2);
    assert.equal(JSON.parse(localStorage.getItem(journalKey)).operations.length, 1);
    checked('17 fragments, unsaved new fragments and rejected journal do not debit or grant; one retry does');
}

{
    const game = fixture();
    game.projectiles = [{ active: true }];
    game._runId = 'another-run';
    assert.deepEqual(game.ui_buyMarbleShopPack({ rng: fixed() }), { ok: false, reason: 'checkpoint_mismatch' });
    assert.equal(game.runFragments, 72);
    assert.equal(localStorage.getItem(journalKey), null);
    checked('cannot attach a purchase to another run in the same round');
}

{
    assert.deepEqual(PINBOARD_SHOP_PRICE, { pack: 24, cleaner: 12 });
    const game = fixture();
    game._combatCheckpointReady = true;
    rejectKey = runKey;
    assert.deepEqual(game.ui_buyPinboardShopItem('pack', { rng: () => 0.99 }), { ok: false, reason: 'storage_failed' });
    assert.deepEqual(game.ui_buyPinboardShopItem('cleaner'), { ok: false, reason: 'storage_failed' });
    rejectKey = null;
    assert.equal(game.runFragments, 72);
    assert.equal(game.pinboardPacks.length, 0);
    assert.equal(game.pinboardCleaners, 0);
    const pack = game.ui_buyPinboardShopItem('pack', { rng: () => 0.99 });
    assert.ok(pack.ok);
    assert.equal(pack.pack.rarity, 'legendary');
    assert.equal(game.ui_buyPinboardShopItem('cleaner').ok, true);
    assert.equal(game.runFragments, 36);
    assert.deepEqual(disk().pinboardPacks, [pack.pack]);
    assert.equal(disk().pinboardCleaners, 1);
    assert.equal(disk().runFragments, 36);
    checked('24-fragment ticket and 12-fragment cleaner both roll back on denied saves and persist together with successful debits');
}

console.log(`PASS ${checks}/${checks} marble shop transaction and mechanism groups`);
