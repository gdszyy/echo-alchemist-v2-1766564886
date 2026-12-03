import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.window ??= {};
globalThis.document ??= {
    body: { classList: { toggle() {}, add() {}, remove() {} } },
    getElementById: () => null,
    addEventListener: () => {},
};
globalThis.window.showToast ??= () => {};

class MemoryStorage {
    constructor() { this.data = new Map(); }
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
    setItem(key, value) { this.data.set(key, String(value)); }
    removeItem(key) { this.data.delete(key); }
    clear() { this.data.clear(); }
}
globalThis.localStorage = new MemoryStorage();

const { workshop_system } = await import('../src/ui/workshop_hud.js');
const { run_shop } = await import('../src/ui/run_shop.js');
const {
    WORKSHOP_MARBLE_COUNT,
    WORKSHOP_PURCHASE_JOURNAL_KEY,
    workshopApplyPurchaseJournal,
    workshopBuildActiveState,
    workshopCheckpointBindingsMatch,
    workshopCreatePurchaseJournal,
    workshopDescribeRecipe,
    workshopGetCheckpointBinding,
    workshopNormalizePack,
    workshopNormalizePersistedState,
    workshopNormalizePurchaseJournal,
    workshopSourceLabel,
} = await import('../src/workshop_flow.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

function bind(system, game) {
    for (const [name, value] of Object.entries(system)) {
        if (typeof value === 'function') game[name] = value.bind(game);
        else if (value !== undefined && !(name in game)) game[name] = value;
    }
    return game;
}

function makeBaseGame() {
    const game = {
        round: 4,
        width: 400,
        boardTilt: { current: { x: 0, y: 0 }, target: { x: 0, y: 0 }, enabled: false },
        canvas: {},
        phase: 'combat',
        isPaused: false,
        score: 120,
        ammoQueue: [],
        marbleQueue: [],
        marblesPool: [],
        selectedMarbles: [],
        dropBalls: [],
        projectiles: [],
        energyOrbs: [],
        gatheringSessions: [],
        pendingWorkshopPacks: [],
        pendingRoundStartRewards: [],
        ownedRelics: [],
        workshopState: null,
        _lastFiredAmmoSnapshot: null,
        _carryOverAmmo: null,
        _chargedAmmoQueue: null,
        _runLifecycleEpoch: 9,
        _combatCheckpointReady: false,
        isEnemyTurn: false,
        _moduleEditorActive: false,
        _roundStartBannerActive: false,
        _roundStartResolverActive: false,
        _relicOverlaySession: null,
        _runShopSession: null,
        _checkpointClock: 1000,
        sys_rollMarblePackTypes() { this.rollCount = (this.rollCount || 0) + 1; return ['white', 'scatter', 'bounce']; },
        ui_hideModuleEditorEntry() { this.editorHidden = (this.editorHidden || 0) + 1; },
        ui_showModuleEditorEntry() { this.editorShown = (this.editorShown || 0) + 1; },
        phase_startGatheringPhase() { this.phase = 'gathering'; this.gatherStarts = (this.gatherStarts || 0) + 1; },
        phase_startCombatPhase() { this.phase = 'combat'; this.combatStarts = (this.combatStarts || 0) + 1; },
        sys_initReplaceAmmoPhase() { this.replaceStarts = (this.replaceStarts || 0) + 1; return true; },
        sys_showRoundStartBanner() { this.bannerStarts = (this.bannerStarts || 0) + 1; return true; },
    };
    game.sys_getRunSavePoint = function () {
        if (this.projectiles.some(projectile => projectile && projectile.active !== false)) return null;
        if (this.phase === 'combat') {
            return this._combatCheckpointReady && !this.isEnemyTurn ? 'combat_idle' : null;
        }
        if (this.phase === 'gathering') {
            return this.dropBalls.length === 0 ? 'gathering_idle' : null;
        }
        return null;
    };
    game.sys_saveRunState = function () {
        const resumePoint = this.sys_getRunSavePoint();
        if (!resumePoint) {
            this.saveAttempts = (this.saveAttempts || 0) + 1;
            return false;
        }
        const state = {
            savedAt: ++this._checkpointClock,
            schema: 'echo-alchemist-run-state',
            version: 2,
            phase: this.phase,
            resumePoint,
            round: this.round,
            score: this.score,
            enemies: [],
            pegs: [],
            ownedRelics: this.ownedRelics.slice(),
            runFragments: this.runFragments || 0,
            runShopInventory: JSON.parse(JSON.stringify(this.runShopInventory || [])),
            pendingRoundStartRewards: JSON.parse(JSON.stringify(this.pendingRoundStartRewards || [])),
            pendingWorkshopPacks: JSON.parse(JSON.stringify(this.pendingWorkshopPacks || [])),
            workshopState: this.workshopState ? JSON.parse(JSON.stringify(this.workshopState)) : null,
            appliedWorkshopPurchaseIds: Array.from(this._appliedWorkshopPurchaseIds || []),
        };
        localStorage.setItem('echo_alchemist_run_state', JSON.stringify(state));
        localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        this.savedCount = (this.savedCount || 0) + 1;
        return true;
    };
    game.sys_commitWorkshopPurchase = function (operation) {
        const rawBase = localStorage.getItem('echo_alchemist_run_state');
        if (!rawBase) return { ok: false, reason: 'checkpoint_missing' };
        const base = JSON.parse(rawBase);
        const rawJournal = localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        let existing = null;
        if (rawJournal) {
            existing = workshopNormalizePurchaseJournal(JSON.parse(rawJournal));
            if (existing && !workshopCheckpointBindingsMatch(existing.base, workshopGetCheckpointBinding(base))) {
                localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
                return { ok: false, reason: 'checkpoint_mismatch' };
            }
        }
        const journal = workshopCreatePurchaseJournal(base, existing, { ...operation, createdAt: Date.now() });
        if (!journal) return { ok: false, reason: 'journal_shape' };
        try {
            localStorage.setItem(WORKSHOP_PURCHASE_JOURNAL_KEY, JSON.stringify(journal));
        } catch {
            return { ok: false, reason: 'storage_failed' };
        }
        if (!(this._appliedWorkshopPurchaseIds instanceof Set)) this._appliedWorkshopPurchaseIds = new Set();
        this._appliedWorkshopPurchaseIds.add(operation.id);
        return { ok: true, journal };
    };
    game.sys_applyWorkshopPurchaseJournal = function (base) {
        const rawJournal = localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        if (!rawJournal) return { ok: false, applied: false, reason: 'missing', state: base };
        const result = workshopApplyPurchaseJournal(base, JSON.parse(rawJournal));
        if (!result.ok) {
            localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
            return { ...result, applied: false, state: base };
        }
        localStorage.setItem('echo_alchemist_run_state', JSON.stringify(result.state));
        localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        return {
            ok: true,
            applied: result.appliedIds.length > 0,
            appliedCount: result.appliedIds.length,
            state: result.state,
        };
    };
    game.sys_discardWorkshopPurchase = function () {
        localStorage.removeItem(WORKSHOP_PURCHASE_JOURNAL_KEY);
        return true;
    };
    return game;
}

let passed = 0;
function check(condition, message) {
    assert.ok(condition, message);
    passed++;
}

// Fixed package contents are never rerolled.
{
    let rolls = 0;
    const pack = workshopNormalizePack({
        id: 'fixed-pack',
        source: 'run_shop_purchase',
        marbleTypes: ['white', 'scatter', 'bounce'],
    }, {
        rollTypes: () => { rolls++; return ['pyro', 'cryo', 'wind']; },
    });
    check(rolls === 0, 'fixed package contents must not call the random roller');
    assert.deepEqual(pack.marbleTypes, ['white', 'scatter', 'bounce']);
    check(pack.sourceLabel === '局内商店购入', 'package source must remain readable in Chinese');
    check(workshopSourceLabel('run_start').includes('开局'), 'run-start source label');
}

// Old saves without workshop fields normalize to empty state; a legacy pack is padded to three fixed slots.
{
    assert.equal(workshopNormalizePersistedState(null), null);
    const legacy = workshopNormalizePack({ id: 'legacy', marbleTypes: ['scatter'] }, {
        rollTypes: () => ['white', 'white', 'white'],
    });
    check(legacy.marbleTypes.length === WORKSHOP_MARBLE_COUNT, 'legacy package is padded to the real marble count');
    check(legacy.marbleTypes[0] === 'scatter', 'legacy order is preserved');
    const interrupted = workshopNormalizePersistedState({
        packageId: 'interrupted',
        status: 'launched',
        marbleTypes: ['white', 'scatter', 'bounce'],
        recipes: [],
        chargedRecipes: [],
    });
    check(interrupted.status === 'ready', 'an interrupted live throw restores to the pre-throw checkpoint');
}

// Shop purchase during combat deducts once, stores exactly three fixed marbles, and never changes phase.
{
    localStorage.clear();
    const game = bind(run_shop, makeBaseGame());
    game.runFragments = 18;
    game.runShopInventory = [{
        itemId: 'shop-4-1',
        kind: 'marble_pack',
        packId: 'mixed',
        name: '待加工弹珠包',
        price: 18,
    }];
    game._runShopSession = { active: true, id: 'shop-session' };
    game._combatCheckpointReady = true;
    check(game.sys_saveRunState() === true, 'a real safe combat checkpoint exists before the paid transaction');
    const checkpointBeforePurchase = localStorage.getItem('echo_alchemist_run_state');
    game.projectiles = [{ active: true }];
    game.isEnemyTurn = true;
    game.ui_hideRunShop = options => {
        game.hideOptions = options;
        return true;
    };
    game.ui_renderRunShop = () => {};
    const first = game.ui_buyRunShopItem('shop-4-1', 'shop-session');
    const second = game.ui_buyRunShopItem('shop-4-1', 'shop-session');
    check(first === true, 'first purchase succeeds');
    check(second === false, 'double purchase is rejected');
    check(game.runFragments === 0, 'purchase deducts exactly once');
    check(game.runShopInventory.length === 0, 'sold pack leaves the shelf');
    check(game.pendingWorkshopPacks.length === 1, 'one fixed package is stored');
    assert.deepEqual(game.pendingWorkshopPacks[0].marbleTypes, ['white', 'scatter', 'bounce']);
    check(game.pendingWorkshopPacks[0].source === 'run_shop_purchase', 'purchase source is persisted');
    check(game.rollCount === 1, 'package rolls exactly once');
    check(game.phase === 'combat' && !game.gatherStarts, 'combat is not interrupted by purchase');
    check(game.hideOptions?.reason === 'marble_pack_purchase', 'shop closes through the normal close path');
    check(localStorage.getItem('echo_alchemist_run_state') === checkpointBeforePurchase,
        'unsafe live projectiles/enemy turn do not overwrite the last safe checkpoint');
    const journal = workshopNormalizePurchaseJournal(JSON.parse(
        localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY)
    ));
    check(journal?.operations.length === 1 && journal.operations[0].price === 18,
        'purchase writes a one-shot relative journal instead of a battle snapshot');
    check(journal.operations[0].pack.marbleTypes.length === WORKSHOP_MARBLE_COUNT,
        'journal stores the fixed three-marble package');

    const recovered = game.sys_applyWorkshopPurchaseJournal(JSON.parse(checkpointBeforePurchase));
    check(recovered.applied === true && recovered.appliedCount === 1,
        'the next load applies the paid delta exactly once');
    check(recovered.state.runFragments === 0
        && recovered.state.pendingWorkshopPacks.length === 1
        && recovered.state.pendingWorkshopPacks[0].purchasedItemId === 'shop-4-1',
    'recovery subtracts the real fee and preserves package identity');
    assert.deepEqual(recovered.state.pendingWorkshopPacks[0].marbleTypes, ['white', 'scatter', 'bounce']);
    check(localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY) === null,
        'the journal is consumed after the merged checkpoint is persisted');
    const secondRecovery = game.sys_applyWorkshopPurchaseJournal(recovered.state);
    check(secondRecovery.applied === false
        && secondRecovery.state.runFragments === 0
        && secondRecovery.state.pendingWorkshopPacks.length === 1,
    'a second refresh cannot deduct the fee or duplicate the package');
}

