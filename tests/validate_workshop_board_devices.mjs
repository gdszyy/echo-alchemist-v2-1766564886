import assert from 'node:assert/strict';
import { buildModuleEntities, createModuleInstance, initializeStarterPinboard } from '../src/pinboard_modules.js';
import { installWorkshopVolleyGate } from '../src/workshop_board_targets.js';
import { applyPinboardStageBonuses } from '../src/pinboard_stage_bonuses.js';

function build(uid) {
    const board = createModuleInstance('dense_stagger', { uid });
    const { pegs, specialSlots } = buildModuleEntities(board, 0, 40, 120, 210, {}, 0);
    for (const peg of pegs) peg.moduleSlotIdx = 0;
    return { currentModuleLayout: [board], pegs, specialSlots, phase: 'gathering',
        workshopState: { active: true, packageId: 'first' }, pinboardStarterSeeded: false };
}

const endpoints = new Set();
let missing = 0;
for (let id = 0; id < 32; id++) {
    const game = build('test-board-' + id);
    const count = game.pegs.length;
    installWorkshopVolleyGate(game);
    assert.equal(game.pegs.length, count);
    if (!game.specialSlots.length) { missing++; continue; }
    const [gate] = game.specialSlots;
    assert.equal(gate.type, 'multicast');
    for (const x of [gate.x, gate.x2]) assert.ok(game.pegs.some(peg => peg.pos.x === x && peg.pos.y === gate.y));
    endpoints.add(gate.x + '/' + gate.y);
    installWorkshopVolleyGate(game);
    assert.equal(game.specialSlots.length, 1);
    const rebuilt = build('test-board-' + id);
    installWorkshopVolleyGate(rebuilt);
    assert.deepEqual([rebuilt.specialSlots[0].x, rebuilt.specialSlots[0].y], [gate.x, gate.y]);
}
assert.ok(missing > 0 && missing < 32 && endpoints.size > 1);

for (const tutorial of [false, true]) {
    const game = build('starter');
    Object.assign(game, { _isTutorialRun: tutorial, _tutorialInitWindPegs: 1, pinkPegCount: 2 });
    const cfg = { initSwordPegs: 1 };
    let starterDraws = 0;
    const starterRandom = () => {
        starterDraws++;
        if (starterDraws <= game.pegs.length - 1) return 0.5;
        return starterDraws % 6 === 0 ? 0.1 : 0.9;
    };
    const starter = initializeStarterPinboard(game, starterRandom);
    applyPinboardStageBonuses(game, cfg, starter.seeded);
    const guaranteed = starter.results.filter(result => result.guaranteed);
    assert.equal(guaranteed.length, 3);
    assert.deepEqual(guaranteed.map(result => result.type).sort(), ['bounce', 'damage', 'pierce']);
    assert.ok(starter.results.length > 3, 'random starter attributes may exceed the three entry guarantees');
    assert.ok(game.pegs.filter(p => p.type !== 'normal')
        .every(p => ['bounce', 'damage', 'pierce'].includes(p.type)));
    game.workshopState.packageId = 'second';
    applyPinboardStageBonuses(game, cfg, false);
    assert.equal(game.pegs.filter(p => p.type === 'pink').length, 2);
    assert.equal(game.pegs.filter(p => p.type === 'flying_sword').length, 1);
    for (const p of game.pegs) p.type = 'normal';
    applyPinboardStageBonuses(game, cfg, false);
    assert.ok(game.pegs.every(p => p.type === 'normal'), 'wash and resize in the same batch must stay white');
    game.workshopState.packageId = 'third';
    applyPinboardStageBonuses(game, cfg, false);
    assert.equal(game.pegs.filter(p => p.type === 'pink').length, 2);
    assert.ok(!game.pegs.some(p => p.type === 'flying_sword'), 'one-time account gifts cannot be claimed again');
}
console.log('Physical slots, stable reload, starter budget, wash and recurring bonuses passed.');
