import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { audio } from '../src/audio.js';
import { RUNE_DB, RUNEWORD_DB } from '../src/rune_config.js';
import { calcRuneBaseStats, parseRuneGrid } from '../src/rune_system.js';
import { arrangeRunes } from '../src/ui/rune_arrangement.js';
globalThis.window = {};
const { rune_launcher_system } = await import('../src/ui/rune_launcher.js');

const cryo = 'rune_cryo_1';
const pierce = 'rune_pierce_1';
const bounce = 'rune_bounce_1';
const emptyGrid = () => Array(9).fill(null);
const makeRune = (id, level = 1) => Object.freeze({ id, level, uid: Symbol(id) });
const active = grid => parseRuneGrid(grid, RUNEWORD_DB).activatedRunewords;
const names = grid => active(grid).map(word => word.name).sort();

function checkConservation(grid, inventory, next) {
    const counts = new Map();
    for (const material of grid.filter(Boolean).concat(inventory)) {
        counts.set(material, (counts.get(material) || 0) + 1);
    }
    for (const material of next.grid.filter(Boolean).concat(next.inventory)) {
        assert.ok(counts.get(material) > 0, 'each owned instance and level appears exactly as often as before');
        counts.set(material, counts.get(material) - 1);
    }
    assert.ok([...counts.values()].every(count => count === 0));
}

test('three runes activate Focused Fire; two matching axes still count once', () => {
    const inventory = [makeRune(cryo, 3), makeRune(pierce, 2), makeRune(cryo)];
    const grid = emptyGrid();
    const next = arrangeRunes(grid, inventory);
    assert.equal(next.grid[4], inventory[1]);
    assert.deepEqual(names(next.grid), ['专注射击']);
    assert.equal(next.count, 1);
    assert.equal(active(next.grid)[0].level, 1);
    checkConservation(grid, inventory, next);

    const repeated = arrangeRunes(grid, [...inventory, makeRune(cryo), makeRune(cryo)]);
    assert.equal(repeated.count, 1);
    assert.equal(active(repeated.grid)[0].level, 2);
});

test('five runes activate both different words, regardless of inventory order', () => {
    const inventory = [makeRune(cryo, 3), makeRune(bounce), makeRune(pierce, 2), makeRune(bounce, 3), makeRune(cryo)];
    for (const stored of [inventory, [...inventory].reverse()]) {
        const grid = emptyGrid();
        const next = arrangeRunes(grid, stored);
        assert.equal(next.count, 2);
        assert.deepEqual(names(next.grid), ['专注射击', '动能衰变']);
        assert.equal(next.grid[4], inventory[2]);
        checkConservation(grid, stored, next);
    }
});

test('uses all four axes where possible and finds rare material beyond the first nine inventory entries', () => {
    const grid = emptyGrid();
    const filler = Array.from({ length: 12000 }, () => makeRune('rune_echo_1', 3));
    const fourWords = [pierce, cryo, cryo, bounce, bounce, 'rune_pyro_1', 'rune_pyro_2', 'rune_pierce_2', bounce];
    const inventory = [...filler, ...fourWords.map(id => makeRune(id))];
    const next = arrangeRunes(grid, inventory);
    assert.equal(next.count, 4);
    assert.equal(active(next.grid).length, 4);
    assert.equal(next.grid.filter(Boolean).length, 9);
    assert.deepEqual(next.inventory, filler);
    checkConservation(grid, inventory, next);
});

test('same maximum retains every original position and fills empty cells in inventory order', () => {
    const grid = emptyGrid();
    grid[1] = makeRune(cryo, 3);
    grid[4] = makeRune(pierce);
    grid[7] = makeRune(cryo, 2);
    const inventory = [makeRune('rune_scatter_1'), makeRune('rune_lightning_1')];
    const next = arrangeRunes(grid, inventory);
    assert.equal(next.count, 1);
    for (const cell of [1, 4, 7]) assert.equal(next.grid[cell], grid[cell]);
    assert.equal(next.grid[0], inventory[0]);
    assert.equal(next.grid[2], inventory[1]);
    assert.deepEqual(arrangeRunes(grid, inventory), next);
    checkConservation(grid, inventory, next);
});

test('shared materials are reserved for required positions before filling free cells', () => {
    const grid = emptyGrid();
    grid[0] = makeRune(cryo, 2);
    grid[1] = makeRune(bounce, 3);
    grid[4] = makeRune(pierce);
    grid[8] = makeRune('rune_echo_1', 2);
    const inventory = [makeRune(bounce), makeRune(cryo, 3)];
    const next = arrangeRunes(grid, inventory);
    assert.equal(next.count, 2);
    assert.equal(next.grid[1], grid[1]);
    assert.equal(next.grid[4], grid[4]);
    assert.equal(next.grid[8], grid[8]);
    checkConservation(grid, inventory, next);
});

