import { CELL_TYPE } from '../cell.js';
import { SimulationEngine } from '../engine.js';
import { WORLD_SIZE } from './constants.js';
import {
    CAMPAIGN_STEADY_STATE_PARAMS,
    applyIslandCanonTerrainSeed,
    createYear0FacilityLedger,
    syncSettlementsFromGrid,
    warmupIslandSteadyState,
} from './island_canon_init.js';
import {
    buildOrAssembleFacility,
    igniteSpawnFurnace,
    resolveNewRunSpawnAndPortables,
    stepCrossEraEvolution,
    upgradeFacility,
} from './cross_era_drift.js';
import { BossEcologyDirector } from './boss_ecology.js';
import {
    getCellCrystalComposition,
    initCrystalDeposits,
} from './crystal_mining.js';
import {
    buildEraStoryDigest,
    createCausalLedger,
    recordCausalEvent,
    runSimulationLogicAudit,
} from './causal_chronicle.js';
import {
    KNOWLEDGE_DOMAINS,
    advanceSiteRevealState,
    classifyKnowledgeState,
    recomputeSettlementHostility,
    recordBenevolentLegend,
    stepExcavationTeams,
} from './knowledge_and_legends.js';
import {
    applyPassiveResonance,
    canSpawnCaravan,
    computeSensoryClues,
    createFogState,
    createSecretBetaTunnelStub,
    findTraderSquadPath,
    getActiveSettlementCount,
    initializeSettlementMarkets,
    markVisited,
    openAlphaBreach,
    recordMarchBreachTraffic,
    recordEmergentBreachOutcome,
    sealAlphaBreach,
    stepLegendsAndCaravans,
    triggerActiveTuningKeyScan,
} from './fog_clues_legend.js';
import {
    advanceWorldMicroTick,
    applyExitCellContract,
    buildEnterCellContract,
    projectWorldCellRecord,
    resolveDebouncedAlphaRole,
    stepProgressiveBetaMining,
} from './cell_adapter.js';
import {
    ALPHA_LOW_SIGNAL_THRESHOLD,
    ALPHA_NETWORK_FACTOR_MAX,
    ALPHA_NETWORK_FACTOR_MIN,
    computeAlphaNetworkSnapshot,
    lockInitialAlphaReference,
    previewVeinCutImpact,
} from './alpha_network_telemetry.js';
import {
    WORLD_SAVE_SCHEMA_VERSION,
    buildRunSaveEnvelope,
    createCampaignRandom,
    deserializeCampaignSession,
    loadCampaignFromStorage,
    saveCampaignToStorage,
    serializeCampaignSession,
} from './world_save_serializer.js';

/**
 * 统计当前网格的真实晶石与生物生态指标。
 */
