import { CELL_TYPE } from '../cell.js';
import { WORLD_SIZE } from './constants.js';
import { recordCausalEvent } from './causal_chronicle.js';

export const KNOWLEDGE_DOMAINS = Object.freeze([
    'alpha_hazard_lore',
    'beta_refining_craft',
    'golem_shielding_lore',
    'climate_pass_lore',
    'crown_era_relic_lore',
]);

export const KNOWLEDGE_DOMAIN_LABELS = Object.freeze({
    alpha_hazard_lore: 'Alpha 晶潮避险常识',
    beta_refining_craft: 'Beta 矿脉精炼工艺',
    golem_shielding_lore: '魔石人声子抗劫持',
    climate_pass_lore: '地形山口迁徙认知',
    crown_era_relic_lore: '晶冕纪遗迹考证',
});

const FOLKLORE_PROVERBS = Object.freeze({
    alpha_hazard_lore: '勿在背风晶壁凿孔',
    beta_refining_craft: '贴近紫晶的蓝脉不可深凿',
    golem_shielding_lore: '红雾压城须碎古钟',
    climate_pass_lore: '寒脊起风时沿西南裂谷南行',
    crown_era_relic_lore: '六角残垣下多藏旧纪火炉',
});

const REVEAL_RANK = Object.freeze({
    unknown_fog: 0,
    rumored: 1,
    identified: 2,
});

const clampScore = (v) => Math.max(0, Math.min(100, Math.round(v)));

export function classifyKnowledgeState(score) {
    if (score < 12) return 'unknown';
    if (score < 38) return 'folklore';
    if (score < 72) return 'empirical';
    return 'codified';
}

function makeDomainRecord(score, proverb = null) {
    const clamped = clampScore(score);
    const state = classifyKnowledgeState(clamped);
    return {
        score: clamped,
        state,
        proverb: state === 'folklore' ? proverb : null,
    };
}

/**
 * 为聚落初始化 5 大知识域认知（严格遵守：未实战拆改前 golem_shielding_lore 恒为 0 / unknown）。
 */
export function initSettlementKnowledge(ringId, tier, civ = 0.34) {
    const isBeta = ringId === 'ring_beta';
    const tierBonus = tier === 'citadel' ? 12 : tier === 'town' ? 6 : 0;
    return {
        alpha_hazard_lore: makeDomainRecord(
            (isBeta ? 42 : 28) + tierBonus,
            FOLKLORE_PROVERBS.alpha_hazard_lore
        ),
        beta_refining_craft: makeDomainRecord(
            isBeta ? Math.max(42, Math.round(civ * 110)) : 16 + tierBonus,
            FOLKLORE_PROVERBS.beta_refining_craft
        ),
        golem_shielding_lore: makeDomainRecord(0, null),
        climate_pass_lore: makeDomainRecord(
            (isBeta ? 22 : 35) + tierBonus,
            FOLKLORE_PROVERBS.climate_pass_lore
        ),
        crown_era_relic_lore: makeDomainRecord(
            (isBeta ? 32 : 14) + tierBonus,
            FOLKLORE_PROVERBS.crown_era_relic_lore
        ),
    };
}

export function applyKnowledgeGain(settlement, domain, delta, worldState = null, reason = 'experience') {
    if (!settlement || !KNOWLEDGE_DOMAINS.includes(domain)) return null;
    if (!settlement.knowledge) {
        settlement.knowledge = initSettlementKnowledge(settlement.ringId, settlement.tier, 0.34);
    }
    const prevRec = settlement.knowledge[domain] || makeDomainRecord(0);
    const nextScore = clampScore(prevRec.score + delta);
    const nextState = classifyKnowledgeState(nextScore);
    const proverb = nextState === 'folklore' ? (prevRec.proverb || FOLKLORE_PROVERBS[domain]) : null;
    settlement.knowledge[domain] = {
        score: nextScore,
        state: nextState,
        proverb,
    };

    if (worldState && prevRec.state !== nextState && (nextState === 'empirical' || nextState === 'codified')) {
        recordCausalEvent(worldState, {
            category: 'knowledge_inheritance',
            actors: [settlement.settlementId],
            coord: settlement.coord,
            dominantCause: reason,
            evidence: {
                domain,
                prevScore: prevRec.score,
                nextScore,
                prevState: prevRec.state,
                nextState,
            },
            title: `${settlement.name}「${KNOWLEDGE_DOMAIN_LABELS[domain]}」进阶为 ${nextState}`,
            story: `${settlement.name} 经由 ${reason} 积累认知，「${KNOWLEDGE_DOMAIN_LABELS[domain]}」由 ${prevRec.state}(${prevRec.score}) 跃升至 ${nextState}(${nextScore})。`,
        });
    }
    return settlement.knowledge[domain];
}

