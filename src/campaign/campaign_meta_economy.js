import {
    computeAlphaNetworkSnapshot,
    createCampaignWorldSession,
    deserializeCampaignSession,
    handlePlayerDeathAndReincarnate,
    serializeCampaignSession,
} from '../world_sim/campaign/campaign_world_session.js';
import { CAMPAIGN_TALENTS, evaluateCampaignTalentEffects } from './campaign_meta_talents.js';
import { getCampaignGateEvidence } from '../data/narrative_fragments.js';
import { CELL_TYPE } from '../world_sim/cell.js';

export const CAMPAIGN_META_STORAGE_KEY = 'echo_alchemist_campaign100f_meta_v1';
export const VOLATILE_ALPHA_EXTRACT_CAP = 40;
export const INJECTION_FIDELITY = Object.freeze({ wild_node: 0.70, damaged_relay: 0.85, intact_relay: 1.00 });
export const OUTER_FIRST_CARVE_RELAY_IDS = Object.freeze(['Y0-RELAY-11', 'Y0-RELAY-12']);
export const LOW_BANDWIDTH_CAP = 12;
const SOURCE_PROVENANCE_VERSION = 2;
const LEGACY_ARENA_BOSS_SOURCE = /^\["source","boss_extract:(?:boss|arena)_\d+"\]$/;
const WORKING_RELAY_STATUSES = new Set(['intact_base', 'intact', 'player_built', 'player_upgraded']);
let carveInProgress = false;

export function isCampaign100fMode(game) {
    return (game?.campaignMode || game?.saveData?.campaignMode) === 'campaign_100f';
}