export function getEcosystemMetrics(session) {
    let landCells = 0;
    let alphaCells = 0;
    let betaCells = 0;
    let bioCells = 0;
    let emptyCells = 0;
    let humanCells = 0;
    let minTemp = Infinity;
    let maxTemp = -Infinity;
    let minElevation = Infinity;
    let maxElevation = -Infinity;
    let steepBarrierCount = 0;
    let stormCount = 0;
    let maxWindSpeed = 0;
    let mixedAlphaBetaCells = 0;
    let betaMinedPctSum = 0;
    let betaDepositCount = 0;
    const climateZones = { alpine: 0, cool: 0, mild: 0, warm: 0 };
    const speciesCounts = new Map();

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = session.engine.grid[y][x];
            if (!c.exists) continue;
            landCells++;
            const comp = getCellCrystalComposition(session, x, y);
            if (comp.isMixedAlphaBeta) mixedAlphaBetaCells++;
            if (comp.initialBetaFraction > 0.15) {
                betaMinedPctSum += comp.minedBetaPct;
                betaDepositCount++;
            }
            const temp = c.temperature ?? 16;
            const elev = c.terrainElevation ?? 0.4;
            if (temp < minTemp) minTemp = temp;
            if (temp > maxTemp) maxTemp = temp;
            if (temp < 2) climateZones.alpine++;
            else if (temp < 12) climateZones.cool++;
            else if (temp < 22) climateZones.mild++;
            else climateZones.warm++;
            if (elev < minElevation) minElevation = elev;
            if (elev > maxElevation) maxElevation = elev;
            if ((c.terrainSlope ?? 0) > 0.25) steepBarrierCount++;
            if (c.hasThunderstorm) stormCount++;
            const windSpeed = Math.hypot(c.windX ?? 0, c.windY ?? 0);
            if (windSpeed > maxWindSpeed) maxWindSpeed = windSpeed;

            if (c.crystalState === CELL_TYPE.ALPHA) {
                alphaCells++;
            } else if (c.crystalState === CELL_TYPE.BETA) {
                betaCells++;
            } else if (c.crystalState === CELL_TYPE.BIO) {
                bioCells++;
                const spId = c.bioAttributes?.speciesId ?? -1;
                speciesCounts.set(spId, (speciesCounts.get(spId) || 0) + 1);
                if (spId === 0) humanCells++;
            } else {
                emptyCells++;
            }
        }
    }

    const nonHumanEntries = [...speciesCounts.entries()].filter(([id]) => id !== 0);
    const thrivingNonHumanCount = nonHumanEntries.filter(([, count]) => count >= 6).length;
    const safeMinTemp = Number.isFinite(minTemp) ? Number(minTemp.toFixed(1)) : 0;
    const safeMaxTemp = Number.isFinite(maxTemp) ? Number(maxTemp.toFixed(1)) : 0;
    const safeMinElev = Number.isFinite(minElevation) ? Number(minElevation.toFixed(2)) : 0;
    const safeMaxElev = Number.isFinite(maxElevation) ? Number(maxElevation.toFixed(2)) : 0;

    return {
        landCells,
        alphaCells,
        betaCells,
        bioCells,
        emptyCells,
        bioRatio: landCells > 0 ? Number((bioCells / landCells).toFixed(3)) : 0,
        humanCells,
        totalSpecies: speciesCounts.size,
        thrivingNonHumanCount,
        activeSettlementCount: getActiveSettlementCount(session),
        caravanCount: session.caravans?.length ?? 0,
        minTemp: safeMinTemp,
        maxTemp: safeMaxTemp,
        tempSpan: Number((safeMaxTemp - safeMinTemp).toFixed(1)),
        minElevation: safeMinElev,
        maxElevation: safeMaxElev,
        elevationSpan: Number((safeMaxElev - safeMinElev).toFixed(2)),
        steepBarrierCount,
        stormCount,
        maxWindSpeed: Number(maxWindSpeed.toFixed(2)),
        climateZones,
        mixedAlphaBetaCells,
        avgBetaMinedPct: betaDepositCount > 0 ? Number((betaMinedPctSum / betaDepositCount).toFixed(1)) : 0,
    };
}

/**
 * 创建 Phase 1 底层世界模拟战役会话（晶石稳态 + 多点人类 + 自适应生物稳态，纯数据零 DOM）。
 */
