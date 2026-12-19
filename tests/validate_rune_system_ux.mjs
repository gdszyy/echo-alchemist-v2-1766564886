import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RUNEWORD_DB } from '../src/rune_config.js';
import {
    analyzeRuneGridAxes, findFormableRunewords, findMergeableRuneGroups, getNewRunewordsOnPlacement,
    getRuneId, parseRuneGrid, predictPlacementDetails, rune_merge_smart, selectReforgeCandidates,
} from '../src/rune_system.js';
import { arrangeForRuneword, arrangeRunes } from '../src/ui/rune_arrangement.js';

const cryo = 'rune_cryo_1';
const pierce = 'rune_pierce_1';
const bounce = 'rune_bounce_1';
const focus = 'runeword_focused_fire';
const kinetic = 'runeword_kinetic_decay';
const rune = (id, level = 1) => Object.freeze({ id, level, uid: Symbol(id) });
const word = (id, pattern, spellFormula) => ({ id, name: id, pattern, spellFormula });
const abc = word('ABC', ['a', 'b', 'c']);
const aba = word('ABA', ['a', 'b', 'a']);
const axes = [[3, 4, 5], [1, 4, 7], [0, 4, 8], [2, 4, 6]];

function board(entries = {}) {
    return Object.assign(Array(9).fill(null), entries);
}

function checkArrangement(grid, inventory, result) {
    const remaining = new Map();
    for (const entry of [...grid.filter(Boolean), ...inventory]) {
        remaining.set(entry, (remaining.get(entry) || 0) + 1);
    }
    for (const entry of [...result.grid.filter(Boolean), ...result.inventory]) {
        assert.ok(remaining.get(entry) > 0, 'no cloned or extra instance');
        remaining.set(entry, remaining.get(entry) - 1);
    }
    assert.ok([...remaining.values()].every(count => count === 0), 'no missing instance');
    const active = parseRuneGrid(result.grid, RUNEWORD_DB).activatedRunewords;
    assert.equal(result.count, active.length);
    return new Map(active.map(rw => [rw.id, rw.level]));
}

test('merge groups split levels, ignore out-of-board slots and list stable source indices', () => {
    const grid = board({ 0: 'a', 1: rune('a', 0), 2: 'b', 3: rune('x', 2), 8: 'c', 9: 'z' });
    const inventory = ['b', 'a', 'a', 'a', 'a', 'b', 'c', 'c', 'z', 'z', rune('a', 2),
        rune('x', 2), rune('x', 2), ...Array(3).fill(rune('d', 4))];
    const groups = findMergeableRuneGroups(grid, inventory);
    assert.deepEqual(groups.map(group => group.id), ['x', 'a', 'b', 'c', 'd']);
    assert.deepEqual(groups[1], {
        id: 'a', level: 1, totalCount: 6, gridIndices: [0, 1], inventoryIndices: [1, 2, 3, 4],
        mergeCount: 2, usesGrid: true,
    });
    assert.equal(groups.at(-1).usesGrid, false);
    assert.deepEqual(findMergeableRuneGroups(), []);
});

test('insufficient merge has no side effects, even with other levels present', () => {
    const grid = Object.freeze(board({ 4: rune('a', 2), 5: 'a' }));
    const inventory = Object.freeze([rune('a', 2), 'a', 'a']);
    assert.deepEqual(rune_merge_smart('a', 2, grid, inventory), {
        success: false, result: null, upgradedGridIndex: null, consumedFromGrid: 0,
        consumedFromInventory: 0, error: '材料不足 3 枚',
    });
});

