import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import {
    MODULE_DEFS, buildModuleEntities, createDefaultModuleLayout, createModuleInstance,
    ensureModuleLayoutInstances, collectModuleLayoutOverflow, getModuleSpan,
    initializeStarterPinboard, remapModulePegStates, setModulePegState,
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
check(seeded.seeded && seeded.results.length === 3, 'starter generates exactly three results');
check(game.pegs.filter(peg => peg.type !== 'normal').length === 3, 'physical board has exactly three attributes');
check(new Set(seeded.results.map(result => result.type)).size === 3, 'bounce damage pierce all usable initially');
check(initializeStarterPinboard(game).seeded === false, 'rebuild never reseeds');
check(initializeStarterPinboard({ pegs: game.pegs }).legacy, 'missing old-save flag does not seed');
check(initializeStarterPinboard({ ...game, pinboardStarterSeeded: false, _runStateRestoreActive: true }).seeded === false,
    'restore cannot seed while loading');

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
