import assert from 'node:assert/strict';
import { CONFIG, RELIC_DB } from '../src/config.js';
import { drawRelicChoices, relicUnavailableReason, relicImpactText, persistRelicOffer, hasRelicPotionRecipe } from '../src/relic_choices.js';
import { RUNEWORD_DB } from '../src/rune_config.js';

const byId = id => RELIC_DB.find(r => r.id === id);
const base = () => ({ ownedRelics: [], ammoQueue: [], runeInventory: [], activeSkills: [], unlockedModuleSlots: 5 });
let count = 0;
const check = (value, message) => { assert.ok(value, message); count++; };
function rng(seed) { return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296); }

for (let seed = 1; seed <= 300; seed++) {
    const game = base(), choices = drawRelicChoices(game, { source: 'run_start' }, rng(seed));
    check(choices.length === CONFIG.gameplay.relicChoiceNum && new Set(choices.map(r => r.id)).size === choices.length, `seed ${seed}: configured distinct starts`);
    check(choices.some(r => ['opening_salvo', 'hunter_instinct', 'alchemist_powder_tube', 'mortal_burst'].includes(r.id)), 'immediate combat route');
    check(choices.some(r => ['energy_shield', 'corridor_arc', 'gigantism_relic', 'pinboard_second_row', 'pink_slime'].includes(r.id)), 'trajectory or board route');
    check(choices.some(r => ['smuggler_pouch_common', 'smuggler_chest_rare'].includes(r.id)), 'actual rune construction route');
}
const g = base();
g.ammoQueue = [{ damage: 8, bounce: 3 }, { damage: 5, cryo: 2 }, { damage: 4, pierce: 2 }];
check(!relicUnavailableReason(g, byId('mirror_magazine')), 'phantom does not require an empty slot');
check(relicUnavailableReason(g, byId('thunder_coil')) === 'no_chain_conversion', 'no inert chain conversion');
check(relicUnavailableReason(g, byId('ember_fuse')) === 'no_fire', 'no fire means no overheat offer');
check(!relicUnavailableReason(g, byId('attribute_protocol')), 'three kinds including the shot being fired qualify');
check(relicUnavailableReason(g, byId('relic_sage_apothecary')) === 'no_potion_materials', 'no empty potion unlock');
check(!hasRelicPotionRecipe(['rune_bounce_1', 'rune_bounce_1', 'rune_bounce_1']), 'three arbitrary runes are not a recipe');
check(RUNEWORD_DB.some(word => hasRelicPotionRecipe(word.pattern)), 'a real recipe can unlock potion alchemy');
check(!relicUnavailableReason(g, byId('fate_reroll_token')), 'free shop refresh is useful outside selection');
check(!relicUnavailableReason(g, byId('desperation_blade')), 'players can prepare before enemies reach the frontline');
g.ammoQueue.pop();
check(relicUnavailableReason(g, byId('attribute_protocol')) === 'not_three_elements', 'two kinds are insufficient');
for (const id of ['mirror_magazine', 'element_injector']) {
    check(!relicUnavailableReason(base(), byId(id)), 'passives are offered between magazines');
    check(relicUnavailableReason(base(), byId(id), { source: 'run_start' }) === 'not_starter_route', 'starter routes are unchanged');
}
g.ammoQueue = [{ damage: 3 }, { damage: 4 }, { damage: 5 }];
check(!relicUnavailableReason(g, byId('element_injector')), 'future rounds can supply attributes');
g.ammoQueue = [{ damage: 3, lightning: 2, multicast: 1 }, { damage: 4, pyro: 2 }];
check(!relicUnavailableReason(g, byId('thunder_coil')), 'ready lightning and multicast');
g.ammoQueue = [{ damage: 3 }, { damage: 4, multicast: 2 }];
check(!relicUnavailableReason(g, byId('thunder_coil')), 'guaranteed chains initiate even without original lightning');
g.ammoQueue = [{ damage: 8 }, { damage: 6, bounce: 2 }];
check(!relicUnavailableReason(g, byId('element_injector')), 'the second shot can infuse the first');
g.ammoQueue = [{ damage: 3, pyro: 2, cryo: 2, bounce: 2, pierce: 2 }, { damage: 4 }];
check(!relicUnavailableReason(g, byId('attribute_protocol')), 'the current shot contributes its own kinds');
g.ammoQueue = [{ damage: 3, pyro: 1, isMatryoshka: true }, { damage: 4, pyro: 2, cryo: 2, bounce: 2, pierce: 2 }];
check(!relicUnavailableReason(g, byId('attribute_protocol')), 'the payload can itself be chambered first');
g.ammoQueue = [{ isMatryoshka: true, pyro: 1 }, { isMatryoshka: true, cryo: 1, bounce: 1 }];
check(relicUnavailableReason(g, byId('attribute_protocol')) === 'not_three_elements', 'nested payloads do not count as remaining ammo');
g.ammoQueue = [{ damage: 3, lightning: 2, multicast: 1 }, { damage: 4, pyro: 2 }];
g.ownedRelics = ['greedy_wheel'];
check(relicUnavailableReason(g, byId('thunder_coil')) === 'multicast_conflict', 'mutually exclusive layer consumers');
g.ownedRelics = [];g.activeRunewordEffects = { focused_fire: {} };
check(relicUnavailableReason(g, byId('thunder_coil')) === 'multicast_conflict', 'focused fire consumes layers before the coil');
g.activeRunewordEffects = {};
g.ownedRelics = ['chaos_pact'];
check(relicUnavailableReason(g, byId('pinboard_second_row')) === 'no_grinding', 'no board offer under chaos');
g.ammoQueue=[{damage:12}];
check(relicUnavailableReason(g, byId('echo_reverberation')) === 'no_grinding', 'chaos cannot use threshold grind bonus');
g.ownedRelics = ['alchemist_powder_tube', 'alchemist_powder_tube', 'alchemist_powder_tube'];
check(relicUnavailableReason(g, byId('alchemist_powder_tube')) === 'max_stacks', 'max level filtered');
g.ownedRelics = [];
g.unlockedModuleSlots = 10;
check(relicUnavailableReason(g, byId('pinboard_second_row')) === 'slots_open', 'already unlocked slots filtered');
g.unlockedSkills = [{ id: 'skill_gravity_well' }];
check(relicUnavailableReason(g, byId('relic_gravity_core')) === 'skill_known', 'already learned from another source filtered');
g.equippedSkillIds = ['a', 'b', 'c', 'd'];
check(relicUnavailableReason(g, byId('relic_chrono_shard')) === 'skill_loadout_full', 'full loadout does not promise immediate skill');
check(relicImpactText(g, byId('mirror_magazine')).includes('每回合战斗开始'), 'recurring clone lifetime visible');
check(/灼烧伤害 \+25%.*局内碎片.*出现概率/.test(relicImpactText(g, byId('pyro_stone'))), 'passive, gift and affinity are visible');