test('center upgrades in place with a fresh object, consuming inventory before other cells', () => {
    const grid = board({ 0: 'a', 3: 'a', 4: rune('a'), 5: 'a' });
    const spare = rune('a', 2);
    const inventory = ['a', spare, rune('a')];
    const merge = rune_merge_smart('a', 1, grid, inventory, [word('AAA', ['a', 'a', 'a'])]);
    assert.deepEqual(merge, {
        success: true, result: { id: 'a', level: 2 }, upgradedGridIndex: 4,
        consumedFromGrid: 1, consumedFromInventory: 2, error: null,
    });
    assert.equal(grid[4], merge.result);
    assert.deepEqual(grid, board({ 0: 'a', 3: 'a', 4: merge.result, 5: 'a' }));
    assert.deepEqual(inventory, [spare]);
});

test('prefer an activated target and clear inactive cells by descending index', () => {
    const grid = board({ 0: 'a', 3: 'a', 4: 'b', 5: 'a', 6: 'a' });
    const merge = rune_merge_smart('a', 1, grid, ['a'], [aba]);
    assert.equal(merge.upgradedGridIndex, 3);
    assert.equal(merge.consumedFromGrid, 2);
    assert.equal(merge.consumedFromInventory, 1);
    assert.deepEqual(grid, board({ 0: 'a', 3: merge.result, 4: 'b', 5: 'a' }));
    assert.equal(parseRuneGrid(grid, [aba]).activatedRunewords.length, 1);
    const gridOnly = board({ 0: 'a', 3: 'a', 4: 'b', 5: 'a', 6: 'a' });
    const second = rune_merge_smart('a', 1, gridOnly, [], [aba]);
    assert.equal(second.consumedFromGrid, 3);
    assert.deepEqual(gridOnly, board({ 3: second.result, 4: 'b', 5: 'a' }));
});

test('grid-only fallback keeps the lowest index and clears exactly two highest indices', () => {
    const grid = board({ 1: 'a', 2: 'a', 5: 'a', 8: 'a' });
    const merge = rune_merge_smart('a', 1, grid, []);
    assert.equal(merge.upgradedGridIndex, 1);
    assert.deepEqual(grid, board({ 1: merge.result, 2: 'a' }));
});

test('inventory-only merge removes three matching entries and appends the upgrade', () => {
    const grid = board({ 4: 'a' });
    const inventory = [rune('a', 2), 'b', rune('a', 2), 'a', rune('a', 2)];
    const merge = rune_merge_smart('a', 2, grid, inventory);
    assert.equal(merge.upgradedGridIndex, null);
    assert.equal(merge.consumedFromGrid, 0);
    assert.equal(merge.consumedFromInventory, 3);
    assert.deepEqual(inventory, ['b', 'a', { id: 'a', level: 3 }]);
    assert.equal(inventory.at(-1), merge.result);
    assert.equal(grid[4], 'a');
});

test('axes expose exact paths, reversed ends, stock status and idle cells', () => {
    const grid = board({ 3: 'c', 4: rune('b'), 5: 'a', 7: 'a', 0: 'c' });
    const result = analyzeRuneGridAxes(grid, [rune('c', 3)], [abc]);
    assert.deepEqual(result.map(axis => axis.cells), axes);
    assert.deepEqual(result.map(axis => axis.axisIndex), [0, 1, 2, 3]);
    assert.deepEqual(result.map(axis => axis.status), ['active', 'almost', 'almost', 'idle']);
    assert.equal(result[0].activeRuneword.id, abc.id);
    assert.deepEqual(result[0].almostMatches, []);
    assert.deepEqual(result[1].almostMatches, [
        { runeword: abc, missingCell: 1, neededRuneId: 'c', ownedInInventory: true },
    ]);
    assert.deepEqual(result[2].almostMatches, [
        { runeword: abc, missingCell: 8, neededRuneId: 'a', ownedInInventory: false },
    ]);
    assert.equal(result[3].activeRuneword, null);
    result[0].cells[0] = 99;
    assert.deepEqual(analyzeRuneGridAxes().map(axis => axis.cells), axes);
});

