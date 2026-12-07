import assert from 'node:assert/strict';

globalThis.window = {};
globalThis.document = { getElementById: () => null };
const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
const { game_phase } = await import('../src/game_phase.js');
const { game_system } = await import('../src/game_system.js');
const { combat_system } = await import('../src/combat_system.js');
const { cycleCombatAmmo, hasUnexpectedEmptyOpening, recoverEmptyMagazine } = await import('../src/combat/ammo_magazine.js');
const { restoreAmmoHistory } = await import('../src/combat/ammo_diagnostics.js');
const { workshop_regrind_system } = await import('../src/ui/workshop_regrind_runtime.js');
const { eventBus, EVENT_TYPES } = await import('../src/event_bus.js');
const recipe = (id, damage) => ({ type:'normal', damage, _marbleType:'white',
    _workshopOrigin:{ id, type:'white', runeSlots:[] } });
const old = [recipe('a',1), recipe('b',2),recipe('c',3)];
const fresh = [recipe('d',4),recipe('e',5),recipe('f',6)];
const damage = list => list.map(r => r.damage);
const carry = old.map(r => ({...r, damage:r.damage+100, _workshopCarry:true}));

function start() {
    return {
        ...workshop_regrind_system,
        phase:'gathering',round:4,workshopRun:{id:'test',lastActualRound:4,baseMagazine:structuredClone(old)},
        ammoQueue:structuredClone(old),_lastFiredAmmoSnapshot:structuredClone(old),
        burstQueue:[],enemies:[],projectiles:[],pendingShots:[], shotIdCounter:0,shotDamageMap:new Map(),
        marbleQueue:[],marblesPool:[],selectedMarbles:[],pendingWorkshopPacks:[],
        phase_switchPhase(value){this.phase=value;}, ui_updateUI(){},ui_renderRecipeHUD(){},sys_resetMultiplier(){},
        ui_updateAmmoUI(){},combat_skillCharge_init(){}, sys_saveRunState(){return true;},
        sys_resumeCombatCheckpoint:game_system.sys_resumeCombatCheckpoint,
        phase_startCombatPhase:game_phase.phase_startCombatPhase,
    };
}
function prepareReturn(g, issued=old) {
    g._workshopBattleReturn={round:g.round, ammo:structuredClone(issued), marbles:[],pool:[],selected:[]};
    g._workshopReturnBoard={};
}
function shoot(g) {
    combat_system.combat_fireNextShot.call(g,{x:0,y:-5});
    const fired=g.burstQueue[0].recipe;
    g.burstQueue=[];
    return fired;
}
function advance(g) {
    g.round++;
    assert.deepEqual(g.ammoQueue,[]);
    assert.equal(g.phase_startCombatPhase(),true);
}

for (const useNew of [false,true]) {
    const g=start(); prepareReturn(g);
    const reserve={id:'sealed',marbleTypes:['cryo','bounce','pyro']};
    g.pendingWorkshopPacks=[reserve];g.runFragments=11;g.runeInventory=[{id:'owned-rune'}];
    g.workshopState={active:true,status:'settled',regrind:{slot:1},recipes:[recipe('b',22)]};
    assert.equal(g.workshop_finishRegrind(useNew),true);
    const selected=useNew ? [1,22,3] : [1,2,3];
    assert.deepEqual(damage(g.workshopRun.baseMagazine),selected);
    assert.deepEqual(damage(g.ammoQueue),selected);
    // Pointer order: consume a, then rotate the unspent [b,c] tail and fire c.
    assert.equal(shoot(g).damage,1);
    assert.equal(cycleCombatAmmo(g),true);
    assert.equal(shoot(g).damage,3);
    const persisted=JSON.parse(JSON.stringify({round:g.round,ammo:g.ammoQueue,issued:g._lastFiredAmmoSnapshot,
        base:g.workshopRun,shotRound:g._roundFirstShotId,trace:g._ammoHistory}));
    const restored=start();
    restored.round=persisted.round; restored.ammoQueue=persisted.ammo; restored._lastFiredAmmoSnapshot=persisted.issued;
    restored._roundFirstShotId=persisted.shotRound;
    restoreAmmoHistory(restored,persisted.trace);
    restored.workshop_restoreRun(persisted.base,null,101,{resumePoint:'combat_idle'});
    restored.sys_resumeCombatCheckpoint();
    assert.deepEqual(damage(restored.ammoQueue),[selected[1]]);
    assert.equal(shoot(restored).damage,selected[1]);
    assert.equal(restored.phase_startCombatPhase(),false); // stale same-round return must not rearm anything
    assert.deepEqual(restored.ammoQueue,[]);
    for (const round of [5,6,7]) {
        advance(restored);
        assert.equal(restored.round,round);
        assert.deepEqual([shoot(restored).damage,shoot(restored).damage,shoot(restored).damage],[1,3,selected[1]]);
        assert.equal(hasUnexpectedEmptyOpening(restored),false);
    }
    assert.deepEqual(g.pendingWorkshopPacks,[reserve]);assert.equal(g.runFragments,11);
    assert.deepEqual(g.runeInventory,[{id:'owned-rune'}]);
}

