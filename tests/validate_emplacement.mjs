import assert from 'node:assert/strict';
globalThis.window = globalThis;
const { combat_system } = await import('../src/combat_system.js');
import { readEmplacement } from '../src/combat/emplacement_load.js';
import { workshopDescribeRecipe } from '../src/workshop_flow.js';
import { getAmmoAppearance, getAmmoReadabilityProfile, getAmmoSignalEntries } from '../src/utils/ammo_readability.js';

function actor(queue, equipment={}) {
    return {ammoQueue:structuredClone(queue),burstQueue:[],runeGrid:Array(9).fill(null),
        ownedRelics:[],_roundFirstShotId:null,shotIdCounter:1,shotDamageMap:new Map(),
        ui_renderRecipeHUD(){},...equipment};
}

function compare(queue, gear, expected) {
    const game=actor(queue,gear);
    const before=structuredClone(game.ammoQueue);
    const shown=readEmplacement(game).current;
    assert.deepEqual(game.ammoQueue,before,'inspection must be read-only');
    combat_system.combat_fireNextShot.call(game,{x:0,y:-1});
    assert.equal(game.burstQueue[0].recipe.damage,shown.power);
    assert.deepEqual([shown.base,shown.power,shown.count],[expected.base,expected.power,expected.count]);
    assert.equal(game.burstQueue.length,expected.scheduled ?? expected.count);
    return game;
}

compare([{damage:10,multicast:8}],{}, {base:10,power:10,count:9});
const resonant = actor([{damage:6,pierce:1,bounce:1,scatter:3}],{activeElementResonances:{
    pierce:{params:{basePierceBonus:1,extraPierces:2}}, bounce:{params:{extraBounces:1}},
    scatter:{params:{extraScatterShots:2}}
}});
const bare = actor([{damage:6,pierce:1,bounce:1,scatter:3}]);
const physical = readEmplacement(resonant).current;
// [Ver 17.2] 符文属性共鸣已退役：注入假 activeElementResonances 必须对读数零生效
assert.deepEqual(physical, readEmplacement(bare).current, '注入假 activeElementResonances 不得改变任何战斗读数');
assert.equal(physical.maxHits,3);
assert.deepEqual(physical.compact,{trait:'散射3层+',stats:'6伤 · 3击',burst:''});
assert.equal(physical.scatterLabel,'每发另有 1 枚散弹');
assert.deepEqual(physical.entries.map(e=>[e.key,e.value]),[['scatter',3],['pierce',1],['bounce',1]]);
// [Ver 17.2] 散射 20%/层：scatter 16 = 3 满副弹 + 1 partial（总 5 弹，另有 4 枚）
const layered = readEmplacement(actor([{damage:6,pierce:20,bounce:20,scatter:16}])).current;
assert.equal(layered.maxHits,41);
assert.equal(layered.scatterLabel,'每发另有 4 枚散弹');
assert.deepEqual(layered.compact.stats,'6伤 · 41击');
resonant.projectiles=[{active:true, launchDamage:6, config:{...physical.projectile,damage:11},
    piercesLeft:1,bouncesLeft:0}];
const flying = readEmplacement(resonant).live;
assert.deepEqual([flying.power,flying.hitsLeft,flying.maxHits],[6,2,3]);
assert.equal(getAmmoReadabilityProfile({damage:6,multicast:13,scatter:9}).multicastCount,14);
assert.equal(getAmmoReadabilityProfile({damage:6,multicast:13,scatter:9}).scatterPelletCount,3);
assert.equal(getAmmoReadabilityProfile({damage:6,multicast:13,scatter:16}).scatterPelletCount,5);
assert.equal(getAmmoReadabilityProfile({damage:6,multicast:13,scatter:50}).scatterPelletCount,11);
for (const recipe of [{damage:6}, {cryo:1}, {pyro:4,cryo:2}, {explosive:true,cryo:3}, {type:'flying_sword',wind:3,isLaser:true}]) {
    assert.deepEqual(getAmmoAppearance(recipe),getAmmoAppearance(recipe,getAmmoSignalEntries(recipe)));
}
assert.deepEqual(getAmmoAppearance({laser:1}),{kind:'white',accent:'laser',tier:1});
assert.equal(getAmmoAppearance({laser:1,isLaser:true}).kind,'laser');
compare([{damage:10,multicast:1}],{flatDamageBonus:2,ownedRelics:['opening_salvo'],chaosPactDamageMult:2},
    {base:10,power:30,count:4});
compare([{damage:10,multicast:2,bounce:1}],{activeRunewordEffects:{focused_fire:{params:{critChance:.1,critDamage:.5}}}},
    {base:10,power:13,count:1});
compare([{damage:10,multicast:3,wind:1}],{}, {base:10,power:10,count:1});
compare([{damage:10,multicast:3,type:'flying_sword'}],{}, {base:10,power:10,count:1});
compare([{damage:10,multicast:4}],{ownedRelics:['thunder_coil']}, {base:10,power:10,count:1});
const greedy=compare([{damage:10,multicast:4}],{ownedRelics:['greedy_wheel']},{base:10,power:30,count:1});
assert.equal(readEmplacement(greedy).current.burst,'概率续射');
const laser=compare([{damage:10,isLaser:true,laser:1,pierce:2,multicast:1}],{activeRunewordEffects:{irradiation:{params:{}}}},
    {base:10,power:10,count:1,scheduled:1});
