import { ROWS_PER_WORLD_CELL } from '../world_sim/campaign/constants.js';
import { getSettlementMarketState } from './settlement_town_adapter.js';

const WORKING_STATUSES = new Set(['intact_base', 'intact', 'player_built', 'player_upgraded']);
const CATALYST_REPAIR_IDS = new Set(['fac_fractionator', 'fac_alchemy_table']);
const lastAnvilFuelUse = new WeakMap();

export function isCampaignWorkshopMode(game) {
    return (game?.campaignMode || game?.saveData?.campaignMode) === 'campaign_100f';
}

function sameCoord(left, right) {
    return Boolean(left && right && left.gx === right.gx && left.gy === right.gy);
}

function isWorking(facility) {
    return Boolean(facility && !facility.isSuperseded && !facility.needsStructuralRepair
        && WORKING_STATUSES.has(facility.status));
}

function needsRepair(facility) {
    return Boolean(facility && (facility.status === 'damaged'
        || (facility.needsStructuralRepair && WORKING_STATUSES.has(facility.status))));
}

function getEquippedPortable(session, facilityId) {
    const uid = session?.runEquippedFacilities?.[facilityId];
    if (!uid) return null;
    return session.facilities?.find(fac => fac.uid === uid && fac.facilityId === facilityId
        && fac.isPortable && !fac.isSuperseded) || null;
}

function facilityAccess(facility, name) {
    const locked = !isWorking(facility);
    let unlockHint = '';
    if (locked) {
        if (needsRepair(facility)) unlockHint = `修复${name}后可用`;
        else if (facility?.status === 'buried') unlockHint = `清挖${name}后可用`;
        else if (facility?.status === 'destroyed_salvageable') unlockHint = `${name}已毁，需重建`;
        else unlockHint = `此处没有${name}`;
    }
    return { locked, unlockHint, facility };
}

/** 将当前格的账本记录与随队器件投影为圆桌席位，不修改世界状态。 */
export function resolveWorkshopStationAccess(session, playerCoord = session?.playerCoord, options = {}) {
    const localFacilities = (session?.facilities || []).filter(fac => !fac.isSuperseded && sameCoord(fac.coord, playerCoord));
    const localFacility = (id) => {
        const matches = localFacilities.filter(fac => fac.facilityId === id);
        return matches.find(isWorking) || matches.find(needsRepair) || matches[0] || null;
    };
    const towns = (session?.settlements || []).filter(town => town.isActive);
    const town = towns.find(candidate => sameCoord(candidate.coord, playerCoord));
    const campType = town?.isUnderSiege ? 'march_combat' : options.campType || (town || sameCoord(session?.spawnCoord, playerCoord)
        ? 'settlement_town'
        : localFacilities.some(fac => !fac.isPortable) ? 'ruin_site' : 'march_combat');
    const isTown = campType === 'settlement_town';
    const isShelter = ['ruin_site', 'npc_camp_shelter', 'key_landmark'].includes(campType);
    const isSafeStop = isTown || isShelter;

    const pinboard = getEquippedPortable(session, 'fac_pinboard') || localFacility('fac_pinboard');
    const portableFurnace = getEquippedPortable(session, 'fac_fusion_furnace');
    const localFurnaces = isSafeStop ? localFacilities.filter(fac => fac.facilityId === 'fac_fusion_furnace') : [];
    const furnaces = [portableFurnace, ...localFurnaces].filter(Boolean);
    const furnaceFacility = furnaces.find(fac => isWorking(fac) && !fac.catalyticCoreDegraded)
        || furnaces.find(isWorking) || furnaces[0] || null;
    const fusion = facilityAccess(furnaceFacility, '熔炉');
    if (furnaceFacility?.catalyticCoreDegraded && (isWorking(furnaceFacility) || needsRepair(furnaceFacility))) {
        fusion.locked = true;
        fusion.unlockHint = '冷炉未点燃';
    } else if (!fusion.locked && !isSafeStop && !options.furnaceHeatReady) {
        fusion.locked = true;
        fusion.unlockHint = '行军 18 行后可用余热熔炼';
    }

    const anvil = facilityAccess(isSafeStop ? localFacility('fac_anvil') : null, '铁砧');
    const lastFuel = anvil.facility && lastAnvilFuelUse.get(anvil.facility);
    const rowsAdvanced = options.rowsAdvanced ?? (session?.microTick || 0) * ROWS_PER_WORLD_CELL;
    anvil.freeWorkshopFuel = !anvil.locked && (lastFuel?.eraIndex !== (session?.eraIndex ?? 1)
        || rowsAdvanced - lastFuel.rowsAdvanced >= ROWS_PER_WORLD_CELL);

    const nearbyTown = town || (isShelter && playerCoord && towns.find(candidate => !candidate.isUnderSiege
        && Math.max(Math.abs(candidate.coord.gx - playerCoord.gx), Math.abs(candidate.coord.gy - playerCoord.gy)) <= 1));
    const market = nearbyTown ? getSettlementMarketState(session, nearbyTown.settlementId) : null;
    // Older lightweight callers supplied only a caravan flag, without a world grid
    // or settlement list. Full world sessions must use the physical market above.
    const legacyMerchant = !session?.engine && !Array.isArray(session?.settlements)
        && session?.caravanActive && isTown;
    const merchantOpen = Boolean(market?.canTrade || legacyMerchant);
    const relay = localFacility('fac_relay_tower');
    const relayChannel = isSafeStop && (isWorking(relay) ? 'intact_relay' : needsRepair(relay) ? 'damaged_relay' : null);

    return {
        campType,
        isSafeStop,
        grind: { locked: false, facility: pinboard, fieldOnly: !isSafeStop },
        fusion,
        regrind_or_pack: isSafeStop ? fusion : { ...fusion, locked: true, unlockHint: '在营地补充胚珠' },
        rune_forge: anvil,
        merchant_shop: { locked: !merchantOpen, unlockHint: merchantOpen ? '' : '此处无可交易的城镇补给',
            settlementId: market?.settlementId ?? null, stock: market?.stock ?? 0,
            priceMultiplier: market?.priceMultiplier ?? 1,
            tradeIsolated: market?.isolated ?? true },
        fractionator: facilityAccess(isSafeStop ? localFacility('fac_fractionator') : null, '分馏仪'),
        alchemy_table: facilityAccess(isSafeStop ? localFacility('fac_alchemy_table') : null, '炼金台'),
        trial_rig: facilityAccess(isSafeStop ? localFacility('fac_trial_rig') : null, '试车台'),
        relay_tower: relayChannel ? { facility: relay, channel: relayChannel } : null,
    };
}

