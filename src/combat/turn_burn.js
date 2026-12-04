export const BURN_TEMPERATURE = 100;

export function isFurnaceBoss(enemy) {
    return enemy.type === 'boss' && enemy.bossType === 'ignis';
}

/** Pre-shield burn for one enemy turn, rounded after applying the diminishing heat curve. */
export function getTurnBurnDamage(temperature) {
    if (!Number.isFinite(temperature) || temperature < BURN_TEMPERATURE) return 0;
    const excess = temperature - BURN_TEMPERATURE;
    // 5 at ignition, 15 at 120°C and 50 at 200°C, before the usual cooldown.
    return Math.round(5 + 360 * (excess / (700 + excess)));
}
