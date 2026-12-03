import assert from 'node:assert/strict';

globalThis.window ??= {};
globalThis.document ??= { getElementById: () => null };
const values = new Map();
const runStateKey = 'echo_alchemist_run_state';
let failRunSave = false;
globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
        if (key === runStateKey && failRunSave) throw Error('Injected checkpoint write failure');
        values.set(key, value);
    },
    removeItem: key => values.delete(key),
};
const { workshop_regrind_system } = await import('../src/ui/workshop_regrind_runtime.js');
const { workshop_system } = await import('../src/ui/workshop_hud.js');
const { game_system } = await import('../src/game_system.js');
const { game_phase } = await import('../src/game_phase.js');
const { eventBus, EVENT_TYPES } = await import('../src/event_bus.js');

const old = [{ _marbleIndex: 0, damage: 1 }, { _marbleIndex: 1, damage: 2 }, { damage: 3 }];
const checkpoint = {
    round: 1, resumePoint: 'combat_idle', savedAt: 42,
    ammoQueue: old, _lastFiredAmmoSnapshot: structuredClone(old),
    marbleQueue: [{ type: 'white' }, { type: 'bounce' }, { type: 'cryo' }],
};
const restored = { round: 1 };
workshop_regrind_system.workshop_restoreRun.call(restored, { id: 'old-header' }, null, 42, checkpoint);
assert.deepEqual(restored.workshopRun.baseMagazine.map(recipe => recipe._workshopOrigin?.type),
    ['white', 'bounce', undefined]);
assert.deepEqual(restored.ammoQueue[2], old[2]);
assert.notEqual(restored.ammoQueue, restored.workshopRun.baseMagazine);
console.log('For an old R1 checkpoint with a pre-existing transaction header, only separately proven slots migrate');

const settled = {
    _workshopActionInFlight: false, _workshopBattleReturn: null,
    workshopState: { active: true, status: 'settled', packageId: 'legacy-settled',
        recipes: [{_marbleIndex:0,damage:1},{_marbleIndex:1,damage:2},{_marbleIndex:0,damage:3}],
        chargedRecipes: [], marbleTypes: ['white','bounce','cryo'] },
    marbleQueue: checkpoint.marbleQueue,
    workshop_resolvePotionBeforeCombat: workshop_system.workshop_resolvePotionBeforeCombat,
    workshop_finishPackOverlay() {},
    workshop_hideHud() {},
    phase_startCombatPhase() {},
};
assert.equal(workshop_system.workshop_confirmEmplace.call(settled), true);
assert.deepEqual(settled.ammoQueue.map(recipe => recipe._workshopOrigin?.type), ['white','bounce',undefined]);
console.log('A wrong old settled index in slot 3 does not invalidate independently proven slots 1–2');

const aim = {
    _dismissEnemyDrawerInput: true,
    _activeInputIdentity: 'mouse',
    isDragging: false,
    input_isMatchingActiveInteraction: () => true,
    input_cancelActiveInteraction(event, info) {
        assert.equal(info.reason, 'dismiss_enemy_drawer');
        return game_system.input_finishActiveInteraction.call(this, null, event, { commit: false });
    },
};
assert.equal(game_system.input_handleInputMove.call(aim, null, null), undefined);
assert.equal(game_system.input_handleInputEnd.call(aim, null, null), false);
assert.equal(aim._dismissEnemyDrawerInput, false);
assert.equal(aim._activeInputIdentity, null);
assert.equal(aim.pendingFireVelocity, null);
console.log('A marked drawer-closing gesture skips hover work and consumes matching end without charging');

let signals = 0;
const reserved = { workshopRun: { id:'reservation', reservedForRound:5, shotRound:4 },
    workshop_publishAvailability() { signals++; },
    sys_saveRunState() { throw Error('Changing a reservation must not overwrite the safe battle checkpoint'); } };
