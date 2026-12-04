import assert from 'node:assert/strict';

import {
    createWorkshopEditorDraft,
    getAvailableComponentChoices,
    getEditorSlotModels,
    getWorkshopEditorEntryBlockReason,
    previewSlotOperation,
} from '../src/ui/workshop_editor.js';
import { fuseRuneIntoBoard } from '../src/rune_system.js';

let passed = 0;
function test(name, fn) {
    try {
        fn();
        passed++;
        console.log(`  PASS ${name}`);
    } catch (error) {
        console.error(`  FAIL ${name}`);
        throw error;
    }
}

const totalSlots = 12;
const baseLayout = Array.from({ length: totalSlots }, () => null);
baseLayout[0] = {
    id: 'dense_stagger',
    uid: 'module-current',
    pegStates: { 0: { type: 'pyro', level: 2, source: 'fusion' } },
    pluginStates: {},
};

console.log('Workshop editor transaction validation');

test('stowing a live upgraded instance snapshots its real level without mutating the source during preview', () => {
    const original = structuredClone(baseLayout);
    original[1] = { id: 'dense_stagger', uid: 'kept-board', pegStates: {} };
    const game = { currentModuleLayout: original, ownedModuleComponents: [], runeInventory: [],
        unlockedModuleSlots: 3, pegs: [{ moduleSlotIdx: 0, modulePegIdx: 0,
            type: 'pyro', level: 3, pos: { x: 30, y: 40 } }] };
    const draft = createWorkshopEditorDraft(game);
    assert.equal(original[0].pegStates[0].level, 2);
    const removal = previewSlotOperation(draft, { kind: 'remove', slotIdx: 0 });
    assert.equal(removal.ok, true);
    assert.equal(removal.inventory.find(item => item.uid === 'module-current').pegStates[0].level, 3);
    assert.equal(original[0].pegStates[0].level, 2);
});

test('previewing replacement does not mutate formal layout or inventory', () => {
    const game = {
        currentModuleLayout: baseLayout,
        ownedModuleComponents: [{ id: 'dense_stagger', uid: 'module-inventory' }],
        runeInventory: [],
        unlockedModuleSlots: 3,
    };
    const draft = createWorkshopEditorDraft(game);
    const result = previewSlotOperation(draft, {
        kind: 'equip',
        slotIdx: 1,
        componentUid: 'module-inventory',
    });

    assert.equal(result.ok, true);
    assert.equal(game.currentModuleLayout[1], null, 'formal slot stays empty before apply');
    assert.equal(game.ownedModuleComponents.length, 1, 'formal inventory keeps the candidate');
    assert.equal(result.layout[1].uid, 'module-inventory');
    assert.equal(result.inventory.length, 0);
    assert.equal(draft.layout[0].uid, 'module-current', 'preview keeps a snapshot base');
});

test('removing a component yields an explicit empty slot and returns the same UID', () => {
    const layout = [...baseLayout];
    layout[1] = { id: 'dense_stagger', uid: 'module-kept' };
    const game = {
        currentModuleLayout: layout,
        ownedModuleComponents: [],
        runeInventory: [],
        unlockedModuleSlots: 3,
    };
    const draft = createWorkshopEditorDraft(game);
    const result = previewSlotOperation(draft, { kind: 'remove', slotIdx: 0 });

    assert.equal(result.ok, true);
    assert.equal(result.layout[0], null, 'removal preview leaves a legal empty slot');
    assert.equal(result.inventory[0].uid, 'module-current');
    assert.equal(result.layout[1].uid, 'module-kept');
    assert.equal(result.layout.filter(Boolean).length, 1);
    assert.equal(game.currentModuleLayout[0].uid, 'module-current', 'formal slot is untouched');
});

test('removing the last playable pinboard is refused even with boards in inventory', () => {
    const draft = createWorkshopEditorDraft({
        currentModuleLayout: baseLayout,
        ownedModuleComponents: [{ id: 'dense_stagger', uid: 'module-inventory' }],
        unlockedModuleSlots: 3,
    });
    assert.match(previewSlotOperation(draft, { kind: 'remove', slotIdx: 0 }).reason, /保留一块/);
});

