import { CONFIG, RELIC_DB, SKILL_DB, getRelicGiftFragments } from './config.js';
import { RUNEWORD_DB } from './rune_config.js';
import { resolvePotionSpellContent } from './potion_spell_content.js';
import { applyFiringModifiers } from './combat/emplacement_recipe.js';
import { RELIC_ECHO_RULE, relicEchoPreview } from './relic_echo.js';
import { calcAttributeProtocolBonus, countRelic, MARBLE_AFFINITY_PASSIVES } from './relic_passives.js';

const ATTRIBUTES = ['cryo', 'pyro', 'lightning', 'laser', 'overcharge', 'wind', 'bounce', 'pierce', 'scatter', 'flying_sword'];
const STARTER_ROUTES = [
    ['opening_salvo', 'hunter_instinct', 'alchemist_powder_tube', 'mortal_burst'],
    ['energy_shield', 'corridor_arc', 'gigantism_relic', 'pinboard_second_row', 'pink_slime'],
    ['smuggler_pouch_common', 'smuggler_chest_rare'],
];
const ROUTES = new Map(STARTER_ROUTES.flatMap((ids, i) => ids.map(id => [id, i])));
const RUN_KEY = 'echo_alchemist_run_state';

export function relicMagazine(game) {
    if (game.ammoQueue?.length) return game.ammoQueue;
    if (game._chargedAmmoQueue?.length) return game._chargedAmmoQueue;
    if (game.workshopRun?.baseMagazine?.length) return game.workshopRun.baseMagazine;
    return game._lastFiredAmmoSnapshot || [];
}

function kinds(recipe) {
    return ATTRIBUTES.filter(key => (recipe?.[key] || 0) > 0);
}

export function relicRecipeStrength(recipe) {
    if (!recipe) return -Infinity;
    return (recipe.damage || 0) + kinds(recipe).reduce((sum, key) => sum + recipe[key], 0)
        + (recipe.multicast || 0) * 2 + (recipe.explosive ? 3 : 0) + (recipe.isLaser ? 2 : 0);
}

export function relicInjectorTargets(queue) {
    if (queue.length < 2) return queue.map((_, i) => i);
    if (queue.length === 2) return [relicRecipeStrength(queue[0]) >= relicRecipeStrength(queue[1]) ? 0 : 1];
    const sorted = queue.map((r, i) => ({ i, score: relicRecipeStrength(r) })).sort((a, b) => a.score - b.score || a.i - b.i);
    return sorted.slice(1, -1).map(row => row.i);
}

export function hasRelicPotionRecipe(inventory = []) {
    return RUNEWORD_DB.some(word => {
        if (word.pattern?.length !== 3) return false;
        const remaining = inventory.slice();
        const runes = [];
        for (const id of word.pattern) {
            const at = remaining.findIndex(r => (typeof r === 'string' ? r : r.id) === id);
            if (at < 0) return false;
            runes.push(remaining.splice(at, 1)[0]);
        }
        return resolvePotionSpellContent(runes, [word]).success;
    });
}

export function relicProtocolCanTrigger(game, ammo = []) {
    // Match combat_fireNextShot: nested payloads leave the queue before firing
    // modifiers, but the chambered shot itself still counts, even when last.
    return ammo.some((_, first) => {
        const remaining = [...ammo.slice(first), ...ammo.slice(0, first)];
        const recipe = { ...remaining.shift() };
        let carrier = recipe;
        while (carrier?.isMatryoshka && remaining.length) carrier = remaining.shift();
        applyFiringModifiers(game, recipe, remaining, true);
        return calcAttributeProtocolBonus(game, recipe, remaining).selfKinds > 0;
    });
}

export function relicOfferContext(game, options = {}) {
    const ammo = relicMagazine(game);
    const live = game.ammoQueue?.length ? game.ammoQueue : game._chargedAmmoQueue || [];
    return {
        start: options.source === 'run_start',
        ordinaryStart: options.source === 'run_start' && !game._isTutorialRun,
        ammo, live,
        has: key => ammo.some(r => (r[key] || 0) > 0),
        owned: new Set(game.ownedRelics || []),
        skills: game.unlockedSkills || game.activeSkills || [],
        kinds: new Set(ammo.flatMap(kinds)),
    };
}

