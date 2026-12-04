import assert from 'node:assert/strict';

globalThis.window = { showToast() {} };
globalThis.document = { getElementById: () => null, body: { classList: { remove() {}, toggle() {} } } };
const storage = new Map();
const saveKey = 'echo_alchemist_run_state';
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
};
const { getAmmoFusionContext, previewAmmoFusion, confirmAmmoFusion } = await import('../src/ammo_fusion.js');
const { getWorkshopRegrindSlotReason } = await import('../src/workshop_regrind.js');
const { createWorkshopTrial } = await import('../src/workshop_trial.js');
const { workshop_system } = await import('../src/ui/workshop_hud.js');
const { combat_system } = await import('../src/combat_system.js');
const { game_phase } = await import('../src/game_phase.js');
const { game_system } = await import('../src/game_system.js');

const recipe = (id, damage, extras = {}) => ({ type: 'normal', damage, _marbleType: 'white', _marbleIndex: 0,
    _workshopOrigin: { id, type: 'white', runeSlots: [] }, ...extras });
const fresh = [recipe('A', 4, { pyro: 1 }), recipe('B', 9, { venom: 5, bounce: 4, multicast: 3 }), recipe('C', 7)];
const old = [recipe('X', 8), recipe('Y', 10, { cryo: 3 }), recipe('Z', 11)];
const ids = list => list.map(value => value._workshopOrigin.id);
const saved = () => JSON.parse(storage.get(saveKey));
function bench(recipes = fresh) {
    return {
        ...workshop_system, round: 1, phase: 'gathering', width: 360, height: 640, score: 0,
        workshopRun: { id: 'fusion-run', lastActualRound: 1, baseMagazine: [] },
        workshopState: { active: true, status: 'settled', packageId: 'bag-a', source: 'run_start', round: 1,
            marbleTypes: ['white', 'white', 'white'], recipes: structuredClone(recipes), chargedRecipes: [] },
        ammoQueue: structuredClone(recipes), _chargedAmmoQueue: null, marbleQueue: recipes.map(() => ({ type: 'white' })),
        marblesPool: [], selectedMarbles: [],
        enemies: [], pegs: [], projectiles: [], burstQueue: [], pendingShots: [], dropBalls: [], gatheringSessions: [],
        shotIdCounter: 0, shotDamageMap: new Map(), pendingWorkshopPacks: [], runFragments: 18,
        phase_switchPhase(value) { this.phase = value; }, workshop_hideHud() {}, workshop_renderHud() {},
        ui_updateUI() {}, ui_renderRecipeHUD() {}, ui_updateAmmoUI() {}, sys_resetMultiplier() {}, combat_skillCharge_init() {},
        phase_startCombatPhase: game_phase.phase_startCombatPhase, sys_resumeCombatCheckpoint: game_system.sys_resumeCombatCheckpoint,
        sys_saveRunState: game_system.sys_saveRunState, sys_getRunSavePoint: game_system.sys_getRunSavePoint,
        _sys_hasRunSaveBlockers: game_system._sys_hasRunSaveBlockers, sys_validateRunStatePayload: game_system.sys_validateRunStatePayload,
    };
}
function comparison(returned, chosen) {
    const game = bench();
    game.workshopState = null; game.phase = 'selection'; game.round = 4;
    game.workshopRun.baseMagazine = structuredClone(old);
    game.replaceAmmoContext = { active: true, workshopPackComparison: returned, selectedIndices: chosen,
        newRecipes: structuredClone(fresh), chargedRecipes: structuredClone(old) };
    game._chargedAmmoQueue = structuredClone(old);
    const carries = old.map(r => ({ ...r, damage: r.damage + 100, _workshopCarry: true }));
    if (returned) {
        game._workshopBattleReturn = { round: 4, ammo: carries, marbles: [], pool: [], selected: [] };
        game._workshopReturnBoard = {};
    } else game._carryOverAmmo = carries;
    return game;
}
function shoot(game) {
    combat_system.combat_fireNextShot.call(game, { x: 0, y: -5 });
    const shot = game.burstQueue[0].recipe;
    game.burstQueue = [];
    return shot;
}
function checkpoint(game, point) {
    const data = saved();
    assert.equal(data.resumePoint, point);
    assert.deepEqual(game.sys_validateRunStatePayload(data), { valid: true, reason: null });
    return data;
}

