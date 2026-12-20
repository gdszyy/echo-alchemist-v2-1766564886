/**
 * src/combat/projectile_recipe.js — [Ver 17.2]
 *
 * - 取消全部「符文属性共鸣」加属性/旧共鸣读取：增益改由子弹自身的分阶专属强化
 *   （`attribute_scaling.resolveBulletAttrPerks`）与精炼专精词条提供。
 * - 散射全面切至 20%/层：5 层 = 1 枚满伤副弹，50 层 = 10 枚满副弹（1 主 + 10 副 = 11 弹），
 *   余数通常生成 1 枚 partial，恰好 2 层时均分为一左一右各 20%。
 */
import {
    PHYSICAL_ATTR_CAPS,
    clampSingleLayerSpecials,
    computeScatterSplit,
    readAttrLayers,
    resolveBulletAttrPerks,
} from './attribute_scaling.js';

let projectileEntitySequence = 0;

/** 发射批次 ID 用于结算，实体 ID 用于区分同批次的每枚弹及每道发射束。 */
export function nextProjectileEntityId(kind) {
    return `${kind}-${++projectileEntitySequence}`;
}

export const MAGAZINE_SIZE = 3;

export function issueMagazineSlots(recipes) {
    return recipes.filter(recipe => recipe && !recipe._isMirrorPhantom)
        .slice(0, MAGAZINE_SIZE)
        .map((recipe, slotIndex) => ({ ...recipe, slotIndex }));
}

export function projectileImpactBaseDamage(projectile) {
    const config = projectile.config || {};
    const raw = Number(config.damage ?? projectile.launchDamage ?? projectile.damage ?? 1);
    const damage = Number.isFinite(raw) ? raw : 1;
    const hasBakedShare = config._scatterRole === 'full' || config._scatterRole === 'partial';
    return projectile.isCopy && !projectile._isClusterChild && !hasBakedShare ? damage * 0.5 : damage;
}

// 主弹独占中线。奇数副弹跳过中心槽，磁吸只改变两翼间距，不允许换侧或飞出扇区。
export function scatterCopyAngle(index, count, maxFan, bias = 0) {
    const fan = Math.min(Math.PI / 2 - 0.001, Math.max(0.01, maxFan));
    const slots = count + count % 2;
    const slot = index + Number(count % 2 === 1 && index >= Math.floor(count / 2));
    const offset = count === 1 ? 0.22 : (2 * slot + 1 - slots) / (slots + 1);
    const weight = Math.abs(offset) * (1 - Math.abs(offset));
    return offset * fan + weight * Math.max(-fan / 2, Math.min(fan / 2, bias));
}

function clamp01(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    if (n < 0) return 0;
    if (n > 1) return 1;
    return n;
}

/** 发射瞬间的主弹配方：继承分阶强化派生的只读修饰字段，绝不再加属性层数 */
export function mainProjectileRecipe(game, recipe) {
    const base = recipe && typeof recipe === 'object' ? recipe : {};
    const main = { ...base, isScatterChild: false };
    const perks = resolveBulletAttrPerks(base);

    // [Ver 17.2] 分阶强化 → 弹道修饰字段（不改层数，符文共鸣已取消）
    main._bounceDecayReduction = clamp01(perks.bounce?.bounceDecayReduction);
    main._bounceDmgBonus = Math.max(0, Number(perks.bounce?.bounceDmgBonus) || 0);
    main._noBounceDecay = !!perks.bounce?.noBounceDecay;
    main._pierceDecayReduction = clamp01(perks.pierce?.pierceDecayReduction);
    main._pierceDmgBonus = Math.max(0, Number(perks.pierce?.pierceDmgBonus) || 0);
    main._pierceEscalationPerHit = Math.max(0, Number(perks.pierce?.apexEscalationPerHit) || 0);
    main._scatterAngleReduction = clamp01(perks.scatter?.scatterAngleReduction);
    main._scatterDmgMultiplier = Math.max(1, Number(perks.scatter?.scatterMultiplier) || 1);
    main._multicastIntervalScale = Math.max(0.1, Number(perks.multicast?.intervalScale) || 1);
    main._multicastLateBurstBonus = Math.max(0, Number(perks.multicast?.lateBurstBonus) || 0);
    main._lightningChainBonus = Math.max(0, Number(perks.lightning?.chainChanceBonus) || 0);
    main._venomDotMultiplier = Math.max(1, Number(perks.venom?.dotMultiplier) || 1);
    main._pyroMultiplier = Math.max(1, Number(perks.pyro?.pyroMultiplier) || 1);
    main._cryoMultiplier = Math.max(1, Number(perks.cryo?.cryoMultiplier) || 1);

    // [Ver 17.1] 发射瞬间也强制单层：laser / overcharge / echo 严格 ≤ 1
    clampSingleLayerSpecials(main);
    return main;
}

/**
 * [Ver 17.2 契约 E] 散射 20%/层物理拆分。
 * 返回 `full`（100% 继承满伤副弹）/ `partialCount`（0–2 枚按 `partialShare` 继承的副弹）/
 * `partialShare` / `partialScale`，并保留 `half` 作为 `partialCount` 的兼容别名。
 * @returns {{
 *   full:number, half:number, partialCount:number, partialShare:number, partialScale:number, symmetricPair:boolean,
 *   physicalCopies:number, totalShots:number,
 *   overflowLayers:number, condensedDamageMult:number, fanHalfAngleRad:number
 * }}
 */
export function scatterCopies(game, recipe) {
    const empty = {
        full: 0,
        half: 0,
        partialCount: 0,
        partialShare: 0,
        partialScale: 0,
        symmetricPair: false,
        physicalCopies: 0,
        totalShots: 1,
        overflowLayers: 0,
        condensedDamageMult: 1,
        fanHalfAngleRad: PHYSICAL_ATTR_CAPS.scatterFanHalfRad,
    };
    if (!recipe || !recipe.scatter || recipe.wind || recipe._replaceWithSonSword || recipe.type === 'flying_sword') {
        return empty;
    }
    const split = computeScatterSplit(readAttrLayers(recipe, 'scatter'));
    const perks = resolveBulletAttrPerks(recipe);
    const angleReduction = clamp01(perks.scatter?.scatterAngleReduction);
    const fanHalfAngleRad = Math.round(
        PHYSICAL_ATTR_CAPS.scatterFanHalfRad * (1 - Math.min(0.6, angleReduction)) * 10000
    ) / 10000;
    return {
        full: split.full,
        half: split.partialCount,
        partialCount: split.partialCount,
        partialShare: split.partialShare,
        partialScale: split.partialScale,
        symmetricPair: split.symmetricPair,
        physicalCopies: split.physicalCopies,
        totalShots: split.totalShots,
        overflowLayers: 0,
        condensedDamageMult: 1,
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
