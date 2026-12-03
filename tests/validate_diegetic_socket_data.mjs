import assert from 'node:assert/strict';
import { readBaseSockets } from '../src/combat/emplacement_load.js';
import { getRuneId, parseRuneGrid } from '../src/rune_system.js';
import { RUNE_DB, RUNEWORD_DB } from '../src/rune_config.js';

const registeredIds = RUNE_DB.map(rune => rune.id);

function makeGame(runeGrid, extra = {}) {
    return { runeGrid, runeInventory: [], ...extra };
}

function holeMap(result) {
    return new Map(result.holes.map(hole => [hole.id, hole]));
}

function readActualLauncherWords(grid) {
    return parseRuneGrid(grid, RUNEWORD_DB).activatedRunewords.map(word => word.name);
}

function assertLauncherParity(game) {
    const result = readBaseSockets(game);
    const grid = Array.from({ length: 9 }, (_, index) => game.runeGrid?.[index] ?? null);
    const parsed = parseRuneGrid(grid, RUNEWORD_DB);
    const holes = holeMap(result);

    assert.deepEqual(result.holes.map(hole => hole.id), registeredIds, 'holes keep the RUNE_DB order');
    assert.deepEqual(result.words, readActualLauncherWords(grid), 'legacy words mirror the launcher parser');
    assert.deepEqual(
        result.slots.map(slot => slot?.active || false),
        grid.map((_, index) => parsed.activatedCells.has(index)),
        'slot lights mirror the launcher activated-cell set',
    );

    for (const id of registeredIds) {
        const hole = holes.get(id);
        const installedCells = grid
            .map((entry, index) => getRuneId(entry) === id ? index : -1)
            .filter(index => index >= 0);
        const expectedWords = parsed.activatedRunewords
            .filter(word => (word.pattern || []).includes(id))
            .map(word => word.name);
        assert.equal(hole.active, installedCells.some(index => parsed.activatedCells.has(index)), `${id} active parity`);
        assert.deepEqual(hole.words, hole.active ? expectedWords : [], `${id} word participation parity`);
    }
    return result;
}

const emptyGame = makeGame(Array(9).fill(null), {
    runeInventory: [
        { id: 'rune_pyro_1', level: 3 },
        { id: 'rune_pierce_1', level: 2 },
    ],
    activeRunewordEffects: { meltdown: { level: 2, params: {} } },
});
const empty = assertLauncherParity(emptyGame);
assert.equal(empty.holes.length, RUNE_DB.length, 'one stable hole exists for every registered rune type');
assert.ok(empty.holes.every(hole => hole.def && hole.count === 0 && hole.level === 0
    && hole.active === false && hole.words.length === 0), 'inventory and stale effects never light empty holes');
assert.ok(empty.slots.every(slot => slot === null), 'empty slots keep their legacy shape');

const legacyGrid = ['rune_pyro_1', { id: 'rune_cryo_1', level: 3 }, 'rune_future_unknown'];
legacyGrid[5] = 'rune_pyro_1';
const legacy = assertLauncherParity(makeGame(legacyGrid));
const legacyHoles = holeMap(legacy);
assert.equal(legacy.slots.length, 9, 'short legacy saves are padded to nine slots');
assert.deepEqual(legacy.slots[1], {
    id: 'rune_cryo_1',
    def: RUNE_DB.find(rune => rune.id === 'rune_cryo_1'),
    level: 3,
    active: false,
});
assert.deepEqual([legacy.slots[2].id, legacy.slots[2].def], ['rune_future_unknown', undefined],
    'unknown legacy ids remain visible in slots');
assert.deepEqual(
    [legacyHoles.get('rune_pyro_1').count, legacyHoles.get('rune_pyro_1').level, legacyHoles.get('rune_pyro_1').active],
    [2, 1, false],
    'repeated legacy strings merge into one dark hole',
);
assert.deepEqual(
    [legacyHoles.get('rune_cryo_1').count, legacyHoles.get('rune_cryo_1').level],
    [1, 3],
    'new object levels survive old-save restoration',
);
assert.equal(legacyHoles.has('rune_future_unknown'), false, 'unknown ids do not disturb the registered hole order');

const activationGame = makeGame([
    null, null, null,
    { id: 'rune_pyro_1', level: 2 }, null, { id: 'rune_pyro_1', level: 1 },
    null, null, null,
]);
const beforeActivation = assertLauncherParity(activationGame);
assert.equal(holeMap(beforeActivation).get('rune_pyro_1').active, false, 'placed base runes stay dark without a word');
assert.equal(holeMap(beforeActivation).get('rune_pyro_2').count, 0, 'unplaced types have level/count zero');
assert.strictEqual(readBaseSockets(activationGame), beforeActivation, 'unchanged grids reuse the same core result');

