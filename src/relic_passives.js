// Pure rules shared by the card catalogue, firing previews and live combat.
const RECIPE_ATTRIBUTES = Object.freeze([
    'cryo', 'pyro', 'lightning', 'laser', 'overcharge', 'wind', 'bounce', 'pierce', 'scatter', 'flying_sword'
]);
const SHOT_ATTRIBUTES = [...RECIPE_ATTRIBUTES, 'echo', 'venom', 'explosive'];
const MARBLE_AFFINITY_PASSIVES = Object.freeze({
    pyro_stone: { label: '灼烧', shortDesc: '灼烧伤害 +25%，敌人降温速度减半。' },
    cryo_stone: { label: '冰冻', shortDesc: '冻结敌人受到的伤害 +18%。' },
    lightning_stone: { label: '闪电', shortDesc: '闪电连锁概率 +15 个百分点，连锁伤害 +20%。' },
    tactical_kit_pierce: { label: '穿透', shortDesc: '穿透弹额外穿透 1 次，穿透伤害保留率 +12%。' },
    tactical_kit_scatter: { label: '散射', shortDesc: '散射多发射 1 枚副弹，副弹伤害 +20%。' },
    tactical_kit_damage: { label: '强击', shortDesc: '所有子弹最终伤害 +12%。' },
    explosive_ammo: { label: '爆炸', shortDesc: '爆炸与过热爆炸的半径和伤害均 +25%。' },
    optical_lens: { label: '激光', shortDesc: '激光宽度 +35%，每穿透一个目标伤害 +15%，最多 +75%。' },
    prism_shard: { label: '彩虹', shortDesc: '携带至少 2 种属性的子弹伤害 +25%，至少 4 种时改为 +40%。' },
    russian_doll: { label: '套娃', shortDesc: '每轮首发必定分裂出 1 枚继承 50% 伤害的回响弹。' },
    stars_shines: { label: '共鸣', shortDesc: '连击倍率增益 +25%，每轮首发立即增加 2 连击。' },
    surge_bounce: { label: '弹射', shortDesc: '弹射弹额外弹射 2 次，前 3 次弹射各增加 15% 伤害。' },
    surge_echo: { label: '回响', shortDesc: '回响概率与伤害继承率各 +15 个百分点。' },
    surge_venom: { label: '剧毒', shortDesc: '施加毒层 +25%（至少 +1 层），毒伤结算 +20%。' }
});

function countRelic(game, id) {
    let count = 0;
    for (const relic of game?.ownedRelics || []) {
        if (relic === id) count++;
        else if (relic?.id === id) count += relic.stacks ?? 1;
    }
    return count;
}

function hasRelic(game, id) {
    const owned = game?.ownedRelics;
    if (!owned?.length) return false;
    return owned.some(relic => relic === id || (relic?.id === id && (relic.stacks ?? 1) > 0));
}

function relicSkillCap(game, baseCap) {
    return baseCap + (hasRelic(game, 'rune_siphon') ? 1 : 0);
}

function bounceHitMult(game, bouncesUsed) {
    return bouncesUsed >= 1 && bouncesUsed <= 3 && hasRelic(game, 'surge_bounce') ? 1.15 : 1;
}

function laserWidthMult(game) {
    return hasRelic(game, 'optical_lens') ? 1.35 : 1;
}

function explosionMult(game) {
    return hasRelic(game, 'explosive_ammo') ? 1.25 : 1;
}

function venomLayers(game, layers) {
    if (layers <= 0 || !hasRelic(game, 'surge_venom')) return layers;
    return layers + Math.max(1, Math.ceil(layers * 0.25));
}

function venomTickMult(game) {
    return hasRelic(game, 'surge_venom') ? 1.20 : 1;
}

function burnMult(game) {
    return hasRelic(game, 'pyro_stone') ? 1.25 : 1;
}

function frozenHitMult(game, enemy, threshold = enemy?._cryoFreezeThreshold ?? -34) {
    const frozen = enemy?.frozen || enemy?.isFrozen === true || enemy?.isFrozenCurrentTurn === true
        || enemy?.frozenTurns > 0 || enemy?.temp <= threshold;
    if (!frozen) return 1;
    return hasRelic(game, 'cryo_stone') ? 1.18 : 1;
}

