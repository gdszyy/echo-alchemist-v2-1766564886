import {
    KNOWLEDGE_DOMAIN_LABELS,
    advanceSiteRevealState,
    applyKnowledgeGain,
    calculateSettlementHostility,
    recordBenevolentLegend,
} from '../world_sim/campaign/knowledge_and_legends.js';
import { getSettlementTradeStatus } from '../world_sim/campaign/fog_clues_legend.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const ATTITUDE_LABELS = Object.freeze({
    welcoming: '热情接待',
    guarded: '戒备盘查',
    hostile_barricade: '拒门敌对',
});

export function classifyHostilityAttitude(hostility = 0) {
    if (hostility >= 60) return 'hostile_barricade';
    if (hostility >= 25) return 'guarded';
    return 'welcoming';
}

export function getSettlementMarketState(session, settlementId) {
    const town = session?.settlements?.find(item => item.settlementId === settlementId && item.isActive);
    if (!town) return null;
    const attitude = classifyHostilityAttitude(calculateSettlementHostility(session, town));
    const betaCraft = town.knowledge?.beta_refining_craft?.score ?? 0;
    const rawPriceMult = 1 - (betaCraft / 100) * 0.22 + (attitude === 'guarded' ? 0.25 : 0);
    const trade = getSettlementTradeStatus(session, settlementId);
    return {
        ...trade,
        canTrade: attitude !== 'hostile_barricade' && !town.isUnderSiege,
        priceMultiplier: Number(clamp(rawPriceMult * (trade?.supplyMultiplier ?? 1), 0.75, 2.25).toFixed(2)),
    };
}

// A purchase journal can be replayed before its world checkpoint is rewritten.
// Reconcile the receipt once against the same settlement ledger after recovery.
export function reconcileSettlementPurchases(session, inventory) {
    const receipt = inventory?.find(item => item?.kind === 'campaign_market_receipt');
    const market = receipt && session?.tradeMarkets?.[receipt.marketId];
    if (!market) return;
    market.purchaseIds ??= [];
    for (const id of receipt.purchaseIds || []) {
        if (market.purchaseIds.includes(id)) continue;
        market.purchaseIds.push(id);
        market.stock = Math.max(0, market.stock - 1);
    }
    market.shopInventory = JSON.parse(JSON.stringify(inventory));
}

function computeBearing(fromCoord, toCoord) {
    const dx = toCoord.gx - fromCoord.gx;
    const dy = toCoord.gy - fromCoord.gy;
    if (dx === 0 && dy === 0) return '同格';
    const dirs = [
        [dx > 0 && Math.abs(dx) >= Math.abs(dy) * 0.4, '东'],
        [dx < 0 && Math.abs(dx) >= Math.abs(dy) * 0.4, '西'],
        [dy < 0 && Math.abs(dy) >= Math.abs(dx) * 0.4, '北'],
        [dy > 0 && Math.abs(dy) >= Math.abs(dx) * 0.4, '南'],
    ];
    // 组合方位（如东北 / 西南）
    const ns = dy < -1 ? '北' : dy > 1 ? '南' : '';
    const ew = dx > 1 ? '东' : dx < -1 ? '西' : '';
    return `${ew}${ns}` || dirs.find(([ok]) => ok)?.[1] || '近邻';
}

