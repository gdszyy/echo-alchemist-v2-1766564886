import assert from 'node:assert/strict';

const noop = () => {};
globalThis.window = globalThis;
globalThis.addEventListener = noop;
const canvasContext = new Proxy({}, { get: () => () => canvasContext });
globalThis.document = {
    getElementById: () => ({}), addEventListener: noop, querySelector: () => null,
    createElement: () => ({ style: {}, getContext: () => canvasContext }),
};
const { CONFIG } = await import('../src/config.js');
const scaling = await import('../src/combat/attribute_scaling.js');
const damage = await import('../src/combat/damage_calc.js');
const { getRefinementCatalystOffer, catalyzeCondensationWithFragments, previewCondensation } =
    await import('../src/combat/ammo_refinement.js');
const plinko = await import('../src/plinko_fusion.js');
const { game_phase, getEffectiveSelectionReq, seedScarceStarterPinboard, filterAllowedSpecialSlots,
    getAllowedBottomRewardTypes } = await import('../src/game_phase.js');
const { combat_system } = await import('../src/combat_system.js');
const { spawn_system } = await import('../src/spawn_system.js');
const { Vec2 } = await import('../src/entities.js');
const { v154_calcCompoundRoundEnemyHp, v154_calcBossMult } = await import('../src/entities/enemy.js');

const funnel = CONFIG.balance.v12Funnel;
assert.equal(CONFIG.gameplay.baseDamage, 2);
assert.deepEqual(funnel.gachaChamber.starterQuotas, { bounce: 7, damage: 6 });
assert.deepEqual(funnel.gachaChamber.minWhiteByRound.map(entry => entry.minWhite), [22, 20, 18, 17]);
const { baseCount, lateCount, maxPerType, totalCapEarly, totalCapLate } = funnel.gachaChamber.unlockedCategoryQuotas.rareCore;
assert.deepEqual([baseCount, lateCount, maxPerType, totalCapEarly, totalCapLate], [2, 3, 3, 8, 10]);
for (const [index, type] of ['pyro', 'cryo', 'pierce', 'scatter'].entries()) {
    const game = {
        pinboardStarterSeeded: false,
        pegs: Array.from({ length: 48 }, (_, i) => ({
            pos: { x: i, y: 0 }, moduleSlotIdx: 0, modulePegIdx: i,
        })),
    };
    const seed = seedScarceStarterPinboard(game, () => (index + 0.5) / 4);
    assert.equal(seed.guaranteedCount, 6);
    assert.deepEqual(seed.results.map(peg => peg.type), ['bounce', 'bounce', 'bounce', 'damage', 'damage', type]);
    assert.equal(seedScarceStarterPinboard(game).seeded, false);
}
const slots = ['multicast', 'recall', 'split', 'wheel', 'giant'];
for (const [i, count] of [1, 3, 4, 5].entries()) {
    const game = { round: i + 1 };
    assert.deepEqual(filterAllowedSpecialSlots(game, slots), slots.slice(0, count));
    assert.deepEqual(getAllowedBottomRewardTypes(game).sort(), ['explosive', 'overcharge', 'laser'].slice(0, i).sort());
}
for (const [key, expected] of Object.entries({
    runShopFirstOfferRound: 1, runShopVisitDurationRounds: 999, runShopAlwaysAvailable: true,
    runShopRefreshCost: 6, runShopRefreshCostStep: 6, enemyDropFragmentChance: 0.68,
    eliteFragmentDrop: 10, bossFragmentDrop: 30, runShopSkipRelicBonus: 16,
})) assert.equal(CONFIG.gameplay[key], expected, key);
console.log('PASS opening chamber, starter pegs, reward gates and shop');

assert.deepEqual([10, 20, 35, 50, 80].map(scaling.calcVenomFibonacciDamage), [12, 35, 95, 200, 200]);
for (const [key, field, expected] of [
    ['venom', 'dotMultiplier', [1.12, 1.25, 1.4]], ['bounce', 'bounceDmgBonus', [0.1, 0.2, 0.3]],
    ['pierce', 'pierceDmgBonus', [0.1, 0.2, 0.32]],
    ...['pyro', 'cryo', 'scatter', 'lightning'].map(key => [key, key + 'Multiplier', [1, 1.12, 1.25]]),
]) {
    assert.deepEqual([20, 35, 50].map(n => scaling.resolveBulletAttrPerks({ [key]: n })[key][field]), expected);
}
assert.equal(scaling.overflowDamageMult(6), 1.1525);
assert.equal(damage.calcCompoundDepthRamp(3), 0);
assert.ok(damage.calcCompoundDepthRamp(4) > 0);
for (const [key, cap] of Object.entries({ pin: 2.6, cat: 2.4, rxn: 2.6, od: 2.4, vuln: 1.9 })) {
    assert.ok(damage.calcCompoundLayerMult(key, 100, 100) <= cap, key);
}
assert.equal(damage.calcEffectiveBaseDamage(14), 14);
assert.ok(damage.calcEffectiveBaseDamage(50) < 35);
assert.equal(damage.calcPlinkoFusionDampenedGain('pyro', 0, 100, 1), 6);
assert.equal(damage.calcPlinkoFusionDampenedGain('pyro', 0, 6, 3), 4);
console.log('PASS damage knees, compound caps, perks and venom 12/35/95/200');