function nonnegativeInteger(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function readCampaignMetaState(game) {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(CAMPAIGN_META_STORAGE_KEY);
    const saved = raw === null || raw === undefined ? (game.campaignMeta ?? {}) : JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('campaign_storage_corrupt');
    return {
        ...saved,
        metaPhaseImprints: nonnegativeInteger(saved.metaPhaseImprints),
        ownedLevels: saved.ownedLevels && typeof saved.ownedLevels === 'object' ? { ...saved.ownedLevels } : {},
    };
}

export function getCampaignMetaState(game) {
    game.campaignMeta ??= readCampaignMetaState(game);
    return game.campaignMeta;
}

function saveCampaignMetaState(game, state) {
    if (typeof localStorage === 'undefined') throw new Error('campaign_storage_unavailable');
    localStorage.setItem(CAMPAIGN_META_STORAGE_KEY, JSON.stringify(state));
    game.campaignMeta = state;
}

export function getCampaignWorldSession(game) {
    if (!game.campaignWorldSession) {
        const state = getCampaignMetaState(game);
        game.campaignWorldSession = state.worldSave
            ? deserializeCampaignSession(state.worldSave)
            : createCampaignWorldSession();
    }
    return game.campaignWorldSession;
}

function capExtract(value) {
    return Math.min(VOLATILE_ALPHA_EXTRACT_CAP, nonnegativeInteger(value));
}

function maskUnverifiedPocket(game) {
    const cursor = game._campaignExtractCursor ??= { runId: game._runId || null, spent: 0, unappliedDebit: 0 };
    cursor.unverifiedAvailable = Math.max(nonnegativeInteger(cursor.unverifiedAvailable), capExtract(game.runVolatileAlphaExtract));
    cursor.storageUnverified = true;
    game.runVolatileAlphaExtract = 0;
}

function anonymousPickupAnchor(game, amount) {
    const runtime = game._campaignMarchRuntime;
    const session = game.campaignWorldSession ?? game.campaignMarchEngine?.session ?? game.worldSession;
    const coord = session?.playerCoord ?? runtime?.engine?.workshopCoord ?? game.playerCoord;
    return JSON.stringify([game.round ?? session?.round, coord?.gx, coord?.gy,
        runtime?.randomDraws, session?.microTick ?? session?.worldTick ?? game.worldTick, amount]);
}

function recordAnonymousPickupFingerprint(game, cursor, amount) {
    const anchor = anonymousPickupAnchor(game, amount);
    const ordinal = (cursor.pickupOrdinals[anchor] ?? 0) + 1;
    cursor.pickupOrdinals = { ...cursor.pickupOrdinals, [anchor]: ordinal };
    return `${anchor}:${ordinal}`;
}

function isModernSourcedKey(key) {
    return key.startsWith('["source",') && !LEGACY_ARENA_BOSS_SOURCE.test(key);
}

function hasUnattributedPaidPickup(receipt) {
    if (receipt?.provenanceIncomplete === true) return true;
    const pickups = Object.entries(receipt?.pickupReceipts ?? {});
    // Even a new receipt can carry paid R3 anonymous anchors or R4 arena IDs.
    return (pickups.length === 0 && nonnegativeInteger(receipt?.spent) > 0)
        || pickups.some(([key, pickup]) => nonnegativeInteger(pickup?.spent) > 0 && !isModernSourcedKey(key));
}

function hasModernSourcedPaidPickup(receipt) {
    return Object.entries(receipt?.pickupReceipts ?? {}).some(([key, pickup]) =>
        nonnegativeInteger(pickup?.spent) > 0 && isModernSourcedKey(key));
}

function hasOppositeNamespaceDebit(fingerprint, receipt) {
    return isModernSourcedKey(fingerprint) ? hasUnattributedPaidPickup(receipt) : hasModernSourcedPaidPickup(receipt);
}

// The direct no-history caller can supply anonymous debt. Cap each reward once, before repaying it.
function repayAnonymousExtractDebit(cursor, pocket, amount) {
    const replayPocket = capExtract(cursor.replayPocket ?? pocket);
    const nextPocket = capExtract(replayPocket + amount);
    const admitted = nextPocket - replayPocket;
    const repaid = Math.min(cursor.unappliedDebit, admitted);
    cursor.spent = nonnegativeInteger(cursor.spent) + repaid;
    cursor.unappliedDebit -= repaid;
    cursor.replayPocket = cursor.unappliedDebit && nextPocket < VOLATILE_ALPHA_EXTRACT_CAP ? nextPocket : 0;
    return admitted - repaid;
}

export function grantVolatileAlphaExtract(game, amount, meta) {
    if (!isCampaign100fMode(game)) return 0;
    const reward = nonnegativeInteger(amount);
    if (!reward) return 0;

    let account;
    try {
        account = readCampaignMetaState(game);
    } catch {
        maskUnverifiedPocket(game);
        return 0;
    }
    game.campaignMeta = account;

    let cursor = game._campaignExtractCursor ??= { runId: game._runId || null, spent: 0, unappliedDebit: 0 };
    // Apply committed debits before the next reward competes for pocket capacity.
    if (nonnegativeInteger(cursor.unappliedDebit) === 0) {
        const pocket = readExtractPocket(game, account);
        if (pocket.receipt || pocket.closed || pocket.locked || cursor.storageUnverified) {
            cursor = applyExtractPocket(game, pocket);
        }
    }
    if (cursor.locked) return 0;
    cursor.pickups ??= {};
    cursor.pickupOrdinals ??= {};
    const sourceId = meta?.eventId ?? meta?.sourceId;
    const hasSource = sourceId != null && sourceId !== '';
    const fingerprint = hasSource ? JSON.stringify(['source', sourceId]) : recordAnonymousPickupFingerprint(game, cursor, reward);

    const receipt = account.extractCarvings?.[cursor.runId ?? game._runId];
    const recorded = receipt?.pickupReceipts?.[fingerprint];
    if (Object.hasOwn(cursor.pickups, fingerprint)
        || (!recorded && hasOppositeNamespaceDebit(fingerprint, receipt))) return 0;

    const before = capExtract(game.runVolatileAlphaExtract);
    const voided = Boolean(receipt?.voidedOverflows?.includes(fingerprint)
        || (!recorded && before === VOLATILE_ALPHA_EXTRACT_CAP));
    const eligible = voided ? 0 : recorded ? Math.min(reward, Math.max(0, recorded.admitted - recorded.spent)) : reward;
    const admitted = cursor.unappliedDebit > 0
        ? repayAnonymousExtractDebit(cursor, before, eligible)
        : capExtract(before + eligible) - before;
    cursor.pickups = { ...cursor.pickups, [fingerprint]: {
        admitted: recorded?.admitted ?? admitted, spent: recorded?.spent ?? 0, available: admitted, voided,
    } };
    game.runVolatileAlphaExtract = before + admitted;
    return admitted;
}

function isFirstCarve(account) {
    return !account.firstCarveReceipt && !nonnegativeInteger(account.totalImprintsEarned) && !account.metaPhaseImprints
        && !Object.values(account.ownedLevels).some(level => Number(level) > 0);
}

function getCampaignCarrier(game, channel, relayId) {
    const engine = game.campaignMarchEngine;
    const session = game.campaignWorldSession ?? engine?.session;
    if (game.gameOver || !session || (engine && engine.session !== session)) return null;
    const coord = engine?.workshopCoord ?? session.playerCoord;
    const cell = session.engine?.grid[coord?.gy]?.[coord?.gx];
    if (!cell?.exists) return null;
    if (channel === 'wild_node') {
        return cell.crystalState === CELL_TYPE.ALPHA && !(cell.dormantTicks > 0) ? { session, coord } : null;
    }
    const relay = session.facilities?.find(facility => facility.uid === relayId
        && facility.facilityId === 'fac_relay_tower' && !facility.isSuperseded
        && facility.coord?.gx === coord.gx && facility.coord?.gy === coord.gy);
    if (!relay) return null;
    const working = WORKING_RELAY_STATUSES.has(relay.status);
    const actualChannel = relay.status === 'damaged' || (working && relay.needsStructuralRepair)
        ? 'damaged_relay' : working ? 'intact_relay' : null;
    return channel === actualChannel ? { session, coord } : null;
}

function pickupTotal(pickups, field) {
    return Object.values(pickups ?? {}).reduce((total, entry) => total + nonnegativeInteger(entry?.[field]), 0);
}

function reconcilePickups(pickups, receipt) {
    if (!receipt) return pickups;
    const voided = new Set(receipt.voidedOverflows);
    return Object.fromEntries(Object.entries(pickups).map(([fingerprint, pickup]) => {
        const recorded = receipt.pickupReceipts?.[fingerprint];
        if (voided.has(fingerprint) || (!recorded && hasOppositeNamespaceDebit(fingerprint, receipt))) {
            return [fingerprint, { admitted: 0, spent: 0, available: 0, voided: true }];
        }
        if (!recorded) return [fingerprint, pickup];
        const available = Math.max(0, Math.min(pickup.available - Math.max(0, recorded.spent - pickup.spent),
            recorded.admitted - recorded.spent));
        return [fingerprint, { ...recorded, available, voided: false }];
    }));
}

function readExtractPocket(game, account, checkpoint) {
    const saved = checkpoint ? checkpoint.extractCursor : game._campaignExtractCursor;
    const runId = game._runId || saved?.runId || null;
    const cursor = (saved?.runId ?? null) === runId ? saved : null;
    const savedReceipt = account.extractCarvings?.[runId];
    const receipt = savedReceipt?.runId === runId ? savedReceipt : null;
    const debited = nonnegativeInteger(receipt?.spent);
    const applied = Math.min(debited, nonnegativeInteger(cursor?.spent));
    const visibleAvailable = capExtract(checkpoint ? checkpoint.volatileAlphaExtract : game.runVolatileAlphaExtract);
    const pickups = cursor?.pickups ?? {};
    const knownBalance = pickupTotal(pickups, 'available');
    const available = !checkpoint && cursor?.storageUnverified === true
        ? Math.max(visibleAvailable, nonnegativeInteger(cursor.unverifiedAvailable), knownBalance)
        : visibleAvailable;
    const advanced = debited > applied;
    // Versioned anonymous pickups can be reconciled without locking the whole pocket.
    const receiptIncomplete = receipt && (receipt.provenanceIncomplete || !Array.isArray(receipt.voidedOverflows)
        || pickupTotal(receipt.pickupReceipts, 'spent') !== debited
        || (receipt.sourceProvenanceVersion == null && hasUnattributedPaidPickup(receipt)));
    const provenanceIncomplete = Boolean(cursor?.provenanceIncomplete || available !== knownBalance
        || (checkpoint && (checkpoint.version === 1 || !cursor?.pickups || !cursor?.pickupOrdinals))
        || receiptIncomplete);
    const locked = Boolean(cursor?.locked || (advanced && provenanceIncomplete));
    const eraIndex = game.campaignWorldSession?.eraIndex;
    const closed = Boolean(runId && account.lastSettlementRunId === runId)
        || (eraIndex != null && account.worldSave?.eraIndex > eraIndex);
    const reconciled = locked || closed ? {} : reconcilePickups(pickups, receipt);
    return {
        runId, receipt, advanced, closed, locked, provenanceIncomplete, spent: debited,
        available: locked || closed ? 0 : capExtract(available - knownBalance + pickupTotal(reconciled, 'available')),
        pickups: reconciled, pickupOrdinals: cursor?.pickupOrdinals ?? {},
    };
}

function createExtractCursor(pocket) {
    const runId = pocket.runId ?? globalThis.crypto.randomUUID();
    const { spent, pickups, pickupOrdinals, provenanceIncomplete, locked, closed } = pocket;
    return {
        runId, spent, unappliedDebit: 0, pickups, pickupOrdinals, provenanceIncomplete,
        locked: locked || closed, storageUnverified: false, unverifiedAvailable: 0,
    };
}

function applyExtractPocket(game, pocket) {
    const cursor = createExtractCursor(pocket);
    game.runVolatileAlphaExtract = pocket.available;
    game._campaignExtractCursor = cursor;
    return cursor;
}

/** Join the run slot with the account's committed debits. Never copy account balance from a run slot. */
export function syncCampaignExtractCheckpoint(game, checkpoint) {
    const account = readCampaignMetaState(game);
    const pocket = readExtractPocket(game, account, checkpoint);
    const cursor = applyExtractPocket(game, pocket);
    game.campaignMeta = account;
    return { volatileAlphaExtract: pocket.available, extractCursor: { ...cursor } };
}

export function previewVolatileExtractInjection(game, relayId) {
    try {
        const account = readCampaignMetaState(game);
        const pocket = readExtractPocket(game, account);
        const { available, receipt, closed, locked } = pocket;
        if (receipt || closed || locked || game._campaignExtractCursor?.storageUnverified) {
            applyExtractPocket(game, pocket);
            game.campaignMeta = account;
        }
        const limit = isFirstCarve(account) && OUTER_FIRST_CARVE_RELAY_IDS.includes(relayId)
            ? Math.min(available, LOW_BANDWIDTH_CAP) : available;
        return { available, limit, receiptId: receipt?.receiptId ?? null };
    } catch {
        maskUnverifiedPocket(game);
        return { available: 0, limit: 0, receiptId: null };
    }
}

/** Serialize relay actions across pages when the browser supplies a shared lock. */
export async function withCampaignCarveLock(action) {
    const locks = globalThis.window?.navigator?.locks;
    return locks ? locks.request(CAMPAIGN_META_STORAGE_KEY, action) : action();
}

function allocateCarveToPickups(pocket, consumed) {
    const pickupReceipts = { ...pocket.receipt?.pickupReceipts };
    const voidedOverflows = new Set(pocket.receipt?.voidedOverflows);
    let unassigned = consumed;
    const pickups = Object.fromEntries(Object.entries(pocket.pickups).map(([fingerprint, pickup]) => {
        if (pickup.voided) {
            voidedOverflows.add(fingerprint);
            return [fingerprint, pickup];
        }
        const debit = Math.min(unassigned, pickup.available);
        unassigned -= debit;
        const spent = pickup.spent + debit;
        pickupReceipts[fingerprint] = { admitted: pickup.admitted, spent };
        return [fingerprint, { ...pickup, spent, available: pickup.available - debit }];
    }));
    return { pickups, pickupReceipts, voidedOverflows: [...voidedOverflows],
        provenanceIncomplete: pocket.provenanceIncomplete || unassigned > 0 };
}

export function injectVolatileExtractToImprints(game, amount, channel, { relayId = null, expectedReceiptId } = {}) {
    if (!isCampaign100fMode(game)) return { ok: false, reason: 'wrong_mode' };
    if (!Object.hasOwn(INJECTION_FIDELITY, channel)) return { ok: false, reason: 'invalid_channel' };
    const carrier = getCampaignCarrier(game, channel, relayId);
    if (!carrier) return { ok: false, reason: 'carrier_unavailable' };
    if (carveInProgress) return { ok: false, reason: 'carve_in_progress', imprints: 0 };
    carveInProgress = true;
    try {
        const account = readCampaignMetaState(game);
        const pocket = readExtractPocket(game, account);
        const previousId = pocket.receipt?.receiptId ?? null;
        if (pocket.closed || pocket.advanced || pocket.locked
            || (expectedReceiptId !== undefined && expectedReceiptId !== previousId)) {
            applyExtractPocket(game, pocket);
            game.campaignMeta = account;
            return { ok: false, reason: pocket.closed ? 'run_closed' : 'already_recorded',
                receiptId: previousId, consumed: 0, imprints: 0 };
        }
        const firstCarve = isFirstCarve(account);
        const lowBandwidth = firstCarve && OUTER_FIRST_CARVE_RELAY_IDS.includes(relayId);
        const lowBandwidthCap = lowBandwidth ? LOW_BANDWIDTH_CAP : null;
        const consumed = Math.min(pocket.available, nonnegativeInteger(amount), lowBandwidthCap ?? Infinity);
        const fidelity = INJECTION_FIDELITY[channel];
        const imprints = Math.floor(consumed * fidelity + 1e-9);
        if (!imprints) return { ok: false, reason: 'insufficient_extract', consumed: 0, imprints: 0 };
        const runId = pocket.runId ?? globalThis.crypto.randomUUID();
        if (!pocket.runId) {
            // Keep the identity for an in-place retry even if storage outcome cannot be read back.
            game._campaignExtractCursor = createExtractCursor({ ...pocket, runId });
        }
        const spent = pocket.spent + consumed;
        const remaining = pocket.available - consumed;
        const receipt = { receiptId: `${runId}:${spent}`, runId, spent, remaining, consumed, imprints,
            channel, relayId, fidelity, firstCarve, lowBandwidth, lowBandwidthCap,
            sourceProvenanceVersion: SOURCE_PROVENANCE_VERSION };
        const { pickups, pickupReceipts, voidedOverflows, provenanceIncomplete } = allocateCarveToPickups(pocket, consumed);
        const next = {
            ...account,
            metaPhaseImprints: account.metaPhaseImprints + imprints,
            extractCarvings: { ...account.extractCarvings, [runId]: { ...receipt, pickupReceipts, voidedOverflows, provenanceIncomplete } },
            ...(firstCarve && { firstCarveReceipt: receipt }),
        };
        // One durable write owns the account and the run checkpoint's debit. No second save can split them.
        try {
            saveCampaignMetaState(game, next);
        } catch (error) {
            // If storage reports an interruption after committing, recover the receipt, not another credit.
            const committed = readCampaignMetaState(game);
            if (committed.extractCarvings?.[runId]?.receiptId !== receipt.receiptId) throw error;
            game.campaignMeta = committed;
        }
        applyExtractPocket(game, { ...pocket, runId, spent, available: remaining, pickups, provenanceIncomplete });
        const { session, coord } = carrier;
        if (channel === 'wild_node' && session.tuningKeyNoiseField instanceof Map) {
            session.tuningKeyNoiseField.set(`${coord.gx},${coord.gy}`, {
                intensity: 1, remainingTicks: 4,
            });
        }
        return { ok: true, ...receipt };
    } catch (error) {
        return { ok: false, reason: 'storage_failed', error };
    } finally {
        carveInProgress = false;
    }
}

export function buyCampaignTalent(game, talentId) {
    if (!isCampaign100fMode(game)) return { ok: false, reason: 'wrong_mode' };
    const talent = CAMPAIGN_TALENTS.find(item => item.id === talentId);
    if (!talent || talent.category === 'core') return { ok: false, reason: 'not_purchasable' };
    const account = game.campaignMeta = readCampaignMetaState(game);
    const { cognitive, carrier } = getCampaignGateEvidence(game);
    const records = [game, account, game.campaignWorldSession, game.campaignMarchEngine?.session, account.worldSave];
    const explicitlyLocked = records.flatMap(record => record ? [record, record.metaGateState] : [])
        .some(state => state?.cognitiveGateUnlocked === false || state?.carrierGateUnlocked === false);
    if (!cognitive || !carrier || explicitlyLocked) return { ok: false, reason: 'meta_gate_locked' };
    const level = Math.min(talent.maxLevel, nonnegativeInteger(account.ownedLevels[talent.id]));
    if (level >= talent.maxLevel) return { ok: false, reason: 'max_level' };
    const cost = talent.costs[level];
    if (account.metaPhaseImprints < cost) return { ok: false, reason: 'insufficient_imprints', cost };
    const next = {
        ...account,
        metaPhaseImprints: account.metaPhaseImprints - cost,
        ownedLevels: { ...account.ownedLevels, [talent.id]: level + 1 },
    };
    try {
        saveCampaignMetaState(game, next);
    } catch (error) {
        return { ok: false, reason: 'storage_failed', error };
    }
    const alpha = game.campaignWorldSession ? computeAlphaNetworkSnapshot(game.campaignWorldSession) : {};
    game.campaignTalentModifiers = evaluateCampaignTalentEffects(next.ownedLevels, alpha);
    return { ok: true, level: level + 1, cost };
}

export function wipeUnbankedOnTrueDeath(game) {
    const lost = {
        runFragments: nonnegativeInteger(game.runFragments),
        runVolatileAlphaExtract: nonnegativeInteger(game.runVolatileAlphaExtract),
    };
    game.runFragments = 0;
    game.runVolatileAlphaExtract = 0;
    return lost;
}

function facilitySummary(facilities = []) {
    return facilities.map(facility => ({
        uid: facility.uid, facilityId: facility.facilityId, status: facility.status, origin: facility.origin,
        coord: facility.coord ? { ...facility.coord } : null,
    }));
}

/** Compute on a copy and commit the world and receipt together, so a retry cannot advance twice. */
export function buildCampaignCrossEraSettlement(game, { yearsDelta } = {}) {
    if (!isCampaign100fMode(game)) return { ok: false, reason: 'wrong_mode' };
    try {
        const account = readCampaignMetaState(game);
        const runId = game._runId || null;
        if (runId && account.lastSettlementRunId === runId && account.lastSettlement) {
            game.campaignMeta = account;
            game.campaignWorldSession = deserializeCampaignSession(account.worldSave);
            wipeUnbankedOnTrueDeath(game);
            return account.lastSettlement;
        }
        const current = getCampaignWorldSession(game);
        if (account.worldSave?.eraIndex > current.eraIndex) return { ok: false, reason: 'run_closed' };
        const world = deserializeCampaignSession(serializeCampaignSession(current));
        const alphaBefore = computeAlphaNetworkSnapshot(world);
        const beforeFacilities = facilitySummary(world.facilities);
        const blueprintIds = [...(world.metaUnlockedBlueprints || [])];
        const legacyFacilities = beforeFacilities.filter(item => item.origin === 'player_legacy');
        const lost = {
            runFragments: nonnegativeInteger(game.runFragments),
            runVolatileAlphaExtract: nonnegativeInteger(game.runVolatileAlphaExtract),
        };
        const evolution = handlePlayerDeathAndReincarnate(world, yearsDelta);
        const alphaAfter = computeAlphaNetworkSnapshot(world);
        const afterFacilities = facilitySummary(world.facilities);
        const previousById = new Map(beforeFacilities.map(item => [item.uid, item]));
        const facilityChanges = afterFacilities.filter(item => {
            const before = previousById.get(item.uid);
            return !before || before.status !== item.status || JSON.stringify(before.coord) !== JSON.stringify(item.coord);
        });
        const usableRelays = afterFacilities.filter(item => item.facilityId === 'fac_relay_tower'
            && ['intact_base', 'player_upgraded', 'player_built', 'damaged'].includes(item.status));
        const modifiers = evaluateCampaignTalentEffects(account.ownedLevels, alphaAfter);
        const settlement = {
            ok: true,
            yearsDelta: evolution.yearsDelta,
            eraIndex: world.eraIndex,
            step1: { lost, anchoredImprints: account.metaPhaseImprints, blueprints: blueprintIds, legacyFacilities },
            step2: {
                yearsDelta: evolution.yearsDelta, alphaBefore, alphaAfter, facilityChanges, usableRelays,
                migrations: world.lastEraMigrations || [], tectonicSummary: evolution.tectonicSummary,
            },
            step3: { alpha: alphaAfter, blueprints: blueprintIds, modifiers },
            step4: { worldYear: world.worldYear, chronicle: (world.lastEraChronicle || []).slice(0, 3) },
            step5: { spawnCoord: { ...world.spawnCoord }, equippedFacilities: { ...world.runEquippedFacilities }, fogReset: true },
        };
        const next = {
            ...account, worldSave: serializeCampaignSession(world),
            lastSettlementRunId: runId, lastSettlement: settlement,
        };
        saveCampaignMetaState(game, next);
        game.campaignWorldSession = world;
        game.campaignTalentModifiers = modifiers;
        wipeUnbankedOnTrueDeath(game);
        return settlement;
    } catch (error) {
        return { ok: false, reason: 'settlement_failed', error };
    }
}