// At a genuinely safe boundary the same purchase closes through the real save
// gate immediately, consumes its journal, and leaves no duplicate delta.
{
    localStorage.clear();
    const game = bind(run_shop, makeBaseGame());
    game.runFragments = 18;
    game.runShopInventory = [{
        itemId: 'safe-pack',
        kind: 'marble_pack',
        packId: 'mixed',
        name: '待加工弹珠包',
        price: 18,
    }];
    game._runShopSession = { active: true, id: 'safe-session' };
    game.ui_renderRunShop = () => {};
    game._combatCheckpointReady = true;
    check(game.sys_saveRunState() === true, 'safe purchase test begins from a real checkpoint');
    game.ui_hideRunShop = options => {
        game.hideOptions = options;
        game._runShopSession = null;
        return game.sys_saveRunState();
    };
    check(game.ui_buyRunShopItem('safe-pack', 'safe-session') === true,
        'a safe-time fixed pack purchase succeeds');
    const saved = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    check(saved.runFragments === 0
        && saved.pendingWorkshopPacks.length === 1
        && saved.pendingWorkshopPacks[0].id === 'purchase:safe-pack',
    'safe-time save contains the real fee and fixed pack in one checkpoint');
    check(localStorage.getItem(WORKSHOP_PURCHASE_JOURNAL_KEY) === null,
        'safe-time save consumes the temporary purchase journal');
}