test('duplicate old-save strings remain separate owned runes', () => {
    const inventory = [cryo, pierce, cryo];
    const next = arrangeRunes(emptyGrid(), inventory);
    assert.equal(next.count, 1);
    assert.equal(next.grid.filter(entry => entry === cryo).length, 2);
    assert.equal(next.inventory.length, 0);
    checkConservation(emptyGrid(), inventory, next);
});

function fakeElement() {
    const children = [];
    const classes = new Set();
    return {
        children, dataset: {}, style: {}, innerText: '', textContent: '',
        set innerHTML(value) {
            this.html = value;
            if (!value) children.length = 0;
        },
        get innerHTML() { return this.html; },
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name),
            contains: name => classes.has(name),
            toggle: (name, value) => value ? classes.add(name) : classes.delete(name),
        },
        setAttribute() {},
        addEventListener() {},
        focus() {},
        contains: () => false,
        appendChild: child => children.push(child),
        querySelector: () => null,
        querySelectorAll: () => [],
    };
}

function fixture(inventory, grid = emptyGrid()) {
    const ids = ['toast', 'rune-picker-overlay', 'rune-picker-list', 'rune-picker-detail', 'rune-stats-summary', 'rune-stats-list'];
    const elements = new Map(ids.map(id => [id, fakeElement()]));
    globalThis.document = { getElementById: id => elements.get(id) || null, createElement: fakeElement };
    globalThis.window = {};
    audio.playTone = () => {};
    const calls = [];
    const game = {
        ...rune_launcher_system,
        runeGrid: grid,
        runeInventory: inventory,
        ui_updateRuneGrid() { calls.push(['refresh', names(this.runeGrid)]); },
        sys_saveRunState() { calls.push(['save', names(this.runeGrid)]); },
    };
    return { game, calls, elements };
}

test('button submits once after choosing and reports the final distinct words', () => {
    const { game, calls, elements } = fixture([cryo, pierce, cryo, bounce, bounce]);
    assert.equal(game.ui_autoArrangeRunes(), true);
    const expected = ['专注射击', '动能衰变'];
    assert.deepEqual(calls, [['refresh', expected], ['save', expected]]);
    assert.equal(elements.get('toast').innerText, '已排布，激活 2 种词条');
    assert.equal(game.ui_autoArrangeRunes(), undefined);
    assert.equal(calls.length, 2);
    assert.equal(elements.get('toast').innerText, '库存中没有符文');
});

test('single rune reports zero; an empty inventory preserves the current grid', () => {
    const { game, calls, elements } = fixture([makeRune(cryo)]);
    assert.equal(game.ui_autoArrangeRunes(), true);
    assert.equal(elements.get('toast').innerText, '已排布，当前组合未激活词条');
    const savedGrid = game.runeGrid;
    game.ui_autoArrangeRunes();
    assert.equal(game.runeGrid, savedGrid);
    assert.deepEqual(calls, [['refresh', []], ['save', []]]);
    assert.equal(elements.get('toast').innerText, '库存中没有符文');
});

test('full optimal grid reports actual words and stays untouched without another save', () => {
    const first = arrangeRunes(emptyGrid(), [cryo, pierce, cryo, bounce, bounce, cryo, cryo, bounce, bounce]);
    const { game, calls, elements } = fixture([makeRune('rune_echo_1')], first.grid);
    assert.equal(game.ui_autoArrangeRunes(), false);
    assert.equal(game.runeGrid, first.grid);
    assert.equal(elements.get('toast').innerText, '已排布，激活 2 种词条');
    assert.deepEqual(calls, []);
});

test('picker and summary report actual layers for level 1 and 3', () => {
    for (const level of [1, 3]) {
        const rune = makeRune(cryo, level);
        const { game, elements } = fixture([rune]);
        game.ui_openRunePicker(0);
        assert.ok(elements.get('rune-picker-detail').innerHTML.includes('装入后，冰霜属性层数 +' + level + '（'));
        game._ui_updateRuneStatsDisplay(calcRuneBaseStats([rune, makeRune(pierce)], RUNE_DB));
        const copy = elements.get('rune-stats-list').children.map(child => child.textContent).join(' ');
        assert.doesNotMatch(copy, /同属性层数|共鸣|属性分阶强化已随/);
        assert.ok(copy.includes('冰霜 ' + level + ' 层'));
        assert.match(copy, /穿透 1 层/);
        assert.doesNotMatch(copy, /基础属性|加成|[+]/);
    }
});

test('compact layer summary and battlefield retain accessible names', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const emplacement = readFileSync(new URL('../src/pixel/emplacement.js', import.meta.url), 'utf8');
    assert.match(html, /id="rune-stats-summary"[^>]*aria-label="属性层数"[^>]*>\s*<div id="rune-stats-list"/);
    assert.match(emplacement, /'参与已激活词条'\s*:\s*'计入属性共鸣层数'/);
    assert.doesNotMatch(emplacement, /提供基础加成/);
});
