import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

globalThis.window = globalThis;
globalThis.Image = class {};
globalThis.ImageData = class {
    constructor(data, width, height) { Object.assign(this, { data, width, height }); }
};
const noop = () => {};
const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
}, { get: (target, key) => target[key] ?? noop });
globalThis.document = {
    getElementById: () => null, querySelector: () => null,
    createElement: () => ({ style: {}, getContext: () => ctx }),
};
const { CONFIG } = await import('../src/config.js');
const { STARTER_LOADOUTS } = await import('../src/data/starter_loadouts.js');
const { formatDisclosedOddsRows, getUnifiedPoolOdds } = await import('../src/data/unified_loot_pool.js');
const { TRANSCENDENT_MARBLE_FORMS, enforceThermalExclusion, applyMaterialEssenceToBullet,
    reforgeMainBulletSlot } = await import('../src/workshop_flow.js');
const { calc_utils } = await import('../src/calc_utils.js');
const { previewAmmoFusion } = await import('../src/ammo_fusion.js');
const { DropBall } = await import('../src/entities.js');
const { combat_system } = await import('../src/combat_system.js');
const { spawn_system } = await import('../src/spawn_system.js');
const { RUNE_DB } = await import('../src/rune_config.js');
const { applyPinboardStageBonuses } = await import('../src/pinboard_stage_bonuses.js');
const { createModuleInstance, rollStarterPegType, STARTER_GUARANTEE_TYPES,
    MODULE_DEFS, buildModuleEntities, restorePegType } = await import('../src/pinboard_modules.js');
const { buyPaidPegInfusion } = await import('../src/ui/marble_shop_pinboards.js');
const { workshop_system } = await import('../src/ui/workshop_hud.js');
const { attachPinboardReveal } = await import('../src/ui/pinboard_reveal.js');
const { createTerrainEntity, resolveProjectileTerrainHit } = await import('../src/combat/crystal_terrain_system.js');

test('lean magazines and prism exclude simultaneous fire and ice', () => {
    assert.deepEqual(STARTER_LOADOUTS.map(p => p.bullets.map(b => b.damage)),
        [[8, 10, 7], [6, 7, 6], [6, 6, 6]]);
    const last = STARTER_LOADOUTS[2].bullets[2];
    assert.deepEqual([last.lightning, last.scatter], [3, 1]);
    const prism = TRANSCENDENT_MARBLE_FORMS.prism.attrs;
    assert.deepEqual(prism, { lightning: 2, venom: 2 });
    for (const recipe of [...STARTER_LOADOUTS.flatMap(pack => pack.bullets), prism]) {
        assert.ok(!(recipe.pyro > 0 && recipe.cryo > 0));
    }
});

test('conflicting thermal inputs keep one positive stack through every recipe route', () => {
    for (const [a, b] of [['pyro', 'cryo'], ['cryo', 'pyro']]) {
        const base = { damage: 5, [a]: 4 };
        const donor = { damage: 2, [b]: 6 };
        const forced = enforceThermalExclusion({ ...base, [b]: 6 }, { prefer: a });
        assert.equal(forced[a], 10);
        assert.equal(forced[b], 0);
        const product = previewAmmoFusion({ round: 5, ammoQueue: [base, donor] }, 0, 1, { standalone: true });
        assert.equal(product?.transfer.key, b);
        const compiled = calc_utils.calc_compileCollectionToRecipe({ type: 'white' }, [a, b], 0);
        for (const recipe of [applyMaterialEssenceToBullet(base, donor), reforgeMainBulletSlot(donor, base),
            compiled, product.slots[product.productIndex].recipe]) {
            assert.notEqual(recipe.pyro > 0, recipe.cryo > 0);
        }
        assert.equal(compiled.pyro + compiled.cryo, 2);
    }
});

test('draw quotas and zero transcendent odds agree with disclosure', () => {
    const chamber = CONFIG.balance.v12Funnel.gachaChamber;
    assert.deepEqual(chamber.starterQuotas, { bounce: 7, damage: 6 });
    const quota = chamber.unlockedCategoryQuotas.rareCore;
    assert.deepEqual([quota.baseCount, quota.lateCount, quota.maxPerType, quota.totalCapEarly, quota.totalCapLate],
        [2, 3, 3, 8, 10]);
    for (const round of [1, 5, 20]) {
        assert.equal(getUnifiedPoolOdds({ round }).transcendentChance, 0);
        const row = formatDisclosedOddsRows({ round }).find(item => item.key === 'transcendent');
        assert.deepEqual([row.label, row.pctText], ['超凡', '0%']);
    }
});