// Missing history and write failure fail closed: the fee and shelf are restored,
// and the player sees why rather than receiving a silently ephemeral purchase.
{
    localStorage.clear();
    const noHistory = bind(run_shop, makeBaseGame());
    noHistory.runFragments = 18;
    noHistory.runShopInventory = [{
        itemId: 'no-history-pack',
        kind: 'marble_pack',
        packId: 'mixed',
        name: '待加工弹珠包',
        price: 18,
    }];
    noHistory._runShopSession = { active: true, id: 'no-history-session' };
    noHistory.ui_renderRunShop = () => {};
    noHistory.ui_hideRunShop = () => true;
    let noHistoryToast = '';
    globalThis.window.showToast = message => { noHistoryToast = message; };
    check(noHistory.ui_buyRunShopItem('no-history-pack', 'no-history-session') === false,
        'purchase without a recoverable checkpoint is rejected');
    check(noHistory.runFragments === 18
        && noHistory.runShopInventory.length === 1
        && noHistory.pendingWorkshopPacks.length === 0,
    'missing history restores fragments, shelf item and pack state');
    check(/碎片.*恢复|恢复.*碎片/.test(noHistoryToast), 'missing-history payment failure is visible');

    localStorage.clear();
    const writeFailure = bind(run_shop, makeBaseGame());
    writeFailure.runFragments = 18;
    writeFailure.runShopInventory = [{
        itemId: 'write-fail-pack',
        kind: 'marble_pack',
        packId: 'mixed',
        name: '待加工弹珠包',
        price: 18,
    }];
    writeFailure._runShopSession = { active: true, id: 'write-fail-session' };
    writeFailure.ui_renderRunShop = () => {};
    writeFailure.ui_hideRunShop = () => true;
    writeFailure._combatCheckpointReady = true;
    writeFailure.sys_saveRunState();
    writeFailure.sys_commitWorkshopPurchase = () => ({ ok: false, reason: 'storage_failed' });
    let writeFailureToast = '';
    globalThis.window.showToast = message => { writeFailureToast = message; };
    check(writeFailure.ui_buyRunShopItem('write-fail-pack', 'write-fail-session') === false,
        'journal storage failure rejects the purchase');
    check(writeFailure.runFragments === 18
        && writeFailure.runShopInventory.length === 1
        && writeFailure.pendingWorkshopPacks.length === 0,
    'journal storage failure rolls back the complete payment/shelf/pack transaction');
    check(/未写入|恢复/.test(writeFailureToast), 'storage payment failure is visible');
}

