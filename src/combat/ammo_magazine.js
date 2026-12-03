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
    return true;
}