/**
 * 游商小队安全抵城后，在同圈层聚落间传递实用常识（alpha_hazard / beta_refining / climate_pass）。
 */
export function transferTraderKnowledge(originCity, destCity) {
    if (!originCity?.knowledge || !destCity?.knowledge) return;
    for (const domain of ['alpha_hazard_lore', 'beta_refining_craft', 'climate_pass_lore']) {
        const src = originCity.knowledge[domain]?.score ?? 0;
        const dst = destCity.knowledge[domain]?.score ?? 0;
        if (src > dst + 4) {
            const gain = Math.min(6, Math.max(1, Math.round((src - dst) * 0.12)));
            applyKnowledgeGain(destCity, domain, gain, null, 'trader_exchange');
        }
    }
}

/**
 * 百年跨世常识与认知传承求解器：
 * - 口述村落衰减快（受迁徙减员叠损），大城邦档案留存高；
 * - 朝代更替带来技术断代损耗；
 * - 失传的实证工艺沉淀为民俗禁忌谚语（folklore crystallization）；
 * - 经历迁徙/高压气候的聚落反向积累山口迁徙认知（climate_pass_lore）。
 */
export function stepCenturyKnowledgeInheritance(
    worldState,
    settlements,
    years,
    { migrationMap = new Map(), dynastyTurnedIds = new Set(), climateEvtId = null } = {}
) {
    const folkloreEvents = [];
    let avgRetentionPct = 0;
    let counted = 0;

    for (const st of settlements) {
        if (!st.isActive) continue;
        if (!st.knowledge) {
            st.knowledge = initSettlementKnowledge(st.ringId, st.tier, 0.34);
        }

        const mig = migrationMap.get(st.settlementId) || null;
        const baseRet = st.tier === 'citadel'
            ? 0.88 * Math.exp(-(years - 70) / 560)
            : st.tier === 'town'
                ? 0.74 * Math.exp(-(years - 70) / 420)
                : 0.56 * Math.exp(-(years - 70) / 300);
        const migPenalty = mig ? (1 - (mig.attritionPct / 100) * 0.45) : 1;
        const retention = Math.max(0.22, Math.min(0.95, baseRet * migPenalty));
        avgRetentionPct += retention;
        counted++;

        const dynastyLoss = dynastyTurnedIds.has(st.settlementId) ? 12 : 0;

        // 基于真实网格与遗迹的百年自然实践增量（非随机假造）
        const grid = worldState.engine?.grid;
        let nearAlpha = false;
        let nearBeta = false;
        if (grid) {
            for (let dy = -4; dy <= 4 && (!nearAlpha || !nearBeta); dy++) {
                for (let dx = -4; dx <= 4; dx++) {
                    const nc = grid[st.coord.gy + dy]?.[st.coord.gx + dx];
                    if (!nc?.exists) continue;
                    if (nc.crystalState === CELL_TYPE.ALPHA) nearAlpha = true;
                    if (nc.crystalState === CELL_TYPE.BETA) nearBeta = true;
                }
            }
        }
        const nearRuin = (worldState.facilities || []).some(
            (f) => !f.isSuperseded
                && Math.max(Math.abs(f.coord.gx - st.coord.gx), Math.abs(f.coord.gy - st.coord.gy)) <= 6
        );
        const localTemp = grid?.[st.coord.gy]?.[st.coord.gx]?.temperature ?? 16;

        for (const domain of KNOWLEDGE_DOMAINS) {
            const prev = st.knowledge[domain] || makeDomainRecord(0);
            if (prev.score === 0 && domain === 'golem_shielding_lore') {
                st.knowledge[domain] = makeDomainRecord(0, null);
                continue;
            }
            const techPenalty = (domain === 'beta_refining_craft' || domain === 'crown_era_relic_lore' || domain === 'golem_shielding_lore')
                ? dynastyLoss
                : Math.round(dynastyLoss * 0.4);

            let nextScore = clampScore(prev.score * retention - techPenalty);
            if (domain === 'climate_pass_lore') {
                if (mig) nextScore = clampScore(nextScore + 14);
                else if (localTemp < 4 || localTemp > 26) nextScore = clampScore(nextScore + 6);
            } else if (domain === 'alpha_hazard_lore') {
                if (st.isUnderSiege) nextScore = clampScore(nextScore + 8);
                else if (nearAlpha) nextScore = clampScore(nextScore + 6);
            } else if (domain === 'beta_refining_craft') {
                if (st.ringId === 'ring_beta' && st.cellCount >= 3) nextScore = clampScore(nextScore + 8);
                else if (nearBeta && st.cellCount >= 3) nextScore = clampScore(nextScore + 5);
            } else if (domain === 'crown_era_relic_lore') {
                if (nearRuin) nextScore = clampScore(nextScore + (st.tier !== 'village' ? 6 : 3));
            }

            const nextState = classifyKnowledgeState(nextScore);
            let proverb = nextState === 'folklore' ? (prev.proverb || FOLKLORE_PROVERBS[domain]) : null;
            const fellToFolklore = (prev.state === 'empirical' || prev.state === 'codified') && nextState === 'folklore';

            st.knowledge[domain] = {
                score: nextScore,
                state: nextState,
                proverb,
            };

            if (fellToFolklore) {
                proverb = FOLKLORE_PROVERBS[domain];
                st.knowledge[domain].proverb = proverb;
                const evt = recordCausalEvent(worldState, {
                    category: 'knowledge_folklore_shift',
                    causedBy: [climateEvtId].filter(Boolean),
                    actors: [st.settlementId],
                    coord: st.coord,
                    dominantCause: dynastyLoss > 0 ? 'dynasty_knowledge_loss' : 'oral_attrition',
                    evidence: { domain, prevScore: prev.score, nextScore, proverb },
                    title: `${st.name}「${KNOWLEDGE_DOMAIN_LABELS[domain]}」沉淀为民俗谚语`,
                    story: `历经 ${years} 年传承断层后，${st.name} 的「${KNOWLEDGE_DOMAIN_LABELS[domain]}」退化为民俗禁忌：「${proverb}」。`,
                });
                folkloreEvents.push(evt.eventId);
            }
        }
    }

    if (counted > 0) {
        const meanRet = Math.round((avgRetentionPct / counted) * 100);
        recordCausalEvent(worldState, {
            category: 'knowledge_inheritance',
            causedBy: [climateEvtId].filter(Boolean),
            dominantCause: 'century_transmission',
            evidence: {
                years,
                settlementCount: counted,
                meanRetentionPct: meanRet,
                folkloreShifts: folkloreEvents.length,
            },
            title: `百年常识传承（平均留存率 ${meanRet}% · ${folkloreEvents.length} 项化为民俗）`,
            story: `${years} 年代际交替中，各聚落按载体留存认知（平均留存率 ${meanRet}%），共有 ${folkloreEvents.length} 项工艺失传沉淀为民俗禁忌。`,
        });
    }
}

