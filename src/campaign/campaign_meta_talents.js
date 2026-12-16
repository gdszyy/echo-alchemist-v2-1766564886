import { isCampaign100fMode } from './campaign_meta_economy.js';
import { computeAlphaNetworkSnapshot } from '../world_sim/campaign/alpha_network_telemetry.js';

/** Campaign-only imprint definitions. Values are modifiers, not CONFIG paths. */
const A1_STEPS = [15, 35, 65];
const A2_STEPS = [12, 24, 45, 75];
const B_STEPS = [10, 20, 36, 58, 88];
const B_TWO_STEPS = [15, 35];

export const CAMPAIGN_TALENTS = Object.freeze([
    { id: 'relic_choice', name: '晶冕纪遗物编目', category: 'A1', maxLevel: 2, costs: A1_STEPS, perLevel: 1 },
    { id: 'init_wind_peg', name: '风道导流钉工艺图', category: 'A1', maxLevel: 1, costs: [25], perLevel: 1 },
    { id: 'init_sword_peg', name: '飞剑谐振钉工艺图', category: 'A1', maxLevel: 1, costs: [25], perLevel: 1 },
    { id: 'plinko_slot_widen', name: '熔炉导流槽校准图谱', category: 'A1', maxLevel: 3, costs: A1_STEPS, perLevel: 1 },
    { id: 'plinko_slag_salvage', name: '冷渣二次分选工艺', category: 'A1', maxLevel: 3, costs: A1_STEPS, perLevel: 1 },
    { id: 'defense_line', name: '前哨声子预警直觉', category: 'A2', maxLevel: 2, costs: A2_STEPS, perLevel: -0.12 },
    { id: 'init_weight_bounce', name: '敲音辨胚直觉·高弹', category: 'A2', maxLevel: 4, costs: A2_STEPS, perLevel: 12 },
    { id: 'init_weight_pierce', name: '晶轴切削直觉·穿透', category: 'A2', maxLevel: 4, costs: A2_STEPS, perLevel: 10 },
    { id: 'combo_mastery', name: '节拍共振手感记忆', category: 'A2', maxLevel: 3, costs: A2_STEPS, perLevel: -1, integer: true },
    { id: 'base_damage_up', name: '声子基频耦合', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 0.8 },
    { id: 'sp_capacity', name: '声子驻波电容', category: 'B', maxLevel: 4, costs: B_STEPS, perLevel: 1, integer: true },
    { id: 'assimilation_boost', name: '同化共鸣', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 0.02 },
    { id: 'pyro_efficiency', name: '热声子激发效率', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 0.2 },
    { id: 'cryo_efficiency', name: '吸热相变耦合', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 0.2 },
    { id: 'sp_regen', name: '首击压电回充', category: 'B', maxLevel: 3, costs: B_STEPS, perLevel: 0.03 },
    { id: 'laser_focus', name: '相干光腔准直谐振', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 50 },
    { id: 'plinko_magnet_bias', name: '晶格偏折线圈', category: 'B', maxLevel: 2, costs: B_TWO_STEPS, perLevel: 0.04 },
    { id: 'plinko_essence_clone', name: '主频声子倍频谐振', category: 'B', maxLevel: 2, costs: B_TWO_STEPS, perLevel: 0.25 },
    { id: 'plinko_crit_overload', name: '高倍腔过载浪涌', category: 'B', maxLevel: 2, costs: B_TWO_STEPS, perLevel: 1 },
    { id: 'prob_scatter', name: '散射场域偏置', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 5 },
    { id: 'prob_cryo', name: '冰霜场域偏置', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 5 },
    { id: 'prob_pyro', name: '火焰场域偏置', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 5 },
    { id: 'prob_lightning', name: '闪电场域偏置', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 5 },
    { id: 'prob_laser', name: '激光场域偏置', category: 'B', maxLevel: 5, costs: B_STEPS, perLevel: 5 },
    // A reserved protocol slot replaces the debug-only shop item, not a purchasable upgrade.
    { id: 'core_protocol_anchor_slot', name: '核心协议锚槽', category: 'core', maxLevel: 1, costs: [], perLevel: 0 },
]);

const TALENT_BY_ID = new Map(CAMPAIGN_TALENTS.map(definition => [definition.id, definition]));

function normalizeTalentLevel(definition, value) {
    const level = Number(value);
    return Number.isFinite(level) ? Math.max(0, Math.min(definition.maxLevel, Math.floor(level))) : 0;
}