test('missing centers honor custom centerSlot, fixed orientation and duplicate ends', () => {
    const fixed = word('fixed', ['b', 'a', 'c'], { centerSlot: 0, endpointOrder: 'fixed' });
    const grid = board({ 3: 'a', 5: 'c', 1: 'c', 7: 'a', 0: 'a', 8: 'a' });
    const result = analyzeRuneGridAxes(grid, ['b'], [fixed, aba]);
    assert.deepEqual(result[0].almostMatches, [
        { runeword: fixed, missingCell: 4, neededRuneId: 'b', ownedInInventory: true },
    ]);
    assert.equal(result[1].status, 'idle');
    assert.equal(result[2].almostMatches.length, 1);
    grid[4] = 'b';
    assert.deepEqual(analyzeRuneGridAxes(grid, [], [fixed, aba]).map(axis => axis.status),
        ['active', 'idle', 'active', 'idle']);
});

test('loose lines count on their real path only, not the union of their cells', () => {
    const loose = word('loose', ['a', 'b', 'c'], { shape: 'loose_line' });
    const grid = board({ 0: 'a', 1: 'b', 2: 'c', 3: 'b', 4: 'a', 5: 'c' });
    const result = analyzeRuneGridAxes(grid, [], [loose]);
    assert.deepEqual(result.map(axis => axis.status), ['active', 'idle', 'idle', 'idle']);
    assert.equal(result[0].activeRuneword.level, 2);
    assert.ok(analyzeRuneGridAxes(['a', 'b', 'c'], [], [loose]).every(axis => axis.status === 'idle'));
});

test('formability reserves a shared core, counts duplicate materials and caps at four', () => {
    const identical = word('same', ['a', 'a', 'a']);
    const mixed = word('mixed', ['a', 'a', 'b']);
    const loose = word('loose', ['a', 'b', 'a'], { shape: 'loose_line' });
    for (let copies = 0; copies <= 12; copies++) {
        const inventory = [...Array(copies).fill(rune('a', 3)), 'b', 'b', 'b'];
        const levels = new Map(findFormableRunewords([], inventory, [identical, mixed, loose])
            .map(rw => [rw.id, rw.maxLevel]));
        assert.equal(levels.get('same') ?? 0, Math.max(0, Math.min(4, Math.floor((copies - 1) / 2))));
        assert.equal(levels.get('mixed') ?? 0, Math.max(0, Math.min(3, copies - 1)));
        assert.equal(levels.get('loose') ?? 0, copies >= 2 ? 1 : 0);
    }
});

test('recommendations order inactive words by maximum level and name before active words', () => {
    const grid = board({ 3: 'a', 4: 'b', 5: 'a' });
    const custom = word('BBC', ['b', 'b', 'c'], { centerSlot: 0 });
    const duplicate = word('AAB', ['c', 'a', 'c']);
    const result = findFormableRunewords(grid, ['a', 'a', 'b', 'c', 'c'], [aba, custom, duplicate, abc]);
    assert.deepEqual(result.map(item => item.id), ['ABC', 'AAB', 'BBC', 'ABA']);
    assert.equal(result[0].currentLevel, 0);
    assert.equal(result[0].maxLevel, 2);
    assert.deepEqual(result.at(-1), {
        id: 'ABA', runeword: aba, maxLevel: 2, currentLevel: 1, isCurrentlyActive: true,
        coreRuneId: 'b', outerRuneIds: ['a', 'a'],
    });
    assert.deepEqual(findFormableRunewords(), []);
});

test('placement separates activation and upgrade, and old prediction keeps database order', () => {
    const loose = word('loose', ['a', 'c', 'c'], { shape: 'loose_line' });
    const grid = Object.freeze(board({ 3: 'a', 4: 'b', 5: 'a', 1: 'a', 6: 'c', 8: 'c' }));
    const db = [aba, loose];
    const result = predictPlacementDetails(grid, 7, rune('a'), db);
    assert.deepEqual(result.upgradedRunewords, [{ ...aba, level: 2 }]);
    assert.deepEqual(result.newRunewords, [{ ...loose, level: 1 }]);
    assert.deepEqual(result.lostRunewords, []);
    assert.deepEqual(getNewRunewordsOnPlacement(grid, 7, 'a', db),
        [...result.upgradedRunewords, ...result.newRunewords]);
});