// A stale journal cannot be applied to another run or checkpoint.
{
    const base = {
        savedAt: 9001,
        round: 4,
        phase: 'combat',
        resumePoint: 'combat_idle',
        score: 120,
        enemies: [],
        pegs: [],
        ownedRelics: ['relic-a'],
        runFragments: 18,
        runShopInventory: [{ itemId: 'stale-pack' }],
        pendingWorkshopPacks: [],
        pendingRoundStartRewards: [],
    };
    const j = workshopCreatePurchaseJournal(base, null, {
        id: 'workshop-purchase:stale',
        type: 'workshop_marble_pack_purchase',
        itemId: 'stale-pack',
        price: 18,
        fragmentsBefore: 18,
        pack: workshopNormalizePack({
            id: 'purchase:stale-pack',
            source: 'run_shop_purchase',
            purchasedItemId: 'stale-pack',
            marbleTypes: ['white', 'scatter', 'bounce'],
        }),
        inventoryAfter: [],
        replacementRewardId: null,
    });
    const stale = workshopApplyPurchaseJournal({ ...base, savedAt: 9002 }, j);
    check(stale.ok === false && stale.reason === 'checkpoint_mismatch',
        'purchase journal is bound to the exact save/run checkpoint');
}

// skip_relic replaces the already-owned pack slot instead of creating a second
// package, and the paid replacement is replayable after refresh.
{
    localStorage.clear();
    const game = bind(run_shop, makeBaseGame());
    game.runFragments = 18;
    game._runShopReason = 'skip_relic';
    game._runShopSession = { active: true, id: 'skip-session' };
    game.runShopInventory = [{
        itemId: 'skip-pack',
        kind: 'marble_pack',
        packId: 'mixed',
        name: '待加工弹珠包',
        price: 18,
    }];
    game.pendingRoundStartRewards = [{
        id: 'skip-reward',
        type: 'marble_pack',
        packId: 'mixed',
        source: 'skip_relic',
        round: 4,
        marbleTypes: ['white', 'white', 'white'],
    }];
    game.ui_renderRunShop = () => {};
    game.ui_hideRunShop = () => true;
    let resolverCalls = 0;
    game.sys_startRoundStartResolver = () => { resolverCalls++; return true; };
    game._combatCheckpointReady = true;
    game.sys_saveRunState();
    const baseRaw = localStorage.getItem('echo_alchemist_run_state');
    check(game.ui_buyRunShopItem('skip-pack', 'skip-session') === true
        && resolverCalls === 1,
    'skip-relic purchase commits before continuing its resolver');
    check(game.pendingWorkshopPacks.length === 0
        && game.pendingRoundStartRewards.length === 1
        && game.pendingRoundStartRewards[0].id === 'skip-reward'
        && game.pendingRoundStartRewards[0].purchasedItemId === 'skip-pack',
    'skip-relic replacement keeps one reward slot and the paid identity');
    const skipRecovery = game.sys_applyWorkshopPurchaseJournal(JSON.parse(baseRaw));
    check(skipRecovery.applied === true
        && skipRecovery.state.pendingRoundStartRewards.length === 1
        && skipRecovery.state.pendingRoundStartRewards[0].purchasedItemId === 'skip-pack',
    'refresh rehydrates the paid skip-relic replacement once');
}

