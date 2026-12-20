import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG, getRelicGiftFragments, POTION_SPELL_DB, RELIC_DB, RELIC_ECHO_RULE, SKILL_DB } from '../src/config.js';
import { relicImpactText, relicProtocolCanTrigger, relicUnavailableReason } from '../src/relic_choices.js';
import {
    MARBLE_AFFINITY_PASSIVES, bounceHitMult, burnMult, calcAttributeProtocolBonus,
    calcDoomsdayTimerDamage, calcGreedyWheelNextChance, countRelic, explosionMult,
    frozenHitMult, laserWidthMult, mirrorMagazineRarityBonus, relicSkillCap, venomLayers, venomTickMult,
} from '../src/relic_passives.js';
import { applyFiringModifiers } from '../src/combat/emplacement_recipe.js';
import { resolveBulletAttrPerks } from '../src/combat/attribute_scaling.js';
import { applyRelicEcho } from '../src/relic_echo.js';
import { Vec2 } from '../src/utils/math_utils.js';

globalThis.window ??= {};
const { shop_system } = await import('../src/ui/shop.js');
const { run_shop } = await import('../src/ui/run_shop.js');
const { game_phase, buildCombatAimGuides } = await import('../src/game_phase.js');
const { game_system } = await import('../src/game_system.js');
const { combat_system } = await import('../src/combat_system.js');
const { calc_utils } = await import('../src/calc_utils.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { CollisionSystem } = await import('../src/combat/collision.js');

const noop = () => {};
const catalog = new Map(RELIC_DB.map(relic => [relic.id, relic]));
const affinityIds = [
    'pyro_stone', 'cryo_stone', 'lightning_stone', 'tactical_kit_pierce', 'tactical_kit_scatter',
    'tactical_kit_damage', 'explosive_ammo', 'optical_lens', 'prism_shard', 'russian_doll',
    'stars_shines', 'surge_bounce', 'surge_echo', 'surge_venom',
];
const otherIds = [
    'gigantism_relic', 'pink_slime', 'energy_shield', 'pinboard_second_row', 'alchemist_powder_tube',
    'guardian_barrier', 'fate_reroll_token', 'relic_reroll_seal', 'relic_gravity_core',
    'relic_chrono_shard', 'relic_phoenix_feather', 'relic_sage_apothecary', 'smuggler_pouch_common',
    'smuggler_chest_rare', 'smuggler_vault_epic', 'smuggler_sanctum_legendary', 'desperation_blade',
    'hunter_instinct', 'rune_resonance_core', 'rune_siphon', 'opening_salvo', 'thunder_coil',
    'ember_fuse', 'mirror_magazine', 'doomsday_timer', 'echo_reverberation', 'element_injector',
    'attribute_protocol', 'mortal_burst', 'corridor_arc', 'chaos_pact', 'greedy_wheel',
];

function close(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-8, `expected ${expected}, received ${actual}`);
}

function actor(ownedRelics = [], extra = {}) {
    return {
        ownedRelics, phase: 'combat', round: 3, width: 400, height: 700, enemies: [],
        ammoQueue: [], burstQueue: [], shotIdCounter: 1, _roundFirstShotId: null,
        shotDamageMap: new Map(), runeGrid: Array(9).fill(null), runeInventory: [],
        runFragments: 0, runeGifts: [], _grantRunesByRarity(rarity, count) { this.runeGifts.push([rarity, count]); },
        ui_renderRecipeHUD: noop, suppressCombatEffects: true, combatRandom: () => 0.99,
        ...extra,
    };
}

function pickup(game, id) {
    assert.equal(shop_system.ui_selectRelic.call(game, catalog.get(id), { skipClose: true }), true, id);
}

function modified(game, recipe, remaining = [], opening = true) {
    const final = { damage: 100, ...recipe };
    applyFiringModifiers(game, final, remaining, opening);
    return final;
}

function fire(game) {
    game.burstQueue.length = 0;
    combat_system.combat_fireNextShot.call(game, new Vec2(0, -1));
    return game.burstQueue.map(shot => shot.recipe);
}

function target(x, extra = {}) {
    return {
        active: true, pos: new Vec2(x, 200), width: 20, height: 20, temp: 0,
        hp: 1000, maxHp: 1000, hits: [], affixes: [], applyTemp: noop,
        takeDamage(damage) {
            this.hits.push(damage);
            this.hp -= damage;
            this.active = this.hp > 0;
            return { hpDamage: damage, actualDamage: damage, killed: !this.active };
        },
        ...extra,
    };
}

const roundStart = game => combat_system.relic_runRoundStartHooks.call(game);
const projectile = (game, config) => new Projectile(100, 200, new Vec2(-5, 0), { damage: 100, ...config }, false, 1, false, game);