test('replacing a rune reports the old level on downgrade and disappearance', () => {
    const grid = Object.freeze(board({ 1: 'a', 3: 'a', 4: 'b', 5: 'a', 7: 'a' }));
    const result = predictPlacementDetails(grid, 1, 'c', [aba, abc]);
    assert.deepEqual(result.newRunewords, [{ ...abc, level: 1 }]);
    assert.deepEqual(result.lostRunewords, [{ ...aba, level: 2 }]);
    assert.deepEqual(predictPlacementDetails(grid, 4, null, [aba]).lostRunewords, result.lostRunewords);
    assert.deepEqual(predictPlacementDetails(grid, 4, rune('b', 3), [aba]),
        { newRunewords: [], upgradedRunewords: [], lostRunewords: [] });
});

test('reforge protects inactive formulas, not already active ones, and keeps stable ties', () => {
    const inventory = Object.freeze(['a', 'b', 'c', 'spare', 'spare', 'rare']);
    const db = [{ id: 'rare', rarity: 'rare' }];
    assert.deepEqual(selectReforgeCandidates(inventory, [], [abc], db),
        { indices: [3, 4, 5], expectedLevel: 1, hasHighValueWarning: false });
    assert.deepEqual(selectReforgeCandidates(inventory, board({ 3: 'a', 4: 'b', 5: 'c' }), [abc], db).indices,
        [0, 1, 2]);
    assert.deepEqual(selectReforgeCandidates(['a', 'b']),
        { indices: [], expectedLevel: 1, hasHighValueWarning: false });
});

test('reforge uses real rarity, flags selected valuables only and floors mean level', () => {
    const inventory = ['rune_scatter_1', pierce, 'rune_echo_1', cryo, bounce];
    assert.deepEqual(selectReforgeCandidates(inventory),
        { indices: [3, 4, 2], expectedLevel: 1, hasHighValueWarning: false });
    assert.deepEqual(selectReforgeCandidates(inventory.slice(0, 3)),
        { indices: [2, 1, 0], expectedLevel: 1, hasHighValueWarning: true });
    assert.deepEqual(selectReforgeCandidates([rune(cryo, 4), rune(bounce, 2), rune(cryo, 2)]),
        { indices: [1, 2, 0], expectedLevel: 2, hasHighValueWarning: true });
});

test('auto-arrange can improve a frozen board with no inventory', () => {
    const grid = Object.freeze(board({ 0: cryo, 1: rune(pierce), 2: cryo, 3: bounce, 4: bounce }));
    const inventory = Object.freeze([]);
    const result = arrangeRunes(grid, inventory);
    assert.equal(result.count, 2);
    assert.equal(result.grid[4], grid[1]);
    assert.deepEqual(result.inventory, []);
    checkArrangement(grid, inventory, result);
    assert.deepEqual(arrangeRunes([], []), { grid: board(), inventory: [], count: 0 });
});

test('total level beats retention, then equivalent original positions beat inventory copies', () => {
    const grid = Object.freeze(Array.from({ length: 9 }, () => rune(cryo)));
    const high = rune(cryo, 4);
    const inventory = Object.freeze([...Array.from({ length: 12 }, () => rune(cryo)), high, rune(pierce)]);
    const result = arrangeRunes(grid, inventory);
    assert.equal(result.count, 1);
    assert.ok(result.grid.includes(high));
    assert.equal(result.grid.filter((entry, index) => entry === grid[index]).length, 7);
    checkArrangement(grid, inventory, result);
});