// An unarmed start opens the pack. Armed ordinary players choose when to visit.
{
    const withoutOld = bind(workshop_system, makeBaseGame());
    withoutOld.phase = 'combat';
    withoutOld.pendingWorkshopPacks = [workshopNormalizePack({
        id: 'p-no-old',
        source: 'run_shop_purchase',
        marbleTypes: ['white', 'scatter', 'bounce'],
    })];
    check(withoutOld.workshop_handleSafeBoundary() === true, 'pending package enters workshop');
    check(withoutOld.workshopState.status === 'ready', 'no old ammo forces a ready-to-throw state');

    const withOld = bind(workshop_system, makeBaseGame());
    withOld.phase = 'combat';
    withOld._lastFiredAmmoSnapshot = [{ damage: 3, scatter: 2, multicast: 1, _marbleType: 'scatter' }];
    withOld.pendingWorkshopPacks = [workshopNormalizePack({
        id: 'p-with-old',
        packId: 'mixed',
        source: 'run_shop_purchase',
        purchasedItemId: 'shop-post-battle',
        createdAt: 424242,
        marbleTypes: ['white', 'scatter', 'bounce'],
    })];
    withOld.ammoQueue = structuredClone(withOld._lastFiredAmmoSnapshot);
    withOld.workshop_resetRegrindState();
    check(withOld.workshop_handleSafeBoundary() === false, 'an armed ordinary round continues without a forced workshop visit');
    check(withOld.workshopState === null && withOld.pendingWorkshopPacks[0].id === 'p-with-old'
        && withOld.workshop_getRegrindAvailability().canOpenPack, 'the same sealed pack is available at the combat entry');

    // The guided run keeps its existing boundary choice and can defer the same pack.
    withOld._isTutorialRun = true;
    check(withOld.workshop_handleSafeBoundary() === true, 'guided runs can still open the boundary choice');
    check(withOld.workshopState.status === 'choice', 'the guided choice offers grind or defer');
    check(withOld.workshop_deferAndContinue() === true, 'defer button is actionable');
    check(withOld.pendingWorkshopPacks.length === 1, 'deferred package remains retrievable');
    assert.deepEqual(withOld.pendingWorkshopPacks[0].marbleTypes, ['white', 'scatter', 'bounce']);
    check(withOld.pendingWorkshopPacks[0].purchasedItemId === 'shop-post-battle'
        && withOld.pendingWorkshopPacks[0].createdAt === 424242
        && withOld.pendingWorkshopPacks[0].deferredCount === 1,
    'defer preserves purchase identity and increments the persisted defer count');
    check(withOld.ammoQueue.length === 1, 'defer resumes with the real old ammo');
    check(withOld.bannerStarts === 1, 'continue uses the explicit round transition');
    withOld._combatCheckpointReady = true;
    check(withOld.sys_saveRunState() === true, 'the next safe point saves the deferred package');
    const savedDeferred = JSON.parse(localStorage.getItem('echo_alchemist_run_state'));
    check(savedDeferred.pendingWorkshopPacks[0].id === 'p-with-old'
        && savedDeferred.pendingWorkshopPacks[0].purchasedItemId === 'shop-post-battle'
        && savedDeferred.pendingWorkshopPacks[0].deferredCount === 1,
    'save/load path retains the exact deferred package identity and count');
}