export function createCampaignWorldSession(options = {}) {
    const seed = options.seed ?? 'echo-alchemist-phase1';
    const rng = createCampaignRandom(seed);
    const engineRandom = createCampaignRandom(seed);
    const engine = new SimulationEngine(WORLD_SIZE, WORLD_SIZE, CAMPAIGN_STEADY_STATE_PARAMS, { random: engineRandom });
    applyIslandCanonTerrainSeed(engine);
    const warmup = warmupIslandSteadyState(engine, rng);

    const facilities = createYear0FacilityLedger();
    const settlements = syncSettlementsFromGrid(engine, []);
    const outerCity = settlements.find((s) => s.ringId === 'ring_outer');
    const spawnCoord = options.initialSpawnCoord ?? (outerCity ? { ...outerCity.coord } : { gx: 7, gy: 30 });

    const { fogGrid, tuningKeyNoiseField } = createFogState(spawnCoord);
    const bossDirector = new BossEcologyDirector();
    const crystalDeposits = initCrystalDeposits(engine);

    const session = {
        seed,
        rng,
        engine,
        worldYear: 0,
        eraIndex: 1,
        microTick: 0,
        spawnCoord,
        playerCoord: { ...spawnCoord },
        facilities,
        settlements,
        crystalDeposits,
        secretBetaTunnel: createSecretBetaTunnelStub(),
        breachCells: new Map(),
        caravans: [],
        nextBioSpeciesId: warmup.nextSpeciesId || 106,
        fogGrid,
        tuningKeyNoiseField,
        bossDirector,
        metaUnlockedBlueprints: new Set(['fac_pinboard']),
        runEquippedFacilities: {},
        slainBossIdsThisRun: new Set(),
        slainBossHistory: {},
        legends: [],
        caravanActive: settlements.length >= 2,
        lastTectonicSummary: null,
        lastEraMigrations: [],
        lastEraChronicle: [],
        abandonedSites: [],
        excavationTeams: [],
        unlockedBetaGolemSummon: false,
        alphaRoleCache: new Map(),
        alphaNetworkRef: null,
        alphaNetworkTelemetry: null,
        causalLedger: createCausalLedger(),
    };

    lockInitialAlphaReference(session);
    session.alphaNetworkTelemetry = computeAlphaNetworkSnapshot(session);
    resolveNewRunSpawnAndPortables(session, rng);
    session.settlements = syncSettlementsFromGrid(engine, session.settlements);
    initializeSettlementMarkets(session);
    bossDirector.placeAllBosses(session, projectWorldCellRecord);
    stepLegendsAndCaravans(session, 0);
    runSimulationLogicAudit(session);

    return session;
}

export function stepWorldMicroTick(session, ticks = 1) {
    for (let i = 0; i < ticks; i++) {
        advanceWorldMicroTick(session);
    }
    return session.microTick;
}

/**
 * 玩家死亡跨世重生（70–150 年连续地幔演进与有界蠕移 + 新一世单局重置 + 17 Boss 重新落位）。
 */
export function handlePlayerDeathAndReincarnate(session, yearsDelta) {
    const evo = stepCrossEraEvolution(session, yearsDelta, session.rng);
    session.slainBossIdsThisRun = new Set();
    const spawnInfo = resolveNewRunSpawnAndPortables(session, session.rng);
    session.playerCoord = { ...session.spawnCoord };

    const { fogGrid, tuningKeyNoiseField } = createFogState(session.spawnCoord);
    session.fogGrid = fogGrid;
    session.tuningKeyNoiseField = tuningKeyNoiseField;

    session.bossDirector.placeAllBosses(session, projectWorldCellRecord);
    stepLegendsAndCaravans(session, evo.yearsDelta);
    session.alphaNetworkTelemetry = computeAlphaNetworkSnapshot(session);

    return {
        ...evo,
        ...spawnInfo,
    };
}

export {
    ALPHA_LOW_SIGNAL_THRESHOLD,
    ALPHA_NETWORK_FACTOR_MAX,
    ALPHA_NETWORK_FACTOR_MIN,
    KNOWLEDGE_DOMAINS,
    WORLD_SAVE_SCHEMA_VERSION,
    advanceSiteRevealState,
    applyExitCellContract,
    applyPassiveResonance,
    buildEnterCellContract,
    buildEraStoryDigest,
    buildOrAssembleFacility,
    buildRunSaveEnvelope,
    canSpawnCaravan,
    classifyKnowledgeState,
    computeAlphaNetworkSnapshot,
    computeSensoryClues,
    deserializeCampaignSession,
    findTraderSquadPath,
    getActiveSettlementCount,
    getCellCrystalComposition,
    igniteSpawnFurnace,
    loadCampaignFromStorage,
    lockInitialAlphaReference,
    markVisited,
    openAlphaBreach,
    previewVeinCutImpact,
    projectWorldCellRecord,
    recomputeSettlementHostility,
    recordBenevolentLegend,
    recordCausalEvent,
    recordEmergentBreachOutcome,
    recordMarchBreachTraffic,
    resolveDebouncedAlphaRole,
    runSimulationLogicAudit,
    saveCampaignToStorage,
    sealAlphaBreach,
    serializeCampaignSession,
    stepExcavationTeams,
    stepLegendsAndCaravans,
    stepProgressiveBetaMining,
    triggerActiveTuningKeyScan,
    upgradeFacility,
};
