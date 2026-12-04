import { isOrdinaryAmmoRun, isUsableAmmo, recordAmmo, reportAmmoFailure } from './ammo_diagnostics.js';

export function ignoreRepeatedCombatEntry(game) {
    const alreadyIssued = Number.isInteger(game.round) && game.phase === 'combat' && game._combatAmmoRound === game.round;
    if (!game.replaceAmmoContext?.active && !alreadyIssued) return false;
    recordAmmo(game, 'ignore', alreadyIssued ? 'round-already-issued' : 'comparing', 'round-entry');
    return true;
}

export function compileKnownAmmo(game) {
    const recipes = [];
    for (const marble of game.marbleQueue || []) {
        if (!marble?.type || typeof game.calc_compileCollectionToRecipe !== 'function') continue;
        try {
            const multicast = Math.max(0, Math.floor(marble.multicast || 0));
            const collected = Array.isArray(marble.collected) ? marble.collected : [];
            const recipe = game.calc_compileCollectionToRecipe(marble, collected, multicast > 0);
            if (isUsableAmmo(recipe)) recipes.push({ ...recipe, finalHits: 0, multicast });
        } catch (error) {
            recordAmmo(game, 'compile-failed', String(error?.message || error).slice(0, 112), 'marble-queue', []);
        }
    }
    return recipes;
}

// An empty chamber is legal after a shot, a clear reward or an enemy turn.
// Only an unspent opening can recover the exact issue for this round.
export function hasUnexpectedEmptyOpening(game) {
    return isOrdinaryAmmoRun(game) && game.phase === 'combat' && game._combatAmmoRound === game.round
        && game._roundFirstShotId == null && game.workshopRun?.shotRound !== game.round
        && !game.isEnemyTurn && !game._chargeUpgradeApplied && !game._inWallClearTriggered
        && !game._roundStartBannerActive && !game._roundStartResolverActive && !game._roundStartRelicHookDelayActive;
}

export function prepareAmmoForShot(game) {
    const queue = game.ammoQueue;
    if (Array.isArray(queue) && queue.findIndex(recipe => !isUsableAmmo(recipe)) < 0) return queue.length > 0;
    recordAmmo(game, 'discard-invalid', 'invalid-slot-at-fire', 'chamber', queue);
    game.ammoQueue = Array.isArray(queue) ? queue.filter(isUsableAmmo) : [];
    if (game.ammoQueue.length) return true;
    if (hasUnexpectedEmptyOpening(game)) return recoverEmptyMagazine(game, 'invalid-chamber-at-fire');
    reportAmmoFailure(game, 'invalid-chamber-at-fire', 'chamber');
    return false;
}

export function recoverEmptyMagazine(game, source) {
    if ((game._ammoFailureRound === game.round && source === 'empty-before-first-shot') || game.workshop_trialActive?.()
        || game.phase === 'training' || game.trainingGround?.active) return false;
    const sameIssue = game._combatAmmoRound === game.round;
    const snapshot = (game._lastFiredAmmoSnapshot || []).filter(recipe =>
        isUsableAmmo(recipe) && (sameIssue || !recipe._workshopCarry));
    const equipped = (game.workshopRun?.baseMagazine || []).filter(isUsableAmmo);
    // A stale fired snapshot can coexist with a later confirmed loadout in
    // older saves. Its former slots must not re-enter a confirmed magazine.
    const currentIssue = sameIssue && snapshot.length && (!equipped.length || snapshot.every(shot =>
        equipped.some(base => shot._workshopCarry && shot._workshopOrigin?.id
            ? shot._workshopOrigin.id === base._workshopOrigin?.id
            : JSON.stringify(shot) === JSON.stringify(base))));
    const recipes = currentIssue || (!equipped.length && snapshot.length) ? snapshot : equipped;
    if (recipes.length) {
        game.ammoQueue = structuredClone(recipes);
        game._ammoFailureRound = null;
        recordAmmo(game, 'recover', source, recipes === equipped ? 'equipped' : 'issued-snapshot');
        return true;
    }
    if (source !== 'round-entry') {
        game.ammoQueue = compileKnownAmmo(game);
        if (game.ammoQueue.length) {
            game._ammoFailureRound = null;
            recordAmmo(game, 'recover', source, 'marble-queue');
            return true;
        }
    }
    try {
        if (game.pendingWorkshopPacks?.length && !game.workshopState?.active
            && game.workshop_startNextPack?.({ boundary: true, status: 'ready', chargedRecipes: [] })) {
            game._ammoFailureRound = null;
            recordAmmo(game, 'recover', source, 'sealed-pack');
            return false;
        }
        game.selectionMode = 'standard';
        game.fateMomentContext = null;
        game.pendingSelectionMode = null;
        game.replaceAmmoContext = null;
        game._chargedAmmoQueue = null;
        game._recoveringEmptyAmmo = true;
        try {
            game.sys_initSelectionPhase?.();
        } finally {
            game._recoveringEmptyAmmo = false;
        }
        if (game.phase === 'selection' && (game.marblesPool || []).filter(marble => marble?.type).length
            >= Math.max(1, game.selectionRequiredCount || 1)) {
            game._ammoFailureRound = null;
            recordAmmo(game, 'recover', source, 'marble-selection');
            return false;
        }
    } catch (error) {
        recordAmmo(game, 'recover-failed', String(error?.message || error).slice(0,112), source);
    }
    reportAmmoFailure(game, 'no-usable-recipe-or-playable-selection', source);
    return false;
}

// A chambered shot keeps its recipe from pointer-down until its last burst.
export function canAimCombatShot(game) {
    return game.phase === 'combat' && game.ammoQueue?.length > 0
        && !game.gameOver && !game.isPaused && !game.isEnemyTurn && !game.enemyWaveActive
        && !game._roundStartBannerActive && !game._inWallClearLotteryActive
        && !game.isDragging && !game.isChargingShot && !game.pendingFireVelocity
        && !game.projectiles?.length && !game.burstQueue?.length && !game.pendingShots?.length
        && !game._continuousLaserFiring;
}

export function canCycleCombatAmmo(game) {
    return game.ammoQueue?.length > 1 && canAimCombatShot(game);
}

function keepWorkshopBaseOrder(game, snapshot) {
    const base = game.workshopRun?.baseMagazine;
    if (!Array.isArray(base) || !base.length) return;
    const baseById = new Map(base.map(recipe => [recipe._workshopOrigin?.id, recipe]));
    const order = snapshot.filter(recipe => !recipe._workshopCarry)
        .map(recipe => recipe._workshopOrigin?.id)
        .filter(id => id && baseById.has(id));
    if (!order.length || new Set(order).size !== order.length) return;
    const reordered = new Set(order);
    game.workshopRun.baseMagazine = base.map(recipe => reordered.has(recipe._workshopOrigin?.id)
        ? baseById.get(order.shift())
        : recipe);
}

export function cycleCombatAmmo(game) {
    if (!canCycleCombatAmmo(game)) return false;
    const queue = game.ammoQueue;
    queue.push(queue.shift());

    // The next round charges this firing order. Preserve already-fired rounds
    // and rotate only the remaining tail of the independent recipe snapshot.
    const snapshot = game._lastFiredAmmoSnapshot;
    if (Array.isArray(snapshot) && snapshot.length >= queue.length) {
        const [oldHead] = snapshot.splice(snapshot.length - queue.length, 1);
        snapshot.push(oldHead);
        keepWorkshopBaseOrder(game, snapshot);
    }
    recordAmmo(game, 'cycle', 'rotate-unspent-tail', 'player');
    return true;
}
