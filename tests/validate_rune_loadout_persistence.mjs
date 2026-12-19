/**
 * Validate that every committed rune-launcher loadout mutation persists once.
 *
 * Usage:
 *   node tests/validate_rune_loadout_persistence.mjs
 */

import assert from 'node:assert/strict';

class FakeClassList {
    constructor() {
        this.values = new Set();
    }

    add(...names) {
        names.forEach(name => this.values.add(name));
    }

    remove(...names) {
        names.forEach(name => this.values.delete(name));
    }

    contains(name) {
        return this.values.has(name);
    }
}

const elementRegistry = new Map();

class FakeElement {
    constructor(id = '') {
        this.id = id;
        this.children = [];
        this.dataset = {};
        this.style = {};
        this.attributes = {};
        this.classList = new FakeClassList();
        this.listeners = new Map();
        this.innerHTML = '';
        this.textContent = '';
        this.disabled = false;
        this.tabIndex = 0;
        this.isConnected = true;
    }

    addEventListener(type, handler) {
        const handlers = this.listeners.get(type) || [];
        handlers.push(handler);
        this.listeners.set(type, handlers);
    }

    dispatch(type, event = {}) {
        const payload = {
            target: this,
            preventDefault() {},
            stopPropagation() {},
            ...event,
        };
        for (const handler of this.listeners.get(type) || []) handler(payload);
    }

    appendChild(child) {
        this.children.push(child);
        if (child.id) elementRegistry.set(child.id, child);
        return child;
    }

    remove() {
        if (this.id) elementRegistry.delete(this.id);
    }

    contains(node) {
        return node === this || this.children.includes(node);
    }

    querySelector() {
        return null;
    }

    querySelectorAll() {
        return [];
    }

    setAttribute(name, value) {
        this.attributes[name] = String(value);
    }

    focus() {
        document.activeElement = this;
    }

    getBoundingClientRect() {
        return { left: 0, top: 0, width: 40, height: 40, right: 40, bottom: 40 };
    }
}

function register(id) {
    const element = new FakeElement(id);
    elementRegistry.set(id, element);
    return element;
}

function resetDom() {
    elementRegistry.clear();
    const body = register('body');
    document.body = body;
    document.activeElement = body;
    register('toast');
}

globalThis.document = {
    body: null,
    activeElement: null,
    getElementById(id) {
        return elementRegistry.get(id) || null;
    },
    createElement() {
        return new FakeElement();
    },
};
globalThis.window = {
    innerWidth: 1280,
    confirm: () => true,
    showToast() {},
};
globalThis.showToast = () => {};
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = () => {};

const { audio } = await import('../src/audio.js');
audio.muted = true;
audio.playTone = () => {};
const { rune_launcher_system } = await import('../src/ui/rune_launcher.js');

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, message) {
    if (condition) {
        passed += 1;
        return;
    }
    failed += 1;
    failures.push(message);
    console.log(`  x ${message}`);
}

function rune(id = 'rune_pyro_1', level = 1) {
    return { id, level };
}

function makeGame(overrides = {}) {
    const counters = { saves: 0, gridUpdates: 0 };
    const game = {
        runeGrid: Array(9).fill(null),
        runeInventory: [],
        _pendingPlacementRuneIdx: null,
        _selectedRuneIndices: new Set(),
        ...overrides,
    };
    Object.assign(game, rune_launcher_system);
    game.ui_updateRuneGrid = () => {
        counters.gridUpdates += 1;
    };
    game.sys_saveRunState = () => {
        counters.saves += 1;
        return true;
    };
    game.ui_openRunePicker = () => {};
    game._ui_showRuneActionResult = (message, type) => {
        game.lastAction = { message, type };
    };
    game._ui_playMergeShardFlyEffect = () => {};
    game.meta_addCurrency = () => {};
    return { game, counters };
}

function makeGridContainer() {
    resetDom();
    return register('rune-grid-container');
}

console.log('Rune launcher loadout persistence validation');

{
    const { game, counters } = makeGame();
    check(game._ui_commitRuneLoadoutChange(() => false) === false, 'rejected mutation does not commit');
    check(counters.saves === 0 && counters.gridUpdates === 0, 'rejected mutation does not refresh or save');
    check(game._ui_commitRuneLoadoutChange(() => true) === true, 'accepted mutation commits');
    check(counters.saves === 1 && counters.gridUpdates === 1, 'accepted mutation refreshes once and saves once');
    game.sys_saveRunState = () => {
        throw new Error('storage unavailable');
    };
    const originalError = console.error;
    console.error = () => {};
    let threw = false;
    try {
        game._ui_commitRuneLoadoutChange(() => true);
    } catch {
        threw = true;
    } finally {
        console.error = originalError;
    }
    check(!threw && counters.gridUpdates === 2, 'save failure does not block the committed UI refresh');
}

