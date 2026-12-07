import { CONFIG, RELIC_DB, SKILL_DB, getRelicGiftFragments } from './config.js';
import { RUNEWORD_DB } from './rune_config.js';
import { resolvePotionSpellContent } from './potion_spell_content.js';
import { applyFiringModifiers } from './combat/emplacement_recipe.js';
import { RELIC_ECHO_RULE, relicEchoPreview } from './relic_echo.js';

const ATTRIBUTES = ['cryo', 'pyro', 'lightning', 'laser', 'overcharge', 'wind', 'bounce', 'pierce', 'scatter', 'flying_sword'];
const STARTER_ROUTES = [
    ['opening_salvo', 'hunter_instinct', 'alchemist_powder_tube', 'mortal_burst'],
    ['energy_shield', 'corridor_arc', 'gigantism_relic', 'pinboard_second_row', 'pink_slime'],
    ['smuggler_pouch_common', 'smuggler_chest_rare'],
];
const ROUTES = new Map(STARTER_ROUTES.flatMap((ids, i) => ids.map(id => [id, i])));
const RUN_KEY = 'echo_alchemist_run_state';

export function relicMagazine(game) {
    return game.ammoQueue?.length ? game.ammoQueue
        : game.workshopRun?.baseMagazine?.length ? game.workshopRun.baseMagazine
            : game._lastFiredAmmoSnapshot || [];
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

export function relicProtocolCanTrigger(game, ammo) {
    const preview = Object.create(game);
    preview.ownedRelics = [...(game.ownedRelics || []), 'attribute_protocol'];
    return ammo.some((_, first) => {
        const remaining = [...ammo.slice(first), ...ammo.slice(0, first)];
        const recipe = { ...remaining.shift() };
        let carrier = recipe;
        while (carrier?.isMatryoshka && remaining.length) carrier = remaining.shift();
        applyFiringModifiers(preview, recipe, remaining, true);
        return (recipe._attributeProtocolBonus || 0) > 0;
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
    if ((game.ownedRelics || []).filter(id => id === relic.id).length >= (relic.maxStacks || 1)) return 'max_stacks';
    if (c.owned.has('chaos_pact') && ['pink_peg_up', 'permanent_size_up', 'module_row_unlock', 'echo_reverberation'].includes(relic.effect)) return 'no_grinding';
    if (relic.effect === 'selection_reroll' && game.phase !== 'selection') return 'no_selection';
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
    if (['mirror_magazine', 'element_injector'].includes(relic.effect)) {
        if (!c.live.length || c.start) return 'no_live_ammo';
        if (relic.effect === 'mirror_magazine' && c.live.length >= (CONFIG.gameplay.selectionReq || 3)) return 'magazine_full';
        if (relic.effect === 'element_injector') {
            if (!relicInjectorTargets(c.live).some(i => kinds(c.live[i]).length)) return 'no_layers_to_double';
        }
    }
    if (relic.effect === 'thunder_coil' && !c.ammo.some(r => r.multicast > 0
        || (c.owned.has('opening_salvo') && r.type !== 'flying_sword' && !r.wind))) return 'no_chain_conversion';
    if (relic.effect === 'thunder_coil' && (c.owned.has('greedy_wheel') || game.activeRunewordEffects?.multicast_to_scatter
        || game.activeRunewordEffects?.focused_fire)) return 'multicast_conflict';
    if (relic.effect === 'greedy_wheel' && c.owned.has('thunder_coil')) return 'multicast_conflict';
    if (relic.effect === 'ember_fuse' && !c.has('pyro')) return 'no_fire';
    if (relic.effect === 'attribute_protocol' && !relicProtocolCanTrigger(game, c.ammo)) return 'not_four_elements';
    if (relic.effect === 'echo_reverberation' && !c.ammo.some(relicEchoPreview)) return 'below_echo_threshold';
    if (relic.effect === 'desperation_damage' && !c.start && (game._calcDesperationMult?.() || 1) <= 1) return 'no_frontline_pressure';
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

export function relicImpactText(game, relic, options = {}) {
    const c = relicOfferContext(game, options);
    const slots = key => c.ammo.map((r, i) => (r[key] || 0) > 0 ? i + 1 : null).filter(Boolean).join('、');
    const first = c.start ? '首轮三发装填后' : '每轮首发前可先换弹';
    switch (relic.effect) {
    case 'opening_salvo': return `${first}：把强弹排第一，首发伤害 +25%，普通弹另加 2 连射；风/飞剑不加连射。`;
    case 'hunter_instinct': return '本轮起，瞄准场上最低血量的活敌多打 25% 伤害；打其他目标无加成。';
    case 'mortal_burst': return '本轮起，先击杀密集敌群中的低血量敌人，让死亡爆炸打邻敌；孤立目标不波及。';
    case 'combat_wall': return '本轮起，向上开火后弹丸回落到底墙还能反弹；不增加防线屏障，仍要防敌人越线。';
    case 'corridor_arc': return '本轮起，射向左右墙每次积 1 层闪电；直打中路不吃撞墙收益。';
    case 'permanent_size_up': return '下一次投珠就变大，更容易碰钉；可能改走另一条路线，不直接增加战斗弹数。';
    case 'module_row_unlock': return `下一次研磨：可用槽从 ${game.unlockedModuleSlots || CONFIG.gameplay.moduleDefaultSlots} 增至 ${relic.targetSlots}，新行带普通钉板；要投珠才改变成品。`;
    case 'pink_peg_up': return '下一次研磨随机染粉 3 次，可能选中同一钉；碰中粉钉改变弹跳，不保证每次成品更强。';
    case 'grant_runes': return `现在入库 ${relic.grantCount || 2} 枚符文，可布阵或在研磨前融合；投入融合/制药会消耗原符文。`;
    case 'flat_damage_up': return `本轮起，每一发基础伤害 +${relic.flatDamageValue || 2}；不增加弹数、穿透或连射。`;
    case 'early_temp_shield': return `立刻 ${game.playerShield || 0} → ${(game.playerShield || 0) + (relic.shieldValue || 5)} 层屏障；只能拖住越线，不提高射击伤害。`;
    case 'unlock_marble': return (CONFIG.gameplay.bottomRewardOnlyTypes || []).includes(relic.marbleType)
        ? '已有底部奖励区可用：提高以后生成此类奖励的权重；不保证这次投珠命中。'
        : `立刻给 ${getRelicGiftFragments()} 局内碎片；提高后续原料概率，不把当前弹匣改成该元素。`;
    case 'unlock_skill': return `加入技能池，需 ${SKILL_DB.find(s => s.id === relic.skillId)?.cost || 0} SP，当前 ${game.skillPoints || 0}；主动施放才生效，不自动造成伤害。`;
    case 'enhance_potion_alchemy': return `炼金台已默认常驻开放；拾取后调制药剂初始装药与上限 +${relic.potionBonusCharges || 1}，炼成失败返还碎片提升至 ${Math.round((relic.failRefundRatio || 0.75) * 100)}%。当前持有 ${(game.runeInventory || []).length} 枚符文。`;
    case 'unlock_potion_alchemy': return `当前有 ${(game.runeInventory || []).length} 枚符文，至少能组成一种合法药剂法术；在炼金台投入 3 枚，消耗材料后还需选择形态封装。`;
    case 'thunder_coil': return `${slots('multicast') ? `第 ${slots('multicast')} 槽已有连射` : '首发会由开幕齐射管获得连射'}：发射时换成保底闪电链；失去原连射，不要求原弹有闪电。`;
    case 'ember_fuse': return `第 ${slots('pyro')} 槽有火焰；先让目标过热，燃烧时才有机会炸邻敌。`;
    case 'element_injector': return `只改本轮剩余 ${c.live.length} 发：保留第 ${relicInjectorTargets(c.live).map(i => i + 1).join('、')} 发，支持的属性翻倍；不翻基础伤害、回响、剧毒或连射，下轮恢复基础匣。`;
    case 'mirror_magazine': return `本轮剩余 ${c.live.length} 发，复制其中综合属性最高的一发到空槽；只在本轮多一发，下轮不加槽。`;
    case 'attribute_protocol': return `当前弹匣有 ${c.kinds.size} 类属性；触发还取决于发射时余下弹的属性，最后一发未必生效。`;
    case 'echo_reverberation': {
        const preview = c.ammo.map(relicEchoPreview).find(Boolean);
        const label = preview?.key === 'damage' ? '基础伤害' : CONFIG.ui.attributeDisplay[preview?.key]?.name || '最强属性';
        return `下一次研磨：单颗最强合格属性达到 ${RELIC_ECHO_RULE.threshold}，只给该项 +${RELIC_ECHO_RULE.bonus}；${preview ? `按当前${label}示例 ${preview.before}→${preview.after}` : '5→5、6→8、10→12'}，并列元素优先，不追补旧弹。`;
    }
    case 'desperation_damage': return `当前近线倍率 ${(game._calcDesperationMult?.() || 1).toFixed(3)}；敌人离开近线区域就失去该部分加伤。`;
    case 'rune_siphon': return '本轮起，命中多攒技能条；直接击杀改为 +4%，打空没有收益。';
    case 'rune_resonance_core': return '本轮起，直接击杀多攒 8% 技能条；只有削血而未击杀不触发。';
    case 'chaos_pact': return '立刻拿 3 枚稀有符文、伤害 ×2；本局放弃研磨与借磨，买包改为直接编译。';
    case 'greedy_wheel': return '连射折成伤害，改靠 75% 概率续射；也可能第一轮判定就停止。';
    case 'doomsday_timer': return `下一轮开始才触发（下轮基数 ${((game.round || 1) + 1) * 5}）；不补打已开始的本轮。`;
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