function board() {
    return ['bounce', 'damage', 'pierce', 'normal'].map((type, i) => ({
        type, level: 1, pos: { x: 30 * i, y: 40 }, active: true, shape: 'circle',
        moduleSlotIdx: 0, modulePegIdx: i,
    }));
}

function bench() {
    return {
        phase: 'gathering', workshopState: { active: true, status: 'ready' },
        pegs: board(), currentModuleLayout: [createModuleInstance(Object.keys(MODULE_DEFS)[0])],
        unlockedModuleSlots: 5, runFragments: 100, sys_getRunSavePoint: () => 'gathering_idle',
        sys_saveRunState: () => true,
    };
}

test('gilding rejects lightning on a site that accepts damage', () => {
    const game = bench();
    const peg = game.pegs[3];
    assert.equal(buyPaidPegInfusion(game, peg, 'lightning'), false);
    assert.equal(game.runFragments, 100);
    assert.ok(buyPaidPegInfusion(game, peg, 'damage'));
    assert.equal(peg.type, 'damage');
});

test('starter pool, stage grants and assimilation never install lightning', t => {
    const game = bench();
    const peg = game.pegs[3];
    assert.ok(!STARTER_GUARANTEE_TYPES.includes('lightning'));
    for (let n = 0; n <= 1000; n++) assert.notEqual(rollStarterPegType(() => n / 1000), 'lightning');
    applyPinboardStageBonuses(game, { initLightningPegs: 1 }, false);
    assert.equal(peg.type, 'normal');
    assert.ok(CONFIG.balance.v12Funnel.assimilation.forbiddenBallTypes.includes('lightning'));
    t.mock.method(Math, 'random', () => 0);
    DropBall.prototype.handlePegInteraction.call({ def: { type: 'lightning' } }, peg, game);
    assert.equal(peg.type, 'normal');
});

test('module builders reject lightning even with biased weights', () => {
    // Some layouts never sample the private weighted pool. Check its declaration too.
    const source = readFileSync(new URL('../src/pinboard_modules.js', import.meta.url), 'utf8');
    const pool = source.match(/const RANDOMIZABLE_PEG_TYPES\s*=\s*\[([^\]]+)\]/)?.[1];
    assert.match(pool, /bounce/);
    assert.doesNotMatch(pool, /lightning/);
    let inspected = 0;
    for (const id of Object.keys(MODULE_DEFS)) {
        const module = createModuleInstance(id);
        const weights = { unlockedWeights: { white: 1, lightning: 100000 } };
        const { pegs } = buildModuleEntities(module, 0, 0, 360, 160, weights, 0);
        inspected += pegs.length;
        assert.ok(pegs.every(p => p.type !== 'lightning'), id);
    }
    assert.ok(inspected > 0);
});

test('legacy live, installed and overflow pegs migrate, not lightning runes', () => {
    const old = { type: 'lightning', level: 2, infusedRuneId: 'rune_lightning_1' };
    const module = createModuleInstance(Object.keys(MODULE_DEFS)[0], {
        pegStates: { 0: { ...old } }, pegStateOverflow: [{ state: { ...old } }],
    });
    const rune = RUNE_DB.find(r => r.id === old.infusedRuneId);
    restorePegType(old);
    for (const peg of [old, module.pegStates[0], module.pegStateOverflow[0].state]) {
        assert.equal(peg.type, 'damage');
        assert.equal(peg.infusedRuneId, null);
        assert.equal(peg.level, 2);
    }
    assert.equal(rune.element, 'lightning');
});

test('frame zero is colored and pre-drop movement skips only initial reveal', t => {
    const game = { ...bench(), ...workshop_system, workshop_renderHud: noop, perfQualityLevel: 'high' };
    const reveal = attachPinboardReveal(game, { requestAnimationFrame: () => 1, cancelAnimationFrame: noop });
    t.after(() => reveal.destroy());
    assert.ok(reveal.showInitial({ id: 'starter', pegs: game.pegs, specialPegs: game.pegs.slice(0, 3) }).ok);
    assert.equal(reveal.kind, 'initial');
    assert.deepEqual(game.pegs.map(p => reveal.visualPeg(p).type), ['bounce', 'damage', 'pierce', 'normal']);
    assert.ok(game.workshop_isInteractionLocked());
    assert.ok(game.workshop_selectLaunchX(145));
    assert.equal(game.workshopState.launchX, 145);
    assert.equal(reveal.active, false);
    game.pinboardReveal = { active: true, kind: 'empowerment' };
    assert.equal(game.workshop_selectLaunchX(90), false);
    assert.equal(game.workshopState.launchX, 145);
});