{
    makeGridContainer();
    const equipped = rune();
    const { game, counters } = makeGame({ runeGrid: [null, null, null, null, equipped, null, null, null, null] });
    game.ui_initRuneGrid();
    document.getElementById('rune-cell-4').dispatch('click');
    check(game._selectedGridCellIdx === 4 && game.runeGrid[4] === equipped && counters.saves === 0,
        'first click selects the equipped rune for move/swap without saving');
    document.getElementById('rune-cell-4').dispatch('click');
    check(game.runeGrid[4] === null && game.runeInventory.includes(equipped), 'manual unequip returns rune to inventory');
    check(counters.gridUpdates === 1 && counters.saves === 1, 'manual unequip refreshes and saves exactly once');
}

{
    makeGridContainer();
    const selected = rune();
    const { game, counters } = makeGame({
        runeInventory: [selected],
        _pendingPlacementRuneIdx: 0,
    });
    game.ui_initRuneGrid();
    document.getElementById('rune-cell-2').dispatch('click');
    check(game.runeGrid[2] === selected && game.runeInventory.length === 0, 'pending inventory placement moves rune into grid');
    check(game._pendingPlacementRuneIdx === null, 'pending placement clears its selection');
    check(counters.gridUpdates === 1 && counters.saves === 1, 'pending placement refreshes and saves exactly once');
}

{
    resetDom();
    const overlay = register('rune-picker-overlay');
    const detail = register('rune-picker-detail');
    const list = register('rune-picker-list');
    const tooltip = register('runeword-preview-tooltip');
    const tooltipContent = register('runeword-preview-content');
    overlay.appendChild(detail);
    overlay.appendChild(list);
    overlay.appendChild(tooltip);
    tooltip.appendChild(tooltipContent);

    const selected = rune();
    const { game, counters } = makeGame({ runeInventory: [selected] });
    game.ui_openRunePicker = rune_launcher_system.ui_openRunePicker;
    game._ui_focusFirstDialogControl = () => {};
    game.ui_openRunePicker(3);
    const option = list.children[0];
    check(Boolean(option), 'picker renders a real inventory option');
    option?.dispatch('click');
    check(game.runeGrid[3] === selected && game.runeInventory.length === 0, 'picker selection moves rune into target grid cell');
    check(counters.gridUpdates === 1 && counters.saves === 1, 'picker selection refreshes and saves exactly once');
}

{
    const first = rune('rune_pyro_1', 1);
    const second = rune('rune_pyro_2', 1);
    const bank = rune('rune_pierce_1', 1);
    const { game, counters } = makeGame({
        runeGrid: [first, null, null, null, null, null, null, null, second],
        runeInventory: [bank],
    });
    const committed = game.ui_autoArrangeRunes();
    check(committed === true, 'auto-arrange reports a committed layout');
    check(game.runeGrid.filter(Boolean).length === 3 && game.runeInventory.length === 0,
        'auto-arrange batch-clears and replaces the grid with all available runes');
    check(counters.gridUpdates === 1 && counters.saves === 1, 'auto-arrange refreshes and saves exactly once');
}

{
    const inputs = [rune(), rune(), rune()];
    const { game, counters } = makeGame({
        runeInventory: inputs,
        _selectedRuneIndices: new Set([0, 1, 2]),
    });
    game.ui_doRuneMerge();
    check(game.runeInventory.length === 1 && game.runeInventory[0].level === 2, 'successful merge updates inventory');
    check(counters.gridUpdates === 1 && counters.saves === 1, 'successful merge refreshes and saves exactly once');

    const failedMerge = makeGame({
        runeInventory: [rune(), rune(), rune()],
        _selectedRuneIndices: new Set([0, 1, 7]),
    });
    failedMerge.game.ui_doRuneMerge();
    check(failedMerge.counters.saves === 0, 'failed merge does not save');
    check(failedMerge.game.lastAction?.type === 'error', 'failed merge remains visible as an error');
}

{
    const inputs = [rune('rune_pyro_1'), rune('rune_pyro_2'), rune('rune_pierce_1')];
    const { game, counters } = makeGame({
        runeInventory: inputs,
        _selectedRuneIndices: new Set([0, 1, 2]),
    });
    game.ui_doRuneReforge();
    check(game.runeInventory.length === 1, 'successful reforge replaces three runes with one');
    check(counters.gridUpdates === 1 && counters.saves === 1, 'successful reforge refreshes and saves exactly once');
}


const { game_system } = await import('../src/game_system.js');
const { ui_system } = await import('../src/ui_system.js');
const runKey = 'echo_alchemist_run_state';
const profileKey = 'test_profile';

