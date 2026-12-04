import assert from 'node:assert/strict';
import { eventBus, EVENT_TYPES } from '../src/event_bus.js';
globalThis.window ??= {};
const { createWorkshopTrial, trialAim, TRIAL_SCAN_FRAMES } = await import('../src/workshop_trial.js');
const { SonSword, Projectile } = await import('../src/entities.js');
const { combat_system } = await import('../src/combat_system.js');
const { CONFIG } = await import('../src/config.js');
const { readQueuedShot } = await import('../src/combat/emplacement_load.js');
const { game_system } = await import('../src/game_system.js');

const pos = (x, y) => ({ x, y });
const initialGame = {
    round: 4,
    flatDamageBonus: 2,
    ammoQueue: [{ damage: 7 }],
    ownedRelics: [],
    activeRunewordEffects: {},
    activeElementResonances: {},
    score: 220,
    enemies: [{ hp: 100, temp: 12 }],
};
const recipes = [{ damage: 48, venom: 3, pyro: 1 }, { damage: 18, laser: 1, isLaser: true }, { damage: 14, explosive: 1 }];
const oldRecipes = [{ damage: 8 }];
const baseline = JSON.stringify({ game: initialGame, recipes, oldRecipes });
function finish(trial) {
    for (let index = 0; index < 2500 && trial.busy; index++) trial.step();
    assert.equal(trial.busy, false);
}

