'use strict';

const EDIT_ENTRY = '[data-workshop-action="edit"]';
const EDITOR_LAYER = '#module-editor-layer';
const APPLY_BUTTON = '#me-start-btn';
const RUNE_ID = 'rune_pyro_1';
const RUNE_UID = 'pinboard-suite-rune';
const EQUIP_UID = 'pinboard-suite-equip';
const BOARD_UID = 'pinboard-suite-board';

function assertVisibleState(assert, state, label) {
    assert(state?.entryCount === 1, `${label}: expected one workshop edit entry, got ${state?.entryCount}`);
    assert(state.entryVisible === true, `${label}: workshop edit entry is not visible`);
    assert(state.entryHit === true, `${label}: workshop edit entry center is not hit-test reachable`);
    assert(state.genericEntry === false, `${label}: legacy pinboard edit entry is still visible`);
}

async function closePinboardDom(page) {
    await page.evaluate(() => {
        try {
            if (game?._moduleEditorActive) {
                game.ui_hideModuleEditor({
                    force: true,
                    invokeOnComplete: false,
                    reason: 'pinboard_suite_cleanup',
                });
            }
        } catch (_error) {
            // The page may be between fixture states.
        }
        document.getElementById('module-editor-layer')?.remove();
        document.getElementById('module-editor-entry-layer')?.remove();
        document.getElementById('me-picker-backdrop')?.remove();
        document.getElementById('me-rune-picker-backdrop')?.remove();
        if (game) {
            game._moduleEditorActive = false;
            game._moduleEditorState = null;
            game._moduleEditorSelectedComponentUid = null;
            game._moduleEditorSelectedSlotIdx = null;
            game._moduleEditorRunePreview = null;
            game._moduleEditorPlacementPreview = null;
        }
        if (window.__pinboardSuiteRandomInstalled && window.__pinboardSuiteOriginalRandom) {
            Math.random = window.__pinboardSuiteOriginalRandom;
            window.__pinboardSuiteRandomInstalled = false;
            delete window.__pinboardSuiteOriginalRandom;
        }
    });
}

async function waitForWorkshopReady(page) {
    await page.waitForFunction(() => {
        if (!game || game.phase !== 'gathering') return false;
        const hud = document.getElementById('workshop-hud');
        const state = game.workshopState;
        return !!(
            hud
            && hud.hidden === false
            && state?.active
            && state.status === 'ready'
        );
    }, { timeout: 8000 });
    await page.waitForSelector(EDIT_ENTRY, { state: 'visible', timeout: 8000 });
}

async function preparePinboardFixture(page, options = {}) {
    await closePinboardDom(page);
    const layoutMode = options.layoutMode || 'mixed';
    const inventory = options.inventory || [];
    const runes = options.runes || [];
    await page.evaluate(({ layoutMode, inventory, runes, boardUid }) => {
        if (!window.__pinboardSuiteRandomInstalled) {
            window.__pinboardSuiteOriginalRandom = Math.random;
            Math.random = () => 0;
            window.__pinboardSuiteRandomInstalled = true;
        }

        game.sys_resetGame();
        game.phase_startGatheringPhase();

        const activeSlots = (game._moduleEditor_getSlotRects?.() || []).map(item => item.idx);
        const totalSlots = Array.isArray(game.currentModuleLayout) && game.currentModuleLayout.length > 0
            ? game.currentModuleLayout.length
            : 15;
        const layout = Array.from({ length: totalSlots }, () => null);
        if (layoutMode !== 'empty' && activeSlots.length > 0) {
            layout[activeSlots[0]] = {
                id: 'dense_stagger',
                uid: boardUid,
                pegStates: {},
                pluginStates: {},
            };
        }

        game.currentModuleLayout = layout;
        game.ownedModuleComponents = inventory.map(item => ({ ...item }));
        game.runeInventory = runes.map(item => ({ ...item }));
        game.pendingFusions = [];
        game.phase_gathering_initPachinko(false);
        game.workshopState.status = 'ready';
        game.workshop_renderHud();
        game.workshop_syncEditorAvailability();
        game.sys_saveRunState();

        const emptySlot = activeSlots.find(idx => !game.currentModuleLayout[idx]);
        const occupiedSlot = activeSlots.find(idx => {
            const entry = game.currentModuleLayout[idx];
            return !!entry && !entry.ref;
        });
        window.__pinboardFixtureData = {
            activeSlots,
            emptySlot: Number.isInteger(emptySlot) ? emptySlot : null,
            occupiedSlot: Number.isInteger(occupiedSlot) ? occupiedSlot : null,
        };
        return window.__pinboardFixtureData;
    }, {
        layoutMode,
        inventory,
        runes,
        boardUid: BOARD_UID,
    });
    await waitForWorkshopReady(page);
    return page.evaluate(() => window.__pinboardFixtureData);
}

