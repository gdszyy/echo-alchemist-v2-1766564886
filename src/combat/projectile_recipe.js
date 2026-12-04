/** The launcher and live spawn use the same main-round bonuses and satellite count. */
export function mainProjectileRecipe(game, recipe) {
    const main = { ...recipe, isScatterChild: false };
    const resonances = game.activeElementResonances;
    if (main.bounce > 0 && resonances?.bounce?.params) {
        const p = resonances.bounce.params;
        main.bounce += (p.baseBounceBonus || 0) + (p.extraBounces || 0);
        main._bounceDecayReduction = p.bounceDecayReduction || 0;
    }
    if (main.pierce > 0 && resonances?.pierce?.params) {
        const p = resonances.pierce.params;
        main.pierce += (p.basePierceBonus || 0) + (p.extraPierces || 0);
        main._pierceDecayReduction = p.pierceDecayReduction || 0;
    }
    return main;
}

export function scatterCopies(game, recipe) {
    if (!recipe.scatter || recipe.wind || recipe._replaceWithSonSword || recipe.type === 'flying_sword') {
        return { full: 0, half: 0 };
    }
    const extra = recipe.isLaser ? 0 : game.activeElementResonances?.scatter?.params?.extraScatterShots || 0;
    const layers = Math.max(0, recipe.scatter + extra);
    return { full: Math.floor(layers / 2), half: Math.ceil(layers % 2) };
}

export function directHitLimit(pierce, bounce) {
    return 1 + Math.ceil(Math.max(0, pierce || 0)) + Math.ceil(Math.max(0, bounce || 0));
}

export function continuousBeamTiming(recipe) {
    const ticks = Math.max(1, recipe._originalMulticast ?? recipe.multicast ?? 0);
    const interval = 6;
    return { interval, frames: ticks * interval, pulses: Math.ceil(ticks) };
}