// The preview uses actual recipes and is reversible. A real isolated shot
// verifies that the transferred venom reaches the target and the damage ledger.
const opening = bench();
assert(opening.sys_saveRunState());
const before = storage.get(saveKey), undo = JSON.stringify(opening.workshopState);
const plan = previewAmmoFusion(opening, 0, 1);
assert.deepEqual(plan.transfer, { key: 'venom', amount: 2 });
assert.equal(plan.issued[0].damage, 4);
assert.equal(plan.issued[0].pyro, 1);
assert.equal(plan.issued[0].venom, 2);
assert.equal(plan.issued[0].multicast, undefined);
assert.equal(plan.issued[0].bounce, undefined);
const trial = createWorkshopTrial(opening, { recipes: plan.issued, oldRecipes: plan.before });
assert(trial.fire({ x: 94, y: 228 }));
for (let step = 0; trial.busy && step < 2500; step++) trial.step();
assert.equal(trial.busy, false);
assert.equal(trial.result.new.damage, 4);
assert.equal(trial.enemies[0].venomStacks, 2);
assert.equal(trial.enemies[0].hp, 144);
assert.equal(storage.get(saveKey), before);
assert.equal(JSON.stringify(opening.workshopState), undo);
assert.equal(previewAmmoFusion(opening, 0, 0), null);

// A failed write leaves the very same objects and saved bytes in place.
const write = localStorage.setItem, originalError = console.error;
try {
    localStorage.setItem = () => { throw new Error('simulated full storage'); };
    console.error = () => {};
    assert.equal(confirmAmmoFusion(opening, plan), 'save_failed');
} finally { localStorage.setItem = write; console.error = originalError; }
assert.equal(opening.workshopState, plan.owner);
assert.equal(JSON.stringify(opening.workshopState), undo);
assert.equal(storage.get(saveKey), before);
const repeated = previewAmmoFusion(opening, 0, 1);
assert.equal(confirmAmmoFusion(opening, plan), 'ok');
assert.equal(confirmAmmoFusion(opening, repeated), 'stale');
const seal = checkpoint(opening, 'gathering_idle');
assert.equal(seal.workshopState.ammoFusionSealed, true);
assert.equal(seal.ammoQueue.length, 2);
assert.equal(seal.runFragments, 18);
const resumed = bench();
resumed.ammoQueue = structuredClone(seal.ammoQueue);
resumed.workshop_restorePersistedState(seal.pendingWorkshopPacks, seal.workshopState);
assert.equal(getAmmoFusionContext(resumed).reason, '本次已合成');
resumed._workshopBattleReturn = { ammo: structuredClone(old) };
assert.equal(resumed.workshop_keepLegacyAmmoAfterPack(), false);
resumed._workshopBattleReturn = null;
assert(resumed.workshop_confirmEmplace());
checkpoint(resumed, 'combat_idle');
const product = resumed.workshopRun.baseMagazine[0];
assert.deepEqual(ids(resumed.ammoQueue), [product._workshopOrigin.id, 'C']);
assert(!['A', 'B'].includes(product._workshopOrigin.id));
assert.equal(getWorkshopRegrindSlotReason(product, null, resumed.workshopRun.baseMagazine), 'fused_recipe');
assert.equal(shoot(resumed).venom, 2);
assert.equal(shoot(resumed).damage, 7);
resumed.round++;
assert(resumed.phase_startCombatPhase());
assert.deepEqual(ids(resumed.ammoQueue), [product._workshopOrigin.id, 'C']);

// All six role orders for new/old materials, with upgraded old carry.
// Actual issued slots and future refill are both compared to the preview.
for (const returned of [true, false]) {
    for (const chosen of [[4, 0, 5], [3, 4, 5], [0, 1, 2]]) {
        for (const [main, donor] of [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]]) {
            const game = comparison(returned, chosen);
            const next = previewAmmoFusion(game, main, donor);
            const lifetime = ids(next.slots.map(slot => slot.recipe));
            assert.equal(confirmAmmoFusion(game, next), 'ok');
            const stage = checkpoint(game, 'selection');
            game.replaceAmmoContext = structuredClone(stage.replaceAmmoContext);
            assert.equal(game_system.sys_skipReplaceAmmo.call(game), false);
            assert.equal(getAmmoFusionContext(game).reason, '本次已合成');
            assert.deepEqual(getAmmoFusionContext(game).issued, next.issued);
            game_system.sys_confirmReplaceAmmo.call(game);
            checkpoint(game, 'combat_idle');
            assert.deepEqual(ids(game.workshopRun.baseMagazine), lifetime);
            assert.deepEqual(game.ammoQueue, next.issued);
            assert.deepEqual([shoot(game).damage, shoot(game).damage], next.issued.map(slot => slot.damage));
            game.round++;
            assert(game.phase_startCombatPhase());
            assert.deepEqual(ids(game.ammoQueue), lifetime);
            assert.deepEqual(game.ammoQueue.map(slot => slot.damage), next.slots.map(slot => slot.recipe.damage));
        }
    }
}

