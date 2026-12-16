import { createCell } from '../cell.js';
import { SimulationEngine } from '../engine.js';
import { createSeededRandom } from '../rng.js';
import { BossEcologyDirector } from './boss_ecology.js';
import { WORLD_SIZE } from './constants.js';
import { CAMPAIGN_STEADY_STATE_PARAMS } from './island_canon_init.js';
import { initializeSettlementMarkets } from './fog_clues_legend.js';

export const WORLD_SAVE_SCHEMA_VERSION = 1;

// Keep the existing generator's exact sequence while making its position explicit.
export function createCampaignRandom(seed, draws = 0) {
    if (!Number.isSafeInteger(draws) || draws < 0) throw new Error('Invalid campaign random cursor');
    const source = createSeededRandom(seed);
    for (let i = 0; i < draws; i++) source();
    let cursor = draws;
    const random = () => {
        cursor++;
        return source();
    };
    random.snapshot = () => ({ seed, draws: cursor });
    return random;
}

function restoreCampaignRandom(snapshot, fallbackSeed) {
    if (!snapshot) return createCampaignRandom(fallbackSeed);
    return createCampaignRandom(snapshot.seed, snapshot.draws);
}

const FOG_TO_CHAR = Object.freeze({
    unexplored: 'u',
    sensed_clue: 'c',
    scouted: 's',
    visited: 'v',
});

const CHAR_TO_FOG = Object.freeze({
    u: 'unexplored',
    c: 'sensed_clue',
    s: 'scouted',
    v: 'visited',
});

const CANONICAL_CELL_SCALAR_KEYS = [
    'x',
    'y',
    'exists',
    'terrainElevation',
    'terrainSlope',
    'terrainBasinDepth',
    'terrainMoveCost',
    'mantleEnergy',
    'mantleSourceStrength',
    'expansionPotential',
    'expansionAccumulator',
    'shrinkAccumulator',
    'temperature',
    'baseTemperature',
    'temperatureChange',
    'climatePotential',
    'windX',
    'windY',
    'verticalMotion',
    'crystalClimateCharge',
    'hasThunderstorm',
    'crystalState',
    'crystalEnergy',
    'storedEnergy',
    'dormantTicks',
    'severedCrystal',
    'disconnectedFromSupply',
    'isAbsorbing',
    'humanEnergyDrain',
    'isEnergySiphoned',
    'prosperity',
    'isMining',
    'betaMiningProgress',
];

function deepCloneJson(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
}

function serializeCell(cell) {
    const out = {};
    for (const k of CANONICAL_CELL_SCALAR_KEYS) {
        out[k] = cell[k];
    }
    out.energyFlow = Array.isArray(cell.energyFlow) ? cell.energyFlow.map((e) => ({ ...e })) : [];
    out.migrant = cell.migrant ? deepCloneJson(cell.migrant) : null;
    if (cell.bioAttributes !== undefined && cell.bioAttributes !== null) {
        out.bioAttributes = deepCloneJson(cell.bioAttributes);
    }
    return out;
}

function isDefaultVoidCell(cell) {
    const initial = createCell(cell.x, cell.y, { exists: false });
    return CANONICAL_CELL_SCALAR_KEYS.every(key => cell[key] === initial[key])
        && !cell.bioAttributes && !cell.migrant && (!cell.energyFlow || cell.energyFlow.length === 0);
}

function encodeFogGrid(fogGrid) {
    if (!Array.isArray(fogGrid)) return [];
    return fogGrid.map((row) =>
        (Array.isArray(row) ? row : []).map((st) => FOG_TO_CHAR[st] || 'u').join('')
    );
}

function decodeFogGrid(encodedRows) {
    const fogGrid = [];
    for (let y = 0; y < WORLD_SIZE; y++) {
        const line = typeof encodedRows?.[y] === 'string' ? encodedRows[y] : '';
        const row = [];
        for (let x = 0; x < WORLD_SIZE; x++) {
            row.push(CHAR_TO_FOG[line[x]] || 'unexplored');
        }
        fogGrid.push(row);
    }
    return fogGrid;
}

/**
 * 将内存中的 CampaignWorldSession 无损序列化为纯 JSON 对象（零 Map / Set / 循环引用）。
 */