test('catalog covers all current IDs without duplicates, including the 14 affinities', () => {
    assert.equal(catalog.size, RELIC_DB.length);
    assert.deepEqual([...catalog.keys()].sort(), [...affinityIds, ...otherIds].sort());
    assert.deepEqual(RELIC_DB.filter(r => r.effect === 'unlock_marble').map(r => r.id).sort(), [...affinityIds].sort());
    assert.deepEqual(Object.keys(MARBLE_AFFINITY_PASSIVES).sort(), [...affinityIds].sort());
});

for (const relic of RELIC_DB) {
    test(`${relic.id}: description, card, pickup and stack cap`, () => {
        const game = actor();
        const text = relicImpactText(game, relic);
        assert.ok(relic.desc.trim());
        assert.ok(text.trim());
        assert.doesNotMatch(text, /undefined|NaN|未说明的弹数/);
        pickup(game, relic.id);
        assert.equal(countRelic(game, relic.id), 1);
        if (relic.effect === 'unlock_marble') {
            const passive = MARBLE_AFFINITY_PASSIVES[relic.id];
            assert.ok(passive.shortDesc.trim());
            assert.ok(text.includes(passive.shortDesc) && relic.desc.includes(passive.shortDesc));
            assert.ok(text.includes(getRelicGiftFragments() + ' 局内碎片'));
            assert.equal(game.runFragments, getRelicGiftFragments());
            assert.ok(game.unlockedWeights[relic.marbleType] > 0);
            assert.deepEqual(game.guaranteedNextRound, [relic.marbleType]);
        }
        if (relic.effect === 'grant_runes') assert.deepEqual(game.runeGifts, [[relic.grantRarity, 2]]);
        if (relic.effect === 'unlock_skill') assert.ok(SKILL_DB.some(skill => skill.id === relic.skillId));
        game.ownedRelics = Array(relic.maxStacks).fill(relic.id);
        assert.equal(relicUnavailableReason(game, relic), 'max_stacks');
    });
}

test('attribute_protocol counts current + remaining, applies 8% per own kind and includes the final shot', () => {
    const game = actor(['attribute_protocol']);
    const shot = { cryo: 2, pyro: 1 };
    const rest = [{ cryo: 4 }, { pierce: 2 }];
    assert.deepEqual(calcAttributeProtocolBonus(game, shot, rest), { distinctCount: 3, selfKinds: 2, mult: 1.16 });
    close(modified(game, shot, rest).damage, 116);
    close(modified(game, shot).damage, 100);
    const last = { ...shot, laser: 1, damage: 100 };
    assert.equal(relicProtocolCanTrigger(actor(), [last]), true);
    assert.equal(relicProtocolCanTrigger(actor(), [shot, { cryo: 1 }]), false);
    game.ammoQueue = [last];
    close(fire(game)[0].damage, 124);
    assert.equal(last.damage, 100);
});

test('mirror_magazine improves rarity without appending a live or charged round', () => {
    const base = [{ damage: 10 }, { damage: 20, pyro: 5, nestedPayload: { damage: 9 } }, { damage: 1 }];
    const snapshot = structuredClone(base);
    const game = actor([], { ammoQueue: base, workshopRun: { baseMagazine: base } });
    assert.equal(relicUnavailableReason(game, catalog.get('mirror_magazine')), null);
    assert.equal(mirrorMagazineRarityBonus(game), 0);
    pickup(game, 'mirror_magazine');
    assert.equal(mirrorMagazineRarityBonus(game), 0.06);
    assert.deepEqual(game.ammoQueue, snapshot);
    pickup(game, 'mirror_magazine');
    assert.equal(mirrorMagazineRarityBonus(game), 0.06);
    assert.deepEqual(game.ammoQueue, snapshot);
    assert.deepEqual(game.workshopRun.baseMagazine, snapshot);
    const charged = actor(['mirror_magazine'], { _chargedAmmoQueue: structuredClone(base) });
    pickup(charged, 'mirror_magazine');
    assert.deepEqual(charged._chargedAmmoQueue, snapshot);
    const pending = actor([], { phase: 'gathering', ammoQueue: base });
    pickup(pending, 'mirror_magazine');
    assert.deepEqual(base, snapshot);
});

