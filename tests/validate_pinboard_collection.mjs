import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { eventBus } from '../src/event_bus.js';
import { Peg } from '../src/entities.js';
import {
    MODULE_DEFS, buildModuleEntities, calcModuleSlotRect, createModuleInstance, createModuleRef,
    getModuleSpan, setModulePegState,
} from '../src/pinboard_modules.js';
import {
    changePinboardShape, cleanPinboard, confirmPinboardInfusion, countCleanablePinboardPegs,
    fusePinboardModules, getPinboardCollection, getPinboardShapeOptions, grantPinboardPack, openPinboardPack,
    PINBOARD_INFUSION_LEVELS, previewPinboardInfusion,
} from '../src/pinboard_collection.js';

let passed = 0;
function test(name, run) {
    run();
    passed++;
    console.log(`PASS ${name}`);
}

const cfg = CONFIG.gameplay;
const makeModule = (id = 'dense_stagger', rarity) => createModuleInstance(id, { rarity });
function createGame({ deployed = [makeModule()], inventory = [], runes = [] } = {}) {
    const layout = Array(cfg.moduleCols * cfg.moduleRows).fill(null);
    deployed.forEach((entry, index) => { layout[index] = entry; });
    const game = {
        currentModuleLayout: layout,
        ownedModuleComponents: inventory,
        pinboardPacks: [],
        pinboardCleaners: 0,
        runeInventory: runes,
        unlockedModuleSlots: layout.length,
        width: 800,
        height: 920,
        savePoint: 'gathering_idle',
        allowSave: true,
        saveCount: 0,
        sys_getRunSavePoint() { return this.savePoint; },
        sys_saveRunState() {
            this.saveCount++;
            return this.allowSave;
        },
        phase_gathering_initPachinko() {
            this.pegs = [];
            this.specialSlots = [];
            for (const [slotIdx, entry] of this.currentModuleLayout.entries()) {
                if (!entry?.id) continue;
                const rect = calcModuleSlotRect(slotIdx, this.width, this.height, cfg, getModuleSpan(entry.id));
                const { pegs, specialSlots } = buildModuleEntities(entry, rect.x, rect.y, rect.w, rect.h, this, slotIdx);
                for (const peg of pegs) peg.moduleSlotIdx = slotIdx;
                for (const slot of specialSlots) slot.moduleSlotIdx = slotIdx;
                this.pegs.push(...pegs);
                this.specialSlots.push(...specialSlots);
            }
        },
    };
    game.phase_gathering_initPachinko();
    return game;
}

function withRandom(values, run) {
    const before = Math.random;
    let index = 0;
    Math.random = () => {
        assert.ok(index < values.length, 'each random draw must be accounted for');
        return values[index++];
    };
    try {
        const result = run();
        assert.equal(index, values.length, 'must make exactly the expected random draws');
        return result;
    } finally {
        Math.random = before;
    }
}

test('consumes three modules, deletes all matching layout references, and opens one same-rarity module', () => {
    const equipped = makeModule('funnel');
    const kept = makeModule();
    const inventory = [makeModule(), makeModule()];
    const game = createGame({ deployed: [equipped, createModuleRef(0), kept], inventory });
    const fused = fusePinboardModules(game, [equipped.uid, ...inventory.map(module => module.uid)]);
    assert.equal(fused.ok, true);
    assert.equal(fused.pack.rarity, 'rare');
    assert.deepEqual(game.currentModuleLayout.slice(0, 3).map(entry => entry?.uid || null), [null, null, kept.uid]);
    assert.equal(game.pegs.some(peg => peg.moduleSlotIdx !== 2), false);
    assert.deepEqual(getPinboardCollection(game).inventory, []);
    assert.deepEqual(getPinboardCollection(game).packs, [fused.pack]);
    const layoutAfterFuse = game.currentModuleLayout;
    const opened = withRandom([0.5], () => openPinboardPack(game, fused.pack.uid));
    assert.equal(opened.ok, true);
    assert.equal(opened.module.rarity, 'rare');
    assert.equal(game.currentModuleLayout, layoutAfterFuse);
    assert.deepEqual(game.ownedModuleComponents, [opened.module]);
    assert.deepEqual(game.pinboardPacks, []);
    assert.equal(openPinboardPack(game, fused.pack.uid).ok, false);
    assert.equal(game.saveCount, 2);
});