function combatFixture({ touch = true, fields = {} } = {}) {
    resetDom();
    const launcher = register('phase-rune-launcher');
    launcher.style.display = 'flex';
    launcher.closest = () => touch ? null : register('pc-right-sidebar');
    const entries = new Map();
    let writes = 0;
    let rejectRunWrite = false;
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key => entries.get(key) ?? null,
            setItem(key, value) {
                if (key === runKey && rejectRunWrite) throw new Error('run storage write rejected');
                if (key === runKey) writes++;
                entries.set(key, String(value));
            },
            removeItem: key => entries.delete(key),
        },
    });

    const { game } = makeGame({
        phase: 'combat',
        round: 3,
        width: 400,
        height: 700,
        ammoQueue: [{ damage: 13 }, { damage: 8 }],
        runeInventory: [rune(), rune(), rune()],
        enemies: [{ pos: { x: 100, y: 120 }, width: 12, height: 12, hp: 20, maxHp: 20, type: 'normal' }],
        _combatCheckpointReady: true,
        _selectedRuneIndices: new Set([0, 1, 2]),
        saveData: { resources: { rune_fragments: 10 } },
        skillChargeActual: 0,
        skillChargeLevel: 0,
        activeRunewordEffects: {},
        ...fields,
    });
    Object.assign(game, game_system);
    game._meta_ensureResourceStore = ui_system._meta_ensureResourceStore;
    game.meta_addCurrency = ui_system.meta_addCurrency;
    game.sys_saveData = () => localStorage.setItem(profileKey, JSON.stringify(game.saveData));
    game.ui_updateMetaCurrency = () => {};
    game._ui_updateRuneInventoryDisplay = () => {};
    assert.equal(game.sys_saveRunState(), true);
    assert.equal(game.sys_getRunStateSummary().valid, true);
    game.sys_resumeCombatCheckpoint();
    if (touch) game._runeLauncherPauseToken = game.sys_acquirePauseLease('rune_launcher');
    return { game, writes: () => writes, rejectWrite: () => { rejectRunWrite = true; } };
}

for (const touch of [true, false]) {
    const { game, writes } = combatFixture({ touch });
    const before = JSON.parse(localStorage.getItem(runKey));
    check(game.sys_getRunSavePoint() === null, 'combat resume keeps the normal full-save guard closed');
    check(game.ui_autoArrangeRunes() === true, 'auto-arrange invokes the real save path after combat resume');
    const after = JSON.parse(localStorage.getItem(runKey));
    check(writes() === 2 && after.runeGrid.filter(Boolean).length === 3 && after.runeInventory.length === 0,
        'the launcher persists its change once on both touch and desktop');
    const { runeGrid, runeInventory, ...unrelated } = after;
    const { runeGrid: originalGrid, runeInventory: originalInventory, ...originalUnrelated } = before;
    assert.deepEqual(unrelated, originalUnrelated, 'existing ammo, enemy and resume payload is unchanged');
}

for (const unsafe of [
    game => { game.ammoQueue.shift(); },
    game => { game.projectiles = [{ active: true }]; },
    game => { game.isEnemyTurn = true; },
    game => { game.sys_acquirePauseLease('pause_menu'); },
    game => { game.round++; },
    game => { game.runeInventory.push(rune('rune_cryo_1')); },
]) {
    const { game, writes } = combatFixture();
    const raw = localStorage.getItem(runKey);
    unsafe(game);
    game.ui_doRuneMerge();
    check(writes() === 1 && localStorage.getItem(runKey) === raw,
        'combat, lease, round and unbound inventory guards preserve the previous checkpoint');
    check(game.runeInventory.length >= 3 && game._selectedRuneIndices.size === 3
        && localStorage.getItem(profileKey) === null && game.lastAction.type === 'error',
        'rejected save restores the materials and never awards profile shards');
}

{
    const { game, writes } = combatFixture();
    game.ui_doRuneMerge();
    check(writes() === 2 && game.sys_getRunStateSummary().state.runeInventory[0].level === 2,
        'a successful merge persists the real upgraded rune before the reward');
    const profile = localStorage.getItem(profileKey);
    check(JSON.parse(profile).resources.rune_fragments === 13, 'successful merge grants its three profile shards');
    game.runeInventory = game.sys_getRunStateSummary().state.runeInventory;
    game.saveData = JSON.parse(profile);
    game._selectedRuneIndices = new Set([0, 1, 2]);
    game.ui_doRuneMerge();
    check(writes() === 2 && localStorage.getItem(profileKey) === profile,
        'replaying after loading saved resources cannot merge the same inputs or duplicate the reward');
}