// This journal may only update offer metadata on an existing safe checkpoint.
let stored = JSON.stringify({ runId: 'run-A', pendingRoundStartRewards: [{ id: 'r1' }], enemies: [{ hp: 7 }], runFragments: 11 });
const store = { getItem: () => stored, setItem: (_k, v) => { stored = v; } };
const state = { _runId: 'run-A', relicSelectionCount: 1, relicRerollUsed: true,
    relicOverlayReturnState: { rewardId: 'r1', choiceIds: ['hunter_instinct'], rerollUsed: true, selectionCounted: true } };
check(persistRelicOffer(state, { rewardId: 'r1' }, store), 'same unclaimed reward gets stable offer');
const saved = JSON.parse(stored);
check(saved.runFragments === 11 && saved.enemies[0].hp === 7 && saved.pendingRoundStartRewards[0].id === 'r1', 'offer persistence grants nothing and preserves encounter');
check(!persistRelicOffer({ ...state, _runId: 'run-B' }, { rewardId: 'r1' }, store), 'cannot amend another run');
check(!persistRelicOffer(state, { rewardId: 'already-consumed' }, store), 'cannot revive consumed reward');
check(!persistRelicOffer(state, { rewardId: 'r1' }, { getItem: () => stored, setItem() { throw Error('disk full'); } }), 'write failure remains failure');
console.log(`Relic choices: ${count} assertions passed`);