test('element_injector preserves all ammunition and only boosts the opening shot', () => {
    const queue = [{ damage: 4, pyro: 1 }, { damage: 5, pyro: 10, cryo: 2 }, { damage: 7, pierce: 3 }];
    const snapshot = structuredClone(queue);
    const game = actor([], { ammoQueue: queue });
    pickup(game, 'element_injector');
    assert.equal(game.ammoQueue, queue);
    assert.deepEqual(queue, snapshot);
    const first = fire(game)[0];
    assert.equal(first.pyro, 5);
    assert.equal(first.pierce, 2);
    assert.deepEqual(queue, snapshot.slice(1));
    assert.equal(fire(game)[0].pierce, undefined);
});

test('echo_reverberation backfills live, charged and base queues once, including shared objects', () => {
    const shared = { damage: 4 };
    const prior = applyRelicEcho({ pyro: 12 });
    const game = actor([], {
        ammoQueue: [shared, { damage: 3 }],
        _chargedAmmoQueue: [shared, { cryo: 10 }],
        workshopRun: { baseMagazine: [prior, { wind: 20 }] },
    });
    assert.deepEqual([RELIC_ECHO_RULE.threshold, RELIC_ECHO_RULE.bonusRatio, RELIC_ECHO_RULE.minBonus], [4, 0.25, 2]);
    pickup(game, 'echo_reverberation');
    assert.equal(shared.damage, 6);
    assert.equal(game.ammoQueue[1].damage, 3);
    assert.equal(game._chargedAmmoQueue[1].cryo, 13);
    assert.equal(prior.pyro, 15);
    assert.equal(game.workshopRun.baseMagazine[1].wind, 25);
});

test('fate_reroll_token: actual shop button is free once per visit, then paid and persisted', t => {
    const cost = CONFIG.gameplay.runShopRefreshCost;
    const game = actor([], {
        ...run_shop, _runShopSession: { id: 12, active: true },
        runShopInventory: [{ kind: 'rune', name: '符文', price: 12 }],
        saves: [], sys_saveRunState() { this.saves.push([this.runShopRefreshes, this.runFragments]); return true; },
    });
    const originalDocument = globalThis.document;
    t.after(() => {
        if (originalDocument === undefined) delete globalThis.document;
        else globalThis.document = originalDocument;
    });
    let click;
    const overlay = {
        querySelectorAll: () => [],
        querySelector(selector) {
            if (selector !== '#run-shop-refresh-btn') return null;
            return { addEventListener(type, handler) { if (type === 'click') click = handler; } };
        },
    };
    const offer = { style: {}, setAttribute: noop, querySelector: () => null };
    globalThis.document = { getElementById: id => id === 'run-shop-offer-overlay' ? offer : overlay };
    const offerButton = () => {
        game.ui_offerRunShop();
        return offer.innerHTML.match(/<button id="run-shop-offer-open".*?<\/button>/)[0];
    };
    const render = () => {
        click = null;
        game.ui_renderRunShop();
        return overlay.innerHTML.match(/<button id="run-shop-refresh-btn".*?<\/button>/)[0];
    };
    assert.match(offerButton(), /aria-disabled="true"/);
    assert.match(render(), /aria-disabled="true"/);
    assert.equal(click, null);
    assert.equal(relicUnavailableReason(game, catalog.get('fate_reroll_token')), null);
    pickup(game, 'fate_reroll_token');
    assert.match(offerButton(), /aria-disabled="false"/);
    assert.match(render(), /aria-disabled="false".*免费刷新.*0 碎片/);
    const freeClick = click;
    freeClick();
    freeClick();
    assert.deepEqual(game.saves, [[1, 0]]);
    assert.ok(game.runShopInventory.length > 0);
    assert.match(render(), /aria-disabled="true"/);
    game.runFragments = cost * 2;
    assert.doesNotMatch(render(), /免费刷新/);
    click();
    assert.deepEqual(game.saves, [[1, 0], [2, 0]]);
    game._runShopSession = { id: 13, active: true };
    assert.doesNotMatch(render(), /免费刷新/);
    game_system.sys_activateRunShopVisit.call(game, 8);
    assert.match(render(), /免费刷新/);
});

test('alchemist_powder_tube adds 3 before the final 10% per stack', () => {
    const game = actor();
    for (let i = 1; i <= 3; i++) {
        pickup(game, 'alchemist_powder_tube');
        assert.equal(game.flatDamageBonus, 3 * i);
        close(modified(game, {}).damage, (100 + 3 * i) * (1 + 0.1 * i));
    }
});

test('guardian_barrier grants shield immediately and regenerates at 3/2-round intervals with caps', () => {
    const game = actor();
    pickup(game, 'guardian_barrier');
    assert.equal(game.playerShield, 5);
    for (const [stacks, period, cap] of [[1, 3, 5], [2, 2, 8]]) {
        game.ownedRelics = Array(stacks).fill('guardian_barrier');
        game.playerShield = cap - 1;
        game.round = period - 1;
        roundStart(game);
        assert.equal(game.playerShield, cap - 1);
        game.round = period;
        roundStart(game);
        assert.equal(game.playerShield, cap);
        game.round += period;
        roundStart(game);
        assert.equal(game.playerShield, cap);
    }
});