test('rejects duplicate, mixed-rarity, maximum-rarity, and last playable module inputs', () => {
    const equipped = makeModule();
    const common = [makeModule(), makeModule()];
    const max = Array.from({ length: 3 }, () => makeModule('turbine_loop_module'));
    const rare = makeModule('wheel_module');
    const game = createGame({ deployed: [equipped], inventory: [...common, ...max, rare] });
    const inventoryBefore = game.ownedModuleComponents;
    assert.equal(fusePinboardModules(game, [equipped.uid, common[0].uid, common[0].uid]).ok, false);
    assert.equal(fusePinboardModules(game, [common[0].uid, common[1].uid, rare.uid]).ok, false);
    assert.equal(fusePinboardModules(game, max.map(module => module.uid)).ok, false);
    assert.equal(fusePinboardModules(game, [equipped.uid, ...common.map(module => module.uid)]).ok, false);
    assert.equal(game.ownedModuleComponents, inventoryBefore);
    assert.equal(game.currentModuleLayout[0], equipped);
    assert.equal(game.saveCount, 0);
});

test('rolls back grant, equipped fusion and pack opening on save failure', () => {
    const equipped = makeModule('funnel');
    const inventory = [makeModule(), makeModule()];
    const game = createGame({ deployed: [equipped, createModuleRef(0), makeModule()], inventory });
    const packs = game.pinboardPacks;
    const layout = game.currentModuleLayout;
    const pegs = game.pegs;
    game.allowSave = false;
    assert.equal(grantPinboardPack(game, 'rare').ok, false);
    assert.equal(fusePinboardModules(game, [equipped.uid, ...inventory.map(module => module.uid)]).ok, false);
    assert.equal(game.pinboardPacks, packs);
    assert.equal(game.currentModuleLayout, layout);
    assert.equal(game.pegs, pegs);
    assert.equal(game.ownedModuleComponents, inventory);

    game.savePoint = 'combat_idle';
    assert.equal(grantPinboardPack(game, 'epic').ok, false);
    const granted = grantPinboardPack(game, 'epic', { deferSave: true });
    assert.equal(granted.ok, true);
    assert.equal(game.saveCount, 2);
    assert.equal(openPinboardPack(game, granted.pack.uid).ok, false);
    game.savePoint = 'gathering_idle';
    assert.equal(withRandom([0], () => openPinboardPack(game, granted.pack.uid)).ok, false);
    assert.deepEqual(game.pinboardPacks, [granted.pack]);
    assert.equal(game.ownedModuleComponents, inventory);
});

test('shape changes preserve identity, rarity, and every invested attribute through overflow', () => {
    const game = createGame({ deployed: [makeModule('dense_stagger', 'rare')] });
    const equipped = game.currentModuleLayout[0];
    const origins = game.pegs.slice(0, 7);
    const runeIds = origins.map((_, index) => `test-rune-${index}`);
    origins.forEach((peg, index) => {
        const state = { type: 'pierce', level: 4, infusedRuneId: runeIds[index], fusionSourceLevel: 4 };
        Object.assign(peg, state);
        setModulePegState(equipped, peg, state);
    });
    const toThin = changePinboardShape(game, equipped.uid, 'baffle');
    assert.equal(toThin.ok, true);
    assert.equal(toThin.module.uid, equipped.uid);
    assert.equal(toThin.module.rarity, equipped.rarity);
    assert.ok(toThin.module.pegStateOverflow.length > 0);
    const toWide = changePinboardShape(game, equipped.uid, 'funnel');
    assert.equal(toWide.ok, true);
    assert.equal(toWide.module.uid, equipped.uid);
    assert.equal(toWide.module.rarity, equipped.rarity);
    assert.equal(game.currentModuleLayout[1].ref, 0);
    assert.deepEqual(game.pegs.map(peg => peg.infusedRuneId).filter(Boolean).sort(), runeIds);
    assert.ok(game.pegs.filter(peg => peg.infusedRuneId).every(peg => peg.type === 'pierce' && peg.level === 4));
    assert.equal(toWide.module.pegStateOverflow.length, 0);
});