for (const method of ['ui_doRuneMerge', 'ui_doRuneReforge']) {
    const { game, writes, rejectWrite } = combatFixture();
    const before = localStorage.getItem(runKey);
    rejectWrite();
    game[method]();
    check(writes() === 1 && localStorage.getItem(runKey) === before
        && game.runeInventory.length === 3 && game._selectedRuneIndices.size === 3
        && localStorage.getItem(profileKey) === null && game.lastAction.type === 'error',
        'a storage exception rolls materials back and does not pay a reward');
}


const frostRunes = () => [rune('rune_cryo_1'), rune('rune_cryo_2'), rune('rune_cryo_1')];

function potionFixture(options = {}) {
    const fixture = combatFixture({
        ...options,
        fields: {
            potionAlchemyUnlocked: true,
            runeInventory: frostRunes(),
            enemies: [],
            runFragments: 7,
            ...(options.fields || {}),
        },
    });
    register('round-num');
    Object.assign(fixture.game, {
        ui: { updateSkillPoints() {} },
        _ui_renderPotionAlchemyInventory() {},
        _ui_updatePotionAlchemyPreview() {},
        ui_updatePotionAlchemyPanel() {},
        _ui_showPotionActionResult(message, type) { this.lastPotionAction = { message, type }; },
        ui_renderSkillEditor() {},
        combat_recomputeActiveSkills() {
            this.activeSkills = this.equippedSkillIds.map(id => ({ id }));
        },
        sys_resetGame() {
            this.sys_invalidateRunLifecycle('test-refresh');
            this.phase = 'meta';
            this.projectiles = [];
            this.enemies = [];
            this.pegs = [];
            this.specialSlots = [];
            this.bottomRewardZones = [];
        },
        meta_applyUpgrades() {},
        phase_switchPhase(phase) { this.phase = phase; },
        phase_gathering_initPachinko() {},
        ui_initRuneGrid() {},
        ui_updateRuneCountDisplay() {},
    });
    return fixture;
}

function restoreExistingCombat(game, touch = true) {
    check(game.sys_loadRunState() === true, 'actual reload hydrates the existing combat checkpoint');
    if (touch) game._runeLauncherPauseToken = game.sys_acquirePauseLease('rune_launcher');
}

for (const touch of [true, false]) {
    const { game, writes } = potionFixture({ touch });
    const prior = game.sys_getRunStateSummary().state;
    game._ui_consumePotionRune(0);
    restoreExistingCombat(game, touch);
    check(writes() === 2 && game.runeInventory.length === 2
        && game._potionAlchemyDraft.consumedRunes.length === 1
        && game._potionAlchemyDraft.pendingRunes.length === 1
        && game._potionAlchemyDraft.restoredFromSave,
    'one paid rune survives reload with the matching incomplete draft');

    game._ui_consumePotionRune(0);
    game._ui_consumePotionRune(0);
    game.ui_confirmPotionAlchemy();
    restoreExistingCombat(game, touch);
    const actual = game.sys_getRunStateSummary().state;
    check(writes() === 5 && game.runeInventory.length === 0
        && game.preparedPotionSpell?.potionId === 'potion_frost_seal'
        && game.preparedPotionSpell.charges === 3
        && game._potionAlchemyDraft.consumedRunes.length === 0
        && game.knownPotionSpellIds.includes('potion_frost_seal')
        && game.potionRecipeHistory.at(-1)?.outcome === 'success',
    'three paid runes and one successful seal survive a real reload');
    assert.deepEqual([actual.ammoQueue, actual.enemies, actual.savedAt], [prior.ammoQueue, prior.enemies, prior.savedAt]);
}

{
    const { game, writes } = potionFixture({ fields: { runeInventory: [...frostRunes(), rune('rune_pyro_1')] } });
    game._ui_consumePotionRune(0);
    game._ui_consumePotionRune(0);
    game._ui_consumePotionRune(0);
    game._ui_consumePotionRune(0);
    restoreExistingCombat(game);
    check(writes() === 5 && game._potionAlchemyDraft.root?.potionId === 'potion_frost_seal'
        && game._potionAlchemyDraft.consumedRunes.length === 4
        && game._potionAlchemyDraft.pendingRunes.length === 1 && game.runeInventory.length === 0,
    'continuing past the first node persists its tree and the next paid input together');
    game.ui_selectPotionForm('orb');
    restoreExistingCombat(game);
    check(game._potionAlchemyDraft?.formId === 'orb' && game._potionAlchemyDraft.root?.potionId === 'potion_frost_seal',
        'choosing the next shape survives reload without erasing the earlier node');
    check(game.ui_clearPotionSelection() === true, 'manual abandon commits one refund');
    const credited = game.runFragments;
    const storedAfterAbort = localStorage.getItem(runKey);
    restoreExistingCombat(game);
    game.ui_clearPotionSelection();
    check(game.runeInventory.length === 0 && credited > 7 && game.runFragments === credited
        && game.potionRecipeHistory.filter(item => item.outcome === 'aborted').length === 1
        && localStorage.getItem(runKey) === storedAfterAbort,
    'reload after abandon cannot return materials or pay the refund a second time');
}

