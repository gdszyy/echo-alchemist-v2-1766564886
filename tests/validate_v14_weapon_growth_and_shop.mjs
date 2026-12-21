import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STARTER_LOADOUTS, applyStarterLoadout } from '../src/data/starter_loadouts.js';
import { classifyGrindOutcome, applyMaterialEssenceToBullet, reforgeMainBulletSlot,
    smeltBaseMarbleToEssence, workshopNormalizePersistedState } from '../src/workshop_flow.js';
import { containsTranscendent, generateStageShopInventory, isShelfItemUnlocked } from '../src/data/stage_shop_catalog.js';
import { readRunEconomy } from '../src/data/run_economy_config.js';
import { formatDisclosedOddsRows } from '../src/data/unified_loot_pool.js';
import { renderBulletCardHtml } from '../src/ui/bullet_card.js';
import { MAX_BULLET_ATTR_LAYERS } from '../src/combat/attribute_scaling.js';
import { issueMagazineSlots } from '../src/combat/projectile_recipe.js';

globalThis.window = globalThis;
globalThis.Image = class {};
const { run_shop } = await import('../src/ui/run_shop.js');
const { workshop_system } = await import('../src/ui/workshop_hud.js');

test('three distinct starter magazines equip exactly one permanent bullet per rune column', () => {
    assert.deepEqual(STARTER_LOADOUTS.map(p => p.name), ['重弹连弹包', '穿裂散射包', '元素引燃包']);
    for (const pack of STARTER_LOADOUTS) {
        const game = { round: 1, workshopRun: { id: 'new' } };
        assert.ok(!containsTranscendent(pack));
        assert.ok(applyStarterLoadout(game, pack.id));
        assert.equal(game.starterLoadoutChosen, true);
        assert.equal(game.ammoQueue.length, 3);
        assert.deepEqual(issueMagazineSlots(game.ammoQueue).map(r => r.slotIndex), [0, 1, 2]);
        assert.equal(new Set(game.ammoQueue.map(r => r._workshopOrigin.id)).size, 3);
        assert.deepEqual(game.ammoQueue, game.workshopRun.baseMagazine);
        assert.equal(game.workshopRun.id, 'new');
        game.ammoQueue[0].damage = 0;
        assert.ok(game.workshopRun.baseMagazine[0].damage > 0);
        assert.equal(applyStarterLoadout(game, pack.id), false);
    }
    assert.deepEqual(STARTER_LOADOUTS[0].bullets.map(r => r.damage), [8, 10, 7]);
    assert.ok(STARTER_LOADOUTS[0].bullets.every(r => r.bounce));
    assert.ok(STARTER_LOADOUTS[1].bullets.every(r => r.scatter && r.pierce));
    const ignition = STARTER_LOADOUTS[2].bullets;
    assert.ok(ignition.every(r => !(r.pyro > 0 && r.cryo > 0)));
    assert.deepEqual([ignition[2].lightning, ignition[2].scatter], [3, 1]);
    assert.equal(applyStarterLoadout({}, 'transcendent:wind'), false);
});

test('ordinary results never roll a base, eligible results split 80/20, guaranteed sources bypass RNG', () => {
    const outcomes = [];
    for (let n = 0; n < 100; n++) {
        const roll = n / 100;
        assert.equal(classifyGrindOutcome({ damage: 8 }, { roll }), 'material_essence');
        outcomes.push(classifyGrindOutcome({ multicast: 2 }, { roll }));
    }
    assert.equal(outcomes.filter(x => x === 'material_essence').length, 80);
    assert.equal(outcomes.filter(x => x === 'base_marble').length, 20);
    for (const opts of [{ bossReward: true }, { source: 'boss_pack_choice' }, { reforgeTicket: true },
        { seedRarity: 'epic', roll: 0.19 }]) assert.equal(classifyGrindOutcome({}, opts), 'base_marble');
});

test('infusion caps only the chosen slot, reforge carries 55%, smelting recovers 60%', () => {
    const game = {};
    applyStarterLoadout(game, 'fan');
    const slots = game.workshopRun.baseMagazine;
    const before = structuredClone(slots);
    slots[1] = applyMaterialEssenceToBullet(slots[1], { damage: 6, pierce: 999, pyro: 2, echo: 3, _refine: true });
    assert.deepEqual(slots[0], before[0]);
    assert.deepEqual(slots[2], before[2]);
    assert.equal(slots[1].damage, before[1].damage + 6);
    assert.equal(slots[1].pierce, MAX_BULLET_ATTR_LAYERS);
    assert.equal(slots[1].echo, 1);
    assert.equal(slots[1]._refine, undefined);
    const seed = { damage: 5, bounce: 2 };
    const reforged = reforgeMainBulletSlot({ damage: 20, bounce: 11, pyro: 5 }, seed);
    assert.deepEqual(reforged, { damage: 16, bounce: 8, pyro: 2 });
    assert.deepEqual(seed, { damage: 5, bounce: 2 });
    const essence = smeltBaseMarbleToEssence(seed);
    assert.deepEqual(essence, { damage: 3, bounce: 1 });
});