test('rejects equipped shape overlap and rolls back a failed shape save', () => {
    const equipped = makeModule();
    const neighbor = makeModule();
    const stored = makeModule('wheel_module');
    const game = createGame({ deployed: [equipped, neighbor], inventory: [stored] });
    const layout = game.currentModuleLayout;
    const pegs = game.pegs;
    const options = getPinboardShapeOptions(game, equipped.uid).map(({ id }) => id);
    assert.equal(options.includes('funnel'), false);
    assert.equal(options.includes('dense_stagger'), false);
    assert.equal(options.includes('bouncer'), true);
    assert.equal(changePinboardShape(game, equipped.uid, 'funnel').ok, false);
    assert.equal(game.saveCount, 0);
    game.allowSave = false;
    assert.equal(changePinboardShape(game, equipped.uid, 'bouncer').ok, false);
    assert.equal(game.currentModuleLayout, layout);
    assert.equal(game.pegs, pegs);
    game.allowSave = true;
    const transformed = changePinboardShape(game, stored.uid, 'dense_stagger');
    assert.equal(transformed.ok, true);
    assert.equal(transformed.module.uid, stored.uid);
    assert.equal(transformed.module.rarity, 'rare');
    assert.equal(game.currentModuleLayout, layout);
    assert.equal(game.pegs, pegs);
});

test('shape menus and direct transactions cannot acquire mechanics above instance rarity', () => {
    const game = createGame({ inventory: ['common', 'rare', 'epic', 'legendary']
        .map(rarity => makeModule('dense_stagger', rarity)) });
    const tiers = ['common', 'rare', 'epic', 'legendary'];
    for (const module of game.ownedModuleComponents) {
        const options = getPinboardShapeOptions(game, module.uid);
        assert.ok(options.every(option => tiers.indexOf(MODULE_DEFS[option.id].rarity) <= tiers.indexOf(module.rarity)));
        if (module.rarity !== 'legendary') {
            const inventory = game.ownedModuleComponents;
            assert.equal(changePinboardShape(game, module.uid, 'turbine_loop_module').ok, false);
            assert.equal(game.ownedModuleComponents, inventory);
        }
    }
    assert.equal(game.saveCount, 0);
});

test('shape change retains the real runtime peg upgrade rather than a stale module record', () => {
    const game = createGame();
    const peg = game.pegs[0];
    peg.type = 'pyro';
    peg.level = 1;
    setModulePegState(game.currentModuleLayout[0], peg, { type: 'pyro', level: 1 });
    peg.upgrade();
    const actualLevel = peg.level;
    assert.ok(actualLevel > 1);
    assert.equal(changePinboardShape(game, game.currentModuleLayout[0].uid, 'std_stagger').ok, true);
    assert.deepEqual(game.pegs.filter(item => item.type === 'pyro').map(item => item.level), [actualLevel]);
});

