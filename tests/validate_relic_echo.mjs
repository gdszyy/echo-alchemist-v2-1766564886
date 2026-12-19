import assert from 'node:assert/strict';
import { applyRelicEcho, relicEchoPreview } from '../src/relic_echo.js';
globalThis.window ??= {};
const { calc_utils } = await import('../src/calc_utils.js');
const { game_phase } = await import('../src/game_phase.js');
const { relicUnavailableReason, relicImpactText } = await import('../src/relic_choices.js');
const { RELIC_DB } = await import('../src/config.js');
const host = { phase: 'gathering', ownedRelics: ['echo_reverberation'] };
const compile = (items, game = host) => calc_utils.calc_compileCollectionToRecipe.call(game, { type: 'white' }, items, false);
const cases = [
    { id: 'below', inputs: [{ type: 'damage', level: 2 }], want: { damage: 3 } },
    { id: 'threshold', inputs: [{ type: 'damage', level: 3 }], want: { damage: 6 } },
    { id: 'round-half-up', inputs: [{ type: 'damage', level: 9 }], want: { damage: 13 } },
    { id: 'percentage', inputs: [{ type: 'pyro', level: 16 }], want: { pyro: 20 } },
    { id: 'element-tie', inputs: [{ type: 'cryo', level: 6 }, { type: 'pyro', level: 6 }], want: { cryo: 8, pyro: 6 } },
    { id: 'strongest', inputs: [{ type: 'cryo', level: 6 }, { type: 'damage', level: 7 }], want: { cryo: 6, damage: 10 } },
    { id: 'damage-tie-loses', inputs: [{ type: 'cryo', level: 6 }, { type: 'damage', level: 5 }], want: { cryo: 8, damage: 6 } },
];
const readings = [];
for (const row of cases) {
    const initial = structuredClone(row.inputs), result = compile(row.inputs);
    for (const [key, value] of Object.entries(row.want)) assert.equal(result[key], value, `${row.id} ${key}`);
    assert.deepEqual(row.inputs, initial, 'compiling does not write an award back into raw ingredients');
    assert.deepEqual(compile(row.inputs), result, 'recompilation from the same raw ingredients is deterministic');
    const again = structuredClone(result);applyRelicEcho(again);applyRelicEcho(again);
    assert.deepEqual(again, result, 'award-bearing recipe cannot gain a second echo award');
    assert.equal(Object.keys(result._echoReverberation || {}).length > 0, row.id !== 'below');
    readings.push({ id: row.id, damage: result.damage, cryo: result.cryo, pyro: result.pyro, award: result._echoReverberation });
}
assert.equal(compile([{ type: 'damage', level: 5 }], { ...host, phase: 'combat' }).damage, 6, 'combat fallback is not a pickup or a new grind');
assert.equal(compile([{ type: 'damage', level: 5 }], { ...host, _runStateRestoreActive: true }).damage, 6, 'save hydration is not a new grind');
assert.equal(compile([{ type: 'damage', level: 5 }], { ...host, ownedRelics: [] }).damage, 6, 'no relic means unchanged output');
assert.equal(relicEchoPreview({ echo: 30, venom: 30, bounce: 30, damage: 3 }), null, 'unsupported attributes do not satisfy threshold');
// Exercise the real gathering finalizer twice with a settled marble session.
const session = { marbleIndex: 0, collected: [{ type: 'damage', level: 5 }], multicast: 0, totalHits: 5, activeBalls: 0 };
const game = {
    ...host, isWheelSpinning: false, energyOrbs: [], dropBalls: [], gatheringSessions: [session],
    marbleQueue: [{ type: 'white' }], ammoQueue: [], activeMarbleIndex: 0, pegs: [],
    calc_compileCollectionToRecipe: calc_utils.calc_compileCollectionToRecipe,
    combat_playMulticastTransferEffect() {}, ui_updateGatheringQueueUI() {}, workshop_markSettled() {},
};
game_phase.phase_gathering_attemptComplete.call(game);
game_phase.phase_gathering_attemptComplete.call(game);
assert.equal(game.ammoQueue.length, 1, 'the same settled session emits only one recipe');
assert.equal(game.ammoQueue[0].damage, 8, 'true gathering result receives exactly +2');
const relic = RELIC_DB.find(r => r.id === 'echo_reverberation');
assert.equal(relicUnavailableReason({ ammoQueue: [{ damage: 3 }] }, relic), 'below_echo_threshold');
assert.equal(relicUnavailableReason({ ammoQueue: [{ damage: 4 }] }, relic), null);
assert.match(relicImpactText({ ammoQueue: [{ damage: 10 }] }, relic), /4 层.*25%.*至少 \+2.*追补.*10→13/);
console.log(JSON.stringify({ status: 'passed', readings, finalizer: { recipes: game.ammoQueue.length, damage: game.ammoQueue[0].damage } }));