test('pink_slime and gigantism_relic use actual peg contacts and stack in grind order', () => {
    const game = actor([], { phase: 'gathering' });
    const grind = (hits, pink) => calc_utils.calc_compileCollectionToRecipe.call(game,
        { type: 'white' }, [{ type: 'damage', level: 9 }], 0, { _totalPegHits: hits, _pinkPegHits: pink }).damage;
    pickup(game, 'gigantism_relic');
    assert.ok(game.marbleSizeBonus > 0);
    assert.equal(grind(9, 0), 11);
    assert.equal(grind(10, 0), 14);
    pickup(game, 'pink_slime');
    assert.equal(game.pinkPegCount, 3);
    assert.equal(grind(9, 3), 14);
    pickup(game, 'pink_slime');
    assert.equal(game.pinkPegCount, 6);
    assert.equal(grind(10, 3), 20);
});

// Keep real damage resolution and deterministic targets; no rendering or global audio.
function impact(ids, config = {}, options = {}) {
    const enemy = target(100, { temp: options.temp || 0 });
    const neighbor = target(100 + (options.distance ?? 40));
    const game = actor(ids, {
        ...combat_system,
        enemies: [enemy, neighbor], combatRandom: () => options.roll ?? 0.99,
        combat_skillCharge_onHit: noop,
        combat_recordDamage: noop, combat_triggerChromaticAberration: noop,
        combat_triggerHitstop: noop, combat_triggerBigDamageSlowMo: noop, triggerScreenShake: noop,
        spawn_createImpactBlast: noop, spawn_createParticle: noop, spawn_createShockwave: noop,
        spawn_createFloatingText: noop, spawn_createProjectileExplosion: noop,
        combat_applyExplosionKnockback(x, y, radius) { this.radius = radius; },
    });
    // A low-tier recipe avoids independent high-HP perks. Supply the 100 damage
    // through the combat override so percentage deltas are directly observable.
    const shot = projectile(game, { damage: 1, ...config });
    if (options.afterPierce) shot.piercesLeft = shot.maxPierces - 1;
    combat_system.combat_damageEnemy.call(game, enemy, shot, 100);
    return { hits: enemy.hits, splash: neighbor.hits, radius: game.radius };
}

test('pyro_stone increases burning damage, cryo_stone only amplifies frozen targets', () => {
    assert.equal(burnMult(actor(['pyro_stone'])), 1.25);
    const hot = { temp: 150 };
    const base = impact([], { pyro: 3 }, hot);
    assert.ok(base.hits[1] > 0);
    close(impact(['pyro_stone'], { pyro: 3 }, hot).hits[1], base.hits[1] * 1.25);
    assert.equal(frozenHitMult(actor(['cryo_stone']), { frozenTurns: 1 }), 1.18);
    close(impact(['cryo_stone'], {}, { temp: -60 }).hits[0], 118);
    close(impact(['cryo_stone']).hits[0], 100);
});

test('enemy turn applies half cooling and 20% more venom damage', () => {
    function processTurn(ids) {
        const enemy = target(100, { temp: 20, venomDamage: 10, startTurnAction: noop });
        game_phase.phase_enemy_processTurn.call(actor(ids), enemy);
        return [enemy.temp, enemy.hits];
    }
    assert.deepEqual(processTurn([]), [15, [10]]);
    assert.deepEqual(processTurn(['pyro_stone', 'surge_venom']), [17.5, [12]]);
});

test('tactical_kit_pierce and surge_bounce add durability only to matching projectiles', () => {
    const game = actor(['tactical_kit_pierce', 'surge_bounce']);
    const config = { pierce: 1, bounce: 1 };
    const plain = projectile(actor(), config);
    const boosted = projectile(game, config);
    assert.equal(boosted.maxPierces, plain.maxPierces + 1);
    assert.equal(boosted.maxBounces, plain.maxBounces + 2);
    assert.equal(projectile(game, {}).maxPierces, 0);
    assert.equal(projectile(game, {}).maxBounces, 0);
    assert.deepEqual([0, 1, 2, 3, 4].map(n => bounceHitMult(game, n)), [1, 1.15, 1.15, 1.15, 1]);
    close(impact([], { pierce: 1 }, { afterPierce: true }).hits[0], 65);
    close(impact(['tactical_kit_pierce'], { pierce: 1 }, { afterPierce: true }).hits[0], 77);
});