test('legacy stored indexed attributes use actual old shape coordinates before remapping', () => {
    const module = makeModule('dense_stagger');
    module.pegStates = { 0: { type: 'pyro', level: 2 } };
    const game = createGame({ inventory: [module] });
    const oldRect = calcModuleSlotRect(0, game.width, game.height, cfg, getModuleSpan(module.id));
    const oldBuilt = buildModuleEntities(structuredClone(module), oldRect.x, oldRect.y, oldRect.w, oldRect.h, game, 0);
    const source = oldBuilt.pegs[0].moduleNormalizedPosition;
    const newRect = calcModuleSlotRect(0, game.width, game.height, cfg, getModuleSpan('funnel'));
    const target = buildModuleEntities(makeModule('funnel'), newRect.x, newRect.y, newRect.w, newRect.h, game, 0);
    const nearest = target.pegs.map((peg, index) => ({ index, distance:
        Math.hypot(peg.moduleNormalizedPosition.x - source.x, peg.moduleNormalizedPosition.y - source.y) }))
        .sort((a, b) => a.distance - b.distance || a.index - b.index)[0].index;
    assert.equal(changePinboardShape(game, module.uid, 'funnel').ok, true);
    const converted = game.ownedModuleComponents[0];
    assert.equal(converted.pegStates[nearest].type, 'pyro');
    assert.equal(Object.values(converted.pegStates).filter(state => state.type === 'pyro').length, 1);
});

test('rebuilding a changed or consumed board also retains neighbouring live upgrades', () => {
    const game = createGame({ deployed: [makeModule(), makeModule(), makeModule(), makeModule()] });
    const neighbour = game.pegs.find(peg => peg.moduleSlotIdx === 1);
    neighbour.type = 'cryo';
    neighbour.level = 1;
    setModulePegState(game.currentModuleLayout[1], neighbour, { type: 'cryo', level: 1 });
    neighbour.upgrade();
    const level = neighbour.level;
    const uid = game.currentModuleLayout[1].uid;
    assert.equal(changePinboardShape(game, game.currentModuleLayout[0].uid, 'std_stagger').ok, true);
    assert.deepEqual(game.pegs.filter(peg => peg.moduleSlotIdx === 1 && peg.type === 'cryo').map(peg => peg.level), [level]);
    const upgraded = game.pegs.find(peg => peg.moduleSlotIdx === 1 && peg.type === 'cryo');
    upgraded.upgrade();
    const finalLevel = upgraded.level;
    const consumed = game.currentModuleLayout.filter(entry => entry?.id && entry.uid !== uid).map(entry => entry.uid);
    assert.equal(fusePinboardModules(game, consumed).ok, true);
    assert.deepEqual(game.pegs.filter(peg => peg.type === 'cryo').map(peg => peg.level), [finalLevel]);
});

function createInfusionGame(level = 2, fixturePegs) {
    const game = createGame({ runes: [{ id: 'rune_pyro_1', level, uid: 'real-rune' }] });
    const fixtures = fixturePegs || [
        new Peg(10, 10), new Peg(90, 10), new Peg(91, 10),
        new Peg(15, 10, 'bounce'), new Peg(20, 10), new Peg(22, 10),
    ];
    if (!fixturePegs) {
        fixtures.forEach((peg, index) => {
            if (index !== 5) peg.moduleSlotIdx = 0;
            peg.modulePegIdx = index;
        });
        fixtures[4].shape = 'barrier';
    }
    game.pegs = fixtures;
    return game;
}

const CENTER = { x: 10, y: 10 };

test('per-level preview reports a capped guarantee and the shared extra-roll table without rolling or charging', () => {
    const eligible = [1, 2, 3, 3];
    const guaranteed = [1, 1, 2, 2];
    for (const [index, config] of PINBOARD_INFUSION_LEVELS.entries()) {
        const game = createInfusionGame(index + 1);
        const preview = withRandom([], () => previewPinboardInfusion(game, 0, CENTER));
        assert.equal(preview.ok, true);
        assert.equal(preview.radius, config.radius);
        assert.equal(preview.guaranteedCount, guaranteed[index]);
        assert.equal(preview.extraProbability, config.extraProbability);
        assert.equal(preview.eligibleCount, eligible[index]);
        assert.equal(preview.extraCandidateCount, eligible[index] - guaranteed[index]);
        assert.equal(preview.cost, 1);
        assert.equal(game.runeInventory.length, 1);
        assert.equal(game.saveCount, 0);
    }

    const sparse = createInfusionGame(4, [Object.assign(new Peg(10, 10), { moduleSlotIdx: 0, modulePegIdx: 0 })]);
    const capped = previewPinboardInfusion(sparse, 0, CENTER);
    assert.equal(capped.ok, true);
    assert.equal(capped.eligibleCount, 1);
    assert.equal(capped.guaranteedCount, 1);
    assert.equal(capped.extraCandidateCount, 0);
});