let emitted = 0;
const subscriptions = [...new Set(Object.values(EVENT_TYPES))].map(type => eventBus.on(type, () => emitted++));
const unsubscribe = () => subscriptions.forEach(stop => stop?.());
const storageDescriptors = [globalThis, window].flatMap(host => ['localStorage', 'sessionStorage'].map(key => ({
    host, key, descriptor: Object.getOwnPropertyDescriptor(host, key),
})));
for (const { host, key } of storageDescriptors) {
    Object.defineProperty(host, key, { configurable: true, get() { throw new Error('试射访问了正式存储'); } });
}
const originalRandom = Math.random;
const originalGame = globalThis.game;
const originalWindowGame = window.game;
try {
    globalThis.game = new Proxy(initialGame, {
        get() { throw new Error('试射读取了正式全局宿主'); },
        set() { throw new Error('试射写入了正式全局宿主'); },
    });
    window.game = globalThis.game;
    Math.random = () => { throw new Error('试射消费了全局随机'); };
    const trial = createWorkshopTrial(initialGame, { recipes, oldRecipes });
    assert.equal(trial.currentSlots.length, 3);
    assert.equal(trial.fire(pos(94, 228)), true);
    assert.equal(trial.fire(pos(171, 152)), false);
    assert.equal(trial.startWave(), false);
    while (trial.activity === 'shot') trial.step();
    assert(trial.enemies[0].temp > 0);
    finish(trial);
    assert.equal(trial.result.new.damage, 50);
    assert.equal(trial.result.new.hits, 1);
    assert.equal(trial.enemies[0].hp, 97);
    assert.equal(trial.autoWave, true);
    assert.deepEqual(trial.lastWave.find(result => result.target === 1), { target: 1, poison: 3, burn: 0 });
    assert.equal(trial.enemies[0].venomStacks, 3);
    assert.equal(trial.enemies[0].temp, 0);

    assert.equal(trial.selectSide('old'), true);
    assert.equal(trial.fire(pos(94, 228)), true);
    finish(trial);
    assert.equal(trial.result.old.damage, 10);
    assert.equal(trial.result.new.damage, 50);
    assert.equal(trial.comparison?.result.damage, 50);
    assert.equal(trial.selectSlot(1), false);
    assert.equal(trial.fire(pos(72, 547)), false);

    trial.reset(true);
    assert.equal(trial.startWave(), true);
    finish(trial);
    assert.deepEqual(trial.lastWave, [
        { target: 2, poison: 0, burn: 9 },
        { target: 1, poison: 4, burn: 0 },
        { target: 3, poison: 0, burn: 0 },
    ]);
    assert.deepEqual(trial.enemies.map(enemy => enemy.hp), [146, 141, 150]);
    assert.equal(trial.enemies[2].venomStacks, 5);
    assert.equal(trial.stats.hits, 0);

    assert.equal(trial.selectSide('new'), true);
    assert.equal(trial.selectSlot(1), true);
    assert.equal(trial.fire(pos(171, 152)), true);
    finish(trial);
    assert(trial.enemies[1].hp < 150);
    assert(trial.result.new.hits > 0);

    assert.equal(trial.selectSlot(2), true);
    assert.equal(trial.fire(pos(261, 268)), true);
    finish(trial);
    assert(trial.enemies[2].hp < 150);
    assert(trial.result.new.damage > 0);

    trial.reset();
    assert.equal(trial.fire(pos(171, 152)), true);
    finish(trial);
    assert.equal(trial.enemies[1].hp, 134);
    assert.equal(trial.enemies[0].hp, 142);
    assert.equal(trial.result.new.damage, 24);
    assert.equal(trial.result.new.hits, 2);

    trial.reset();
    assert.equal(trial.selectSlot(1), true);
    assert.equal(trial.fire(pos(120, 122)), true);
    finish(trial);
    assert.equal(trial.result.new.hits, 0);
    assert.deepEqual(trial.enemies.map(enemy => enemy.hp), [150, 150, 150]);
    assert.deepEqual(trial.currentSlots.map(shot => shot.raw), recipes);
    assert.equal(emitted, 0);
    assert.equal(JSON.stringify({ game: initialGame, recipes, oldRecipes }), baseline);

    const regrind = createWorkshopTrial({}, { recipes, oldRecipes: [], slot: 2 });
    assert.equal(regrind.slot, 2);
    assert.equal(regrind.currentSlots[0], null);
    assert.equal(regrind.selectSide('old'), false);

    for (const sourceSlot of [3, 4]) {
        const queue = [...Array.from({ length: sourceSlot }, () => ({ damage: 1 })), { damage: 19 }];
        const previous = queue.map((round, index) => index === sourceSlot ? { damage: 6 } : round);
        const extra = createWorkshopTrial({}, { recipes: queue, oldRecipes: previous, slot: sourceSlot });
        assert.equal(extra.available, true);
        assert.equal(extra.slot, 1);
        assert.deepEqual(extra.currentSlots.map(shot => shot?.sourceSlot ?? null), [null, sourceSlot, null]);
        assert.equal(extra.fire(pos(171, 152)), true);
        finish(extra);
        assert.deepEqual(extra.result.new, { damage: 19, hits: 1, blocked: 0, slot: 1, sourceSlot });

        assert.equal(extra.selectSide('old'), true);
        assert.equal(extra.slot, 1);
        assert.deepEqual(extra.currentSlots.map(shot => shot?.sourceSlot ?? null), [null, sourceSlot, null]);
        assert.equal(extra.fire(pos(171, 152)), true);
        finish(extra);
        assert.deepEqual(extra.result.old, { damage: 6, hits: 1, blocked: 0, slot: 1, sourceSlot });
    }

    const dangerGame = {
        ownedRelics: ['desperation_blade'],
        enemies: [{ active: true, pos: pos(30, 390) }],
        defeatLineY: 395,
        enemyHeight: 50,
        _calcDesperationMult: game_system._calcDesperationMult,
    };
    const dangerQueue = [{ damage: 20 }];
    const combatDanger = readQueuedShot(dangerGame, dangerQueue, 0, true);
    assert.equal(combatDanger.power, 30);
    const danger = createWorkshopTrial(dangerGame, { recipes: dangerQueue });
    dangerGame.enemies[0].pos.y = 0;
    assert.equal(danger.currentSlots[0].power, combatDanger.power);
    assert.equal(danger.fire(pos(94, 228)), true);
    finish(danger);
    assert.equal(danger.result.new.damage, 30);

    const chaosGame = { chaosPactDamageMult: 2 };
    const beamQueue = [{ damage: 20, laser: 1, isLaser: true }];
    const combatChaos = readQueuedShot(chaosGame, beamQueue, 0, true);
    assert.equal(combatChaos.power, 40);
    const chaos = createWorkshopTrial(chaosGame, { recipes: beamQueue });
    assert.equal(chaos.currentSlots[0].power, combatChaos.power);
    assert.equal(chaos.fire(pos(94, 228)), true);
    finish(chaos);
    assert.equal(chaos.result.new.damage, 40);

    const dispersionConfig = {
        activeRunewordEffects: { multicast_to_scatter: { params: { angleMultiplier: 1, damagePenalty: 0 } } },
    };
    const dispersedBeam = createWorkshopTrial(dispersionConfig, {
        recipes: [{ damage: 18, isLaser: true, laser: 1, multicast: 1 }],
    });
    assert.equal(dispersedBeam.currentSlots[0].fired.scatter, 1);
    assert.equal(dispersedBeam.fire(pos(94, 228)), true);
    finish(dispersedBeam);
    assert(dispersedBeam.result.new.damage >= 18);
    assert.equal(dispersedBeam.enemies[0]._scatterBurstEffect, undefined);

    const openingGame = { ownedRelics: ['opening_salvo', 'attribute_protocol'] };
    const openingQueue = [{ damage: 2 }, { damage: 20 }, { damage: 1, pyro: 1, cryo: 1, pierce: 1, bounce: 1 }];
    const priorQueue = openingQueue.map((round, index) => index === 1 ? { damage: 13 } : round);
    const combatBorrowed = readQueuedShot(openingGame, openingQueue, 1, false);
    const opening = createWorkshopTrial(openingGame, { recipes: openingQueue, oldRecipes: priorQueue, slot: 1 });
    assert.equal(opening.currentSlots[0], null);
    assert.equal(opening.currentSlots[1].power, combatBorrowed.power);
    assert.equal(opening.currentSlots[1].count, combatBorrowed.count);
    assert.equal(opening.currentSlots[2], null);
    assert.equal(opening.fire(pos(171, 152)), true);
    finish(opening);
    assert.equal(opening.result.new.damage, 20);
    assert.equal(opening.result.new.hits, 1);
    assert.equal(opening.selectSide('old'), true);
    assert.equal(opening.fire(pos(171, 152)), true);
    finish(opening);
    assert.equal(opening.result.old.damage, 13);
    assert.equal(opening.result.old.hits, 1);

    const protocolQueue = openingQueue.map((round, index) => index === 1 ? { damage: 20, pyro: 1 } : round);
    const protocol = createWorkshopTrial(openingGame, { recipes: protocolQueue, slot: 1 });
    assert.equal(protocol.currentSlots[1].power, 21);
    assert.equal(protocol.currentSlots[1].fired._attributeProtocolBonus, 1);

    const differentSlot = createWorkshopTrial({}, { recipes: openingQueue, oldRecipes: priorQueue });
    assert.equal(differentSlot.fire(pos(94, 228)), true);
    finish(differentSlot);
    assert.equal(differentSlot.selectSide('old'), true);
    assert.equal(differentSlot.selectSlot(1), true);
    assert.equal(differentSlot.fire(pos(171, 152)), true);
    finish(differentSlot);
    assert.equal(differentSlot.comparison, null);
    assert.equal(differentSlot.selectSlot(0), true);
    assert.equal(differentSlot.fire(pos(94, 228)), true);
    finish(differentSlot);
    assert.equal(differentSlot.comparison?.result.sourceSlot, 0);

    const nestedQueue = [
        { damage: 7, isMatryoshka: true },
        { damage: 21, pyro: 1 },
        { damage: 41, laser: 1, isLaser: true },
    ];
    const nested = createWorkshopTrial({}, { recipes: nestedQueue, oldRecipes: nestedQueue });
    assert.equal(nested.currentSlots[0].end, 2);
    assert.equal(nested.currentSlots[1].releasesWith, 0);
    assert.equal(nested.currentSlots[2].power, 41);
    assert.equal(nested.selectSlot(1), false);
    assert.equal(nested.fireFromSlot(1), null);
    assert.equal(nested.fire(pos(94, 228)), true);
    while (nested.activity === 'shot') nested.step();
    assert(nested.enemies[0].temp > 0);
    finish(nested);
    assert(nested.result.new.damage > 7);
    assert.equal(nested.selectSide('old'), true);
    assert.equal(nested.selectSlot(1), false);
    assert.equal(nested.selectSlot(2), true);
    assert.equal(nested.fire(pos(261, 268)), true);
    finish(nested);
    assert.equal(nested.result.old.damage, 41);

    const instant = createWorkshopTrial({}, { recipes: [{ damage: 9 }, { damage: 16 }, { damage: 19 }] });
    assert.deepEqual(instant.fireFromSlot(1), { point: pos(171, 152), fired: true });
    assert.equal(instant.fire(pos(94, 228)), false);
    assert.equal(instant.fireFromSlot(1).fired, false);
    finish(instant);
    assert.equal(instant.result.new.damage, 16);
    assert.equal(instant.enemies[1].hp, 134);
    assert.deepEqual(instant.fireFromSlot(1, pos(94, 228)), { point: pos(94, 228), fired: true });
    finish(instant);
    assert.equal(instant.enemies[0].hp, 134);
    assert.deepEqual(instant.fireFromSlot(1, pos(171, 548)), { point: pos(171, 152), fired: true });
    finish(instant);
    assert.equal(instant.enemies[1].hp, 118);

    // A reference host runs production spawn/Projectile/SonSword directly. It does not call trial.fire/stepShot.
    function swordSnapshot(host) {
        return {
            hp: host.enemies.map(enemy => enemy.hp),
            stats: { ...host.stats },
            mothers: host.projectiles.map(p => [p.pos.x, p.pos.y, p.vel.x, p.vel.y, p.active]),
            children: host.sonSwords.map(p => [p.pos.x, p.pos.y, p.angle, p.state, p.attacksLeft, p.currentTarget?.trialId]),
        };
    }
    function referenceSwordTick(host, recipe, frame) {
        host.frames++;
        if (host.sonSwordQueue.length && --host.sonSwordTimer <= 0) {
            const request = host.sonSwordQueue.shift();
            if (request.mother.active || !request.mother.destroyed) {
                combat_system.combat_flyingSword_addSon.call(host, request.x, request.y, request.mother, request.level, request.config, 0);
            }
            const cfg = CONFIG.mechanics.flying_sword;
            host.sonSwordTimer = Math.max(cfg.sonSwordDelayMin, cfg.sonSwordDelayBase - host.sonSwordQueue.length * 2);
        }
        host.swordQis.forEach(qi => qi.update(1, host.enemies, host));
        host.swordQis = host.swordQis.filter(qi => qi.active);
        if (frame === 1) {
            const aim = trialAim(0, pos(94, 228));
            host.spawn_spawnBullet(aim.muzzle.x, aim.muzzle.y, aim.velocity, structuredClone(recipe), 1, true);
        }
        for (const projectile of [...host.projectiles]) {
            projectile.update(host.width, host.height, host.enemies, shot =>
                host.spawn_spawnBullet(shot.x, shot.y, shot.vel, shot.config, projectile.shotId, projectile.isLast), 1);
        }
        host.projectiles = host.projectiles.filter(p => p.active);
        host.sonSwords.forEach(sword => sword.update(1, host.enemies, host));
        host.sonSwords = host.sonSwords.filter(sword => sword.active);
    }
    function compareSword(recipe, expectedDamage, expectedHits) {
        const input = { recipes: [recipe], oldRecipes: [{ damage: 8 }] };
        const saved = JSON.stringify(input);
        const actual = createWorkshopTrial({}, input);
        const reference = createWorkshopTrial({}, { recipes: [recipe] });
        assert.equal(actual.combat_flyingSword_addSon, combat_system.combat_flyingSword_addSon);
        reference.activity = 'shot';
        assert.equal(actual.fire(pos(94, 228)), true);
        actual.step();
        referenceSwordTick(reference, actual.currentSlots[0].fired, 1);
        assert.deepEqual(swordSnapshot(actual), swordSnapshot(reference));
        assert.equal(actual.stats.damage, 0, '出膛首帧不能预支目标伤害');
        assert(actual.projectiles.every(projectile => projectile instanceof Projectile));
        assert(actual.sonSwords.every(sword => sword instanceof SonSword));
        for (let frame = 2; actual.activity === 'shot' && frame <= 1800; frame++) {
            actual.step();
            referenceSwordTick(reference, actual.currentSlots[0].fired, frame);
            if (!actual.result.new?.incomplete) assert.deepEqual(swordSnapshot(actual), swordSnapshot(reference));
        }
        assert.equal(actual.result.new.damage, expectedDamage);
        assert.equal(actual.result.new.hits, expectedHits);
        assert.deepEqual(actual.enemies.map(enemy => enemy.hp), reference.enemies.map(enemy => enemy.hp));
        assert.deepEqual(actual.stats, reference.stats);
        if (actual.result.new.incomplete) {
            assert.equal(actual.result.new.observedFrames, 1800);
            assert.equal(actual.lastWave, null, '未耗尽的飞剑不自动冒称已结算');
            assert(reference.sonSwords.some(sword => sword.active && sword.state === 'flying'));
            assert(actual.sonSwords.every(sword => sword.state === 'stuck'));
        } else {
            assert.equal(actual.activity, 'wave', '实际命中且派生耗尽后自动扫描');
            finish(actual);
            assert.equal(actual.autoWave, true);
            assert.equal(actual.lastWave.length, actual.enemies.filter(enemy => enemy.active).length);
        }
        assert.equal(JSON.stringify(input), saved);
        return actual;
    }
    const mother = compareSword({ type: 'flying_sword', flying_sword: 1, damage: 20, level: 3, scatter: 2 }, 160, 12);
    assert.equal(mother.selectSide('old'), true);
    assert.equal(mother.fireFromSlot(0).fired, true);
    finish(mother);
    assert.equal(mother.result.old.damage, 8);
    assert.equal(mother.comparison.result.damage, 160);
    compareSword({ type: 'flying_sword', flying_sword: 1, damage: 20, level: 1, scatter: 2, laser: 1 }, 28, 6);
    compareSword({ damage: 20, _replaceWithSonSword: true, _sonSwordLevel: 2, multicast: 2 }, 30, 3);
    compareSword({ type: 'flying_sword', flying_sword: 1, damage: 20, level: 3, scatter: 2, pierce: 2, multicast: 2 }, 210, 18);

    const swordPayload = createWorkshopTrial({}, { recipes: [
        { damage: 7, isMatryoshka: true },
        { damage: 20, _replaceWithSonSword: true, _sonSwordLevel: 2, multicast: 2 },
    ] });
    assert.equal(swordPayload.fireFromSlot(1), null);
    assert.equal(swordPayload.fireFromSlot(0).fired, true);
    let sawPayload = false;
    while (swordPayload.activity === 'shot') {
        swordPayload.step();
        sawPayload ||= swordPayload.sonSwords.some(sword => sword instanceof SonSword);
    }
    assert.equal(sawPayload, true, '套娃必须真实释放子剑实体');
    assert(swordPayload.result.new.damage > 7, '内芯子剑实际造成额外伤害');
    assert(swordPayload.result.new.hits > 1);
    finish(swordPayload);

    const fromRune = createWorkshopTrial({ activeRunewordEffects: { bullet_to_sword: { params: { swordLevel: 2 } } } },
        { recipes: [{ damage: 20, multicast: 2 }] });
    assert.equal(fromRune.currentSlots[0].fired._replaceWithSonSword, true);
    assert.equal(fromRune.fireFromSlot(0).fired, true);
    finish(fromRune);
    assert.equal(fromRune.result.new.damage, 30);

    const missSword = createWorkshopTrial({}, { recipes: [{ type: 'flying_sword', flying_sword: 1, damage: 20, level: 1 }] });
    assert.equal(missSword.fire(pos(28, 80)), true);
    finish(missSword);
    assert.equal(missSword.result.new.hits, 0);
    assert.equal(missSword.lastWave, null);
    assert.deepEqual(missSword.enemies.map(enemy => enemy.hp), [150, 150, 150]);

    // Auto scan exactly once, keeping direct and DoT ledgers separate; misses never claim a hit.
    for (const [recipe, initialTemp, expectedPoison] of [
        [{ damage: 10 }, 0, 0], [{ damage: 10, venom: 5 }, 0, 4], [{ damage: 10, venom: 5 }, -90, 0],
    ]) {
        const automatic = createWorkshopTrial({}, { recipes: [recipe] });
        automatic.enemies[0].temp = initialTemp;
        assert.equal(automatic.fireFromSlot(0).fired, true);
        while (automatic.activity === 'shot') automatic.step();
        assert.equal(automatic.activity, 'wave');
        const direct = { ...automatic.result.new };
        let frames = 0;
        while (automatic.busy) { automatic.step(); frames++; }
        assert.equal(frames, TRIAL_SCAN_FRAMES);
        assert.deepEqual(automatic.result.new, direct);
        assert.equal(automatic.lastWave.find(result => result.target === 1).poison, expectedPoison);
        const after = automatic.enemies.map(enemy => enemy.hp);
        for (let frame = 0; frame < 100; frame++) automatic.step();
        assert.deepEqual(automatic.enemies.map(enemy => enemy.hp), after, '待机不可再次结算');
    }
    const refill = createWorkshopTrial({}, { recipes: [{ damage: 200 }, { damage: 10, venom: 5 }] });
    const untouched = refill.enemies[1];
    untouched.applyVenom(5);
    untouched.temp = -90;
    const destroyed = refill.enemies[0];
    assert.equal(refill.fireFromSlot(0).fired, true);
    finish(refill);
    assert.equal(destroyed.active, false);
    assert.equal(refill.enemies[0], destroyed, '当前枪和扫描不得补靶');
    assert.equal(refill.enemies[1], untouched);
    const retained = [untouched.hp, untouched.temp, untouched.venomStacks];
    assert.equal(refill.fireFromSlot(0).fired, true);
    assert.notEqual(refill.enemies[0], destroyed);
    assert.deepEqual([refill.enemies[0].pos.x, refill.enemies[0].pos.y], [94, 228]);
    assert.equal(refill.enemies[0].hp, 150, '下一次主动开火前补死靶');
    assert.equal(refill.enemies[1], untouched);
    assert.deepEqual([untouched.hp, untouched.temp, untouched.venomStacks], retained);
    finish(refill);
    refill.enemies.forEach(enemy => { enemy.hp = 0; enemy.active = false; });
    assert.equal(refill.fireFromSlot(0).fired, true, '三靶全灭仍可原生点炮试射');
    assert(refill.enemies.every(enemy => enemy.active));
    finish(refill);

    const allDead = createWorkshopTrial({}, { recipes: [{ damage: 400, explosive: 1, _explosionRadiusMult: 3 }] });
    for (let shot = 0; shot < 2; shot++) {
        assert.equal(allDead.fireFromSlot(0).fired, true);
        finish(allDead);
        assert.equal(allDead.result.new.damage, 450);
        assert.equal(allDead.result.new.hits, 3);
        assert(allDead.enemies.every(enemy => !enemy.active));
        assert.equal(allDead.autoWave, true);
        assert.deepEqual(allDead.lastWave, []);
    }
    const sideSwitch = createWorkshopTrial({}, { recipes: [{ damage: 200 }], oldRecipes: [{ damage: 8 }] });
    const originalTargets = [...sideSwitch.enemies];
    sideSwitch.enemies[1].applyVenom(5);
    sideSwitch.enemies[1].temp = -90;
    assert.equal(sideSwitch.fireFromSlot(0).fired, true);
    finish(sideSwitch);
    const beforeSwitch = sideSwitch.enemies.map(enemy => [enemy.hp, enemy.temp, enemy.venomStacks]);
    const previousStats = sideSwitch.stats, previousWave = sideSwitch.lastWave;
    assert.equal(sideSwitch.selectSide('old'), true);
    assert.equal(sideSwitch.stats, previousStats);
    assert.equal(sideSwitch.lastWave, previousWave);
    assert.equal(sideSwitch.autoWave, true);
    assert.equal(sideSwitch.firedSide, 'new');
    assert.equal(sideSwitch.firedSourceSlot, 0);
    assert.deepEqual(sideSwitch.enemies, originalTargets, '换侧不重建死靶或存活靶');
    assert.deepEqual(sideSwitch.enemies.map(enemy => [enemy.hp, enemy.temp, enemy.venomStacks]), beforeSwitch);
    assert.equal(sideSwitch.fireFromSlot(0).fired, true);
    assert.notEqual(sideSwitch.enemies[0], originalTargets[0]);
    assert.equal(sideSwitch.enemies[1], originalTargets[1]);
    assert.deepEqual([sideSwitch.enemies[1].hp, sideSwitch.enemies[1].temp, sideSwitch.enemies[1].venomStacks], beforeSwitch[1]);
    finish(sideSwitch);
    assert.equal(sideSwitch.result.old.damage, 8);
    for (const [temperature, tick] of [[99, 0], [100, 5], [108, 9], [120, 15],
        [200, 50], [300, 85], [400, 113], [800, 185]]) {
        const burning = createWorkshopTrial({}, { recipes: [{ damage: 10 }] });
        const target = burning.enemies[0];
        target.hp = target.maxHp = 1000;
        target.applyTemp(temperature);
        assert.equal(burning.fireFromSlot(0).fired, true);
        finish(burning);
        assert.equal(burning.result.new.damage, 10);
        assert.equal(burning.lastWave.find(result => result.target === 1).burn, tick);
        assert.equal(target.hp, 1000 - 10 - tick, `actual HP after one shot at ${temperature}°C`);
    }
    assert.equal(emitted, 0);
    assert.equal(JSON.stringify({ game: initialGame, recipes, oldRecipes }), baseline);
} finally {
    unsubscribe?.();
    Math.random = originalRandom;
    for (const { host, key, descriptor } of storageDescriptors) {
        if (descriptor) Object.defineProperty(host, key, descriptor);
        else delete host[key];
    }
    if (originalGame === undefined) delete globalThis.game;
    else globalThis.game = originalGame;
    if (originalWindowGame === undefined) delete window.game;
    else window.game = originalWindowGame;
}

console.log('Workshop trial: firing, old/new comparison, laser, blast, miss, production mother/child swords, nested sword payload, bounded observation, automatic scan and isolation passed.');