test('tactical_kit_scatter adds one pellet and boosts only child damage', () => {
    const ids = ['tactical_kit_scatter'];
    const guides = owned => buildCombatAimGuides(actor(owned), new Vec2(200, 600), new Vec2(0, -1), { scatter: 1 });
    assert.equal(guides(ids).length, guides([]).length + 1);
    close(impact(ids, { isScatterChild: true }).hits[0], 120);
    close(impact(ids).hits[0], 100);
});

test('tactical_kit_damage and prism_shard use final damage multipliers at 1, 2 and 4 kinds', () => {
    close(modified(actor(['tactical_kit_damage']), {}).damage, 112);
    const prism = actor(['prism_shard']);
    close(modified(prism, { pyro: 9 }).damage, 100);
    close(modified(prism, { pyro: 9, echo: 1 }).damage, 125);
    close(modified(prism, { pyro: 9, echo: 1, venom: 2, scatter: 2 }).damage, 140);
});

test('explosive_ammo extends blast range and increases actual splash by 25%', () => {
    const ids = ['explosive_ammo'];
    assert.equal(explosionMult(actor(ids)), 1.25);
    const config = { explosive: 1 };
    const baseline = impact([], config);
    const boosted = impact(ids, config, { distance: 110 });
    assert.equal(boosted.radius, 125);
    assert.deepEqual(impact([], config, { distance: 110 }).splash, []);
    close(boosted.splash[0], baseline.splash[0] * 1.25);
});

test('optical_lens widens the beam and caps the penetration ramp at +75%', () => {
    const game = actor(['optical_lens'], { enemies: Array.from({ length: 7 }, (_, i) => target(50 + i * 40)) });
    assert.equal(laserWidthMult(game), 1.35);
    const hits = [];
    game.combat_damageEnemy = (_, shot) => hits.push(shot.config.damage);
    CollisionSystem.combat_laser_processPenetration.call(game,
        new Vec2(0, 200), new Vec2(350, 200), { damage: 100, laser: 1 });
    assert.equal(hits.length, 7);
    hits.forEach((dmg, i) => close(dmg, 100 * 0.5 ** i * (1 + Math.min(5, i) * 0.15)));
});

test('russian_doll and stars_shines grant one half-damage echo and two combo points only on opening', () => {
    const game = actor(['russian_doll', 'stars_shines'], { ammoQueue: [{ damage: 12 }, { damage: 8 }] });
    const shots = fire(game);
    assert.equal(shots.length, 2);
    assert.equal(shots.find(shot => shot._isEchoChild).damage, 6);
    assert.equal(game.pinballLedger.chain, 2);
    assert.equal(game.pinballLedger.comboPoints, 2);
    assert.equal(game.scoreMultiplier, 1.5);
    assert.equal(fire(game).length, 1);
    assert.equal(game.pinballLedger.chain, 2);
});

test('surge_echo adds 15 percentage points to both chance and inheritance', () => {
    const echoes = (ids, roll) => {
        const game = actor(ids, { combatRandom: () => roll });
        projectile(game, { echo: 1 })._tryTriggerEchoBullet();
        return game.burstQueue.map(item => item.recipe.damage);
    };
    assert.deepEqual(echoes([], 0.50), []);
    assert.deepEqual(echoes([], 0.44), [50]);
    assert.deepEqual(echoes(['surge_echo'], 0.59), [65]);
    assert.deepEqual(echoes(['surge_echo'], 0.60), []);
});

test('surge_venom rounds up positive extra layers and increases tick damage', () => {
    const game = actor(['surge_venom']);
    assert.deepEqual([0, 1, 4, 5, 12].map(n => venomLayers(game, n)), [0, 2, 5, 7, 15]);
    assert.equal(venomTickMult(game), 1.2);
    assert.equal(venomTickMult(actor()), 1);
});

function firstChain(ids, roll, state) {
    // A discharged source can start a chain but can't be chosen as a return target.
    const source = target(50, { active: false });
    const other = target(100);
    const pending = [];
    const game = actor(ids, {
        enemies: [source, other], combatRandom: () => roll, combatSchedule: callback => pending.push(callback),
        combat_lightningVenom_createProcKey: () => 'test', spawn_createParticle: noop, combat_recordDamage: noop,
        combat_runeword_elementalFusion_check: noop, combat_lightning_triggerChain: combat_system.combat_lightning_triggerChain,
    });
    game.combat_lightning_triggerChain(source, 100, [], 1, 1, 0, false, state);
    pending.shift()?.();
    return other.hits;
}