// 激光连射由「单道持续高频照射」接管：burstQueue 只有 1 条，4 段命中由连续照射计划结算
const beamPlan = combat_system.combat_calcContinuousLaserPlan.call(laser, laser.burstQueue[0].recipe);
assert.equal(beamPlan.totalHits, 4, '照射词条把 2 层穿透转成 3 次额外连射，共 4 段');
assert.equal(laser.burstQueue[0].recipe.pierce, 0, '穿透层已转为连射段数');
assert.equal(laser.burstQueue[0].recipe.multicast, 3);
laser._continuousLaserFiring=true;
laser._continuousLaserState={recipe:laser.burstQueue[0].recipe,shotId:laser.burstQueue[0].shotId};
laser.burstQueue.length=0;laser.ammoQueue.push({damage:5,cryo:1});
assert.equal(readEmplacement(laser).state,'照射');
assert.equal(readEmplacement(laser).current.burst,'持续照射');
assert.equal(readEmplacement(laser).current.hitLabel,'持续 3 段照射');
assert.equal(readEmplacement(laser).next.base,5);
const nested=actor([{damage:5,isMatryoshka:true},{damage:3,isMatryoshka:true},{damage:4},{damage:7}]);
assert.deepEqual(readEmplacement(nested).current.payloads.map(s=>s.damage),[3,4]);
assert.equal(readEmplacement(nested).next.base,7);
nested.isEnemyTurn=true;
assert.equal(readEmplacement(nested).current,null);
assert.equal(readEmplacement(nested).next,null);
// Each settlement card describes what the actual scheduler will consume next.
function settlement(recipes, gear = {}, chargedRecipes = []) {
    const game = actor(recipes, gear);
    game.workshopState = { recipes, chargedRecipes, marbleTypes: recipes.map(() => 'white') };
    const before = structuredClone(game.workshopState);
    const cards = recipes.map((r, i) => workshopDescribeRecipe(r, i, game));
    assert.deepEqual(game.workshopState, before);
    return { game, cards };
}
{
    const { game, cards } = settlement([{ damage: 5, type:'flying_sword', multicast:1 },
        { damage: 4, multicast:8 }, {damage:3, wind:1, multicast:4}], {ownedRelics:['opening_salvo'], flatDamageBonus:2});
    assert.deepEqual(cards.map(c => [c.damage,c.power,c.action]), [[5,9,'单次出剑'],[4,6,'连射 9 发'],[3,5,'单发']]);
    for (const card of cards) {
        game.burstQueue = [];
        combat_system.combat_fireNextShot.call(game, {x:0,y:-1});
        assert.equal(game.burstQueue.length, card.multicast);
        assert.equal(game.burstQueue[0].recipe.damage, card.power);
    }
}
{
    const recipes = [{damage:3,isMatryoshka:true}, {damage:4,isMatryoshka:true,multicast:2}, {damage:5}];
    const { cards } = settlement(recipes, {flatDamageBonus:2});
    assert.deepEqual(cards.map(c=>[c.action,c.multicast,c.power]), [['单发',1,5],['第 1 发内芯',null,null],['第 1 发内芯',null,null]]);
    assert.equal(cards[0].detail, '携带 2 层内芯');
    const pending = settlement(recipes, {ownedRelics:['opening_salvo']}, [{damage:7}]).cards;
    assert.ok(pending.every(c=>c.action==='待选装' && c.multicast===null && c.power===null));
    assert.equal(pending[0].detail, '内芯随装填确定');
    const carried = settlement(recipes, {_carryOverAmmo:[{damage:8,isMatryoshka:true}]}).cards;
    assert.deepEqual(carried.map(c=>c.action), ['第 1 发内芯','第 1 发内芯','超出弹仓容量']);
}
{
    const converted = settlement([{damage:5,multicast:3}], {activeRunewordEffects:{bullet_to_sword:{params:{swordLevel:2}}}}).cards[0];
    assert.deepEqual([converted.shape,converted.action,converted.detail], ['飞剑','单次出剑','子剑各最多 4 击']);
    const beam = settlement([{damage:5,isLaser:true,laser:1,pierce:2,multicast:1}], {activeRunewordEffects:{irradiation:{params:{}}}}).cards[0];
    assert.deepEqual([beam.shape,beam.action,beam.multicast], ['照射','持续照射',1]);
    // spawn_spawnBullet sends a numeric-only legacy laser recipe down the projectile branch.
    const legacy = settlement([{damage:5,laser:1,multicast:1}], {activeRunewordEffects:{irradiation:{params:{}}}}).cards[0];
    assert.equal(legacy.action, '连射 2 发');
    const wheel = settlement([{damage:6,multicast:2}], {ownedRelics:['greedy_wheel']}).cards[0];
    assert.deepEqual([wheel.action,wheel.damage,wheel.power,wheel.multicast], ['概率续射',6,12,1]);
}
console.log('Emplacement readout / firing scheduler passed for nine shots, relics, runewords, sword, wind, lottery, sustained beam, nesting and enemy turn.');