const canceled=start();prepareReturn(canceled,carry);
canceled.workshopState={active:true,status:'ready',regrind:{slot:1}};
assert.equal(canceled.workshop_cancelRegrind(),true);
assert.deepEqual(canceled.ammoQueue,carry);assert.deepEqual(canceled.workshopRun.baseMagazine,old);

for (const returned of [true,false]) {
    for (const [chosen,issued,permanent] of [
        [[0,1,2],[4,5,6],[4,5,6]],       // Three earned old shots cannot mask three new confirmed slots.
        [[3,1,5],[101,5,103],[1,5,3]],   // Only retained old slots inherit their issued single-use upgrade.
        [[3,4,5],[101,102,103],[1,2,3]],
    ]) {
        const g=start();g.phase='selection';g.ammoQueue=structuredClone(fresh);
        if(returned) prepareReturn(g,carry); else g._carryOverAmmo=structuredClone(carry);
        g.replaceAmmoContext={active:true,workshopPackComparison:true,newRecipes:fresh,chargedRecipes:old,selectedIndices:chosen};
        game_system.sys_confirmReplaceAmmo.call(g);
        assert.deepEqual(damage(g.ammoQueue),issued);assert.deepEqual(damage(g.workshopRun.baseMagazine),permanent);
        assert.deepEqual([shoot(g).damage,shoot(g).damage,shoot(g).damage],issued);
        advance(g);assert.deepEqual(damage(g.ammoQueue),permanent);
    }
}
const skipped=start();skipped.phase='selection';skipped.ammoQueue=fresh;skipped._carryOverAmmo=carry;
skipped.replaceAmmoContext={active:true,newRecipes:fresh,chargedRecipes:old};
game_system.sys_skipReplaceAmmo.call(skipped);
assert.deepEqual(damage(skipped.ammoQueue), [101, 102, 103]); assert.deepEqual(damage(skipped.workshopRun.baseMagazine), [1, 2, 3]);
assert.ok(Array.isArray(skipped.ammoVault) && skipped.ammoVault.length === fresh.length, 'skipped new recipes are stashed safely into ammoVault');

const coating={ id:'4:b',round:4,base:old[1],result:recipe('b',22) };
for (const condition of ['valid','new-round','new-run','new-equipment']) {
    const g=start();g._runLifecycleEpoch=1;
    let settle, completions=0;
    g.ui_showChaosBulletSlotMachine=(_attrs,_picks,_labels,_same,finish)=>{settle=finish;};
    game_system.sys_runInWallClearLottery.call(g, [old[0]], 0, ()=>completions++);
    if(condition==='new-round') g.round++;
    if(condition==='new-run') g._runLifecycleEpoch++;
    if(condition==='new-equipment') g.workshopRun.baseMagazine=structuredClone(fresh);
    settle();settle();
    assert.equal(completions,condition==='valid'||condition==='new-equipment' ? 1 : 0);
    assert.deepEqual(damage(g._carryOverAmmo||[]),condition==='valid'?[3]:[]);
}
const marked={...coating.result,_workshopTemporary:coating.id};
for (const round of [4,5,6]) {
    const g=start();
    const stillActive=round<=5;
    g.round=round;g.ammoQueue=[marked,old[2]];g._lastFiredAmmoSnapshot=[old[0],marked,old[2]];
    g._carryOverAmmo=[{...marked,damage:31}];g._chargedAmmoQueue=structuredClone(old);
    g.pendingWorkshopPacks=[{id:'unopened'}];g.runeInventory=['owned'];
    g.workshopState={active:true,chargedRecipes:structuredClone(old),recipes:[recipe('b',99)]};
    g.replaceAmmoContext={active:true,chargedRecipes:structuredClone(old),newRecipes:[recipe('d',42)]};
    prepareReturn(g,[marked,old[2]]);
    g.workshop_restoreRun({id:'coated',lastActualRound:4,baseMagazine:old,overlay:coating},g._workshopBattleReturn,
        102,{resumePoint:'combat_idle'});
    const effective=stillActive?22:2;
    assert.deepEqual(damage(g.ammoQueue),[effective,3]);assert.deepEqual(damage(g.workshopRun.baseMagazine),[1,effective,3]);
    assert.deepEqual(damage(g._workshopBattleReturn.ammo),[effective,3]);
    assert.deepEqual(damage(g.workshopState.chargedRecipes),[1,effective,3]);
    assert.deepEqual(damage(g.replaceAmmoContext.chargedRecipes),[1,effective,3]);
    assert.equal(g.workshopState.recipes[0].damage,99);assert.equal(g.replaceAmmoContext.newRecipes[0].damage,42);
    assert.deepEqual(damage(g._carryOverAmmo),[31]);assert.equal(g.workshopRun.overlay,null);
    assert.equal(g.ammoQueue[0]._workshopTemporary,undefined);
    assert.deepEqual(g.pendingWorkshopPacks,[{id:'unopened'}]);assert.deepEqual(g.runeInventory,['owned']);
}