function readAlphaSignal(alphaSnapshot) {
    const ratioValue = Number(alphaSnapshot.alphaRatio);
    const ratio = Number.isFinite(ratioValue) ? Math.max(0, ratioValue) : 0;
    const factorValue = Number(alphaSnapshot.alphaNetworkFactor ?? ratio);
    const factor = Number.isFinite(factorValue) ? Math.max(0, Math.min(1.45, factorValue)) : 0;
    return { ratio, factor };
}

function readCurrentAlphaSnapshot(game) {
    const session = game.campaignMarchEngine?.session ?? game.campaignWorldSession;
    return session?.alphaNetworkTelemetry
        ?? (session?.engine ? computeAlphaNetworkSnapshot(session) : game.campaignTalentModifiers)
        ?? { alphaNetworkFactor: game.alphaNetworkFactor };
}

function scaleTalent(definition, rawLevel, multiplier) {
    const level = normalizeTalentLevel(definition, rawLevel);
    const baseValue = Number((level * definition.perLevel).toFixed(6));
    const scaled = baseValue * multiplier;
    const effectiveValue = definition.integer ? Math.trunc(scaled) : Number(scaled.toFixed(6));
    const result = { level, category: definition.category, baseValue, effectiveValue };
    if (definition.id === 'plinko_crit_overload') result.skillCharge = level >= 2 ? multiplier : 0;
    return result;
}

export function evaluateCampaignTalentEffects(ownedLevels = {}, alphaSnapshot = {}) {
    const { ratio, factor } = readAlphaSignal(alphaSnapshot);
    const multipliers = { A1: 1, A2: ratio >= 0.2 ? 1 : ratio > 0 ? 0.5 : 0, B: factor, core: 1 };
    const talents = {};
    for (const definition of CAMPAIGN_TALENTS) {
        talents[definition.id] = scaleTalent(definition, ownedLevels?.[definition.id], multipliers[definition.category]);
    }
    const salvageLevel = talents.plinko_slag_salvage.level;
    talents.plinko_slag_salvage.rescueEvery = salvageLevel ? [0, 5, 4, 3][salvageLevel] : null;
    talents.plinko_slag_salvage.fragmentRefund = 0;
    return { alphaRatio: ratio, alphaNetworkFactor: factor, multipliers, talents };
}

export function getCampaignAlphaNetworkFactor(game) {
    return isCampaign100fMode(game) ? readAlphaSignal(readCurrentAlphaSnapshot(game)).factor : 0;
}

/** Pure furnace simulation input. The caller provides an already-clamped signal, not a Game snapshot. */
export function evaluateCampaignSignalTalent(talentId, level, factor) {
    const definition = TALENT_BY_ID.get(talentId);
    return definition?.category === 'B' ? scaleTalent(definition, level, factor) : undefined;
}

/** Resolve one B talent at the event without rebuilding the whole talent registry. */
export function getLiveCampaignSignalTalent(game, talentId) {
    if (!isCampaign100fMode(game)) return undefined;
    const levels = game.campaignMeta?.ownedLevels;
    const level = levels ? levels[talentId] : game.campaignTalentModifiers?.talents?.[talentId]?.level;
    return evaluateCampaignSignalTalent(talentId, level, getCampaignAlphaNetworkFactor(game));
}

/** Read the current campaign bonus without changing the shared game configuration. */
export function getCampaignModifier(game, talentId, fallback = 0) {
    if (!isCampaign100fMode(game)) return fallback;

    const { ratio, factor } = readAlphaSignal(readCurrentAlphaSnapshot(game));
    const levels = game.campaignMeta?.ownedLevels ?? Object.fromEntries(
        Object.entries(game.campaignTalentModifiers?.talents ?? {}).map(([id, talent]) => [id, talent?.level])
    );
    const current = game.campaignTalentModifiers;
    const levelsChanged = CAMPAIGN_TALENTS.some(definition =>
        current?.talents?.[definition.id]?.level !== normalizeTalentLevel(definition, levels[definition.id]));

    if (!current || current.alphaRatio !== ratio || current.alphaNetworkFactor !== factor || levelsChanged) {
        game.campaignTalentModifiers = evaluateCampaignTalentEffects(levels, { alphaRatio: ratio, alphaNetworkFactor: factor });
    }
    return game.campaignTalentModifiers.talents[talentId]?.effectiveValue ?? fallback;
}