assert.equal(workshop_regrind_system.workshop_cancelRegrindReservation.call(reserved),true);
assert.equal(workshop_regrind_system.workshop_cancelRegrindReservation.call(reserved),true);
assert.equal(signals,1);
assert.equal(reserved.workshopRun.reservedForRound,null);
assert.equal(reserved.workshopRun.shotRound,4);
assert.equal(JSON.parse(values.get('echo_alchemist_workshop_run_checkpoint')).reservedForRound,null);
console.log('Canceling a reservation is idempotent and leaves the actual shot guard intact');
const oldBase = [{ damage: 1 }, { damage: 2 }, { damage: 3 }];
const issuedAmmo = [{ damage: 11, _workshopCarry: true }, { damage: 2 }, { damage: 3 }];
const newBase = [{ damage: 4 }, { damage: 5 }, { damage: 6 }];
const oldRun = { id: 'paid-failure', baseMagazine: oldBase, overlay: { id: 'expires-on-confirm' } };
const comparison = { active: true, newRecipes: newBase, chargedRecipes: oldBase, selectedIndices: [0,1,2] };
const battle = { round:4, ammo:issuedAmmo, marbles:[], pool:[], selected:[] };
const ready = {
    ...workshop_regrind_system,
    workshop_resolvePotionBeforeCombat: workshop_system.workshop_resolvePotionBeforeCombat,
    phase: 'selection', round: 4, workshopRun: oldRun, replaceAmmoContext: comparison,
    _workshopBattleReturn: battle, _workshopReturnBoard: {}, _chargedAmmoQueue: oldBase,
    ammoQueue: newBase, _lastFiredAmmoSnapshot: issuedAmmo,
    marbleQueue: [], selectedMarbles: [], marblesPool: [],
    workshop_hideHud() {},
    sys_resumeCombatCheckpoint: game_system.sys_resumeCombatCheckpoint,
    phase_switchPhase: game_phase.phase_switchPhase,
    sys_saveRunState: game_system.sys_saveRunState,
    sys_getRunSavePoint: game_system.sys_getRunSavePoint,
    _sys_hasRunSaveBlockers: game_system._sys_hasRunSaveBlockers,
    ui_updateUI() {},
    ui_onPhaseChange() {},
    workshop_publishAvailability() {},
};
const transitions = [];
const unsubscribe = eventBus.on(EVENT_TYPES.PHASE_CHANGED, event => {
    transitions.push({ event, persistedPhase: JSON.parse(values.get(runStateKey) ?? 'null')?.phase });
});
failRunSave = true;
assert.equal(game_system.sys_confirmReplaceAmmo.call(ready), false);
assert.equal(ready.phase, 'selection');
assert.deepEqual(transitions, []);
assert.equal(values.has(runStateKey), false);
assert.equal(ready.workshopRun, oldRun);
assert.equal(ready.replaceAmmoContext, comparison);
assert.equal(ready._workshopBattleReturn, battle);
assert.equal(ready._chargedAmmoQueue, oldBase);
assert.equal(ready._lastFiredAmmoSnapshot, issuedAmmo);
assert.deepEqual(ready.ammoQueue, newBase);
failRunSave = false;
assert.equal(game_system.sys_confirmReplaceAmmo.call(ready), true);
assert.deepEqual(ready.workshopRun.baseMagazine, newBase);
assert.equal(ready.workshopRun.overlay, null);
assert.equal(ready.replaceAmmoContext, null);
assert.deepEqual(ready.ammoQueue, [issuedAmmo[0], ...newBase.slice(0,2)]);
assert.equal(game_system.sys_confirmReplaceAmmo.call(ready), undefined);
assert.equal(ready.phase,'combat');
assert.deepEqual(transitions, [{ event: { from: 'selection', to: 'combat' }, persistedPhase: 'combat' }]);
const storedReturn = JSON.parse(values.get(runStateKey));
assert.equal(storedReturn.resumePoint, 'combat_idle');
assert.deepEqual(storedReturn.ammoQueue, ready.ammoQueue);
unsubscribe();
console.log('Paid confirmation emits zero transitions on a real storage failure and exactly one after retry commits');

const legacyBench = { active:true,status:'settled',recipes:newBase };
const legacy = { ...ready, phase:'gathering', workshopState:legacyBench, _workshopBattleReturn:battle,
    _workshopReturnBoard:{}, workshopRun:{ id:'legacy',baseMagazine:[],overlay:null }, sys_saveRunState:() => false };
assert.equal(legacy.workshop_keepLegacyAmmoAfterPack(),false);
assert.equal(legacy.workshopState,legacyBench);
assert.equal(legacy.phase,'gathering');
assert.equal(legacy._workshopBattleReturn,battle);
legacy.sys_saveRunState=() => true;
assert.equal(legacy.workshop_keepLegacyAmmoAfterPack(),true);
assert.deepEqual(legacy.ammoQueue,issuedAmmo);
assert.deepEqual(legacy.workshopRun.baseMagazine,[]);
console.log('Keeping legacy ammo after paid settlement preserves retry and never promotes old ammunition to a durable base');

const legacyInstall = { ...ready, phase:'gathering', workshopState:legacyBench,
    _workshopBattleReturn:battle, _workshopReturnBoard:{},
    workshopRun:{ id:'legacy-install',baseMagazine:[],overlay:null },
    sys_saveRunState:() => false };
legacyBench.chargedRecipes = [];
assert.equal(workshop_system.workshop_confirmEmplace.call(legacyInstall),false);
assert.equal(legacyInstall.workshopState,legacyBench);
assert.equal(legacyInstall._workshopBattleReturn,battle);
legacyInstall.sys_saveRunState=() => true;
assert.equal(workshop_system.workshop_confirmEmplace.call(legacyInstall),true);
assert.deepEqual(legacyInstall.workshopRun.baseMagazine,newBase);
assert.deepEqual(legacyInstall.ammoQueue,[issuedAmmo[0], ...newBase.slice(0,2)]);
console.log('Legacy paid settlement equips directly with the same rollback and success rules');