test('guarantee takes nearest balls then stable ties, and only remaining white pegs roll extra', () => {
    const tieCenter = { x: 20, y: 10 };
    const fixtures = [
        Object.assign(new Peg(20, 10), { moduleSlotIdx: 0, modulePegIdx: 0 }),
        Object.assign(new Peg(10, 10), { moduleSlotIdx: 0, modulePegIdx: 1 }),
        Object.assign(new Peg(30, 10), { moduleSlotIdx: 0, modulePegIdx: 2 }),
        Object.assign(new Peg(50, 10), { moduleSlotIdx: 0, modulePegIdx: 3 }),
        Object.assign(new Peg(20, 10, 'bounce'), { moduleSlotIdx: 0, modulePegIdx: 4 }),
        Object.assign(new Peg(20, 10), { moduleSlotIdx: 0, modulePegIdx: 5, shape: 'barrier' }),
    ];
    const game = createInfusionGame(3, fixtures);
    const audit = [];
    const off = eventBus.on('pinboard:infused', event => audit.push(event));
    try {
        const preview = previewPinboardInfusion(game, 0, tieCenter);
        assert.equal(preview.eligibleCount, 4);
        assert.equal(preview.guaranteedCount, 2);
        assert.deepEqual(preview.targets.slice(0, 2).map(target => [target.x, target.y]), [[20, 10], [10, 10]]);
        const result = withRandom([0.05, 0.09], () => confirmPinboardInfusion(game, preview.token));
        assert.equal(result.ok, true);
        assert.equal(result.affected, 3);
        assert.equal(result.guaranteedCount, 2);
        assert.equal(result.extraAffected, 1);
        assert.equal(result.extraProbability, 0.08);
        assert.deepEqual(game.runeInventory, []);
        assert.deepEqual(game.pegs.map(peg => peg.type), ['pyro', 'pyro', 'pyro', 'normal', 'bounce', 'normal']);
        assert.equal(game.currentModuleLayout[0].pegStates[0].infusedRuneId, 'rune_pyro_1');
        assert.equal(game.currentModuleLayout[0].pegStates[0].fusionSourceLevel, 3);
        assert.equal(game.saveCount, 1);
        assert.equal(confirmPinboardInfusion(game, preview.token).ok, false);
        assert.deepEqual(result.affectedPegs.map(item => item.modulePegIdx), [0, 1, 2]);
        assert.equal(audit.length, 1);
        assert.equal(audit[0].id, result.id);
        assert.equal(audit[0].affected, 3);
        assert.equal(audit[0].guaranteedCount, 2);
        assert.equal(audit[0].extraAffected, 1);
    } finally {
        off();
    }
});

