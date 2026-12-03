import assert from 'node:assert/strict';
import { canCycleCombatAmmo, cycleCombatAmmo } from '../src/combat/ammo_magazine.js';
import { captureChamberBeforeCycle, beginChamberCycle, readChamberCycle } from '../src/pixel/emplacement_reload.js';

const a={type:'normal',damage:5,pyro:1};
const b={type:'normal',damage:5,pyro:1};
const c={type:'normal',damage:3,cryo:1};
function cycle(game) {
    if(!canCycleCombatAmmo(game))return false;
    const previous=captureChamberBeforeCycle(game);
    if(!cycleCombatAmmo(game))return false;
    beginChamberCycle(game,previous);
    return true;
}
function mounted() {
    const game={phase:'combat',round:1,ammoQueue:[a,b,c],_runLifecycleEpoch:4,_pauseLeaseSequence:0};
    assert.equal(cycle(game),true);
    return game;
}

for(const mutate of [
    g=>{g.ammoQueue=[];},g=>{g.ammoQueue=g.ammoQueue.slice();},g=>{g.ammoQueue.shift();},
    g=>{g.isDragging=true;},g=>{g.isChargingShot=true;},g=>{g.burstQueue=[{}];},
    g=>{g.projectiles=[{}];},g=>{g.isEnemyTurn=true;},g=>{g.gameOver=true;},
    g=>{g.phase='gathering';},g=>{g.round++;},g=>{g._runLifecycleEpoch++;},
    g=>{g.isPaused=true;},g=>{g._pauseLeaseSequence++;}
]){
    const game=mounted();mutate(game);
    assert.equal(readChamberCycle(game,performance.now()),null);
}
const g=mounted();
assert.equal(readChamberCycle(g,performance.now()).outgoing.raw,a);
assert.equal(readChamberCycle(g,performance.now()).incoming.raw,b);
assert.equal(cycle(g),true);
const second=readChamberCycle(g,performance.now());
assert.equal(second.outgoing.raw,b);
assert.equal(second.incoming.raw,c);
assert.equal(readChamberCycle(g,second.started+1000),null);
for(const queue of [[],[a]]){
    const locked={phase:'combat',ammoQueue:queue};assert.equal(cycle(locked),false);
    assert.equal(readChamberCycle(locked,performance.now()),null);
}
console.log('Manual reload state passed interruption, closed menus, same-recipe identity, expiry, and failed cycles.');