// Canvas selection does not launch; explicit action is idempotent and settlement waits for confirmation.
{
    const game = bind(workshop_system, makeBaseGame());
    game.phase = 'gathering';
    game.height = 720;
    game.workshop_resetRegrindState();
    game.marbleQueue = ['white', 'scatter', 'bounce'].map(type => ({ type }));
    game.workshopState = workshopBuildActiveState(workshopNormalizePack({
        id: 'active-1',
        source: 'run_start',
        marbleTypes: ['white', 'scatter', 'bounce'],
    }), { width: 400, status: 'ready' });
    let launches = 0;
    game.phase_gathering_launchMarbleBatch = ({ x }) => {
        launches++;
        game.launchX = x;
        return true;
    };
    check(game.workshop_selectLaunchX(150) === true, 'board selection updates launch marker');
    check(launches === 0, 'board selection alone never launches');
    check(game.workshop_requestLaunch() === true, 'explicit launch succeeds');
    check(game.workshop_requestLaunch() === false, 'repeated launch is idempotent');
    check(launches === 1, 'exactly one batch is launched');
    check(game.launchX === 150, 'selected horizontal position is used');
    game.ammoQueue = [
        { damage: 4, scatter: 2, multicast: 2, _marbleType: 'scatter' },
        { damage: 3, bounce: 3, _marbleType: 'bounce' },
        { damage: 2, _marbleType: 'white' },
    ];
    check(game.workshop_markSettled() === true, 'settlement records actual recipes');
    check(game.phase === 'gathering', 'settlement does not auto-enter combat');
    check(game.workshopState.status === 'settled', 'settled review state is explicit');
    const multicastResult = workshopDescribeRecipe(game.workshopState.recipes[0], 0);
    check(multicastResult.multicast === 3, 'result review retains real multicast');
    check(game.workshop_confirmEmplace() === true, 'explicit emplace enters combat with no old ammo');
    check(game.combatStarts === 1 && !game.replaceStarts, 'no-old emplace starts combat directly');
}