test('lightning_stone adds 15 percentage points and amplifies actual chain damage by 20%', () => {
    const base = CONFIG.mechanics.lightning.baseChainChance;
    assert.deepEqual(firstChain([], base + 0.14), []);
    assert.deepEqual(firstChain(['lightning_stone'], base + 0.14), [120]);
    assert.deepEqual(firstChain(['lightning_stone'], base + 0.15), []);
});

test('thunder_coil converts each layer to lightning, a guaranteed chain and 25% damage', () => {
    const shot = modified(actor(['thunder_coil']), { multicast: 2, lightning: 1 });
    assert.equal(shot.multicast, 0);
    assert.equal(shot.lightning, 3);
    assert.equal(shot._guaranteedLightningChains, 2);
    assert.equal(shot._thunderCoilDmgBonus, 0.5);
    assert.deepEqual(firstChain(['thunder_coil'], 0.99, shot), [150]);
    assert.equal(shot._guaranteedLightningChains, 1);
});

test('corridor_arc strikes both inclusive 72px edges with a guaranteed chain, not the middle', t => {
    t.mock.method(Math, 'random', () => 0.999);
    const enemies = [72, 73, 327, 328].map(x => target(x));
    const chains = [];
    const game = actor(['corridor_arc'], {
        enemies, ammoQueue: [{ damage: 20 }],
        combat_lightning_triggerChain(...args) { chains.push(args); },
    });
    roundStart(game);
    assert.deepEqual(enemies.map(e => e.hits.length), [1, 0, 0, 1]);
    assert.deepEqual(chains.map(args => args[0].pos.x), [72, 328]);
    assert.ok(chains.every(args => args[5] === 1 && args[7]._guaranteedLightningChains === 1));
    const shot = projectile(game, {});
    shot._applyMove(new Vec2(-100, 0), game.width, game.height, noop);
    assert.equal(shot.config.lightning, 1);
    shot._applyMove(new Vec2(400, 0), game.width, game.height, noop);
    assert.equal(shot.config.lightning, 2);
});

test('doomsday_timer uses the larger round/HP damage and schedules a follow-up on kill', t => {
    assert.equal(calcDoomsdayTimerDamage(3, { maxHp: 100 }), 36);
    assert.equal(calcDoomsdayTimerDamage(3, { maxHp: 1000 }), 200);
    assert.equal(calcDoomsdayTimerDamage(3, { maxHp: 1000, type: 'boss' }), 80);
    const enemies = [target(100, { hp: 20 }), target(200, { isBoss: true })];
    const delayed = [];
    t.mock.method(Math, 'random', () => 0);
    t.mock.method(globalThis, 'setTimeout', callback => delayed.push(callback));
    roundStart(actor(['doomsday_timer'], { enemies }));
    assert.deepEqual(enemies[0].hits, [200]);
    assert.equal(delayed.length, 1);
    delayed[0]();
    assert.deepEqual(enemies[1].hits, [80]);
});

test('ember_fuse lowers the explosion threshold by 35° and amplifies explosion damage', () => {
    const config = { pyro: 3 };
    const perk = resolveBulletAttrPerks(config).pyro;
    const threshold = Math.max(60, perk.explodeThreshold - 35);
    const at = impact(['ember_fuse'], config, { temp: threshold, roll: 0 });
    const above = impact(['ember_fuse'], config, { temp: threshold + 1, roll: 0 });
    assert.equal(at.radius, undefined);
    assert.equal(above.radius, CONFIG.mechanics.pyro.radius);
    assert.equal(above.hits.length, 3);
    close(above.hits[2], above.hits[1] * CONFIG.mechanics.pyro.damageMult * 1.2);
    const boosted = impact(['ember_fuse', 'explosive_ammo'], config, { temp: threshold + 1, roll: 0 });
    close(boosted.hits[2], above.hits[2] * 1.25);
    close(boosted.radius, above.radius * 1.25);
});

test('mirror_magazine echoes the opener once per round without growing the magazine', () => {
    const base = [{ damage: 10 }, { damage: 20 }, { damage: 30 }];
    const game = actor(['mirror_magazine'], {
        workshopRun: { baseMagazine: base }, ui_updateUI: noop, sys_resetMultiplier: noop,
        combat_skillCharge_init: noop, phase_switchPhase(phase) { this.phase = phase; },
    });
    for (const round of [2, 3]) {
        game.phase = 'gathering';
        game.round = round;
        game.ammoQueue = base;
        assert.equal(game_phase.phase_startCombatPhase.call(game), true);
        assert.deepEqual(game.ammoQueue.map(r => r.slotIndex), [0, 1, 2]);
        const shots = fire(game);
        const mirrors = shots.filter(r => r._mirrorMagazineEcho);
        assert.equal(mirrors.length, 1);
        close(mirrors[0].damage, shots.find(r => !r._isEchoChild).damage * 0.65);
        assert.equal(fire(game).some(r => r._mirrorMagazineEcho), false);
        assert.deepEqual(base, [{ damage: 10 }, { damage: 20 }, { damage: 30 }]);
    }
});