{
    const { game } = potionFixture({ fields: { runeInventory: [rune(), rune(), rune()] } });
    for (let i = 0; i < 3; i++) game._ui_consumePotionRune(0);
    game.ui_confirmPotionAlchemy();
    restoreExistingCombat(game);
    const afterFailure = localStorage.getItem(runKey);
    game.ui_confirmPotionAlchemy();
    check(game.runeInventory.length === 0 && game.runFragments > 7 && !game.preparedPotionSpell
        && game.potionRecipeHistory.at(-1)?.outcome === 'failure' && localStorage.getItem(runKey) === afterFailure,
    'failure refunds only shards and cannot be claimed again after a real reload');
}

for (const block of [
    fixture => { fixture.game.ammoQueue.shift(); },
    fixture => { fixture.game.isEnemyTurn = true; },
    fixture => fixture.rejectWrite(),
]) {
    const fixture = potionFixture();
    const { game, writes } = fixture;
    game._ui_consumePotionRune(0);
    const before = localStorage.getItem(runKey);
    block(fixture);
    game._ui_consumePotionRune(0);
    check(game.ui_clearPotionSelection() === false && writes() === 2 && localStorage.getItem(runKey) === before
        && game.runeInventory.length === 2 && game._potionAlchemyDraft.consumedRunes.length === 1
        && game.runFragments === 7 && game.potionRecipeHistory?.length !== 1,
    'unsafe turn or storage rejection rolls back both pending debits and attempted refund');
}

{
    const { game, writes } = potionFixture({
        fields: { unlockedSkills: [{ id: 'freeze_nova' }], equippedSkillIds: ['freeze_nova'] },
    });
    game.ui_toggleEquipSkill('freeze_nova');
    restoreExistingCombat(game);
    check(writes() === 2 && game.equippedSkillIds.length === 0, 'unequipping a skill survives a real reload');
    game.ui_toggleEquipSkill('freeze_nova');
    restoreExistingCombat(game);
    check(writes() === 3 && game.equippedSkillIds[0] === 'freeze_nova'
        && game.activeSkills[0]?.id === 'freeze_nova',
    'equipping an unlocked skill survives a second reload with the derived skill state');
}


const { workshop_system } = await import('../src/ui/workshop_hud.js');

function priorToBattle(kind, withOldAmmo = false) {
    const { game, writes, rejectWrite } = potionFixture({ touch: false });
    game.phase = kind === 'workshop' ? 'gathering' : 'selection';
    game.ammoQueue = kind === 'workshop' ? [{ damage: 9 }] : [];
    game.marbleQueue = [{ type: 'white', collected: [] }];
    game.marblesPool = [{ type: 'white', collected: [] }];
    game.isPaused = false;
    let hidden = 0;
    let phaseStarts = 0;
    const beforeBattle = [];
    if (kind === 'workshop') {
        Object.assign(game, workshop_system);
        game.workshopState = {
            active: true, status: 'settled', packageId: 'settled-fixture', marbleTypes: ['white'],
            recipes: [{ damage: 9 }], chargedRecipes: withOldAmmo ? [{ damage: 4 }] : [],
        };
        game.workshop_hideHud = () => { hidden++; };
        if (withOldAmmo) game.sys_initReplaceAmmoPhase = () => { game.phase = 'selection'; };
    } else {
        game.selectionMode = 'chaos_essence';
        game._chargedAmmoQueue = [{ damage: 4 }];
    }
    game.phase_startCombatPhase = () => {
        const state = game.sys_getRunStateSummary({ discardInvalid: false }).state;
        beforeBattle.push({
            savedRefund: state?.potionRecipeHistory.at(-1)?.outcome,
            savedDraftPaid: state?.potionAlchemyDraft?.consumedRunes.length,
            flag: game._chaosSlotMachineActive,
        });
        phaseStarts++;
        game.phase = 'combat';
    };
    // The fixture goes through the real save function twice, before and after an actual paid rune.
    assert.equal(game.sys_saveRunState(), true);
    assert.equal(game.sys_getRunStateSummary().valid, true);
    game._ui_consumePotionRune(0);
    assert.equal(game.sys_getRunStateSummary().state.potionAlchemyDraft?.consumedRunes.length, 1);
    return { game, writes, rejectWrite, beforeBattle, counts: () => [phaseStarts, hidden] };
}