activationGame.runeGrid[4] = { id: 'rune_pyro_2', level: 1 };
const active = assertLauncherParity(activationGame);
assert.notStrictEqual(active, beforeActivation, 'same type/level movement invalidates the cache');
assert.deepEqual(
    [active.slots[3].active, active.slots[4].active, active.slots[5].active],
    [true, true, true],
    'matching slots light immediately',
);
assert.deepEqual(
    active.holes.filter(hole => hole.active).map(hole => hole.id),
    ['rune_pyro_1', 'rune_pyro_2'],
    'only rune types participating in the active word light',
);
assert.deepEqual(holeMap(active).get('rune_pyro_1'), {
    id: 'rune_pyro_1',
    def: RUNE_DB.find(rune => rune.id === 'rune_pyro_1'),
    active: true,
    level: 2,
    count: 2,
    words: ['熔毁'],
});
assert.deepEqual(holeMap(active).get('rune_pyro_2').words, ['熔毁'], 'overlapping participation is word-specific');
assert.equal(holeMap(active).get('rune_cryo_1').active, false, 'unrelated registered holes stay dark');

activationGame.runeGrid[3] = null;
const withdrawn = assertLauncherParity(activationGame);
assert.notStrictEqual(withdrawn, active, 'removing a required rune invalidates the cache');
assert.deepEqual(
    withdrawn.holes.filter(hole => hole.active).map(hole => hole.id),
    [],
    'removing one axis endpoint immediately clears every related hole',
);
assert.deepEqual(
    [holeMap(withdrawn).get('rune_pyro_1').count, holeMap(withdrawn).get('rune_pyro_1').level],
    [1, 1],
    'withdrawal keeps the remaining installed type and its highest level',
);

activationGame.runeGrid = [
    null, { id: 'rune_pyro_1', level: 3 }, null,
    null, { id: 'rune_pyro_2', level: 2 }, null,
    null, { id: 'rune_pyro_1', level: 1 }, null,
];
const rearranged = assertLauncherParity(activationGame);
assert.deepEqual(rearranged.holes.map(hole => hole.id), registeredIds, 'rearrangement never changes hole identity/order');
assert.deepEqual(holeMap(rearranged).get('rune_pyro_1').words, ['熔毁'],
    'the same registered rune type keeps its single hole after rearrangement');
assert.deepEqual(
    [holeMap(rearranged).get('rune_pyro_1').count, holeMap(rearranged).get('rune_pyro_1').level],
    [2, 3],
    'rearrangement recomputes count and highest installed level',
);

const repeated = assertLauncherParity(makeGame([
    null, { id: 'rune_pierce_1', level: 1 }, null,
    null, { id: 'rune_pierce_1', level: 3 }, null,
    null, { id: 'rune_pierce_1', level: 2 }, null,
]));
const repeatedPierce = holeMap(repeated).get('rune_pierce_1');
assert.deepEqual(
    [repeatedPierce.count, repeatedPierce.level, repeatedPierce.active, repeatedPierce.words],
    [3, 3, true, ['剑意共鸣']],
    'same-type repeats merge into one lit hole and retain max level',
);
assert.equal(repeated.holes.filter(hole => hole.id === 'rune_pierce_1').length, 1, 'duplicate types do not add holes');

const overlapGame = makeGame([
    'rune_echo_1', 'rune_overcharge_1', 'rune_bounce_1',
    'rune_pierce_1', 'rune_bounce_1', 'rune_pierce_1',
    'rune_bounce_1', 'rune_overcharge_1', 'rune_echo_1',
]);
const overlap = assertLauncherParity(overlapGame);
const overlapHoles = holeMap(overlap);
assert.deepEqual(overlapHoles.get('rune_bounce_1').words,
    ['超载核心', '回响腔体', '风暴共鸣', '化弹为剑'],
    'a shared core lists every word it actually participates in');
assert.deepEqual(overlapHoles.get('rune_pierce_1').words, ['化弹为剑']);
assert.deepEqual(overlapHoles.get('rune_echo_1').words, ['回响腔体']);
assert.deepEqual(overlapHoles.get('rune_overcharge_1').words, ['超载核心']);
assert.deepEqual(new Set(overlap.holes.flatMap(hole => hole.words)), new Set(overlap.words),
    'the union of hole words exactly equals the launcher active-word state');

console.log('Diegetic socket data validation passed: stable holes, activation transitions, duplicates, overlap, legacy data and launcher parser parity.');