/**
 * 确定性传奇因果效价判定（对齐 05_* §4.1）：
 * 善意救援 / 无声先祖工匠（benevolent_aid）跨世绝不会反转为末日使者。
 */
export function assignLegendCausalValence({
    breachedByPlayer = true,
    breachSealed = false,
    trailingAlphaAtSeal = 0,
    playerWitnessedWithKey = false,
    isBenevolentAid = false,
}) {
    if (isBenevolentAid || (breachSealed && trailingAlphaAtSeal === 0)) {
        return 'benevolent_aid';
    }
    if (breachedByPlayer && playerWitnessedWithKey && (!breachSealed || trailingAlphaAtSeal > 0)) {
        return 'hostile_breach';
    }
    return 'neutral_catastrophe';
}

/**
 * 依据各聚落真实持有的 living_oral 传说，实时重算对共鸣音叉持有人的敌意值 [0..100]。
 */
export function calculateSettlementHostility(worldState, settlement) {
    if (!settlement?.isActive) return 0;
    const legends = worldState.legends || [];
    let hostility = 0;
    for (const lid of settlement.knownLegendIds || []) {
        const leg = legends.find((l) => l.id === lid);
        if (!leg || leg.state !== 'living_oral') continue;
        if (leg.causalValence === 'hostile_breach' && leg.associatedWithTuningKey) {
            hostility += leg.distortedToMyth ? 80 : 45;
        } else if (leg.causalValence === 'benevolent_aid' && leg.associatedWithTuningKey) {
            hostility -= 25;
        }
    }
    return clampScore(hostility);
}

