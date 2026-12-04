import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import {
    MODULE_DEFS, buildModuleEntities, calcModuleSlotRect, createDefaultModuleLayout, createModuleInstance,
    ensureModuleLayoutInstances, collectModuleLayoutOverflow, getModuleSpan,
    initializeStarterPinboard, remapModulePegStates, rollStarterPegType, setModulePegState,
} from '../src/pinboard_modules.js';

let checks = 0;
const check = (condition, description) => { assert.ok(condition, description); checks++; };
const build = (instance, w = 180, h = 240) => buildModuleEntities(instance, 0, 0, w, h, { unlockedWeights: { pyro: 100000 } }, 0);
const attributeCount = instance => Object.values(instance.pegStates).concat(instance.pegStateOverflow || [])
    .filter(state => state.type !== 'normal').length;

const dense = createModuleInstance('dense_stagger');
let board = build(dense);
check(board.pegs.every(peg => peg.type === 'normal'), 'white board ignores old random weights');
check(dense.rarity === 'common', 'rarity belongs to instance');
for (let i = 0; i < board.pegs.length; i++) {
    setModulePegState(dense, board.pegs[i], { type: 'pyro', level: 1 + i % 3, source: 'fusion' });
}
const initial = attributeCount(dense);
remapModulePegStates(dense, 'bouncer');
board = build(dense);
check(attributeCount(dense) === initial, 'dense-to-sparse retains all attributes including overflow');
check(dense.pegStateOverflow.length > 0, 'smaller shape explicitly stores overflow');
const uid = dense.uid;
remapModulePegStates(dense, 'dense_stagger');
board = build(dense);
check(attributeCount(dense) === initial, 'expanding restores every overflow attribute');
check(dense.pegStateOverflow.length === 0, 'larger geometry exposes restored attributes');
check(dense.uid === uid && dense.rarity === 'common', 'shape change preserves instance identity and rarity');
const stable = JSON.stringify(dense.pegStates);
build(dense);
check(JSON.stringify(dense.pegStates) === stable, 'unchanged rebuild has deterministic mapping');
build(dense, 70, 120);
check(attributeCount(dense) === initial, 'viewport shrink retains overflow');
build(dense, 180, 240);
check(attributeCount(dense) === initial, 'viewport restoration retains attributes');

const white = createModuleInstance('dense_stagger');
build(white);
for (let cycle = 0; cycle < 3; cycle++) {
    for (const shape of ['baffle', 'bounce_chamber']) {
        remapModulePegStates(white, shape);
        build(white);
        check(attributeCount(white) === 0, 'cycling a white instance cannot mint new built-in attributes');
    }
}

const layout = createDefaultModuleLayout(15, 10);
const game = { currentModuleLayout: layout, pegs: [], pinboardStarterSeeded: false };
layout.forEach((entry, index) => {
    if (!entry?.id) return;
    const generated = build(entry);
    generated.pegs.forEach(peg => { peg.moduleSlotIdx = index; });
    game.pegs.push(...generated.pegs);
});
const seeded = initializeStarterPinboard(game, () => 0.234);
check(seeded.seeded && seeded.guaranteedCount === 3, 'starter reserves three guaranteed results');
check(seeded.results.filter(result => result.guaranteed).length === 3, 'starter marks three distinct guaranteed sites');
check(game.pegs.filter(peg => peg.type !== 'normal').length === 3, 'fixed white sample adds no random attributes');
check(new Set(seeded.results.map(result => result.type)).size === 3, 'bounce damage pierce all usable initially');
check(initializeStarterPinboard(game).seeded === false, 'rebuild never reseeds');
check(initializeStarterPinboard({ pegs: game.pegs }).legacy, 'missing old-save flag does not seed');
check(initializeStarterPinboard({ ...game, pinboardStarterSeeded: false, _runStateRestoreActive: true }).seeded === false,
    'restore cannot seed while loading');

check(rollStarterPegType(() => 0.149999) === 'bounce', '15% band includes its lower boundary');
check(rollStarterPegType(() => 0.15) === 'damage', 'damage starts after the 15% bounce denominator');
check(rollStarterPegType(() => 0.18) === 'pierce', 'pierce starts after the next 3% band');
check(rollStarterPegType(() => 0.20) === 'normal', 'remaining 80% stays white');

