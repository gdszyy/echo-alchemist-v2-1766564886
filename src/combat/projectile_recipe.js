import { PHYSICAL_ATTR_CAPS, clampSingleLayerSpecials, computeScatterSplit, getCondensedMultiplier, readAttrLayers } from './attribute_scaling.js';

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
    // [Ver 17.1] 发射瞬间也强制单层：laser / overcharge / echo 严格 ≤ 1
    clampSingleLayerSpecials(main);
    return main;
}

/**
 * [Ver 17.1] 散射物理拆分：对齐 `PHYSICAL_ATTR_CAPS.scatterCopies = 8`（1 主 + 8 副 = 9 弹）。
 * 返回值保留 `full` / `half` 字段兼容旧调用方，并新增溢层化能与扇角数据。
 * `condensedDamageMult` = 溢层化能 × 散射浓缩倍率，供副弹伤害与 VFX 共用。
 * @returns {{full:number, half:number, physicalCopies:number, overflowLayers:number, condensedDamageMult:number, fanHalfAngleRad:number}}
 */
export function scatterCopies(game, recipe) {
    const fanHalfAngleRad = PHYSICAL_ATTR_CAPS.scatterFanHalfRad;
    if (!recipe || !recipe.scatter || recipe.wind || recipe._replaceWithSonSword || recipe.type === 'flying_sword') {
        return {
            full: 0,
            half: 0,
            physicalCopies: 0,
            overflowLayers: 0,
            condensedDamageMult: getCondensedMultiplier(recipe, 'scatter'),
            fanHalfAngleRad,
        };
    }
    const resonanceExtra = recipe.isLaser
        ? 0
        : Math.max(0, Math.floor(Number(game?.activeElementResonances?.scatter?.params?.extraScatterShots) || 0));
    const layers = readAttrLayers(recipe, 'scatter') + resonanceExtra;
    const split = computeScatterSplit(layers);
    return {
        full: split.fullCopies,
        half: split.halfCopies,
        physicalCopies: split.physicalCopies,
        overflowLayers: split.overflow,
        condensedDamageMult: split.damageMult,
        fanHalfAngleRad,
    };
}

export function directHitLimit(pierce, bounce) {
    return 1 + Math.ceil(Math.max(0, pierce || 0)) + Math.ceil(Math.max(0, bounce || 0));
}

export function continuousBeamTiming(recipe) {
    const ticks = Math.max(1, recipe._originalMulticast ?? recipe.multicast ?? 0);
    const interval = 6;
    return { interval, frames: ticks * interval, pulses: Math.ceil(ticks) };
}
