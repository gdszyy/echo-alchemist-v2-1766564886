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
    }
    return true;
}