export function recomputeSettlementHostility(worldState) {
    for (const settlement of worldState.settlements || []) {
        settlement.hostilityToTuningKey = calculateSettlementHostility(worldState, settlement);
    }
}

/**
 * 记录善意守城/改造魔石人传奇（路线①正常解围或正面助城，绝不跨世反转为敌意）。
 */
export function recordBenevolentLegend(
    worldState,
    { settlementId, motif = 'CITY_SAVIOR', unlocksGolemShielding = false }
) {
    const targetCity = (worldState.settlements || []).find((s) => s.settlementId === settlementId);
    const id = `legend_${worldState.eraIndex || 1}_${(worldState.legends?.length || 0) + 1}`;
    const legend = {
        id,
        type: motif,
        causalValence: 'benevolent_aid',
        state: 'living_oral',
        associatedWithTuningKey: true,
        sourceSettlementId: settlementId,
        knownBySettlementIds: targetCity && targetCity.isActive ? [settlementId] : [],
        fidelity: 0.92,
        mythSalience: 0.65,
        distortedToMyth: false,
        buriedCoord: null,
    };
    worldState.legends.push(legend);
    if (targetCity && !targetCity.knownLegendIds.includes(id)) {
        targetCity.knownLegendIds.push(id);
    }
    if (unlocksGolemShielding) {
        worldState.unlockedBetaGolemSummon = true;
        if (targetCity) {
            applyKnowledgeGain(targetCity, 'golem_shielding_lore', 45, worldState, 'golem_retrofit_defense');
        }
    }
    recomputeSettlementHostility(worldState);
    recordCausalEvent(worldState, {
        category: 'legend_emergence',
        actors: [settlementId],
        coord: targetCity?.coord || null,
        dominantCause: 'benevolent_joint_defense',
        evidence: { legendId: id, type: motif, causalValence: 'benevolent_aid', unlocksGolemShielding },
        title: `善意传奇涌现 (${motif})`,
        story: `${targetCity?.name || settlementId} 铭记无声持叉者的协防义举，传唱正面口述传奇 ${motif}。`,
    });
    return legend;
}

/**
 * 单调推进遗迹认知态：unknown_fog -> rumored -> identified（永不倒退）。
 */
export function advanceSiteRevealState(worldState, coord, targetState, source = 'exploration') {
    if (!coord || !(targetState in REVEAL_RANK)) return 0;
    let updated = 0;
    for (const fac of worldState.facilities || []) {
        if (fac.isSuperseded) continue;
        if (Math.hypot(fac.coord.gx - coord.gx, fac.coord.gy - coord.gy) > 1.5) continue;
        const curRank = REVEAL_RANK[fac.ruinRevealState || 'unknown_fog'] ?? 0;
        if (REVEAL_RANK[targetState] > curRank) {
            fac.ruinRevealState = targetState;
            updated++;
        }
    }
    return updated;
}

/**
 * 聚落/遗文院考古挖掘队演化：
 * - 发掘同圈层 buried 设施（严格守恒三维正交状态）或封存 dead_text 碑文；
 * - 掘出 dead_text 后立即重连激活为 living_oral 并重算城邦敌意（路线③考古复燃闭环）。
 */
