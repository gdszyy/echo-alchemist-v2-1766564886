import assert from 'node:assert/strict';
import { canAimCombatShot, canCycleCombatAmmo, cycleCombatAmmo } from '../src/combat/ammo_magazine.js';
import { combatSideInset, restoreRunViewport } from '../src/utils/run_viewport.js';

const rounds = [{ damage: 13, bounce: 2 }, { damage: 13, bounce: 0 }, { damage: 5, isMatryoshka: true }];
const makeTurn = () => ({ phase: 'combat', ammoQueue: rounds.slice(), _lastFiredAmmoSnapshot: structuredClone(rounds) });

const turn = makeTurn();
for (let i = 0; i < 3; i++) assert.equal(cycleCombatAmmo(turn), true);
assert.deepEqual(turn.ammoQueue, rounds);
assert.deepEqual(turn._lastFiredAmmoSnapshot, rounds);
turn.ammoQueue.shift();
assert.equal(cycleCombatAmmo(turn), true);
assert.deepEqual(turn.ammoQueue, [rounds[2], rounds[1]]);
assert.deepEqual(turn._lastFiredAmmoSnapshot, [rounds[0], rounds[2], rounds[1]]);
assert.notEqual(turn._lastFiredAmmoSnapshot[1], turn.ammoQueue[0]);
assert.equal(canCycleCombatAmmo({phase:'combat', ammoQueue:[rounds[0]]}), false);
assert.equal(canAimCombatShot({phase:'combat', ammoQueue:[rounds[0]]}), true);
assert.equal(cycleCombatAmmo({phase:'combat', ammoQueue:rounds.slice()}), true);
for (const blocker of [{phase:'gathering'}, {gameOver:true}, {isEnemyTurn:true}, {isPaused:true},
    {isDragging:true}, {pendingFireVelocity:{}}, {isChargingShot:true}, {projectiles:[{}]},
    {burstQueue:[{}]}, {pendingShots:[{}]}, {_continuousLaserFiring:true}, {_roundStartBannerActive:true}]) {
    const game = Object.assign(makeTurn(), blocker);
    assert.equal(canAimCombatShot(game), false, JSON.stringify(blocker));
    assert.equal(cycleCombatAmmo(game), false);
    assert.deepEqual(game.ammoQueue,rounds);
}

const cfg = {enemyCols:6,combatSideInsetRatio:.08,combatSideInsetMin:24,combatSideInsetMax:44};
const current = {width:390,height:693,gridTop:65.33333333333333,defeatLine:573};
const saved = {width:480,height:853,gridTop:71.66666666666666,defeatLine:733};
const oldCell = (480 - 2 * combatSideInset(480,cfg)) / 6;
const cells = [0, 2, 5].map(i=>({x:38+(i+.5)*oldCell,width:oldCell,height:oldCell,type:'normal'}));
assert.deepEqual(restoreRunViewport({worldViewport:saved,enemies:[]},current,cfg),saved);
assert.equal(restoreRunViewport({enemies:cells}, current,cfg).width,480);
assert.deepEqual(restoreRunViewport({enemies:[cells[0]]},current,cfg),current);
assert.deepEqual(restoreRunViewport({enemies:[cells[0],{...cells[0],x:130}]},current,cfg),current);
assert.equal(restoreRunViewport({enemies:[{x:454,width:120,type:'boss'}]},current,cfg).width,480);

// Exercise the old deflection-ward rules with exactly the two real recipes.
// OffscreenCanvas implements only cosmetic base texture drawing.
globalThis.OffscreenCanvas = class {
    getContext() {
        return {beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){},fillRect(){},
            createLinearGradient(){ return {addColorStop(){}}; }};
    }
};
const { Enemy } = await import('../src/entities/enemy.js');
function hitWard(cycle) {
    const game = makeTurn();
    if (cycle) cycleCombatAmmo(game);
    const target = new Enemy(100, 120, 60, 60, 50, 50, 'normal',['deflectionWard']);
    target.wardBarrier = 20;
    const config = game.ammoQueue[0];
    const result = target.takeDamage(config.damage,{config,pos:{x:100,y:150},bouncesLeft:config.bounce});
    return {hp:target.hp,ward:target.wardBarrier,absorbed:result.blockedDamage};
}
assert.deepEqual(hitWard(false), {hp:50,ward:7,absorbed:13});
assert.deepEqual(hitWard(true), {hp:37,ward:20,absorbed:0});
console.log('Magazine order, 12 turn locks, checkpoint geometry and real deflection-ward outcomes passed.');