/** 从游戏循环或行军调用方已有的会话取数，工坊不创建第二份世界。 */
export function getCampaignWorkshopLocation(game, options = {}) {
    if (!isCampaignWorkshopMode(game)) return null;
    const candidateEngine = options.marchEngine ?? game.campaignMarchEngine;
    const session = options.session ?? candidateEngine?.session ?? game.campaignWorldSession;
    if (!session) return null;
    const marchEngine = candidateEngine?.session === session ? candidateEngine : undefined;
    const playerCoord = options.playerCoord ?? marchEngine?.workshopCoord ?? session.playerCoord;
    const rowsAdvanced = Math.max((session.microTick || 0) * ROWS_PER_WORLD_CELL, marchEngine?.totalRowsAdvanced || 0);
    const access = resolveWorkshopStationAccess(session, playerCoord, {
        campType: options.campType ?? marchEngine?.workshopCampType ?? marchEngine?.mode,
        furnaceHeatReady: marchEngine?.furnaceHeatReady,
        rowsAdvanced,
    });
    return { session, playerCoord, rowsAdvanced, marchEngine, access };
}

export function markWorkshopAnvilFuelUsed(location) {
    const anvil = location.access.rune_forge.facility;
    if (anvil) lastAnvilFuelUse.set(anvil, { eraIndex: location.session.eraIndex ?? 1, rowsAdvanced: location.rowsAdvanced });
}

function workshopWorldSession(game) {
    return game?.campaignMarchEngine?.session ?? game?.campaignWorldSession;
}

/** 点炉或维修只给当世一次。记在既有世界账本中，随同一份世界存档往返。 */
export function syncWorkshopMasteryCatalyst(game, session = workshopWorldSession(game)) {
    if (!isCampaignWorkshopMode(game) || !session) return;
    const eraIndex = session.eraIndex ?? 1;
    session.causalLedger ??= { events: [], seqByEra: {}, lastAuditReport: null };
    let state = session.causalLedger.firstMasteryCatalyst;
    if (state?.eraIndex !== eraIndex) {
        state = { eraIndex, granted: false, available: false, damagedUids: [] };
        session.causalLedger.firstMasteryCatalyst = state;
    }
    if (state.granted) return;

    const furnace = getEquippedPortable(session, 'fac_fusion_furnace');
    const eligibleRepairs = (session.facilities || []).filter(fac => !fac.isSuperseded && CATALYST_REPAIR_IDS.has(fac.facilityId));
    const repaired = eligibleRepairs.some(fac => isWorking(fac) && state.damagedUids.includes(fac.uid));
    if ((isWorking(furnace) && furnace.catalyticCoreDegraded === false) || repaired) {
        state.granted = true;
        state.available = true;
    }
    state.damagedUids = eligibleRepairs.filter(needsRepair).map(fac => fac.uid);
}

export function hasWorkshopMasteryCatalyst(game) {
    if (!isCampaignWorkshopMode(game)) return false;
    const session = workshopWorldSession(game);
    if (!session) return Number(game.firstMasteryCatalyst) > 0;
    const state = session.causalLedger?.firstMasteryCatalyst;
    return Boolean(state?.eraIndex === (session.eraIndex ?? 1) && state.available);
}

export function consumeWorkshopMasteryCatalyst(game) {
    if (!hasWorkshopMasteryCatalyst(game)) return false;
    const session = workshopWorldSession(game);
    if (session) session.causalLedger.firstMasteryCatalyst.available = false;
    else game.firstMasteryCatalyst = 0;
    return true;
}