test('live strip updates counts without duplicating chips and clears on white board', t => {
    let strip;
    const main = { before(element) { strip = element; } };
    const hud = { querySelector: key => key === '.workshop-main' ? main : strip };
    t.mock.method(document, 'getElementById', id => id === 'workshop-hud' ? hud : null);
    t.mock.method(document, 'createElement', () => ({
        style: { setProperty: noop }, setAttribute: noop,
        replaceChildren(...children) { this.labels = children.map(child => child.textContent); },
        remove() { strip = null; },
    }));
    const game = bench();
    workshop_system.workshop_syncPegSummary.call(game);
    assert.equal(strip.className, 'workshop-peg-summary');
    assert.equal(strip.labels.length, 3);
    game.pegs[3].type = 'bounce';
    workshop_system.workshop_syncPegSummary.call(game);
    assert.equal(strip.labels.length, 3);
    assert.match(strip.labels[0], /×2$/);
    game.pegs.forEach(p => { p.type = 'normal'; });
    workshop_system.workshop_syncPegSummary.call(game);
    assert.equal(strip, null);
});

function battle(round) {
    return {
        ...spawn_system, ...combat_system, ...calc_utils,
        round, phase: 'combat', width: 360, height: 600, combatGridTopY: 80,
        enemyWidth: 60, enemyHeight: 48, defeatLineY: 480, campaignMode: 'standard_20f',
        difficultyGrowthFactor: 1, nextRoundHpMultiplier: 1, postBossMultiplier: 1,
        enemies: [], crystalTerrains: [], ownedRelics: [], bossHistory: [], ammoQueue: [],
        activeRunewordEffects: {}, combatRandom: () => 0.99, suppressCombatEffects: true,
        calc_getRecentAverageDamage: () => 0, sys_getCombatBounds: () => ({ left: 0, right: 360 }),
        spawn_createFloatingText: noop, spawn_createParticle: noop, spawn_createShockwave: noop,
    };
}

test('sparse replenishment adds two to minimum, haste but no early shields', t => {
    t.mock.method(Math, 'random', () => 0.99);
    for (const round of [2, 3]) {
        for (const count of [0, 3, 4]) {
            const game = battle(round);
            game.spawn_generateAffixes = () => ['shield'];
            game.enemies = Array.from({ length: count }, () => ({ active: true, hp: 1, pos: { x: 30, y: 350 } }));
            game.spawn_spawnEnemyRowAt(80, { spawnRound: round });
            const spawned = game.enemies.slice(count);
            assert.equal(spawned.length, CONFIG.gameplay.spawnMin + (count <= 3 ? 2 : 0));
            if (count > 3) continue;
            for (const enemy of spawned) {
                assert.ok(enemy.affixes.includes('haste'));
                assert.ok(!enemy.affixes.includes('shield'));
                assert.equal(enemy.shieldCharges, 0);
            }
        }
    }
});

for (const type of ['beta_vein_cluster', 'stasis_vat_barrier', 'self_repair_aegis_wall']) {
    test(type + ' takes kinetic damage and breaks', () => {
        const game = battle(3);
        const terrain = createTerrainEntity(type, 1, 1, { game, roundBaseHp: 100 });
        const hp = terrain.hp;
        assert.ok(hp > 4);
        const wall = type === 'self_repair_aegis_wall';
        if (wall) assert.equal(terrain.aegisState, 'active');
        const hit = resolveProjectileTerrainHit(game, { config: { damage: 4 } }, terrain);
        assert.equal(hit.damage, wall ? 2 : 4);
        assert.equal(terrain.hp, hp - hit.damage);
        assert.ok(resolveProjectileTerrainHit(game, { config: { damage: hp * 3, pyro: 1 } }, terrain).destroyed);
        assert.equal(terrain.active, false);
    });
}

test('real laser damages intersected terrain but not an off-axis control', () => {
    const game = battle(3);
    const blocks = [0, 3].map(col => createTerrainEntity('beta_vein_cluster', col, 1, { game }));
    game.crystalTerrains = blocks;
    const [target, control] = blocks;
    const hp = target.hp;
    game.combat_laser_fire(target.x + target.width / 2, 480, { x: 0, y: -1 }, { damage: 4, laser: 1, isLaser: true });
    assert.ok(target.hp < hp);
    assert.equal(control.hp, hp);
});