const tied = bench([recipe('shell', 6, { multicast: 2, explosive: true }), recipe('donor', 7, { pyro: 3, cryo: 3 })]);
const tiedPlan = previewAmmoFusion(tied, 0, 1);
assert.deepEqual(tiedPlan.transfer, { key: 'pyro', amount: 2 });
assert.equal(tiedPlan.issued.length, 1);
assert.equal(tiedPlan.issued[0].explosive, true);
assert.equal(tiedPlan.issued[0].multicast, 2);
assert.equal(previewAmmoFusion(tied, 1, 0).transfer.amount, 3);
assert.equal(confirmAmmoFusion(tied, tiedPlan), 'ok');
assert(tied.workshop_confirmEmplace());
assert.equal(tied.ammoQueue.length, 1);
assert.equal(shoot(tied).damage, 6);
assert.deepEqual(previewAmmoFusion(bench([fresh[0], recipe('huge', 200)]), 0, 1).transfer, { key: 'damage', amount: 3 });
assert.equal(getAmmoFusionContext(bench([fresh[0]])).reason, '需要两枚可合成的独立子弹');
assert.equal(getAmmoFusionContext(comparison(true, [0, 1])).reason, '请先选满待装弹匣');
for (const blocked of [
    [fresh[0], fresh[0]], [fresh[0], product], [fresh[0], { type: 'normal', damage: 2 }],
    [fresh[0], { ...old[0], _workshopCarry: true }], [{ ...old[0], isMatryoshka: true }, fresh[0], fresh[1]],
]) assert.equal(previewAmmoFusion(bench(blocked), 0, 1), null);
const changed = comparison(true, [0, 4, 5]), stale = previewAmmoFusion(changed, 0, 1);
changed.replaceAmmoContext.selectedIndices.reverse();
assert.equal(confirmAmmoFusion(changed, stale), 'stale');
const tutorial = bench(); tutorial._isTutorialRun = true;
assert.equal(getAmmoFusionContext(tutorial), null);
const loan = bench(); loan.workshopState.regrind = { slot: 1 };
assert.equal(getAmmoFusionContext(loan), null);
const blockedTrial = bench(), fromTrial = previewAmmoFusion(blockedTrial, 0, 1);
blockedTrial.workshop_trialActive = () => true;
assert.equal(confirmAmmoFusion(blockedTrial, fromTrial), 'stale');
assert.equal(blockedTrial.workshopState.recipes.length, 3);

// If the storage API reports an error after the main checkpoint write, a
// read-back of this run and exact loadout must not refund already-spent recipes.
const ambiguous = comparison(true, [0, 4, 5]);
const chargedPlan = previewAmmoFusion(ambiguous, 0, 1);
const remove = localStorage.removeItem;
try {
    localStorage.removeItem = () => { throw new Error('failed after durable write'); };
    console.error = () => {};
    assert.equal(confirmAmmoFusion(ambiguous, chargedPlan), 'ok');
} finally { localStorage.removeItem = remove; console.error = originalError; }
checkpoint(ambiguous, 'selection');
assert.equal(confirmAmmoFusion(ambiguous, chargedPlan), 'stale');
const savedSelection = storage.get(saveKey), sealedOwner = ambiguous.replaceAmmoContext;
try {
    localStorage.setItem = () => { throw new Error('failed final equip write'); };
    console.error = () => {};
    assert.equal(game_system.sys_confirmReplaceAmmo.call(ambiguous), false);
} finally { localStorage.setItem = write; console.error = originalError; }
assert.equal(ambiguous.replaceAmmoContext, sealedOwner);
assert.equal(storage.get(saveKey), savedSelection);
assert.equal(game_system.sys_confirmReplaceAmmo.call(ambiguous), true);
assert.deepEqual(ambiguous.ammoQueue, chargedPlan.issued);
console.log('Ammo fusion passed trial poison damage, full save rollback/retry, reload, 36 loadout combinations, firing, carry retirement, capped inheritance and material restrictions.');