function mulberry32(seed) {
    return function random() {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

// All six pegs arrive in storage order. The first row goes right, the next left.
const twoRows = Array.from({ length: 6 }, (_, i) => ({
    pos: { x: (i % 3) * 30, y: Math.floor(i / 3) * 30 },
    type: 'normal', moduleSlotIdx: 0, modulePegIdx: i,
}));
const draws = [0.999, 0.999, 0.999, 0.999, 0.999, 0.14, 0.18, 0.5];
initializeStarterPinboard({ currentModuleLayout: [createModuleInstance('dense_stagger')],
    pegs: twoRows, pinboardStarterSeeded: false }, () => draws.shift());
assert.deepEqual(twoRows.map(p => p.type), ['bounce', 'damage', 'pierce', 'normal', 'pierce', 'bounce']);
check(draws.length === 0, 'each unreserved peg takes exactly one roll in reveal order');

const config = CONFIG.gameplay;
const totalSlots = config.moduleCols * config.moduleRows;
const boards = 1024;
const rolledCounts = { bounce: 0, damage: 0, pierce: 0, normal: 0 };
let rollDenominator = 0;
for (let i = 0; i < boards; i++) {
    const modules = createDefaultModuleLayout(totalSlots, config.moduleDefaultSlots);
    const pegs = [];
    modules.forEach((entry, slot) => {
        if (!entry?.id) return;
        const rect = calcModuleSlotRect(slot, 480, 720, config, getModuleSpan(entry.id));
        const built = buildModuleEntities(entry, rect.x, rect.y, rect.w, rect.h, {}, slot);
        for (const p of built.pegs) {
            p.moduleSlotIdx = slot;
            pegs.push(p);
        }
    });
    const receipt = initializeStarterPinboard({ pegs, currentModuleLayout: modules,
        pinboardStarterSeeded: false }, mulberry32(0x5eed1234 + i));
    assert.equal(receipt.results.filter(p => p.guaranteed).length, 3);
    for (const p of pegs.filter(p => p.shape !== 'barrier')) {
        const state = modules[p.moduleSlotIdx].pegStates[p.modulePegIdx];
        assert.equal(state.type, p.type, 'saved type must equal the physical type');
        if (state.source === 'starter') continue;
        rolledCounts[p.type]++;
        rollDenominator++;
    }
}
for (const [type, probability] of Object.entries({bounce: 0.15, damage: 0.03, pierce: 0.02, normal: 0.80})) {
    const deviation = Math.sqrt(probability * (1 - probability) / rollDenominator);
    check(Math.abs(rolledCounts[type] / rollDenominator - probability) < 4 * deviation,
        `seeded five-module boards reproduce the ${type} drop rate`);
}
console.log('Opening boards:', JSON.stringify({ boards, rollDenominator, rolledCounts }));

const legacy = Array.from({ length: 20 }, (_, i) => createModuleInstance('dense_stagger', { uid: `legacy-${i}` }));
const reduced = ensureModuleLayoutInstances(legacy, 15, 10);
const overflow = collectModuleLayoutOverflow(reduced);
check(reduced.filter(entry => entry?.id).length + overflow.length === 20, 'legacy full-grid migration loses no modules');
check(collectModuleLayoutOverflow(reduced, overflow).length === overflow.length, 'overflow drain does not duplicate');

const minDistance = 2 * (CONFIG.physics.pegRadius || 4)
    + 2 * ((CONFIG.physics.marbleRadius || 5.8) + (CONFIG.physics.maxMarbleSizeBonus || 0))
    + (CONFIG.physics.pinboardSpacingBuffer || 1);
for (const id of Object.keys(MODULE_DEFS)) {
    const span = getModuleSpan(id);
    const pegs = build(createModuleInstance(id), 92 * span.cols, 220 * span.rows).pegs;
    const circles = pegs.filter(peg => peg.shape !== 'barrier');
    check(circles.every(peg => Number.isFinite(peg.pos.x) && Number.isFinite(peg.pos.y)), `${id}: finite positions`);
    for (let a = 0; a < circles.length; a++) {
        for (let b = a + 1; b < circles.length; b++) {
            const distance = Math.hypot(circles[a].pos.x - circles[b].pos.x, circles[a].pos.y - circles[b].pos.y);
            assert.ok(distance + 1e-7 >= minDistance, `${id}: circle passage ${distance} < ${minDistance}`);
        }
    }
    checks++;
}
console.log(`pinboard geometry: ${checks} checks passed`);