test('always guarantees at least one hit and never charges empty, canceled, stale, or repeated confirms', () => {
    const game = createInfusionGame(1);
    const empty = withRandom([], () => previewPinboardInfusion(game, 0, { x: 999, y: 999 }));
    assert.equal(empty.ok, false);
    assert.equal(game.pinboardInfusionPreview, null);
    const canceled = previewPinboardInfusion(game, 0, CENTER);
    game.pinboardInfusionPreview = null;
    assert.equal(withRandom([], () => confirmPinboardInfusion(game, canceled.token)).ok, false);
    const stale = previewPinboardInfusion(game, 0, CENTER);
    game.runeInventory[0] = { ...game.runeInventory[0] };
    assert.equal(withRandom([], () => confirmPinboardInfusion(game, stale.token)).ok, false);
    const moved = previewPinboardInfusion(game, 0, CENTER);
    game.pegs[0].pos.x++;
    assert.equal(withRandom([], () => confirmPinboardInfusion(game, moved.token)).ok, false);
    const old = previewPinboardInfusion(game, 0, CENTER);
    const latest = previewPinboardInfusion(game, 0, CENTER);
    assert.equal(withRandom([], () => confirmPinboardInfusion(game, old.token)).ok, false);
    assert.equal(game.saveCount, 0);
    const result = withRandom([], () => confirmPinboardInfusion(game, latest.token));
    assert.equal(result.ok, true);
    assert.equal(result.affected, 1);
    assert.equal(result.guaranteedCount, 1);
    assert.equal(result.extraAffected, 0);
    assert.deepEqual(result.affectedPegs.map(item => item.modulePegIdx), [0]);
    assert.equal(game.runeInventory.length, 0);
    assert.equal(game.saveCount, 1);
    assert.equal(withRandom([], () => confirmPinboardInfusion(game, latest.token)).ok, false);
    assert.equal(game.saveCount, 1);
});

test('a failed infusion save restores the exact rune array, module records, and live peg attributes', () => {
    const game = createInfusionGame(2);
    const inventory = game.runeInventory;
    const layout = game.currentModuleLayout;
    const pegBefore = { ...game.pegs[0] };
    const preview = previewPinboardInfusion(game, 0, CENTER);
    game.allowSave = false;
    let events = 0;
    const off = eventBus.on('pinboard:infused', () => events++);
    try {
        assert.equal(withRandom([0], () => confirmPinboardInfusion(game, preview.token)).ok, false);
        assert.equal(game.runeInventory, inventory);
        assert.equal(game.currentModuleLayout, layout);
        assert.deepEqual({ ...game.pegs[0] }, pegBefore);
        assert.equal(confirmPinboardInfusion(game, preview.token).ok, false);
        assert.equal(events, 0);
    } finally {
        off();
    }
});

test('cleaner clears built-ins and attributes through rebuild, while preserving geometry and inventory', () => {
    const stored = makeModule('baffle');
    const game = createGame({ deployed: [makeModule('baffle'), makeModule('wheel_module')], inventory: [stored] });
    const originalLayout = game.currentModuleLayout;
    const barrier = game.pegs.find(peg => peg.shape === 'barrier');
    const segment = barrier.segment;
    const slots = game.specialSlots;
    const state = game.currentModuleLayout[0];
    state.pegStateOverflow = [{ type: 'pierce', level: 2, nx: 0.5, ny: 0.5 }];
    const expected = game.pegs.filter(peg => peg.type !== 'normal').length + 1;
    assert.equal(countCleanablePinboardPegs(game), expected);
    assert.equal(cleanPinboard(game).ok, false);
    game.pinboardCleaners = 2;
    game.allowSave = false;
    assert.equal(cleanPinboard(game).ok, false);
    assert.equal(game.currentModuleLayout, originalLayout);
    assert.equal(game.pinboardCleaners, 2);
    assert.equal(barrier.type, 'pink');
    game.allowSave = true;
    assert.deepEqual(cleanPinboard(game), { ok: true, cleared: expected });
    assert.equal(game.pinboardCleaners, 1);
    assert.equal(barrier.segment, segment);
    assert.equal(game.specialSlots, slots);
    assert.equal(game.ownedModuleComponents[0], stored);
    game.phase_gathering_initPachinko();
    assert.ok(game.pegs.every(peg => peg.type === 'normal'));
    assert.deepEqual(game.pegs.find(peg => peg.shape === 'barrier').segment, segment);
    assert.equal(game.specialSlots.length, slots.length);
    assert.equal(countCleanablePinboardPegs(game), 0);
    assert.equal(cleanPinboard(game).ok, false);
    assert.equal(game.pinboardCleaners, 1);
});

console.log(`Pinboard collection validation: ${passed} passed`);