// Eligibility describes what the current build can actually use, not rarity.
export function relicUnavailableReason(game, relic, options = {}) {
    const c = relicOfferContext(game, options);
    if (relic.deprecated || ['chaos_essence', 'pure_essence'].includes(relic.id)) return 'historical';
    if (countRelic(game, relic.id) >= (relic.maxStacks || 1)) return 'max_stacks';
    if (c.owned.has('chaos_pact') && ['pink_peg_up', 'permanent_size_up', 'module_row_unlock', 'echo_reverberation'].includes(relic.effect)) return 'no_grinding';
    if (relic.effect === 'combat_wall' && game.hasCombatWall) return 'already_active';
    if (relic.effect === 'permanent_size_up' && (game.marbleSizeBonus || 0) >= (CONFIG.physics.maxMarbleSizeBonus || 1.6)) return 'already_active';
    if (relic.effect === 'module_row_unlock' && (game.unlockedModuleSlots || CONFIG.gameplay.moduleDefaultSlots) >= relic.targetSlots) return 'slots_open';
    if (relic.effect === 'unlock_skill' && c.skills.some(s => (s.id || s) === relic.skillId)) return 'skill_known';
    if (relic.effect === 'unlock_skill' && (game.equippedSkillIds || []).filter(Boolean).length >= (CONFIG.gameplay.maxEquippedSkills || 4)) return 'skill_loadout_full';
    if (relic.effect === 'enhance_potion_alchemy') {
        const hasAlchemyContext = hasRelicPotionRecipe(game.runeInventory)
            || !!game.preparedPotionSpell
            || (game.knownPotionSpellIds || []).length > 0
            || (game.runeInventory || []).length >= 3;
        if (!hasAlchemyContext) return 'no_potion_materials';
    }
    if (relic.effect === 'unlock_potion_alchemy' && (game.potionAlchemyUnlocked || !hasRelicPotionRecipe(game.runeInventory))) return 'no_potion_materials';
    if (relic.effect === 'unlock_marble') {
        if (c.owned.has('chaos_pact')) return 'no_grinding';
        if ((CONFIG.gameplay.bottomRewardOnlyTypes || []).includes(relic.marbleType)) {
            if (!(game.bottomRewardZones || []).some(z => z.type === relic.marbleType || z.rewardType === relic.marbleType)) return 'no_reward_lane';
        }
    }
    if (relic.effect === 'thunder_coil' && !c.ammo.some(r => r.multicast > 0
        || (c.owned.has('opening_salvo') && r.type !== 'flying_sword' && !r.wind))) return 'no_chain_conversion';
    if (relic.effect === 'thunder_coil' && (c.owned.has('greedy_wheel') || game.activeRunewordEffects?.multicast_to_scatter
        || game.activeRunewordEffects?.focused_fire)) return 'multicast_conflict';
    if (relic.effect === 'greedy_wheel' && c.owned.has('thunder_coil')) return 'multicast_conflict';
    if (relic.effect === 'ember_fuse' && !c.has('pyro')) return 'no_fire';
    if (relic.effect === 'attribute_protocol' && !relicProtocolCanTrigger(game, c.ammo)) return 'not_three_elements';
    if (relic.effect === 'echo_reverberation' && !echoExample(game, c.ammo)) return 'below_echo_threshold';
    if (c.ordinaryStart && !ROUTES.has(relic.id)) return 'not_starter_route';
    return null;
}

export function relicChoiceWeight(game, relic, options = {}) {
    const c = relicOfferContext(game, options);
    let weight = CONFIG.balance.relicRarityWright[relic.rarity] || 10;
    if (!c.start && relic.effect === 'unlock_marble') {
        // Resource gifts stay valid, but do not crowd out the current magazine.
        weight *= c.ammo.some(r => [r.type, r._marbleType, r._workshopOrigin?.type].includes(relic.marbleType) || (r[relic.marbleType] || 0) > 0) ? 2 : 0.35;
    }
    if (['early_temp_shield', 'desperation_damage'].includes(relic.effect) && (game._calcDesperationMult?.() || 1) > 1) weight *= 2;
    if (['rune_siphon', 'rune_resonance_core'].includes(relic.effect) && c.skills.length) weight *= 2;
    return weight;
}