const reports=[];const diagnosticErrors=[];
const stop=eventBus.on(EVENT_TYPES.UI_AMMO_DIAGNOSTIC, data=>reports.push(JSON.parse(data.diagnostic)));
const originalError=console.error;
console.error=(...message)=>diagnosticErrors.push(message);
try {
    const g=start();g.ammoQueue=[];g._lastFiredAmmoSnapshot=structuredClone(old);
    g.workshopRun.baseMagazine=structuredClone(fresh);
    g.sys_resumeCombatCheckpoint();
    assert.deepEqual(g.ammoQueue,fresh); // Retired snapshot cannot win recovery over a later explicit choice.
    g.ammoQueue=[];g._roundFirstShotId=0;
    g.sys_resumeCombatCheckpoint();assert.deepEqual(g.ammoQueue,[]);assert.equal(hasUnexpectedEmptyOpening(g),false);
    for (const option of ['selection','pack','unrecoverable','trial','training']) {
        const x=start();x.ammoQueue=[];x.marbleQueue=[];x._lastFiredAmmoSnapshot=[];x.workshopRun.baseMagazine=[];
        x._chargedAmmoQueue=structuredClone(old); // Retired comparison cards do not qualify as a round issue.
        x.phase='combat';x._roundFirstShotId=null;
        if(option==='selection') x.sys_initSelectionPhase=()=>{x.phase='selection';x.marblesPool=[{type:'white'}]};
        if(option==='pack'){x.pendingWorkshopPacks=[{id:'sealed'}];x.workshop_startNextPack=()=>{x.phase='gathering';return true;};}
        if(option==='trial') x.workshop_trialActive=()=>true;
        if(option==='training') x.trainingGround={active:true};
        assert.equal(recoverEmptyMagazine(x,'fixture-opening'),false);
        assert.deepEqual(x.ammoQueue,[]);
        if(option==='unrecoverable') recoverEmptyMagazine(x,'fixture-opening');
    }
} finally { stop();console.error=originalError; }
assert.equal(reports.length,1);assert.equal(diagnosticErrors.length,1);
assert.equal(reports[0].reason,'no-usable-recipe-or-playable-selection');assert.ok(reports[0].history.some(h=>h.op==='blocked'));
// A bad live slot can appear after entry validation. Never spend a ghost
// shot, throw on a null payload, or re-issue a chamber that was already spent.
{
    const mixed = start();
    mixed.phase = 'combat';
    mixed.ammoQueue = [null, recipe('usable', 7), {}];
    assert.equal(shoot(mixed).damage, 7);
    assert.deepEqual(mixed.ammoQueue, []);
    assert.ok(mixed._ammoHistory.some(entry => entry.op === 'discard-invalid'));

    const faults = [];
    const unsubscribe = eventBus.on(EVENT_TYPES.UI_AMMO_DIAGNOSTIC, ({ diagnostic }) => faults.push(JSON.parse(diagnostic)));
    const original = console.error;
    console.error = () => {};
    try {
        for (const tutorial of [false, true]) {
            const broken = start();
            Object.assign(broken, { phase: 'combat', _isTutorialRun: tutorial, _roundFirstShotId: 0, _combatAmmoRound: 4,
                ammoQueue: [null], shotIdCounter: 1 });
            combat_system.combat_fireNextShot.call(broken, { x: 0, y: -5 });
            combat_system.combat_fireNextShot.call(broken, { x: 0, y: -5 });
            assert.deepEqual(broken.ammoQueue, []);
            assert.equal(broken.shotIdCounter, 1);
            assert.equal(broken.burstQueue.length, 0);
            assert.equal(faults.at(-1).reason, 'invalid-chamber-at-fire');
        }
        assert.equal(faults.length, 2);
    } finally {
        unsubscribe();
        console.error = original;
    }
}
const repeated=start();repeated.phase='combat';repeated._combatAmmoRound=4;
for(let i=0;i<60;i++) repeated.phase_startCombatPhase();
assert.equal(repeated._ammoHistory.length,32);
console.log('Passed real firing, chamber order, partial reload, R4–R7 regrind, paid/legacy comparisons, full carry, coating migration, bounded diagnostics and normal exhaustion.');