test('rune_siphon and rune_resonance_core add distinct hit/kill charges and one real SP slot', t => {
    t.mock.method(Math, 'random', () => 0.99);
    const charge = (ids, kill) => {
        const game = actor(ids, { combat_skillCharge_add(amount) { this.received = amount; } });
        combat_system.combat_skillCharge_onHit.call(game, 0, 0, kill);
        return game.received;
    };
    const siphon = ['rune_siphon'];
    close(charge(siphon, false) - charge([], false), 0.04);
    close(charge(siphon, true) - charge([], true), 0.10);
    close(charge(['rune_resonance_core'], true) - charge([], true), 0.15);
    close(charge(['rune_resonance_core'], false), charge([], false));
    close(charge([...siphon, 'rune_resonance_core'], true) - charge([], true), 0.25);
    const cap = CONFIG.gameplay.maxSkillPoints;
    const game = actor(siphon, {
        firstSkillChargeUnlocked: true, skillPoints: cap, skillChargeActualValue: 1,
        combat_skillCharge_syncLegacyState: combat_system.combat_skillCharge_syncLegacyState,
    });
    assert.equal(relicSkillCap(game, cap), cap + 1);
    assert.equal(combat_system.combat_skillCharge_tryAward.call(game), 1);
    assert.equal(game.skillPoints, cap + 1);
    game.skillChargeActualValue = 1;
    assert.equal(combat_system.combat_skillCharge_tryAward.call(game), 0);
});

test('rune_resonance_core buffs shots only in the round of a successful active skill', () => {
    const game = actor(['rune_resonance_core'], {
        skillPoints: 0, combat_skillDispatch: noop, combat_getSkillLevel: () => 1,
        combat_playSkillCastVFX: noop, ui: { updateSkillPoints: noop, updateSkillBar: noop },
    });
    const skill = SKILL_DB.find(s => s.id === 'skill_gravity_well');
    combat_system.combat_activateSkill.call(game, skill);
    close(modified(game, {}).damage, 100);
    game.skillPoints = skill.cost;
    assert.equal(combat_system.combat_activateSkill.call(game, skill).ok, true);
    close(modified(game, {}).damage, 120);
    close(modified(game, {}, [], false).damage, 120);
    game.round++;
    close(modified(game, {}).damage, 100);
});

test('relic_sage_apothecary boosts the current round and spends +2 on the next actual shot, not its preview', () => {
    const relic = catalog.get('relic_sage_apothecary');
    assert.equal(relic.potionBonusCharges, 1);
    assert.equal(relic.failRefundRatio, 0.75);
    const game = actor([relic.id], {
        preparedPotionSpell: { potionId: POTION_SPELL_DB[0].id, charges: 1 },
        combat_applyPotionSpell: () => true,
        ammoQueue: [{ damage: 100, pyro: 1, cryo: 3 }, { damage: 100, cryo: 3 }],
    });
    combat_system.combat_activatePotionSpell.call(game);
    assert.equal(game.preparedPotionSpell.charges, 0);
    assert.equal(modified(game, game.ammoQueue[0]).cryo, 5);
    const first = fire(game)[0];
    close(first.damage, 135);
    assert.equal(first.cryo, 5);
    assert.equal(first.pyro, 1);
    const second = fire(game)[0];
    close(second.damage, 135);
    assert.equal(second.cryo, 3);
    game.round++;
    close(modified(game, {}).damage, 100);
});

test('smuggler_pouch_common grants every fourth round and smuggler_chest_rare once per elite or boss', () => {
    const game = actor(['smuggler_pouch_common', 'smuggler_chest_rare']);
    for (game.round = 1; game.round <= 8; game.round++) {
        roundStart(game);
        assert.equal(game.runeGifts.length, Math.floor(game.round / 4));
    }
    for (const type of ['normal', 'elite', 'boss']) {
        const enemy = { type };
        combat_system.combat_grantSmugglerKillRune.call(game, enemy);
        combat_system.combat_grantSmugglerKillRune.call(game, enemy);
    }
    assert.deepEqual(game.runeGifts, [['common', 1], ['common', 1], ['rare', 1], ['rare', 1]]);
});