async function getWorkshopSurfaceState(page) {
    return page.evaluate(() => {
        const entries = Array.from(document.querySelectorAll('[data-workshop-action="edit"]'));
        const entry = entries[0] || null;
        const genericEntry = document.getElementById('me-edit-entry-btn');
        let entryHit = false;
        if (entry) {
            const rect = entry.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            entryHit = hit === entry || !!hit?.closest?.('[data-workshop-action="edit"]');
        }
        return {
            pathname: location.pathname,
            pixel: document.documentElement.classList.contains('art-pixel') && game?.pixelArtMode === true,
            pixelWorkshopCss: !!document.querySelector('link[href*="pixel_workshop.css"]'),
            entryCount: entries.length,
            entryVisible: !!entry && entry.offsetParent !== null && getComputedStyle(entry).visibility !== 'hidden',
            entryHit,
            genericEntry: !!genericEntry && genericEntry.offsetParent !== null,
            hudVisible: document.getElementById('workshop-hud')?.hidden === false,
        };
    });
}

async function openWorkshopEditor(page) {
    await page.click(EDIT_ENTRY);
    await page.waitForFunction(() => {
        const layer = document.getElementById('module-editor-layer');
        return !!(
            game?._moduleEditorActive
            && layer
            && layer.offsetParent !== null
            && layer.querySelector('[data-we-slot]')
        );
    }, { timeout: 8000 });
    await page.waitForSelector(EDITOR_LAYER, { state: 'visible', timeout: 8000 });
}

async function closeWorkshopEditor(page, selector = '#we-cancel-btn') {
    await page.click(selector);
    await page.waitForFunction(() => {
        return !!(
            game
            && !game._moduleEditorActive
            && !document.getElementById('module-editor-layer')
        );
    }, { timeout: 8000 });
}

async function captureFormalState(page) {
    return page.evaluate(() => {
        const stable = value => JSON.stringify(value ?? null);
        return {
            layout: stable(game.currentModuleLayout),
            inventory: stable(game.ownedModuleComponents),
            runes: stable(game.runeInventory),
            pending: stable(game.pendingFusions),
            rewards: stable(game.bottomRewardZones),
            pegs: stable((game.pegs || []).map(peg => ({
                x: peg.pos?.x,
                y: peg.pos?.y,
                type: peg.type,
                level: peg.level,
                moduleSlotIdx: peg.moduleSlotIdx,
                modulePegIdx: peg.modulePegIdx,
                infusedRuneId: peg.infusedRuneId || null,
            }))),
            saved: localStorage.getItem('echo_alchemist_run_state'),
        };
    });
}

async function selectVisibleSlot(page, slotIdx) {
    await page.click(`[data-we-slot="${slotIdx}"]`);
    await page.waitForFunction(idx => {
        return game?._moduleEditorSelectedSlotIdx === idx
            && !!document.querySelector(`[data-we-slot="${idx}"].is-selected`);
    }, { timeout: 5000 }, slotIdx);
}