export function serializeCampaignSession(session) {
    if (!session || !session.engine) {
        throw new Error('serializeCampaignSession: invalid session');
    }
    const engine = session.engine;
    const landCells = [];
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const cell = engine.grid[y]?.[x];
            if (cell && (cell.exists || !isDefaultVoidCell(cell))) {
                landCells.push(serializeCell(cell));
            }
        }
    }

    return {
        schemaVersion: WORLD_SAVE_SCHEMA_VERSION,
        savedAtIso: new Date().toISOString(),
        seed: session.seed,
        randomState: session.rng?.snapshot?.() ?? null,
        worldYear: session.worldYear ?? 0,
        eraIndex: session.eraIndex ?? 1,
        microTick: session.microTick ?? 0,
        spawnCoord: deepCloneJson(session.spawnCoord || { gx: 7, gy: 30 }),
        playerCoord: deepCloneJson(session.playerCoord || session.spawnCoord || { gx: 7, gy: 30 }),
        nextBioSpeciesId: session.nextBioSpeciesId ?? 106,
        caravanActive: Boolean(session.caravanActive),
        unlockedBetaGolemSummon: Boolean(session.unlockedBetaGolemSummon),
        engine: {
            width: engine.width,
            height: engine.height,
            timeStep: engine.timeStep ?? 0,
            cycleCount: engine.cycleCount ?? 0,
            noiseOffsetX: engine.noiseOffsetX ?? 0,
            noiseOffsetY: engine.noiseOffsetY ?? 0,
            bioExtinctionStep: engine.bioExtinctionStep ?? null,
            isFirstSpawn: Boolean(engine.isFirstSpawn),
            initialAlphaSeeded: Boolean(engine.initialAlphaSeeded),
            humanEnergyBases: deepCloneJson(engine.humanEnergyBases || []),
            humanRespawnPoint: deepCloneJson(engine.humanRespawnPoint || null),
            edgeSupplyPoints: deepCloneJson(engine.edgeSupplyPoints || []),
            randomState: engine.random?.snapshot?.() ?? null,
            cells: landCells,
        },
        fogGrid: encodeFogGrid(session.fogGrid),
        crystalDeposits: session.crystalDeposits instanceof Map
            ? Array.from(session.crystalDeposits.entries()).map(([k, v]) => [k, deepCloneJson(v)])
            : [],
        breachCells: session.breachCells instanceof Map
            ? Array.from(session.breachCells.entries()).map(([k, v]) => [k, deepCloneJson(v)])
            : [],
        tuningKeyNoiseField: session.tuningKeyNoiseField instanceof Map
            ? Array.from(session.tuningKeyNoiseField.entries()).map(([k, v]) => [k, deepCloneJson(v)])
            : [],
        metaUnlockedBlueprints: session.metaUnlockedBlueprints instanceof Set
            ? Array.from(session.metaUnlockedBlueprints)
            : Array.isArray(session.metaUnlockedBlueprints)
                ? [...session.metaUnlockedBlueprints]
                : [],
        slainBossIdsThisRun: session.slainBossIdsThisRun instanceof Set
            ? Array.from(session.slainBossIdsThisRun)
            : Array.isArray(session.slainBossIdsThisRun)
                ? [...session.slainBossIdsThisRun]
                : [],
        bossPlacements: deepCloneJson(session.bossDirector?.placements || {}),
        facilities: deepCloneJson(session.facilities || []),
        settlements: deepCloneJson(session.settlements || []),
        runEquippedFacilities: deepCloneJson(session.runEquippedFacilities || {}),
        slainBossHistory: deepCloneJson(session.slainBossHistory || {}),
        legends: deepCloneJson(session.legends || []),
        caravans: deepCloneJson(session.caravans || []),
        tradeMarkets: deepCloneJson(session.tradeMarkets || {}),
        secretBetaTunnel: deepCloneJson(session.secretBetaTunnel || null),
        excavationTeams: deepCloneJson(session.excavationTeams || []),
        abandonedSites: deepCloneJson(session.abandonedSites || []),
        lastTectonicSummary: deepCloneJson(session.lastTectonicSummary ?? null),
        lastEraMigrations: deepCloneJson(session.lastEraMigrations || []),
        lastEraChronicle: deepCloneJson(session.lastEraChronicle || []),
        alphaRoleCache: session.alphaRoleCache instanceof Map
            ? Array.from(session.alphaRoleCache.entries()).map(([k, v]) => [k, deepCloneJson(v)])
            : [],
        alphaNetworkRef: deepCloneJson(session.alphaNetworkRef || null),
        alphaNetworkTelemetry: deepCloneJson(session.alphaNetworkTelemetry || null),
        causalLedger: deepCloneJson(session.causalLedger || { nextSeq: 1, events: [] }),
        appliedExitEvents: deepCloneJson(session.appliedExitEvents || {}),
    };
}