{
    const { game, counts, beforeBattle, writes } = priorToBattle('workshop');
    const state = game.workshopState;
    const ammo = game.ammoQueue;
    const before = localStorage.getItem(runKey);
    let prompts = 0;
    window.confirm = () => { prompts++; return false; };
    check(game.workshop_confirmEmplace() === false && game.workshopState === state && game.ammoQueue === ammo
        && localStorage.getItem(runKey) === before && counts().every(value => value === 0),
    'cancelling the settled workbench keeps the saved draft, original ammo, visible HUD and current phase');
    window.confirm = () => { prompts++; return true; };
    game.workshop_confirmEmplace();
    check(game.workshopState === null && game.phase === 'combat' && prompts === 2
        && counts().every(value => value === 1) && writes() === 4
        && beforeBattle[0]?.savedRefund === 'aborted' && beforeBattle[0]?.savedDraftPaid === 0,
    'retrying the settled workbench persists the one refund before hiding HUD and entering combat once');
}
{
    const { game, beforeBattle, counts } = priorToBattle('workshop');
    window.confirm = () => true;
    check(game.workshop_confirmEmplace() === true && counts().every(value => value === 1)
        && beforeBattle[0]?.savedRefund === 'aborted',
    'confirming the first settled-workbench click saves the draft refund before combat');
}
{
    const { game, counts } = priorToBattle('workshop', true);
    window.confirm = () => { throw new Error('replacement selection must not confirm a battle start'); };
    check(game.workshop_confirmEmplace() === true && game.phase === 'selection'
        && game._potionAlchemyDraft.consumedRunes.length === 1 && counts()[0] === 0,
    'the charged-ammo branch still opens replacement selection with the draft intact');
}
{
    const { game, rejectWrite, counts } = priorToBattle('workshop');
    const state = game.workshopState;
    const before = localStorage.getItem(runKey);
    window.confirm = () => true;
    rejectWrite();
    check(game.workshop_confirmEmplace() === false && localStorage.getItem(runKey) === before
        && game.workshopState === state && game.runFragments === 7 && counts().every(value => value === 0),
    'failed refund persistence leaves the settled workbench and draft recoverable');
}
{
    const { game, beforeBattle, counts, writes } = priorToBattle('chaos');
    const charged = game._chargedAmmoQueue;
    const before = localStorage.getItem(runKey);
    const animations = [];
    let prompts = 0;
    game.ui_showChaosBulletSlotMachine = (_, __, ___, ____, apply) => animations.push(apply);
    window.confirm = () => { prompts++; return false; };
    check(game.sys_skipChaosEssenceUpgrade() === false && !game._chaosSlotMachineActive
        && animations.length === 0 && positiveUnchanged(),
    'cancelling chaos leaves the animation flag unset, charged ammo untouched and the saved selection unchanged');

    function positiveUnchanged() {
        return game._chargedAmmoQueue === charged && charged[0].damage === 4 && localStorage.getItem(runKey) === before;
    }

    window.confirm = () => { prompts++; return true; };
    game.sys_skipChaosEssenceUpgrade();
    check(game._chaosSlotMachineActive === true && animations.length === 1 && writes() === 4
        && game.sys_getRunStateSummary().state.potionRecipeHistory.at(-1)?.outcome === 'aborted'
        && game.sys_getRunSavePoint() === null,
    'chaos persists the selection refund before taking the original animation save guard');
    game.sys_skipChaosEssenceUpgrade();
    animations[0]?.();
    check(prompts === 2 && animations.length === 1 && counts()[0] === 1 && beforeBattle[0]?.savedDraftPaid === 0
        && game.phase === 'combat' && game.ammoQueue[0]?.damage === 5 && !game._chaosSlotMachineActive,
    'an already-active chaos animation cannot restart or prompt again and applies its upgrade exactly once');
}



function paidDraftAtDeferredPack() {
    const result = priorToBattle('workshop', true);
    const { game } = result;
    game.workshopState.status = 'choice';
    game.workshopState.deferredCount = 2;
    game.ammoQueue = [];
    game.pendingWorkshopPacks = [{
        id: 'other-pack',
        source: 'round_reward',
        marbleTypes: ['white'],
        deferredCount: 0,
    }];
    const bannerFinishes = [];
    game.sys_scheduleLifecycleTimeout = callback => { bannerFinishes.push(callback); };
    assert.equal(game.sys_saveRunState(), true);
    assert.equal(game.sys_getRunStateSummary().valid, true);
    return { ...result, bannerFinishes };
}