export function drawRelicChoices(game, options = {}, random = Math.random) {
    const pool = RELIC_DB.filter(r => !relicUnavailableReason(game, r, options));
    const result = [];
    const take = candidates => {
        if (!candidates.length) return;
        let value = random() * candidates.reduce((sum, r) => sum + relicChoiceWeight(game, r, options), 0);
        const pick = candidates.find(r => (value -= relicChoiceWeight(game, r, options)) <= 0) || candidates.at(-1);
        result.push(pick);
        pool.splice(pool.indexOf(pick), 1);
    };
    if (relicOfferContext(game, options).ordinaryStart) {
        STARTER_ROUTES.forEach(ids => take(pool.filter(r => ids.includes(r.id))));
    } else {
        // One currently matched option first, then varied routes without replacement.
        const matched = pool.filter(r => !['unlock_marble', 'grant_runes'].includes(r.effect));
        take(matched.length ? matched : pool);
    }
    while (result.length < (CONFIG.gameplay.relicChoiceNum || 3) && pool.length) take(pool);
    return result;
}

function echoExample(game, ammo) {
    for (const queue of [ammo, game._chargedAmmoQueue, game.workshopRun?.baseMagazine]) {
        for (const shot of queue || []) {
            const preview = relicEchoPreview(shot);
            if (preview) return preview;
        }
    }
    return null;
}