const baseHp = Array.from({ length: 20 }, (_, i) => damage.calcRoundBaseEnemyHp(i + 1));
assert.deepEqual(baseHp.slice(0, 8), [5, 8, 13, 19, 27, 36, 47, 60]);
assert.ok(baseHp.every((hp, i) => !i || hp > baseHp[i - 1]));
assert.ok(damage.calcCampaignRoundBaseEnemyHp(100, 'campaign_100f') <= 20000);
for (const [round, target] of [[5, 92], [10, 420], [15, 1100], [20, 2600]]) {
    for (let tier = 0; tier <= 3; tier++) {
        const hp = Math.round(damage.calcCompoundBossHp(round, tier));
        assert.ok(Math.abs(hp / target - 1) < 0.05, 'boss R' + round + ' tier ' + tier + ' hp ' + hp);
        assert.equal(hp, Math.round(v154_calcCompoundRoundEnemyHp(round, tier) * v154_calcBossMult(round, tier)));
    }
}

function combatHost() {
    return {
        ...game_phase, ...combat_system, round: 4, width: 375, height: 667,
        phase: 'gathering', playerShield: 1, runMagazineBonusSlots: 2,
        ammoQueue: Array.from({ length: 6 }, () => ({ damage: 8 })),
        ownedRelics: [], combatRandom: () => 0.6, suppressCombatEffects: true, shotIdCounter: 0,
        shotDamageMap: new Map(), burstQueue: [], projectiles: [], enemies: [], sonSwords: [],
        sonSwordQueue: [], swordQis: [], shotDamageHistory: [], activeRunewordEffects: {},
        sys_saveData: noop, ui_updateUI: noop, sys_resetMultiplier: noop, ui_updateRoundDamage: noop, ui_updateDamageStats: noop,
        ui_renderRecipeHUD: noop, combat_skillCharge_onShot: noop, combat_skillCharge_init: noop,
        spawn_createParticle: noop, spawn_createFloatingText: noop, phase_switchPhase(phase) { this.phase = phase; },
        spawn_checkBossRoundFor: () => ({ shouldSpawn: true, isBigBoss: false }),
        spawn_selectBossForRound: () => 'ignis', input_findBreachingEnemy: () => null,
        spawn_spawnBoss: spawn_system.spawn_spawnBoss, spawn_calculateBossHP: spawn_system.spawn_calculateBossHP,
        spawn_applyCompoundBossHp: spawn_system.spawn_applyCompoundBossHp, spawn_compoundTier: spawn_system.spawn_compoundTier,
        calc_getRecentAverageDamage: () => 40, combat_calculatePlayerExpectedDamage: () => 12,
        combatGridTopY: 60, enemyWidth: 36, enemyHeight: 36, relic_runRoundStartHooks: noop,
    };
}
assert.deepEqual([-1, 0, 1.8, 2, 9].map(runMagazineBonusSlots => getEffectiveSelectionReq({ runMagazineBonusSlots })),
    [3, 3, 3, 3, 3]);
const host = combatHost();
host._runPreCombatBuffs = { flatDamageBonus: 2, damageMultBonus: 0.2, shieldGrant: 3, potionPurchasesThisRound: 2 };
assert.equal(host.phase_startCombatPhase(), true);
assert.equal(host.ammoQueue.length, 3);
host.phase_startCombatPhase();
assert.equal(host.playerShield, 4);
for (let i = 0; i < 2; i++) {
    host.combat_fireNextShot(new Vec2(0, -10));
    assert.equal(host.burstQueue.at(-1).recipe.damage, 12);
}
assert.equal(host.ammoQueue[0].damage, 8);
host.phase_finalizeRound();
assert.equal(host.round, 5);
assert.ok(!host._runPreCombatBuffs);
const boss = host.enemies.find(e => e.type === 'boss');
assert.equal(boss.maxHp, 92);
assert.equal(boss.displayHp, boss.maxHp);
assert.ok(boss._bossVolleyScale > 0 && Number.isFinite(boss._bossVolleyScale));
boss._pendingEntrance = false;
boss.pos.y = boss.dropTargetY;
// 五发与开战时同配置的直射弹，不把护盾吸收计作生命损失。
const volleyStart = boss.hp;
for (const shot of host._lastFiredAmmoSnapshot) {
    boss.takeDamage(shot.damage, { config: shot }, true);
}
const turns = boss.maxHp / (volleyStart - boss.hp);
assert.ok(turns >= 2.5 && turns <= 4.5, 'real R5 boss turns ' + turns);
console.log('PASS R5 boss HP loss over a five-shot volley, turns=' + turns.toFixed(2));
const bare = combatHost();
bare.phase_startCombatPhase();
bare.combat_fireNextShot(new Vec2(0, -10));
assert.equal(bare.burstQueue[0].recipe.damage, 8);
console.log('PASS expanded magazine, one-shot shield grant, round buffs and real boss spawn');