export function buildSettlementTownState(session, settlementId) {
    const st = (session?.settlements || []).find((s) => s.settlementId === settlementId && s.isActive);
    if (!st) return null;

    const hostility = calculateSettlementHostility(session, st);
    const attitude = classifyHostilityAttitude(hostility);
    const attitudeLabel = ATTITUDE_LABELS[attitude];

    const golemLore = st.knowledge?.golem_shielding_lore?.score ?? 0;
    const trade = getSettlementMarketState(session, settlementId);

    const services = {
        canRest: attitude !== 'hostile_barricade',
        canRepair: attitude !== 'hostile_barricade',
        canTrade: attitude !== 'hostile_barricade' && !st.isUnderSiege,
        triggersSiegeOrDuel: attitude === 'hostile_barricade',
        canRecruitGolemGuard:
            st.ringId === 'ring_beta'
            && Boolean(session.unlockedBetaGolemSummon)
            && golemLore >= 38
            && attitude !== 'hostile_barricade',
        priceMultiplier: trade?.priceMultiplier ?? 1,
        stock: trade?.stock ?? 0,
        tradeIsolated: trade?.isolated ?? true,
        connectedSettlementIds: trade?.connectedSettlementIds ?? [],
    };

    const tavernProverbs = [];
    for (const [domain, rec] of Object.entries(st.knowledge || {})) {
        const label = KNOWLEDGE_DOMAIN_LABELS[domain] || domain;
        if (rec.state === 'folklore' && rec.proverb) {
            tavernProverbs.push({
                domain,
                label,
                state: rec.state,
                score: rec.score,
                text: `「${rec.proverb}」`,
            });
        } else if (rec.state === 'empirical' || rec.state === 'codified') {
            tavernProverbs.push({
                domain,
                label,
                state: rec.state,
                score: rec.score,
                text: `${label} (${rec.state} · ${rec.score})`,
            });
        }
    }

    const knownLegends = (st.knownLegendIds || [])
        .map((id) => (session.legends || []).find((l) => l.id === id))
        .filter(Boolean)
        .map((l) => ({
            id: l.id,
            type: l.type,
            causalValence: l.causalValence,
            state: l.state,
            distortedToMyth: Boolean(l.distortedToMyth),
        }));

    const ruinLeads = (session.facilities || [])
        .filter((f) => !f.isSuperseded)
        .filter((f) => f.ruinRevealState === 'unknown_fog' || f.ruinRevealState === 'rumored')
        .map((f) => ({
            uid: f.uid,
            facilityId: f.facilityId,
            coord: { ...f.coord },
            ruinRevealState: f.ruinRevealState,
            distanceKm: Number(Math.hypot(f.coord.gx - st.coord.gx, f.coord.gy - st.coord.gy).toFixed(1)),
        }))
        .filter((f) => f.distanceKm <= 12)
        .sort((a, b) => a.distanceKm - b.distanceKm);

    const refCoord = session.playerCoord || st.coord;
    const liraCompassTargets = (session.facilities || [])
        .filter((f) => !f.isSuperseded && (f.status === 'player_upgraded' || f.origin === 'player_legacy' || f.hasPlayerUpgradeHistory))
        .map((f) => ({
            uid: f.uid,
            facilityId: f.facilityId,
            coord: { ...f.coord },
            status: f.status,
            activeTier: f.activeTier ?? 1,
            distanceKm: Number(Math.hypot(f.coord.gx - refCoord.gx, f.coord.gy - refCoord.gy).toFixed(1)),
            bearing: computeBearing(refCoord, f.coord),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);

    return {
        settlementId: st.settlementId,
        name: st.name,
        ringId: st.ringId,
        tier: st.tier,
        coord: { ...st.coord },
        hostility,
        attitude,
        attitudeLabel,
        isUnderSiege: Boolean(st.isUnderSiege),
        services,
        tavernProverbs,
        knownLegends,
        ruinLeads,
        liraCompassTargets,
    };
}

export function executeTownAction(session, settlementId, action, payload = {}) {
    const st = (session?.settlements || []).find((s) => s.settlementId === settlementId && s.isActive);
    if (!st) {
        return { ok: false, reason: 'settlement_not_found' };
    }

    if (action === 'inquire_ruin') {
        const candidates = (session.facilities || [])
            .filter((f) => !f.isSuperseded)
            .filter((f) => f.ruinRevealState === 'unknown_fog' || f.ruinRevealState === 'rumored')
            .map((f) => ({
                fac: f,
                dist: Math.hypot(f.coord.gx - st.coord.gx, f.coord.gy - st.coord.gy),
            }))
            .filter((item) => item.dist <= 12)
            .sort((a, b) => a.dist - b.dist);

        const targetCoord = payload.coord
            ? { ...payload.coord }
            : candidates[0]?.fac.coord || null;
        if (!targetCoord) {
            return { ok: false, reason: 'no_unrevealed_ruins_nearby' };
        }
        const targetFac = candidates.find(
            (c) => Math.hypot(c.fac.coord.gx - targetCoord.gx, c.fac.coord.gy - targetCoord.gy) <= 1.5
        )?.fac || null;

        const revealedCount = advanceSiteRevealState(session, targetCoord, 'identified', 'town_archive_inquiry');
        applyKnowledgeGain(st, 'crown_era_relic_lore', 4, session, 'town_archive_inquiry');
        return {
            ok: revealedCount > 0,
            revealedCount,
            targetCoord,
            facilityUid: targetFac?.uid || null,
        };
    }

    if (action === 'repair_facility') {
        const fac = (session.facilities || []).find(
            (f) => !f.isSuperseded
                && (f.needsStructuralRepair || f.status === 'damaged')
                && Math.hypot(f.coord.gx - st.coord.gx, f.coord.gy - st.coord.gy) <= 1.5
        );
        if (!fac) {
            return { ok: false, reason: 'no_repairable_facility' };
        }
        fac.needsStructuralRepair = false;
        if (fac.status === 'damaged') {
            fac.status = fac.hasPlayerUpgradeHistory ? 'player_upgraded' : 'intact';
        }
        return {
            ok: true,
            facilityUid: fac.uid,
            status: fac.status,
        };
    }

    if (action === 'joint_defense_victory') {
        if (!st.isUnderSiege) {
            return { ok: false, reason: 'settlement_not_under_siege' };
        }
        const attackersRemain = [...(session.breachCells?.values() || [])].some(breach =>
            (breach.followers || []).some(follower => follower.alive && follower.reachedSettlementId === settlementId));
        if (attackersRemain) return { ok: false, reason: 'attackers_remain' };
        st.isUnderSiege = false;
        const legend = recordBenevolentLegend(session, {
            settlementId,
            motif: 'CITY_SAVIOR',
            unlocksGolemShielding: st.ringId === 'ring_beta',
        });
        return {
            ok: true,
            legend,
        };
    }

    return { ok: false, reason: `unknown_action:${action}` };
}