test('draft and operation snapshots isolate nested peg, plugin and overflow state', () => {
    const entry = {
        ...baseLayout[0],
        pluginStates: { wheel: { turn: 1 } },
        normalizedPegStates: [{ type: 'pyro' }],
        overflow: [{ type: 'damage' }],
    };
    const layout = [...baseLayout];
    layout[0] = entry;
    layout[1] = { id: 'dense_stagger', uid: 'module-kept' };
    const draft = createWorkshopEditorDraft({ currentModuleLayout: layout, unlockedModuleSlots: 3 });
    const removed = previewSlotOperation(draft, { kind: 'remove', slotIdx: 0 }).inventory[0];

    removed.pegStates[0].type = 'normal';
    removed.pluginStates.wheel.turn = 2;
    removed.normalizedPegStates[0].type = 'normal';
    removed.overflow[0].type = 'normal';

    for (const unmodified of [entry, draft.layout[0]]) {
        assert.equal(unmodified.pegStates[0].type, 'pyro');
        assert.equal(unmodified.pluginStates.wheel.turn, 1);
        assert.equal(unmodified.normalizedPegStates[0].type, 'pyro');
        assert.equal(unmodified.overflow[0].type, 'damage');
    }
});

test('available inventory lists only components that can fit the selected slot', () => {
    const game = {
        currentModuleLayout: baseLayout,
        ownedModuleComponents: [
            { id: 'dense_stagger', uid: 'fits' },
            { id: 'twin_wheel_bridge_module', uid: 'wide' },
        ],
        runeInventory: [],
        unlockedModuleSlots: 3,
    };
    const draft = createWorkshopEditorDraft(game);
    const choices = getAvailableComponentChoices(draft, 1);

    assert.equal(choices.length, 1);
    assert.equal(choices[0].component.uid, 'fits');
});

test('empty active slots are addressable and remain legal editor targets', () => {
    const game = {
        currentModuleLayout: Array.from({ length: totalSlots }, () => null),
        ownedModuleComponents: [],
        runeInventory: [],
        unlockedModuleSlots: 3,
    };
    const slots = getEditorSlotModels(createWorkshopEditorDraft(game));
    assert.equal(slots.length, 3);
    assert.equal(slots.every(slot => slot.empty), true);
});

test('editor entry is gated to the settled gathering checkpoint', () => {
    assert.match(
        getWorkshopEditorEntryBlockReason({ phase: 'combat' }),
        /待投/
    );
    assert.equal(
        getWorkshopEditorEntryBlockReason({
            phase: 'gathering',
            sys_getRunSavePoint: () => 'gathering_idle',
        }),
        ''
    );
    assert.match(
        getWorkshopEditorEntryBlockReason({
            phase: 'gathering',
            sys_getRunSavePoint: () => null,
        }),
        /飞行|结算/
    );
});

test('fusion consumes a rune once at commit and defers persistence', () => {
    let saves = 0;
    const rune = { id: 'rune_pyro_1', level: 1, uid: 'rune-one' };
    const game = {
        runeInventory: [rune],
        pendingFusions: [],
        saveData: { runeInventory: [rune] },
        sys_saveData: () => { saves++; },
    };

    const first = fuseRuneIntoBoard(game, rune, [{ id: 'rune_pyro_1', element: 'pyro', name: '烈焰符文' }], {
        deferSave: true,
    });
    assert.equal(first.ok, true);
    assert.equal(game.runeInventory.length, 0);
    assert.equal(game.pendingFusions.length, 1);
    assert.equal(game.pendingFusions[0].runeUid, 'rune-one');
    assert.equal(saves, 0, 'preview/commit orchestration owns the final save');

    const duplicate = fuseRuneIntoBoard(game, rune, [{ id: 'rune_pyro_1', element: 'pyro', name: '烈焰符文' }], {
        deferSave: true,
    });
    assert.equal(duplicate.ok, false);
    assert.equal(game.pendingFusions.length, 1, 'second click cannot inject twice');
});

console.log(`Result: ${passed}/${passed} passed`);