/**
 * 从 JSON 字符串或序列化对象无损重建 CampaignWorldSession（严格零 Cell 额外属性污染）。
 */
export function deserializeCampaignSession(payload) {
    const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
    if (!data || typeof data !== 'object') {
        throw new Error('deserializeCampaignSession: empty payload');
    }
    if (data.schemaVersion !== WORLD_SAVE_SCHEMA_VERSION) {
        throw new Error(`deserializeCampaignSession: unsupported schemaVersion=${data.schemaVersion}`);
    }
    if (!data.engine || data.engine.width !== WORLD_SIZE || data.engine.height !== WORLD_SIZE) {
        throw new Error(`deserializeCampaignSession: invalid engine dimensions ${data.engine?.width}x${data.engine?.height}`);
    }

    const seed = data.seed ?? 'echo-alchemist-phase1';
    const eraIndex = data.eraIndex ?? 1;
    const microTick = data.microTick ?? 0;
    const derivedSeed = `${seed}#era${eraIndex}#t${microTick}`;

    const engine = new SimulationEngine(WORLD_SIZE, WORLD_SIZE, CAMPAIGN_STEADY_STATE_PARAMS, {
        seed: derivedSeed,
    });

    // 清空构造期默认网格，严格只恢复规范 Cell 字段
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            engine.grid[y][x] = createCell(x, y, { exists: false });
        }
    }

    for (const savedCell of data.engine.cells || []) {
        const x = savedCell.x;
        const y = savedCell.y;
        if (x < 0 || x >= WORLD_SIZE || y < 0 || y >= WORLD_SIZE) continue;
        const cell = createCell(x, y, { exists: Boolean(savedCell.exists) });
        for (const k of CANONICAL_CELL_SCALAR_KEYS) {
            if (savedCell[k] !== undefined) {
                cell[k] = savedCell[k];
            }
        }
        cell.energyFlow = Array.isArray(savedCell.energyFlow)
            ? savedCell.energyFlow.map((e) => ({ ...e }))
            : [];
        cell.migrant = savedCell.migrant ? deepCloneJson(savedCell.migrant) : null;
        if (savedCell.bioAttributes !== undefined && savedCell.bioAttributes !== null) {
            cell.bioAttributes = deepCloneJson(savedCell.bioAttributes);
        }
        engine.grid[y][x] = cell;
    }

    engine.timeStep = data.engine.timeStep ?? 0;
    engine.cycleCount = data.engine.cycleCount ?? 0;
    engine.noiseOffsetX = data.engine.noiseOffsetX ?? 0;
    engine.noiseOffsetY = data.engine.noiseOffsetY ?? 0;
    engine.bioExtinctionStep = data.engine.bioExtinctionStep ?? null;
    engine.isFirstSpawn = Boolean(data.engine.isFirstSpawn);
    engine.initialAlphaSeeded = Boolean(data.engine.initialAlphaSeeded);
    engine.humanEnergyBases = deepCloneJson(data.engine.humanEnergyBases || []);
    engine.humanRespawnPoint = deepCloneJson(data.engine.humanRespawnPoint || null);
    engine.edgeSupplyPoints = deepCloneJson(data.engine.edgeSupplyPoints || []);
    engine.random = restoreCampaignRandom(data.engine.randomState, derivedSeed);

    const bossDirector = new BossEcologyDirector();
    bossDirector.placements = deepCloneJson(data.bossPlacements || {});

    const session = {
        seed,
        rng: restoreCampaignRandom(data.randomState, derivedSeed),
        engine,
        worldYear: data.worldYear ?? 0,
        eraIndex,
        microTick,
        spawnCoord: deepCloneJson(data.spawnCoord || { gx: 7, gy: 30 }),
        playerCoord: deepCloneJson(data.playerCoord || data.spawnCoord || { gx: 7, gy: 30 }),
        facilities: deepCloneJson(data.facilities || []),
        settlements: deepCloneJson(data.settlements || []),
        crystalDeposits: new Map(deepCloneJson(data.crystalDeposits || [])),
        secretBetaTunnel: deepCloneJson(data.secretBetaTunnel || null),
        breachCells: new Map(deepCloneJson(data.breachCells || [])),
        caravans: deepCloneJson(data.caravans || []),
        tradeMarkets: deepCloneJson(data.tradeMarkets || {}),
        nextBioSpeciesId: data.nextBioSpeciesId ?? 106,
        fogGrid: decodeFogGrid(data.fogGrid),
        tuningKeyNoiseField: new Map(deepCloneJson(data.tuningKeyNoiseField || [])),
        bossDirector,
        metaUnlockedBlueprints: new Set(data.metaUnlockedBlueprints || ['fac_pinboard']),
        runEquippedFacilities: deepCloneJson(data.runEquippedFacilities || {}),
        slainBossIdsThisRun: new Set(data.slainBossIdsThisRun || []),
        slainBossHistory: deepCloneJson(data.slainBossHistory || {}),
        legends: deepCloneJson(data.legends || []),
        caravanActive: Boolean(data.caravanActive),
        lastTectonicSummary: deepCloneJson(data.lastTectonicSummary ?? null),
        lastEraMigrations: deepCloneJson(data.lastEraMigrations || []),
        lastEraChronicle: deepCloneJson(data.lastEraChronicle || []),
        abandonedSites: deepCloneJson(data.abandonedSites || []),
        excavationTeams: deepCloneJson(data.excavationTeams || []),
        unlockedBetaGolemSummon: Boolean(data.unlockedBetaGolemSummon),
        alphaRoleCache: new Map(deepCloneJson(data.alphaRoleCache || [])),
        alphaNetworkRef: deepCloneJson(data.alphaNetworkRef || null),
        alphaNetworkTelemetry: deepCloneJson(data.alphaNetworkTelemetry || null),
        causalLedger: deepCloneJson(data.causalLedger || { nextSeq: 1, events: [] }),
        appliedExitEvents: deepCloneJson(data.appliedExitEvents || {}),
    };
    initializeSettlementMarkets(session);
    return session;
}