export function stepExcavationTeams(worldState) {
    if (!worldState.excavationTeams) worldState.excavationTeams = [];
    const activeCities = (worldState.settlements || []).filter((s) => s.isActive && s.livingWitnessCount > 0);
    const engine = worldState.engine;

    // 1. 派遣新挖掘队（上限 2 支）
    if (worldState.excavationTeams.length < 2) {
        for (const city of activeCities) {
            if (worldState.excavationTeams.length >= 2) break;
            if (city.cellCount < 4) continue;
            const relicLore = city.knowledge?.crown_era_relic_lore?.score ?? 0;
            if (relicLore < 16) continue;

            // 优先查找同圈层 dead_text 遗址或 buried 设施
            const deadLegend = (worldState.legends || []).find(
                (l) => l.state === 'dead_text' && l.buriedCoord &&
                    !worldState.excavationTeams.some((t) => t.targetLegendId === l.id)
            );
            const buriedFac = (worldState.facilities || []).find(
                (f) => f.status === 'buried' && !f.isSuperseded && f.ringId === city.ringId &&
                    Math.hypot(f.coord.gx - city.coord.gx, f.coord.gy - city.coord.gy) <= 18 &&
                    !worldState.excavationTeams.some((t) => t.targetFacilityUid === f.uid)
            );

            if (deadLegend && deadLegend.buriedCoord) {
                worldState.excavationTeams.push({
                    teamId: `excav_${worldState.microTick || 0}_${worldState.excavationTeams.length + 1}`,
                    sponsorSettlementId: city.settlementId,
                    targetCoord: { ...deadLegend.buriedCoord },
                    targetLegendId: deadLegend.id,
                    targetFacilityUid: null,
                    excavationProgress: 0.25,
                });
            } else if (buriedFac) {
                worldState.excavationTeams.push({
                    teamId: `excav_${worldState.microTick || 0}_${worldState.excavationTeams.length + 1}`,
                    sponsorSettlementId: city.settlementId,
                    targetCoord: { ...buriedFac.coord },
                    targetLegendId: null,
                    targetFacilityUid: buriedFac.uid,
                    excavationProgress: 0.25,
                });
            }
        }
    }

    // 2. 推进挖掘进度并在完成时结算考古出土/传说复燃
    const remainingTeams = [];
    for (const team of worldState.excavationTeams) {
        const sponsor = activeCities.find((s) => s.settlementId === team.sponsorSettlementId);
        if (!sponsor) continue;

        const targetCell = engine.grid[team.targetCoord.gy]?.[team.targetCoord.gx];
        if (targetCell && targetCell.crystalState === CELL_TYPE.ALPHA) {
            continue;
        }

        const relicLore = sponsor.knowledge?.crown_era_relic_lore?.score ?? 15;
        team.excavationProgress = Math.min(1, Number((team.excavationProgress + 0.20 + relicLore * 0.003).toFixed(2)));

        if (team.excavationProgress >= 1) {
            if (team.targetLegendId) {
                const leg = (worldState.legends || []).find((l) => l.id === team.targetLegendId);
                if (leg && leg.state === 'dead_text') {
                    leg.state = 'living_oral';
                    if (!leg.knownBySettlementIds.includes(sponsor.settlementId)) {
                        leg.knownBySettlementIds.push(sponsor.settlementId);
                    }
                    if (!sponsor.knownLegendIds.includes(leg.id)) {
                        sponsor.knownLegendIds.push(leg.id);
                    }
                    applyKnowledgeGain(sponsor, 'crown_era_relic_lore', 8, worldState, 'dead_text_excavation');
                    recomputeSettlementHostility(worldState);
                    recordCausalEvent(worldState, {
                        category: 'legend_archaeology_revival',
                        actors: [sponsor.settlementId, leg.id],
                        coord: team.targetCoord,
                        dominantCause: 'archaeological_reconnection',
                        evidence: { legendId: leg.id, type: leg.type, sponsor: sponsor.name },
                        title: `考古掘出死文本，${leg.type} 重燃为活口传说`,
                        story: `${sponsor.name} 挖掘队于 (${team.targetCoord.gx},${team.targetCoord.gy}) 掘出前世碑文，将死文本 ${leg.type} 重新激活为活体口述传说！`,
                    });
                }
            } else if (team.targetFacilityUid) {
                const fac = (worldState.facilities || []).find((f) => f.uid === team.targetFacilityUid);
                if (fac && fac.status === 'buried') {
                    fac.status = fac.hasPlayerUpgradeHistory
                        ? 'player_upgraded'
                        : fac.origin === 'player_legacy'
                            ? 'player_built'
                            : 'damaged';
                    fac.needsStructuralRepair = true;
                    fac.ruinRevealState = 'identified';
                    applyKnowledgeGain(sponsor, 'crown_era_relic_lore', 10, worldState, 'facility_excavation');
                    recordCausalEvent(worldState, {
                        category: 'excavation_discovery',
                        actors: [sponsor.settlementId, fac.uid],
                        coord: fac.coord,
                        dominantCause: 'buried_facility_exhumation',
                        evidence: { uid: fac.uid, facilityId: fac.facilityId, status: fac.status },
                        title: `考古出土 ${fac.uid} (${fac.facilityId})`,
                        story: `${sponsor.name} 挖掘队于 (${fac.coord.gx},${fac.coord.gy}) 掘出地下封存设施 ${fac.uid}（正交状态=${fac.status}，待修=true）。`,
                    });
                }
            }
            continue;
        }
        remainingTeams.push(team);
    }

    worldState.excavationTeams = remainingTeams;
    return remainingTeams.length;
}