test('epic vault and legendary sanctum count activated words, not effect keys or matching axes', () => {
    const game = actor([], { _activeRunewordIds: new Set(['fire', 'ice']), activeRunewordEffects: { other: true } });
    pickup(game, 'smuggler_vault_epic');
    close(modified(game, {}).damage, 120);
    pickup(game, 'smuggler_sanctum_legendary');
    close(modified(game, {}).damage, 150);
    game._activeRunewordIds.clear();
    close(modified(game, {}).damage, 100);
});

test('greedy_wheel cashes out multicast, rolls 70/55/40/25% and stops after four extra shots', t => {
    const game = actor(['greedy_wheel']);
    const recipe = modified(game, { multicast: 2 });
    assert.equal(recipe.damage, 200);
    assert.equal(recipe.multicast, 0);
    assert.equal(recipe._greedyWheelChance, 0.70);
    let roll;
    t.mock.method(Math, 'random', () => roll);
    const chances = [0.70, 0.55, 0.40, 0.25];
    const shot = { recipe, vel: new Vec2(0, -1), type: 'greedy_wheel_roll', greedyWheelChainCount: 0 };
    for (const [i, chance] of chances.entries()) {
        assert.equal(calcGreedyWheelNextChance(i), chance);
        roll = chance;
        game_phase.phase_handleGreedyWheelQueueEvent.call(game, shot);
        assert.equal(game.burstQueue.length, 0);
        roll = chance - 0.001;
        game_phase.phase_handleGreedyWheelQueueEvent.call(game, shot);
        shot.greedyWheelChainCount = game.burstQueue.shift().greedyWheelChainCount;
        assert.equal(shot.greedyWheelChainCount, i + 1);
    }
    assert.equal(calcGreedyWheelNextChance(4), 0);
    game_phase.phase_queueGreedyWheelPrelude.call(game, shot, 0, 0);
    assert.equal(game.burstQueue.length, 0);
});

test('desperation_blade is offerable in safety and scales with nearest active row 0–4', () => {
    const game = actor([], { defeatLineY: 500, enemyHeight: 50, _calcDesperationMult: game_system._calcDesperationMult });
    assert.equal(relicUnavailableReason(game, catalog.get('desperation_blade')), null);
    pickup(game, 'desperation_blade');
    const expected = [1.65, 1.45, 1.30, 1.18, 1.10, 1];
    for (const [row, mult] of expected.entries()) {
        game.enemies = [target(120, { active: false, pos: new Vec2(120, 500) }),
            target(100, { pos: new Vec2(100, 500 - row * 50) })];
        close(game._calcDesperationMult(), mult);
        assert.equal(modified(game, {}).damage, Math.ceil(100 * mult));
    }
});

test('energy_shield, second row, opening_salvo and chaos_pact preserve existing effects', () => {
    const game = actor();
    pickup(game, 'energy_shield');
    assert.equal(game.hasCombatWall, true);
    pickup(game, 'pinboard_second_row');
    assert.equal(game.unlockedModuleSlots, 10);
    assert.equal(game.currentModuleLayout.filter(Boolean).length, 5);
    pickup(game, 'opening_salvo');
    const opening = modified(game, {});
    assert.equal(opening.damage, 125);
    assert.equal(opening.multicast, 2);
    assert.equal(modified(game, { wind: 1 }).multicast, undefined);
    pickup(game, 'chaos_pact');
    assert.deepEqual(game.runeGifts, [['rare', 3]]);
    assert.equal(modified(game, {}, [], false).damage, 200);
});

test('hunter_instinct focuses the weakest enemy and mortal_burst affects nearby targets once', t => {
    t.mock.method(Math, 'random', () => 0.99);
    close(impact(['hunter_instinct']).hits[0], 125);
    const dead = target(100, { active: false, maxHp: 200 });
    const near = target(130);
    const far = target(250);
    const game = actor(['mortal_burst'], { enemies: [dead, near, far], spawn_addScore: noop, _triggerDeathFX: noop,
        combat_applyExplosionKnockback: noop });
    combat_system.combat_finalizeEnemyKill.call(game, dead, 200);
    combat_system.combat_finalizeEnemyKill.call(game, dead, 200);
    assert.deepEqual(near.hits, [20]);
    assert.deepEqual(far.hits, []);
});

test('relic_reroll_seal rerolls the current offer once, independently of shop refreshes', () => {
    const options = [];
    const game = actor(['relic_reroll_seal'], { ui_showRelicSelection: opts => options.push(opts), runShopRefreshes: 2 });
    shop_system.ui_rerollRelicSelection.call(game);
    shop_system.ui_rerollRelicSelection.call(game);
    assert.equal(options.length, 1);
    assert.equal(options[0].isReroll, true);
    assert.equal(game.runShopRefreshes, 2);
});