export function saveCampaignToStorage(session, storage, slotKey = 'ea_world_march_save_v1') {
    if (!storage || typeof storage.setItem !== 'function') {
        return { ok: false, bytes: 0, slotKey, error: 'storage_unavailable' };
    }
    const serialized = serializeCampaignSession(session);
    const json = JSON.stringify(serialized);
    storage.setItem(slotKey, json);
    return {
        ok: true,
        bytes: json.length,
        slotKey,
        eraIndex: serialized.eraIndex,
        worldYear: serialized.worldYear,
        microTick: serialized.microTick,
    };
}

export function loadCampaignFromStorage(storage, slotKey = 'ea_world_march_save_v1') {
    if (!storage || typeof storage.getItem !== 'function') {
        return { ok: false, session: null, bytes: 0, error: 'storage_unavailable' };
    }
    const raw = storage.getItem(slotKey);
    if (!raw) {
        return { ok: false, session: null, bytes: 0, error: 'slot_empty' };
    }
    const session = deserializeCampaignSession(raw);
    return {
        ok: true,
        session,
        bytes: raw.length,
        error: null,
    };
}

/**
 * 构建与 src/game_system.js RUN_SAVE_POINTS 兼容的暂存信封（不改动核心 game_system.js）。
 */
export function buildRunSaveEnvelope(session, runMeta = {}) {
    return {
        campaignMode: 'world_march',
        schemaVersion: WORLD_SAVE_SCHEMA_VERSION,
        eraIndex: session.eraIndex ?? 1,
        worldYear: session.worldYear ?? 0,
        spawnCoord: deepCloneJson(session.spawnCoord),
        runEquippedFacilities: deepCloneJson(session.runEquippedFacilities || {}),
        metaUnlockedBlueprints: session.metaUnlockedBlueprints instanceof Set
            ? Array.from(session.metaUnlockedBlueprints)
            : [],
        worldSave: serializeCampaignSession(session),
        runMeta: deepCloneJson(runMeta),
    };
}