async function stageRunePreview(page, slotIdx) {
    await selectVisibleSlot(page, slotIdx);
    await page.click('[data-we-mode="runes"]');
    await page.waitForSelector('[data-we-rune-index="0"]', { state: 'visible', timeout: 5000 });
    await page.click('[data-we-rune-index="0"]');
    await page.waitForFunction(() => !!game?._moduleEditorRunePreview, { timeout: 5000 });
    return page.evaluate(() => {
        const preview = game._moduleEditorRunePreview;
        const targets = game._moduleEditor_getRunePreviewTargets(preview);
        return {
            text: document.querySelector('.we-preview.is-rune')?.textContent || '',
            runeUid: preview?.runeUid || null,
            targets: targets.map(peg => ({
                moduleSlotIdx: peg.moduleSlotIdx,
                modulePegIdx: peg.modulePegIdx,
                x: peg.pos?.x,
                y: peg.pos?.y,
                typeBefore: peg.type,
            })),
        };
    });
}

async function runPinboardCase(page, runTest, name, fn) {
    await runTest(name, async () => {
        try {
            await fn();
        } finally {
            await closePinboardDom(page);
        }
    });
}

async function runPinboardSuite(page, { runTest, assert }) {
    await runPinboardCase(page, runTest, 'pinboard: default pixel home exposes one reachable workshop edit entry', async () => {
        await preparePinboardFixture(page);
        const surface = await getWorkshopSurfaceState(page);
        assert(surface.pathname === '/', `pinboard suite must start on the default home, got ${surface.pathname}`);
        assert(surface.pixel, 'default home should be in pixel art mode');
        assert(surface.pixelWorkshopCss, 'pixel workshop stylesheet should be mounted');
        assert(surface.hudVisible, 'workshop station should be visible on the default home');
        assertVisibleState(assert, surface, 'default home');

        await openWorkshopEditor(page);
        const opened = await page.evaluate(() => ({
            active: !!game._moduleEditorActive,
            hasSlot: document.querySelectorAll('[data-we-slot]').length > 0,
        }));
        assert(opened.active && opened.hasSlot, 'visible edit entry should open the editable work surface');
    });

    await runPinboardCase(page, runTest, 'pinboard: empty active slots are addressable and do not block entry', async () => {
        const fixture = await preparePinboardFixture(page, { layoutMode: 'empty' });
        assert(fixture.activeSlots.length > 0, 'fixture should expose active slots');
        await openWorkshopEditor(page);
        await selectVisibleSlot(page, fixture.activeSlots[0]);
        const state = await page.evaluate(() => ({
            emptyLabel: document.querySelector(`[data-we-slot="${game._moduleEditorSelectedSlotIdx}"]`)?.textContent || '',
            removeButton: !!document.querySelector('[data-we-remove]'),
            applyDisabled: document.getElementById('me-start-btn')?.disabled === true,
            validation: game._moduleEditor_validateBeforeStart(),
            alert: document.getElementById('me-editor-alert')?.textContent || '',
        }));
        assert(state.emptyLabel.includes('空槽'), 'visible empty slot should retain its empty label');
        assert(!state.removeButton, 'an empty slot should not offer removal');
        assert(state.applyDisabled, 'no-op empty selection should not enable an apply operation');
        assert(state.validation?.ok === true, `empty active layout should be legal, got: ${state.validation?.reason || 'no reason'}`);
        assert(state.alert.trim() === '', 'selecting a legal empty slot should not raise a blocking alert');
    });

    await runPinboardCase(page, runTest, 'pinboard: cross-cell component is hidden and retains a forbidden reason', async () => {
        const fixture = await preparePinboardFixture(page, {
            inventory: [{
                id: 'twin_wheel_bridge_module',
                uid: 'pinboard-suite-wide',
                pegStates: {},
                pluginStates: {},
            }],
        });
        await openWorkshopEditor(page);
        const edgeSlot = fixture.activeSlots[fixture.activeSlots.length - 1];
        await selectVisibleSlot(page, edgeSlot);
        const placement = await page.evaluate(idx => {
            return {
                status: game._moduleEditor_getModulePlacementStatus(idx, 'twin_wheel_bridge_module'),
                visibleChoices: Array.from(document.querySelectorAll('[data-we-component]'))
                    .map(node => node.dataset.weComponent),
                emptyText: document.querySelector('.we-empty-box')?.textContent || '',
            };
        }, edgeSlot);
        assert(placement.status?.ok === false, '3x1 component should be forbidden at the last active slot');
        assert(String(placement.status?.reason || '').length > 0, 'forbidden placement should retain a concrete reason');
        assert(!placement.visibleChoices.includes('pinboard-suite-wide'), 'illegal component must not be offered as a visible choice');
        assert(
            placement.emptyText.includes('没有适配') || placement.emptyText.includes('库存'),
            'picker should explain that no legal component fits the selected slot'
        );
    });

    await runPinboardCase(page, runTest, 'pinboard: component selection is draft-only and cancel restores the board', async () => {
        const fixture = await preparePinboardFixture(page, {
            inventory: [{
                id: 'dense_stagger',
                uid: EQUIP_UID,
                pegStates: {},
                pluginStates: {},
            }],
        });
        await openWorkshopEditor(page);
        const before = await captureFormalState(page);
        await selectVisibleSlot(page, fixture.emptySlot);
        await page.waitForSelector(`[data-we-component="${EQUIP_UID}"]`, { state: 'visible', timeout: 5000 });
        await page.click(`[data-we-component="${EQUIP_UID}"]`);
        await page.waitForFunction(() => document.querySelector('.we-preview')?.textContent?.includes('装入空槽'));
        const preview = await captureFormalState(page);
        assert(preview.layout === before.layout, 'component preview must not write the formal layout');
        assert(preview.inventory === before.inventory, 'component preview must not consume formal inventory');
        assert(preview.saved === before.saved, 'component preview must not persist a partial transaction');

        await closeWorkshopEditor(page);
        const restored = await captureFormalState(page);
        assert(restored.layout === before.layout, 'cancel should restore the board bytes');
        assert(restored.inventory === before.inventory, 'cancel should restore component inventory bytes');
        assert(restored.saved === before.saved, 'cancel should preserve the gathering checkpoint save');
    });

    await runPinboardCase(page, runTest, 'pinboard: apply equips one component once and persists the UID', async () => {
        const fixture = await preparePinboardFixture(page, {
            inventory: [{
                id: 'dense_stagger',
                uid: EQUIP_UID,
                pegStates: {},
                pluginStates: {},
            }],
        });
        await openWorkshopEditor(page);
        await selectVisibleSlot(page, fixture.emptySlot);
        await page.waitForSelector(`[data-we-component="${EQUIP_UID}"]`, { state: 'visible', timeout: 5000 });
        await page.click(`[data-we-component="${EQUIP_UID}"]`);
        await page.click(APPLY_BUTTON);
        await page.waitForFunction(() => !game._moduleEditorActive && !document.getElementById('module-editor-layer'));
        const result = await page.evaluate(slotIdx => {
            const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state') || 'null');
            const inventory = game.ownedModuleComponents || [];
            return {
                currentUid: game.currentModuleLayout?.[slotIdx]?.uid || null,
                savedUid: saved?.currentModuleLayout?.[slotIdx]?.uid || null,
                inventoryCount: inventory.length,
                matching: inventory.filter(item => item?.uid === 'pinboard-suite-equip').length,
                editorActive: !!game._moduleEditorActive,
            };
        }, fixture.emptySlot);
        assert(result.currentUid === EQUIP_UID, 'apply should place the staged component in the selected slot');
        assert(result.savedUid === EQUIP_UID, 'apply should persist the same component UID');
        assert(result.inventoryCount === 0 && result.matching === 0, 'apply should consume exactly one component');
        assert(!result.editorActive, 'successful apply should close the editor');
    });

    await runPinboardCase(page, runTest, 'pinboard: apply removes one component and keeps the empty slot legal', async () => {
        const fixture = await preparePinboardFixture(page);
        assert(Number.isInteger(fixture.occupiedSlot), 'fixture should contain an occupied active slot');
        await openWorkshopEditor(page);
        const before = await captureFormalState(page);
        await selectVisibleSlot(page, fixture.occupiedSlot);
        await page.click('[data-we-remove]');
        const preview = await captureFormalState(page);
        assert(preview.layout === before.layout, 'remove preview must not clear the formal slot before apply');
        assert(preview.inventory === before.inventory, 'remove preview must not return the component before apply');
        await page.click(APPLY_BUTTON);
        await page.waitForFunction(() => !game._moduleEditorActive && !document.getElementById('module-editor-layer'));
        const result = await page.evaluate(slotIdx => {
            const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state') || 'null');
            const returned = (game.ownedModuleComponents || []).filter(item => item?.uid === 'pinboard-suite-board');
            return {
                currentEmpty: game.currentModuleLayout?.[slotIdx] == null,
                savedEmpty: saved?.currentModuleLayout?.[slotIdx] == null,
                returnedCount: returned.length,
                validation: game._moduleEditor_validateBeforeStart(),
            };
        }, fixture.occupiedSlot);
        assert(result.currentEmpty, 'apply should leave the selected slot explicitly empty');
        assert(result.savedEmpty, 'the legal empty slot should persist');
        assert(result.returnedCount === 1, 'removal should return the original component exactly once');
        assert(result.validation?.ok === true, `removed empty slot must remain launchable, got: ${result.validation?.reason || 'no reason'}`);
    });

    await runPinboardCase(page, runTest, 'pinboard: rune fusion preview names a target and cancels without spending', async () => {
        const fixture = await preparePinboardFixture(page, {
            runes: [{ id: RUNE_ID, level: 1, uid: RUNE_UID }],
        });
        await openWorkshopEditor(page);
        const before = await captureFormalState(page);
        const preview = await stageRunePreview(page, fixture.occupiedSlot);
        assert(preview.text.includes('槽位'), `fusion preview should name its target slot, got: ${preview.text}`);
        assert(preview.text.includes('注入') && preview.text.includes('实际注入位置'), 'fusion preview should explain injection target and location');
        assert(preview.targets.length > 0, 'fusion preview should identify concrete board pegs');
        const duringPreview = await captureFormalState(page);
        assert(duringPreview.runes === before.runes, 'fusion preview must not consume the real rune');
        assert(duringPreview.pending === before.pending, 'fusion preview must not append a formal pending fusion');
        assert(duringPreview.pegs === before.pegs, 'fusion preview must not alter current pegs');

        await closeWorkshopEditor(page);
        const restored = await captureFormalState(page);
        assert(restored.runes === before.runes, 'cancel should preserve the real rune inventory');
        assert(restored.pending === before.pending, 'cancel should preserve the pending fusion queue');
        assert(restored.pegs === before.pegs, 'cancel should preserve the fused board state');
    });

    await runPinboardCase(page, runTest, 'pinboard: rune fusion apply spends once, lands on known pegs, and preserves rewards', async () => {
        const fixture = await preparePinboardFixture(page, {
            runes: [{ id: RUNE_ID, level: 1, uid: RUNE_UID }],
        });
        await openWorkshopEditor(page);
        const before = await captureFormalState(page);
        const preview = await stageRunePreview(page, fixture.occupiedSlot);
        assert(preview.targets.length > 0, 'fusion apply requires a concrete target');
        await page.click(APPLY_BUTTON);
        await page.waitForFunction(() => !game._moduleEditorActive && !document.getElementById('module-editor-layer'));
        const result = await page.evaluate(({ targets, beforePegs, beforeRewards, runeUid }) => {
            const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state') || 'null');
            const landed = targets.map(target => {
                const peg = (game.pegs || []).find(candidate => (
                    candidate.moduleSlotIdx === target.moduleSlotIdx
                    && candidate.modulePegIdx === target.modulePegIdx
                ));
                return peg ? {
                    moduleSlotIdx: peg.moduleSlotIdx,
                    modulePegIdx: peg.modulePegIdx,
                    x: peg.pos?.x,
                    y: peg.pos?.y,
                    type: peg.type,
                    infusedRuneId: peg.infusedRuneId || null,
                } : null;
            });
            return {
                runeCount: (game.runeInventory || []).length,
                matchingRunes: (game.runeInventory || []).filter(rune => rune?.uid === runeUid).length,
                pendingCount: (game.pendingFusions || []).length,
                savedRuneCount: (saved?.runeInventory || []).length,
                landed,
                pegs: JSON.stringify((game.pegs || []).map(peg => ({
                    x: peg.pos?.x,
                    y: peg.pos?.y,
                    type: peg.type,
                    level: peg.level,
                    moduleSlotIdx: peg.moduleSlotIdx,
                    modulePegIdx: peg.modulePegIdx,
                    infusedRuneId: peg.infusedRuneId || null,
                }))),
                rewards: JSON.stringify(game.bottomRewardZones || null),
                beforePegs,
                beforeRewards,
            };
        }, {
            targets: preview.targets,
            beforePegs: before.pegs,
            beforeRewards: before.rewards,
            runeUid: RUNE_UID,
        });
        assert(result.runeCount === 0 && result.matchingRunes === 0, 'apply should consume the previewed rune exactly once');
        assert(result.savedRuneCount === 0, 'rune consumption should be persisted');
        assert(result.pendingCount === 0, 'applying fusion should resolve pendingFusions into the rebuilt board');
        assert(result.landed.every(Boolean), 'every previewed target should still exist on the rebuilt board');
        assert(
            result.landed.every(peg => peg.type === 'pyro' && peg.infusedRuneId === RUNE_ID),
            `previewed pegs should receive the rune; got ${JSON.stringify(result.landed)}`
        );
        assert(result.pegs !== result.beforePegs, 'fusion should produce a real board state change');
        assert(result.rewards === result.beforeRewards, 'fusion apply must not change bottom reward zones');
    });

    await runPinboardCase(page, runTest, 'pinboard: stale draft conflict stays open and cancel closes cleanly', async () => {
        const fixture = await preparePinboardFixture(page, {
            inventory: [{
                id: 'dense_stagger',
                uid: EQUIP_UID,
                pegStates: {},
                pluginStates: {},
            }],
        });
        await openWorkshopEditor(page);
        await selectVisibleSlot(page, fixture.emptySlot);
        await page.waitForSelector(`[data-we-component="${EQUIP_UID}"]`, { state: 'visible', timeout: 5000 });
        await page.click(`[data-we-component="${EQUIP_UID}"]`);
        const before = await captureFormalState(page);
        await page.evaluate(() => {
            game._moduleEditorState.draft.inventory = [];
        });
        await page.click(APPLY_BUTTON);
        await page.waitForFunction(() => !!document.getElementById('me-editor-alert'), { timeout: 5000 });
        const conflict = await page.evaluate(() => ({
            active: !!game._moduleEditorActive,
            alert: document.getElementById('me-editor-alert')?.textContent || '',
        }));
        assert(conflict.active, 'stale draft conflict should keep the editor open for correction');
        assert(conflict.alert.includes('库存'), `stale conflict should explain the failed component, got: ${conflict.alert}`);
        const afterConflict = await captureFormalState(page);
        assert(afterConflict.layout === before.layout, 'conflicted apply must not write the formal layout');
        assert(afterConflict.inventory === before.inventory, 'conflicted apply must not consume formal inventory');

        await closeWorkshopEditor(page);
        const closed = await captureFormalState(page);
        assert(closed.layout === before.layout && closed.inventory === before.inventory, 'cancel after conflict should restore the gathering state');
    });
}

module.exports = {
    preparePinboardEditor: async page => {
        await preparePinboardFixture(page);
        await openWorkshopEditor(page);
    },
    preparePinboardFixture,
    runPinboardSuite,
};