test('a higher-level alternative wins a tied word count even when it changes the core', () => {
    const grid = board({ 3: cryo, 4: pierce, 5: cryo });
    const inventory = [rune('rune_cryo_2', 4), ...Array.from({ length: 6 }, () => rune('filler', 3))];
    const result = arrangeRunes(grid, inventory);
    assert.equal(result.grid[4], inventory[0]);
    assert.equal(result.grid[3], cryo);
    assert.equal(result.grid[5], cryo);
    assert.equal(result.count, 1);
    checkArrangement(grid, inventory, result);
});

test('targeted arrangement maxes the requested word before taking compatible pairs', () => {
    const grid = Object.freeze(board({ 0: cryo, 2: rune(pierce, 3), 6: rune(cryo, 2) }));
    const inventory = Object.freeze([cryo, cryo, bounce, bounce, bounce, bounce, rune('filler', 4)]);
    const result = arrangeForRuneword(grid, inventory, focus);
    assert.equal(result.applied, true);
    assert.equal(result.targetLevel, 2);
    assert.equal(result.grid[4], grid[2]);
    assert.deepEqual(checkArrangement(grid, inventory, result), new Map([[focus, 2], [kinetic, 2]]));
});

test('target level beats extra distinct words even when both compete for the same core', () => {
    const grid = board({ 3: cryo, 4: pierce, 5: cryo });
    const inventory = [...Array(8).fill(pierce), bounce, bounce];
    assert.ok(arrangeRunes(grid, inventory).count > 1);
    const result = arrangeForRuneword(grid, inventory, 'runeword_sword_resonance');
    assert.equal(result.targetLevel, 4);
    assert.deepEqual(checkArrangement(grid, inventory, result), new Map([['runeword_sword_resonance', 4]]));
});

test('an already optimal target on a diagonal stays in its original cells', () => {
    const grid = board({ 2: rune(cryo, 3), 4: rune(pierce), 6: rune(cryo) });
    const result = arrangeForRuneword(grid, [], focus);
    assert.deepEqual(result.grid, grid);
    assert.equal(checkArrangement(grid, [], result).get(focus), 1);
});

test('every production formula reaches levels 1–4, including triples and reversed pairs', () => {
    for (const rw of RUNEWORD_DB) {
        const center = rw.spellFormula?.centerSlot ?? 1;
        const ends = rw.pattern.filter((_, i) => i !== center).reverse();
        const grid = board({ 8: rune(rw.pattern[center]) });
        const inventory = [];
        for (let level = 1; level <= 4; level++) {
            inventory.push(...ends);
            const result = arrangeForRuneword(grid, inventory, rw.id);
            assert.equal(result.targetLevel, level, rw.id);
            assert.equal(result.applied, true);
            assert.equal(getRuneId(result.grid[4]), rw.pattern[center]);
            assert.equal(checkArrangement(grid, inventory, result).get(rw.id), level, rw.id);
        }
    }
});

test('targeted arrangement selects the strongest instances even beyond the first nine', () => {
    const grid = board({ 4: rune(pierce) });
    const high = rune(pierce, 4);
    const inventory = [...Array(9).fill(pierce), high, ...Array(8).fill(cryo)];
    const result = arrangeForRuneword(grid, inventory, focus);
    assert.equal(result.grid[4], high);
    assert.equal(checkArrangement(grid, inventory, result).get(focus), 4);
});

test('unknown or unavailable targets return independent copies without rearranging', () => {
    const grid = Object.freeze(board({ 1: cryo, 4: rune(pierce), 7: cryo }));
    const inventory = Object.freeze([rune(bounce)]);
    for (const id of [kinetic, 'no_such_word']) {
        const result = arrangeForRuneword(grid, inventory, id);
        assert.deepEqual(result, { grid, inventory, count: 1, targetLevel: 0, applied: false });
        assert.notEqual(result.grid, grid);
        assert.notEqual(result.inventory, inventory);
        checkArrangement(grid, inventory, result);
    }
});