function shotAttributeCount(recipe) {
    return SHOT_ATTRIBUTES.filter(key => recipe?.[key] > 0).length;
}

function calcAttributeProtocolBonus(game, finalRecipe, remaining) {
    const magazine = [finalRecipe, ...(remaining || [])];
    const distinctCount = RECIPE_ATTRIBUTES.filter(key => magazine.some(r => r?.[key] > 0)).length;
    const selfKinds = distinctCount >= 3 ? RECIPE_ATTRIBUTES.filter(key => finalRecipe?.[key] > 0).length : 0;
    return { distinctCount, selfKinds, mult: 1 + selfKinds * 0.08 };
}

function calcDoomsdayTimerDamage(round, target) {
    const boss = target?.isBoss || target?.type === 'boss';
    return Math.max((round || 1) * 12, Math.floor((target?.maxHp || 0) * (boss ? 0.08 : 0.20)));
}

const GREEDY_CHANCES = [0.70, 0.55, 0.40, 0.25];
const DESPERATION_MULTIPLIERS = [1.65, 1.45, 1.30, 1.18, 1.10];
function calcGreedyWheelNextChance(chainCount = 0) {
    return GREEDY_CHANCES[chainCount] || 0;
}

function calcDesperationMultiplier(minRowDistance) {
    if (minRowDistance > 4) return 1;
    return DESPERATION_MULTIPLIERS[Math.max(0, Math.round(minRowDistance))] ?? 1;
}

function calcActiveRunewordRelicDamageMult(game) {
    const bonus = (hasRelic(game, 'smuggler_vault_epic') ? 0.10 : 0)
        + (hasRelic(game, 'smuggler_sanctum_legendary') ? 0.15 : 0);
    if (!bonus) return 1;
    // One runeword may produce multiple effects. Prefer the live activation set over effect keys.
    const count = game._activeRunewordIds?.size ?? game.activeRunewordIds?.length
        ?? game.activeRunewords?.length ?? Object.values(game.activeRunewordEffects || {}).filter(Boolean).length;
    return 1 + count * bonus;
}

function strongestAttribute(recipe) {
    let best = null;
    for (const key of RECIPE_ATTRIBUTES) {
        if (recipe?.[key] > (recipe?.[best] || 0)) best = key;
    }
    return best;
}

function applyElementInjectorOpeningBoost(finalRecipe, remaining) {
    if (finalRecipe._elementInjectorInfused) return finalRecipe;
    for (const recipe of remaining || []) {
        const key = strongestAttribute(recipe);
        if (key) finalRecipe[key] = (finalRecipe[key] || 0) + Math.max(1, Math.ceil(recipe[key] * 0.35));
    }
    finalRecipe._elementInjectorInfused = true;
    return finalRecipe;
}

function buildMirrorMagazinePhantomShot(magazine, stacks = 1) {
    let strongest = null;
    let bestScore = -Infinity;
    for (const shot of magazine || []) {
        if (!shot || shot._isMirrorPhantom) continue;
        const score = SHOT_ATTRIBUTES.reduce((sum, key) => sum + (shot[key] || 0),
            (shot.damage || 0) + (shot.multicast || 0) * 2);
        if (score > bestScore) {
            strongest = shot;
            bestScore = score;
        }
    }
    if (!strongest) return null;
    const phantom = JSON.parse(JSON.stringify(strongest));
    phantom.damage = Math.max(1, (phantom.damage || 0) * (stacks >= 2 ? 0.85 : 0.65));
    if (stacks >= 2) phantom.bounce = (phantom.bounce || 0) + 1;
    phantom._isMirrorPhantom = true;
    return phantom;
}

export {
    hasRelic, countRelic, MARBLE_AFFINITY_PASSIVES, calcAttributeProtocolBonus,
    calcDoomsdayTimerDamage, calcGreedyWheelNextChance, calcDesperationMultiplier,
    calcActiveRunewordRelicDamageMult, applyElementInjectorOpeningBoost, buildMirrorMagazinePhantomShot,
    strongestAttribute, shotAttributeCount, relicSkillCap, laserWidthMult, explosionMult, burnMult,
    frozenHitMult, venomLayers, venomTickMult, bounceHitMult
};