const furnace = { round: 5, plinkoFever: { persistentFever: 2, temporaryFever: 1 } };
assert.equal(plinko.addPlinkoPaidPreHeat(furnace).totalFever, 7);
assert.equal(plinko.addPlinkoPaidPreHeat(furnace, -8).persistentFever, 6);
assert.equal(plinko.addPlinkoPaidPreHeat(furnace, 3).active, true);
assert.equal(furnace.plinkoFever.triggerCount, 1);
assert.equal(furnace.plinkoFever.feverDropsResolved, 0);
const campaign = { campaignMode: 'campaign_100f' };
assert.equal(plinko.addPlinkoPaidPreHeat(campaign, 6).active, true);
assert.equal(campaign.plinkoFever.threshold, plinko.PLINKO_FEVER_THRESHOLD);
assert.equal(furnace.plinkoFever.totalFever, 10);
assert.equal(plinko.PLINKO_FEVER_SLOT_CAP, 3);
assert.equal(plinko.PLINKO_FEVER_TOTAL_BONUS_CAP, 14);
const game = { round: 4, _runFurnaceFloorPaid: true };
const input = [0, 2, 0, 1];
assert.deepEqual(plinko.applyPlinkoFeverToBoard(input, null, game).buckets, [1, 2, 1, 1]);
assert.deepEqual(plinko.applyPlinkoFeverToBoard(input).buckets, input);
assert.ok(plinko.buildPlinkoBoardConfig(plinko.readPlinkoTalents(game)).buckets.every(m => m >= 1));
const primaryRecipe = { damage: 3 }, donorRecipe = { damage: 8, pyro: 12 };
const simulation = plinko.simulatePlinkoFusion({ game, primaryRecipe, donorRecipe, rng: () => 0.5 });
assert.ok(simulation.drops.length && simulation.drops.every(drop => drop.multiplier >= 1));
const context = { standalone: true, slots: [{ recipe: primaryRecipe }, { recipe: donorRecipe }] };
assert.equal(plinko.commitPlinkoFusion(game, context, 0, 0, simulation), 'stale');
assert.equal(game._runFurnaceFloorPaid, true);
assert.equal(plinko.commitPlinkoFusion(game, context, 0, 1, simulation), 'ok');
assert.equal(game._runFurnaceFloorPaid, false);
assert.ok(simulation.product.pyro > 0 && simulation.product.pyro <= 6);
assert.equal(simulation.product._refine?.forms, undefined);
assert.ok(plinko.buildPlinkoBoardConfig(plinko.readPlinkoTalents(game)).buckets.includes(0));
console.log('PASS paid preheat, floor, stale commit and successful consumption');

for (const key of scaling.STACKABLE_ATTR_KEYS) {
    const game = { round: 6, runFragments: 325 };
    const recipe = { damage: 2, [key]: 4 };
    assert.equal(getRefinementCatalystOffer(recipe, key, game).eligible, false);
    assert.equal(catalyzeCondensationWithFragments(game, recipe, key).ok, false);
    recipe[key] = 5;
    for (const [index, cost] of [35, 60, 95, 135].entries()) {
        const before = game.runFragments;
        const result = catalyzeCondensationWithFragments(game, recipe, key);
        assert.ok(result.ok, key + ' ' + result.reason);
        assert.equal(result.cost, cost);
        assert.equal(result.remainingFragments, before - cost);
        assert.equal(recipe._condensed[key].rank, index + 1);
        assert.equal(recipe._refinementMastery[key].level, index + 1);
        assert.equal(recipe._refine, undefined);
        assert.ok(!JSON.stringify({ game, recipe }).includes('transcendent:'));
    }
    assert.equal(game.runFragments, 0);
    assert.equal(getRefinementCatalystOffer(recipe, key, game).eligible, false);
}
const poor = { runFragments: 34 };
const recipe = { damage: 5, pyro: 10 };
const original = structuredClone(recipe);
assert.equal(catalyzeCondensationWithFragments(poor, recipe, 'pyro').ok, false);
assert.equal(catalyzeCondensationWithFragments({ runFragments: 999 }, recipe, 'transcendent:pyro').ok, false);
assert.deepEqual(recipe, original);
assert.equal(poor.runFragments, 34);
assert.equal(previewCondensation(recipe, 'pyro').product.pyro, 6);
console.log('PASS fragment catalyst, 9 attributes × 4 ranks, zero transcendent unlocks');