export function relicImpactText(game, relic, options = {}) {
    const c = relicOfferContext(game, options);
    const first = c.start ? '首轮三发装填后' : '每轮首发前可先换弹';
    switch (relic.effect) {
    case 'opening_salvo': return `${first}：把强弹排第一，首发伤害 +25%，普通弹另加 2 连射；风/飞剑不加连射。`;
    case 'hunter_instinct': return '本轮起，瞄准场上最低血量的活敌多打 25% 伤害；打其他目标无加成。';
    case 'mortal_burst': return '本轮起，先击杀密集敌群中的低血量敌人，让死亡爆炸打邻敌；孤立目标不波及。';
    case 'combat_wall': return '本轮起，向上开火后弹丸回落到底墙还能反弹；不增加防线屏障，仍要防敌人越线。';
    case 'corridor_arc': return '回合开始时，左右墙 72px 内的敌人 100% 触发闪电链。弹丸撞左右墙 +1 闪电。';
    case 'permanent_size_up': return '弹珠体积增大。单次研磨命中 ≥ 10 颗钉子时，成品基础伤害 +20%。';
    case 'module_row_unlock': return `下一次研磨：可用槽从 ${game.unlockedModuleSlots || CONFIG.gameplay.moduleDefaultSlots} 增至 ${relic.targetSlots}，新行带普通钉板；要投珠才改变成品。`;
    case 'pink_peg_up': return '每层增加 3 颗粉钉。每命中 1 颗粉钉，成品基础伤害 +1，每多一层再加 0.5，合计向上取整。';
    case 'grant_runes': return relic.desc;
    case 'flat_damage_up': return `每层基础伤害 +${relic.flatDamageValue || 3}，最终伤害 +10%（最多 ${relic.maxStacks} 层）。`;
    case 'early_temp_shield': return `立刻获得 ${relic.shieldValue || 5} 层防线屏障，每 3 回合自动恢复 1 层。持有 2 件时改为每 2 回合恢复 1 层。`;
    case 'selection_reroll': return '每次商人到访，局内商店首次刷新免费（0 碎片），随后可正常消耗碎片刷新。';
    case 'unlock_marble': {
        const passive = MARBLE_AFFINITY_PASSIVES[relic.id];
        const name = CONFIG.ui.attributeDisplay[relic.marbleType]?.name || relic.marbleType;
        const source = CONFIG.gameplay.bottomRewardOnlyTypes.includes(relic.marbleType)
            ? '研磨台底部奖励区' : '弹珠池';
        return `${passive.shortDesc}立即获得 ${getRelicGiftFragments()} 局内碎片，提高${source}中${name}的出现概率。`;
    }
    case 'unlock_skill': return `加入技能池，需 ${SKILL_DB.find(s => s.id === relic.skillId)?.cost || 0} SP，当前 ${game.skillPoints || 0}；主动施放才生效，不自动造成伤害。`;
    case 'enhance_potion_alchemy': return `初始装药与上限 +${relic.potionBonusCharges || 1}，失败或中断返还 ${Math.round((relic.failRefundRatio || 0.75) * 100)}% 碎片。施放药剂后本回合伤害 +35%，下一发主属性 +2。`;
    case 'unlock_potion_alchemy': return `当前有 ${(game.runeInventory || []).length} 枚符文，至少能组成一种合法药剂法术；在炼金台投入 3 枚，消耗材料后还需选择形态封装。`;
    case 'thunder_coil': return '每层连射转为 1 次保底闪电链、+1 闪电层数与 +25% 闪电链伤害。';
    case 'ember_fuse': return '过热爆炸阈值降低 35°（最低 60°），爆炸伤害 +20%。';
    case 'element_injector': return '每回合首发自动吸收其余每发弹药最高属性的 35% 层数（向上取整，不删除任何子弹）。';
    case 'mirror_magazine': return '每回合战斗开始时，复制最强弹药的幻影弹追加到弹匣末尾（不占 3 槽上限）。继承 65% 伤害，2 层时继承 85% 并额外弹射 1 次。';
    case 'attribute_protocol': return '弹匣含 3 种以上不同属性时（含当前弹，最后一发也算），子弹伤害 ×(1 + 自身属性种类数 × 8%)。';
    case 'echo_reverberation': {
        const preview = echoExample(game, c.ammo);
        const label = preview?.key === 'damage' ? '基础伤害' : CONFIG.ui.attributeDisplay[preview?.key]?.name || '最强属性';
        const { threshold, bonusRatio, minBonus } = RELIC_ECHO_RULE;
        const example = preview ? `当前${label} ${preview.before}→${preview.after}。` : '';
        return `最强单项达到 ${threshold} 层时额外 +${bonusRatio * 100}%（至少 +${minBonus}），拾取时立刻追补当前弹匣。${example}`;
    }
    case 'desperation_damage': return '最近敌人距防线 0 至 4 格时，伤害依次 +65%、+45%、+30%、+18%、+10%。';
    case 'rune_siphon': return '命中额外充能 +4%，击杀时改为 +10%，最大 SP 上限 +1。';
    case 'rune_resonance_core': return '击杀额外充能 +15%，施放主动技能后本回合所有子弹伤害 +20%。';
    case 'chaos_pact': return '立刻拿 3 枚稀有符文、伤害 ×2；本局放弃研磨与借磨，买包改为直接编译。';
    case 'greedy_wheel': return '每层连射折算为 50% 基础伤害，续射概率按 70%→55%→40%→25% 递减（单发最多 4 次）。';
    case 'doomsday_timer': return '每回合开始随机打击一名敌人，真实伤害取回合数 ×12 与最大血量 20%（Boss 8%）的较高值，击杀可连环触发。';
    case 'relic_reroll': return '从下一次遗物选择起，每次可重掷一回；不会追加一份遗物或补偿。';
    default: return '领取后本局有效；未说明的弹数、货币与材料不会额外增加。';
    }
}

// Only amend the already-safe checkpoint for this exact unclaimed reward.
// Never serialize moving enemies/projectiles or bypass the run save blockers.
export function persistRelicOffer(game, session, store = globalThis.localStorage) {
    if (!session.rewardId || !game._runId || !store) return false;
    try {
        const saved = JSON.parse(store.getItem(RUN_KEY) || 'null');
        if (saved?.runId !== game._runId || !saved.pendingRoundStartRewards?.some(r => r.id === session.rewardId)) return false;
        saved.relicOverlayReturnState = { ...game.relicOverlayReturnState };
        saved.relicRerollUsed = !!game.relicRerollUsed;
        saved.relicSelectionCount = game.relicSelectionCount || 0;
        store.setItem(RUN_KEY, JSON.stringify(saved));
        return true;
    } catch { return false; }
}