{
    const { game, counts, beforeBattle, writes, bannerFinishes } = paidDraftAtDeferredPack();
    const bench = game.workshopState;
    const packs = game.pendingWorkshopPacks;
    const ammo = game.ammoQueue;
    const charged = bench.chargedRecipes;
    const inventory = game.runeInventory;
    const checkpoint = localStorage.getItem(runKey);
    const initialWrites = writes();
    let prompts = 0;
    window.confirm = () => { prompts++; return false; };
    check(game.workshop_deferAndContinue() === false && game.phase === 'gathering'
        && game.workshopState === bench && game.pendingWorkshopPacks === packs && packs.length === 1
        && game.ammoQueue === ammo && bench.chargedRecipes === charged && game.runeInventory === inventory
        && localStorage.getItem(runKey) === checkpoint && counts().every(value => value === 0)
        && bannerFinishes.length === 0,
    'storing and continuing can be cancelled with untouched bench, package queue, ammo and checkpoint');

    window.confirm = () => { prompts++; return true; };
    check(game.ui_clearPotionSelection() === true && prompts === 2
        && writes() === initialWrites + 1 && bannerFinishes.length === 1
        && game.pendingWorkshopPacks.map(pack => pack.id).join(',') === 'settled-fixture,other-pack'
        && game.pendingWorkshopPacks[0].deferredCount === 3 && game.ammoQueue[0]?.damage === 4,
    'manually abandoning after cancellation writes one refund and schedules one postponed pack and banner');
    check(game.workshop_deferAndContinue() === false && bannerFinishes.length === 1
        && game.pendingWorkshopPacks.filter(pack => pack.id === 'settled-fixture').length === 1,
    'replaying store after the deferred callback cannot queue the package or start the banner twice');
    bannerFinishes[0]?.();
    check(counts()[0] === 1 && counts()[1] === 1 && beforeBattle[0]?.savedRefund === 'aborted'
        && beforeBattle[0]?.savedDraftPaid === 0,
    'real round-start banner reaches the combat boundary with the persisted draft refund');
}

{
    const { game, writes, bannerFinishes } = paidDraftAtDeferredPack();
    const initialWrites = writes();
    window.confirm = () => true;
    check(game.workshop_deferAndContinue() === true && writes() === initialWrites + 1
        && game.workshopState === null && bannerFinishes.length === 1
        && game.sys_getRunStateSummary().state.potionRecipeHistory.at(-1)?.outcome === 'aborted',
    'accepting storage on the first click persists the refund while the old workshop checkpoint is writable');
}

{
    const { game, counts, rejectWrite, bannerFinishes } = paidDraftAtDeferredPack();
    const raw = localStorage.getItem(runKey);
    const bench = game.workshopState;
    const packs = game.pendingWorkshopPacks;
    rejectWrite();
    window.confirm = () => true;
    check(game.workshop_deferAndContinue() === false
        && game.workshopState === bench && game.pendingWorkshopPacks === packs
        && localStorage.getItem(runKey) === raw && game.runFragments === 7
        && counts().every(value => value === 0) && bannerFinishes.length === 0,
    'failed storage of the draft refund leaves the package and battle unchanged');
}

{
    const { game, counts, beforeBattle } = priorToBattle('workshop', true);
    const pack = { id: 'pact-pack', source: 'round_reward', marbleTypes: ['white'] };
    const other = { id: 'other-pack', source: 'round_reward', marbleTypes: ['white'] };
    game.phase = 'selection';
    game.ammoQueue = [];
    game.workshopState = null;
    game.pendingWorkshopPacks = [pack, other];
    game.ownedRelics = ['chaos_pact'];
    game.phase_startGatheringPhase = () => { throw new Error('the pact forbids grinding'); };
    let compiled = 0;
    game.calc_compileCollectionToRecipe = () => { compiled++; return { damage: 6 }; };
    assert.equal(game.sys_saveRunState(), true);
    assert.equal(game.sys_getRunStateSummary().valid, true);
    const checkpoint = localStorage.getItem(runKey);
    window.confirm = () => false;
    check(game.workshop_startNextPack() === false && game.pendingWorkshopPacks[0] === pack
        && counts()[0] === 0 && compiled === 0 && localStorage.getItem(runKey) === checkpoint,
    'cancelling direct battle through Chaos Pact does not consume or compile a queued package');
    window.confirm = () => true;
    check(game.workshop_startNextPack() === true && compiled === 1 && counts()[0] === 1
        && game.pendingWorkshopPacks.length === 1 && game.pendingWorkshopPacks[0] === other
        && beforeBattle[0]?.savedRefund === 'aborted' && beforeBattle[0]?.savedDraftPaid === 0,
    'retrying the Chaos Pact package settles the refund and enters battle once while preserving the next package');
}