test('settled workbench keeps ticket outcome on reload and rejects duplicate confirmation', () => {
    const game = { round: 1, workshopRun: {}, ammoQueue: [], marbleQueue: [],
        workshop_renderHud() {}, workshop_syncEditorAvailability() {}, workshop_hideHud() {},
        workshop_resolvePotionBeforeCombat: () => true, phase_startCombatPhase() { this.phase = 'combat'; },
        workshop_finishPackOverlay: workshop_system.workshop_finishPackOverlay };
    applyStarterLoadout(game, 'heavy');
    game.ammoQueue = [{ damage: 5 }, { damage: 3 }];
    game.reforgeTickets = 1;
    game.workshopState = { active: true, packageId: 'test', status: 'ready', marbleTypes: ['white','white'] };
    assert.ok(workshop_system.workshop_markSettled.call(game));
    assert.equal(game.reforgeTickets, 0);
    const state = workshopNormalizePersistedState(structuredClone(game.workshopState));
    assert.deepEqual(state.growthOutcomes, ['base_marble', 'material_essence']);
    game.workshopState = state;
    const next = structuredClone(game.workshopRun.baseMagazine);
    next[1] = reforgeMainBulletSlot(next[1], state.recipes[0]);
    assert.ok(workshop_system.workshop_commitWeaponGrowth.call(game, state, next));
    assert.deepEqual(game.workshopRun.baseMagazine, next);
    assert.deepEqual(game.ammoQueue, next);
    assert.equal(workshop_system.workshop_commitWeaponGrowth.call(game, state, next), false);
});

test('five-axis SVG, five rating stars, rarity, comparison and isolated details', () => {
    const markup = renderBulletCardHtml({ damage: 30, bounce: 9, multicast: 2, explosive: true },
        { showInfoBtn: true, compareTo: { damage: 1 } });
    const chart = markup.match(/<svg class="vbc-pentagon".*?<\/svg>/s)[0];
    assert.equal(chart.match(/<circle /g).length, 5);
    assert.equal(chart.match(/points="([^"]+)"/)[1].split(' ').length, 5);
    assert.equal(markup.match(/<polygon /g).length, 8);
    assert.match(markup, /vbc-rarity-badge">(普通|稀有|史诗|传说|超凡)</);
    assert.match(markup, /vbc-delta is-up/);
    assert.match(markup, /×3/);
    assert.match(markup, /data-vbc-info-btn="true"/);
    assert.match(markup, /vbc-specials-row/);
    assert.doesNotMatch(renderBulletCardHtml({ damage: 2 }), /×1/);
});

test('1000 progressive shelves: 3/5/6/7 slots, zero expansion or transcendent stock', () => {
    let seed = 14;
    const runRng = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
    for (let n = 0; n < 1000; n++) {
        const round = n % 100 + 1;
        const game = { round, runRng };
        const shelf = generateStageShopInventory(game, 99);
        assert.equal(shelf.length, round < 3 ? 3 : round < 6 ? 5 : round < 11 ? 6 : 7);
        const kinds = shelf.map(item => item.kind);
        if (round < 3) assert.deepEqual(kinds, ['combat_potion', 'targeted_marble', 'shop_relic']);
        if (round === 3) assert.ok(kinds.includes('board_layout') || kinds.includes('pinboard_module'));
        assert.equal(kinds.includes('rune'), round >= 3);
        assert.equal(kinds.includes('reforge_ticket'), round >= 6);
        assert.equal(kinds.includes('refinement_catalyst'), round >= 11);
        assert.ok(!kinds.includes('magazine_expand'));
        assert.ok(!containsTranscendent(shelf));
        assert.doesNotMatch(JSON.stringify(shelf), /transcendent:/);
    }
    assert.equal(formatDisclosedOddsRows({}).at(-1).pctText, '0%');
    assert.equal(isShelfItemUnlocked({ round: 2 }, { kind: 'reforge_ticket' }), false);
    assert.equal(readRunEconomy({ runMagazineBonusSlots: 2 }).runMagazineBonusSlots, 0);
});

test('real ticket and catalyst purchases reject failed checkpoints, then apply once', () => {
    const game = { round: 1, runFragments: 200, _runShopSession: { active: true }, ui_renderRunShop() {} };
    applyStarterLoadout(game, 'heavy');
    game.round = 11;
    game.workshopRun.baseMagazine[1].damage = 50;
    game.ammoQueue = structuredClone(game.workshopRun.baseMagazine);
    game.runShopInventory = generateStageShopInventory(game);
    for (const kind of ['reforge_ticket', 'refinement_catalyst']) {
        const idx = game.runShopInventory.findIndex(it => it.kind === kind);
        const balance = game.runFragments;
        const item = game.runShopInventory[idx];
        game.sys_saveRunState = () => false;
        assert.equal(run_shop.ui_buyRunShopItem.call(game, idx), false);
        assert.equal(game.runFragments, balance);
        assert.equal(game.runShopInventory[idx], item);
        game.sys_saveRunState = () => true;
        assert.ok(run_shop.ui_buyRunShopItem.call(game, idx));
        assert.equal(game.runFragments, balance - item.price);
    }
    assert.equal(readRunEconomy(game).reforgeTickets, 1);
    assert.equal(game.workshopRun.baseMagazine[1]._condensed.damage.rank, 1);
    assert.deepEqual(game.workshopRun.baseMagazine, game.ammoQueue);
    assert.equal(containsTranscendent(game.ammoQueue), false);
});