// Old ammo opens the existing replacement chooser instead of silently choosing a loadout.
{
    const game = bind(workshop_system, makeBaseGame());
    game.phase = 'gathering';
    game.workshopState = {
        ...workshopBuildActiveState(workshopNormalizePack({
            id: 'active-old',
            source: 'run_shop_purchase',
            marbleTypes: ['white', 'scatter', 'bounce'],
        }), { width: 400, status: 'settled' }),
        status: 'settled',
        recipes: [{ damage: 4, scatter: 1, _marbleType: 'scatter' }],
        chargedRecipes: [{ damage: 5, pyro: 2, _marbleType: 'pyro' }],
    };
    game.ammoQueue = [{ damage: 4, scatter: 1, _marbleType: 'scatter' }];
    check(game.workshop_confirmEmplace() === true, 'old-ammo emplace succeeds');
    check(game.replaceStarts === 1 && !game.combatStarts, 'old-ammo emplace opens replacement selection');
    assert.deepEqual(game._chargedAmmoQueue, [{ damage: 5, pyro: 2, _marbleType: 'pyro' }]);
    check(game.workshopState === null, 'double confirm cannot rerun the transition');
    check(game.workshop_confirmEmplace() === false, 'second emplace is rejected');
}

// Source contracts: no auto timer remains in gathering settlement; save/load and tutorial stay aligned.
{
    const phase = read('src/game_phase.js');
    const system = read('src/game_system.js');
    const workshopHud = read('src/ui/workshop_hud.js');
    const index = read('index.html');
    const tutorial = read('src/tutorial_system.js');
    const settlement = phase.slice(
        phase.indexOf('phase_gathering_attemptComplete()'),
        phase.indexOf('phase_gathering_update(timeScale = 1)')
    );
    check(!/setTimeout|sys_scheduleLifecycleTimeout/.test(settlement), 'settlement has no automatic timers');
    check(/workshop_markSettled/.test(settlement), 'settlement hands control to explicit review');
    check(/pendingWorkshopPacks:/.test(system) && /workshopState:/.test(system), 'workshop queues are saved');
    check(/workshop_restorePersistedState/.test(system), 'workshop state is restored on continue');
    check(/workshop_handleSafeBoundary/.test(system), 'safe round boundary owns pending package choice');
    check(/id="workshop-hud"/.test(index), 'inline workshop HUD mount exists');
    check(/workshop_flow\.css/.test(index), 'workshop styles are loaded');
    check(/点盘面把青线移到/.test(tutorial) && /「投下 3 枚」/.test(tutorial)
        && /data-workshop-action="edit">编辑钉板<\/button>/.test(workshopHud),
        'first-throw guidance explains the aim and confirmation, and the workshop exposes its edit button');
    check(/对比并装填/.test(workshopHud) && !/选择旧弹并出战/.test(workshopHud),
        'settled old-ammo action names the real compare/emplace step');
}

// The workshop owns per-marble results. A transfer still animates on the legacy board.
{
    const { hud_system } = await import('../src/ui/hud.js');
    const { eventBus, EVENT_TYPES } = await import('../src/event_bus.js');
    const originalDocument = globalThis.document;
    const originalFrame = globalThis.requestAnimationFrame;
    const target = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 40, height: 40 }), style: {} };
    const badges = [];
    try {
        globalThis.document = {
            querySelector: () => target,
            createElement: () => ({ style: {}, classList: { add() {} }, remove() {} }),
            body: { appendChild: el => badges.push(el) },
        };
        globalThis.requestAnimationFrame = callback => callback();
        const game = { workshopState: { active: true } };
        hud_system.hud_initEventListeners.call(game);
        const transfer = { multicastValue: 3, activeMarbleIndex: 0 };
        eventBus.emit(EVENT_TYPES.UI_MULTICAST_TRANSFER, transfer);
        check(badges.length === 0, 'workshop transfer leaves the result card unobstructed');
        game.workshopState = null;
        eventBus.emit(EVENT_TYPES.UI_MULTICAST_TRANSFER, transfer);
        check(badges.length === 1 && badges[0].className === 'flying-badge' && badges[0].innerText === 'x3',
            'legacy gathering still displays the transferred multicast value');
    } finally {
        globalThis.document = originalDocument;
        if (originalFrame === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = originalFrame;
    }
}

console.log(`PASS: ${passed} workshop flow checks (paid journal recovery, safe save, double click, rollback, skip-relic replacement, defer identity, launch, settlement, old ammo).`);
