import assert from 'node:assert/strict';
import { circleEnemyContact, traceEnemyContact } from '../src/combat/collision_shapes.js';

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, received ${actual}`);
const right = {x:1, y:0}, up = {x:0, y:-1};
const enemy = {pos:{x:20,y:20}, width:10, height:8};
const corner = traceEnemyContact(enemy, {x:0,y:0}, {x:Math.SQRT1_2,y:Math.SQRT1_2}, 50, 2);
near(Math.hypot(corner.closestX - 15, corner.closestY - 16), 0);
near(corner.normal.x**2 + corner.normal.y**2, 1);
assert.ok(corner.normal.x < 0 && corner.normal.y < 0);
assert.equal(traceEnemyContact(enemy,{x:0,y:13.99},right,40,2),null);

const wedge = {...enemy, collisionShape:'polygon', collisionData:{vertices:[
    {x:-5,y:-3}, {x:5,y:0}, {x:-5,y:3}
]}};
const face = traceEnemyContact(wedge,{x:20,y:30},up,20,1);
assert.ok(face.normal.x > 0 && face.normal.y > .9);
near(face.normal.x / face.normal.y, .3);
assert.ok(circleEnemyContact(wedge,{x:17,y:20},0).normal.x < 0);
const mask = {...enemy, width:30, height:20, footprintMask:[[1,1,1],[1,0,1]]};
near(traceEnemyContact(mask,{x:20,y:40},up,30,1).dist,19);
near(traceEnemyContact(mask,{x:30,y:40},up,30,1).dist,9);
assert.equal(circleEnemyContact(mask,{x:20,y:27},2),null);

const ring={...enemy, collisionShape:'arc', collisionData:{radius:8,thickness:2,startAngle:0,endAngle:2*Math.PI}};
assert.equal(circleEnemyContact(ring,ring.pos,2),null);
near(traceEnemyContact(ring,ring.pos,right,20,1).dist,6,.09);
ring.collisionData.thickness=6;
near(traceEnemyContact(ring,ring.pos,right,20,1).dist,4,.09);
const core={...enemy,collisionShape:'arc',collisionData:{radius:5}};
assert.ok(circleEnemyContact(core,core.pos,0));

let reads=0;
const rgba=new Uint8ClampedArray(4*5*5);
// A transparent 3×3 aperture inside a single-pixel square rim.
for(let y=0;y<5;y++) for(let x=0;x<5;x++) if(!x||!y||x===4||y===4) rgba[4*(5*y+x)+3]=255;
const material={width:5,height:5,getContext:()=>({getImageData(){reads++;return {data:rgba};}})};
const pixel={...enemy,getProjectileContactFrame:()=>({material,w:5,h:5,scale:.5,scaleY:.25,offsetX:-5,offsetY:-10})};
assert.equal(traceEnemyContact(pixel,{x:70,y:40},up,20,1),null);
assert.equal(reads,0);
assert.equal(circleEnemyContact(pixel,pixel.pos,.5),null);
near(traceEnemyContact(pixel,pixel.pos,right,10,.5).dist,2.5);
near(traceEnemyContact(pixel,pixel.pos,up,10,.5).dist,5.5);
pixel.pos={x:30,y:16};
near(traceEnemyContact(pixel,pixel.pos,right,10,.5).closestX,33);
assert.equal(reads,1);

// The isolated workshop has no scene pixel layout. Reading either global host at all must fail.
globalThis.window ??= {};
const {createWorkshopTrial} = await import('../src/workshop_trial.js');
const mainGame = {round:4, flatDamageBonus:2, ammoQueue:[], ownedRelics:[], activeRunewordEffects:{},
    activeElementResonances:{}, score:0, enemies:[]};
const originalGlobals = [window, globalThis].map(owner => [owner, Object.getOwnPropertyDescriptor(owner, 'game')]);
try {
    for (const [owner] of originalGlobals) {
        Object.defineProperty(owner, 'game', {configurable:true, get() { throw new Error('isolated target read main game'); }});
    }
    const trial = createWorkshopTrial(mainGame, {recipes:[{damage:48,venom:3,pyro:1}], oldRecipes:[]});
    assert.equal(trial.fire({x:94,y:228}), true);
    for (let frame = 0; trial.busy && frame < 2500; frame++) trial.step();
    assert.equal(trial.busy, false);
    assert.equal(trial.result.new.hits, 1);
    assert.equal(trial.result.new.damage, 50);
} finally {
    for (const [owner, descriptor] of originalGlobals) {
        if (descriptor) Object.defineProperty(owner, 'game', descriptor);
        else delete owner.game;
    }
}
console.log('Enemy surfaces, tangent clearance, holes, rebound normals, mutable saved shapes, anisotropic placement and lazy material reuse passed.');