{
    const { game, counts, beforeBattle } = priorToBattle('workshop', true);
    const primary = { id: 'pact-boundary-first', source: 'round_reward', marbleTypes: ['white'] };
    const later = { id: 'pact-boundary-later', source: 'round_reward', marbleTypes: ['white'] };
    game.workshopState = null;
    game.ownedRelics = ['chaos_pact'];
    game.phase = 'combat';
    game.pendingWorkshopPacks = [primary, later];
    game.pendingRoundStartRewards = [];
    game.ammoQueue = [];
    game._roundStartCheckpointReady = true;
    game.phase_startGatheringPhase = () => { throw new Error('the pact forbids grinding'); };
    let compiled = 0;
    game.calc_compileCollectionToRecipe = () => { compiled++; return { damage: 6 }; };

    const { game_phase } = await import('../src/game_phase.js');
    const observeCombatBoundary = game.phase_startCombatPhase;
    game.ui_updateUI = () => {};
    game.ui_renderRecipeHUD = () => {};
    game.sys_resetMultiplier = () => {};
    game.combat_skillCharge_init = () => {};
    game.ui.updateSkillBar = () => {};
    game.phase_startCombatPhase = () => {
        observeCombatBoundary();
        return game_phase.phase_startCombatPhase.call(game);
    };

    // Initialize the ordinary vendor metadata before capturing the checkpoint.
    game.sys_maybeOfferRunShopBeforeRoundStart();
    assert.equal(game.sys_getRunStateSummary().resumePoint, 'round_start');
    const queueBefore = game.pendingWorkshopPacks;
    const ammoBefore = game.ammoQueue;
    const runesBefore = game.runeInventory;
    const stateBefore = game.sys_getRunStateSummary().state;
    const knownSpend = game.runFragments;
    let asked = 0;
    window.confirm = () => { asked++; return false; };

    check(game.sys_startRoundStartResolver() === false && asked === 1,
        'real round-start resolver asks just once when the pending workshop owns a cancelled draft interruption');
    const blocked = game._potionBlockedContinuation;
    const canceledSave = game.sys_getRunStateSummary().state;
    check(game.pendingWorkshopPacks === queueBefore && game.pendingWorkshopPacks.length === 2
        && game.ammoQueue === ammoBefore && game.runeInventory === runesBefore
        && game.runFragments === knownSpend && compiled === 0 && counts()[0] === 0
        && game._roundStartCheckpointReady === true && !game._roundStartTerminalKey
        && !game._roundStartBannerActive && blocked?.key.includes('pact-boundary-first')
        && canceledSave.runFragments === stateBefore.runFragments
        && JSON.stringify(canceledSave.potionAlchemyDraft) === JSON.stringify(stateBefore.potionAlchemyDraft),
    'cancellation preserves both packages, the original money and runes, and the writable round-start checkpoint');

    window.confirm = () => { asked++; return true; };
    check(game.ui_clearPotionSelection() === true && asked === 2
        && compiled === 1 && counts()[0] === 1
        && game.pendingWorkshopPacks.length === 1 && game.pendingWorkshopPacks[0] === later
        && game.runFragments > knownSpend && game.ammoQueue[0]?.damage === 6
        && beforeBattle[0]?.savedRefund === 'aborted' && beforeBattle[0]?.savedDraftPaid === 0
        && game._roundStartCheckpointReady === false && game._roundStartTerminalKey
        && !game._potionBlockedContinuation,
    'independent abandonment writes once and resumes the owned pack through the round boundary exactly once');
    check(game.sys_startRoundStartResolver() === false && compiled === 1 && counts()[0] === 1
        && game.pendingWorkshopPacks[0] === later,
    're-entering the settled round resolver leaves the next pack queued and does not compile or start combat again');
    const battleSave = game.sys_getRunStateSummary();
    check(battleSave.resumePoint === 'combat_idle' && battleSave.state.pendingWorkshopPacks.length === 1
        && battleSave.state.pendingWorkshopPacks[0]?.id === later.id
        && battleSave.state.runFragments === game.runFragments && battleSave.state.ammoQueue[0]?.damage === 6,
    'synchronous combat initialization writes a combat checkpoint instead of replaying the remaining round-start package');

    restoreExistingCombat(game, false);
    restoreExistingCombat(game, false);
    check(compiled === 1 && counts()[0] === 1 && game.phase === 'combat'
        && game.pendingWorkshopPacks.length === 1 && game.pendingWorkshopPacks[0]?.id === later.id
        && game.runFragments === battleSave.state.runFragments && game.ammoQueue[0]?.damage === 6,
    'two real checkpoint loads after battle entry leave the next package, refund and compiled ammo unchanged');
}

console.log(`\nResult: ${passed} passed, ${failed} failed`);
if (failed > 0) {
    console.log(failures.map(message => `- ${message}`).join('\n'));
    process.exitCode = 1;
}
