import { CELL_TYPE } from '../cell.js';
import { severAlphaCrystal, suspendDisconnectedAlpha } from '../crystal_layer.js';
import { openAlphaBreach } from './fog_clues_legend.js';
import {
    BATTLE_TILE_TYPES,
    ROWS_PER_WORLD_CELL,
    WORLD_SIZE,
} from './constants.js';
import { classifyRingId } from './island_canon_init.js';
import {
    decayTuningKeyNoise,
    markVisited,
    observeEmergentWorldEvents,
    spawnPeriodicAdaptiveBio,
} from './fog_clues_legend.js';
import { syncSettlementsFromGrid } from './island_canon_init.js';
import { getCellCrystalComposition, stepProgressiveBetaMining as mineBetaVeins } from './crystal_mining.js';
import { advanceSiteRevealState, stepExcavationTeams } from './knowledge_and_legends.js';
import { recordCausalEvent } from './causal_chronicle.js';
import { computeAlphaNetworkSnapshot } from './alpha_network_telemetry.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Mining can expose a new Alpha deposit, but the old mineral remains a separate object.
export function stepProgressiveBetaMining(worldState) {
    const engine = worldState.engine;
    const minerals = new Map();
    for (const row of engine.grid) for (const cell of row) {
        if (cell.exists && cell.crystalState === CELL_TYPE.BETA) {
            minerals.set(`${cell.x},${cell.y}`, {
                storedEnergy: cell.storedEnergy,
                mantleEnergy: cell.mantleEnergy,
                severedCrystal: cell.severedCrystal,
            });
        }
    }
    const result = mineBetaVeins(worldState);
    for (const [key, original] of minerals) {
        const [x, y] = key.split(',').map(Number);
        const cell = engine.grid[y][x];
        if (cell.crystalState !== CELL_TYPE.ALPHA) continue;
        const source = engine.getNeighbors(x, y).find(neighbor => neighbor.crystalState === CELL_TYPE.ALPHA
            && !neighbor.dormantTicks && neighbor.storedEnergy > 0 && !minerals.has(`${neighbor.x},${neighbor.y}`));
        const events = worldState.causalLedger?.events || [];
        const event = [...events].reverse().find(entry => entry.category === 'beta_mining_breakthrough'
            && entry.coord?.gx === x && entry.coord?.gy === y);
        if (!source) {
            cell.crystalState = CELL_TYPE.BETA;
            Object.assign(cell, original);
            if (event) events.splice(events.indexOf(event), 1);
            result.alphaBreakthroughs--;
            continue;
        }
        const deposit = worldState.crystalDeposits.get(key);
        const serial = (deposit.depositionSerial || 0) + 1;
        const mineralId = deposit.mineralId || `mineral:${worldState.seed}:${key}:${serial}`;
        const alphaId = `alpha:${worldState.seed}:${key}:${serial}`;
        deposit.mineralRemnants ??= [];
        deposit.mineralRemnants.push({ id: mineralId, betaFraction: deposit.betaFraction, state: CELL_TYPE.BETA });
        deposit.mineralId = null;
        deposit.alphaDepositId = alphaId;
        deposit.depositionSerial = serial;
        const energy = Math.min(10, source.storedEnergy);
        source.storedEnergy -= energy;
        cell.storedEnergy = energy;
        cell.mantleEnergy = original.mantleEnergy;
        cell.severedCrystal = false;
        cell.dormantTicks = 0;
        if (event) {
            Object.assign(event.evidence, { mineralId, alphaDepositId: alphaId, sourceCoord: { gx: source.x, gy: source.y } });
            event.story = `活源在 (${x},${y}) 的采掘界面形成新晶体 ${alphaId}，原矿 ${mineralId} 仍为 Beta。`;
        }
    }
    return result;
}

/**
 * 纯只读推断 Alpha 晶石功能相（绝不向底层 cell 写入任何属性）。
 * @param {import('../engine.js').SimulationEngine} engine
 * @param {number} gx
 * @param {number} gy
 * @returns {'collector'|'conduit'|'reservoir'|'frontier'|'dormant'|'generic'|null}
 */
export function inferAlphaRole(engine, gx, gy) {
    const cell = engine.grid[gy]?.[gx];
    if (!cell || cell.crystalState !== CELL_TYPE.ALPHA) return null;
    if ((cell.dormantTicks ?? 0) > 0) return 'dormant';
    const maxE = engine.params?.maxCrystalEnergy ?? 100;
    const energyRatio = (cell.storedEnergy ?? 0) / maxE;
    if ((cell.mantleSourceStrength ?? 0) > 0 || cell.isAbsorbing) return 'collector';

    const hasOutflow = (cell.energyFlow?.length ?? 0) > 0;
    let hasInflow = false;
    let hasEmptyOrBioNeighbor = false;
    const neighbors = typeof engine.getNeighbors === 'function' ? engine.getNeighbors(gx, gy) : [];
    for (const n of neighbors) {
        if (!n || !n.exists) continue;
        if (n.crystalState === CELL_TYPE.EMPTY || n.crystalState === CELL_TYPE.BIO) {
            hasEmptyOrBioNeighbor = true;
        } else if (
            n.crystalState === CELL_TYPE.ALPHA &&
            Array.isArray(n.energyFlow) &&
            n.energyFlow.some((f) => f.x === gx && f.y === gy)
        ) {
            hasInflow = true;
        }
    }

    if ((hasOutflow && hasInflow) || cell.hasThunderstorm || (cell.crystalClimateCharge ?? 0) >= 0.55) {
        return 'conduit';
    }
    if (energyRatio >= 0.72) return 'reservoir';
    if (hasEmptyOrBioNeighbor && energyRatio > 0.18) return 'frontier';
    if (energyRatio <= 0.18) return 'dormant';
    return 'generic';
}

/**
 * 带滞回防抖的 Alpha 6 相解析（防抖状态存于 worldState.alphaRoleCache，绝不写入 Cell）。
 */
export function resolveDebouncedAlphaRole(worldState, gx, gy) {
    const rawRole = inferAlphaRole(worldState.engine, gx, gy);
    if (!rawRole || rawRole === 'dormant') return rawRole;
    return worldState.alphaRoleCache?.get(`${gx},${gy}`)?.role ?? rawRole;
}

function updateAlphaRole(worldState, gx, gy, holdTicks = 2) {
    const rawRole = inferAlphaRole(worldState.engine, gx, gy);
    if (!(worldState.alphaRoleCache instanceof Map)) {
        worldState.alphaRoleCache = new Map();
    }
    const key = `${gx},${gy}`;
    if (!rawRole) {
        worldState.alphaRoleCache.delete(key);
        return null;
    }

    // 休眠态立即显影，不延迟
    if (rawRole === 'dormant') {
        const entry = { role: 'dormant', pendingRole: null, pendingCount: 0 };
        worldState.alphaRoleCache.set(key, entry);
        return 'dormant';
    }

    const existing = worldState.alphaRoleCache.get(key);
    if (!existing) {
        worldState.alphaRoleCache.set(key, { role: rawRole, pendingRole: null, pendingCount: 0 });
        return rawRole;
    }

    if (existing.role === rawRole) {
        existing.pendingRole = null;
        existing.pendingCount = 0;
        return existing.role;
    }

    if (existing.pendingRole === rawRole) {
        existing.pendingCount += 1;
    } else {
        existing.pendingRole = rawRole;
        existing.pendingCount = 1;
    }

    if (existing.pendingCount >= Math.max(1, holdTicks)) {
        existing.role = rawRole;
        existing.pendingRole = null;
        existing.pendingCount = 0;
    }
    return existing.role;
}

function resolveBiomeAndGround(ringId, cell) {
    if (ringId === 'ring_core') {
        return { biomeId: 'core_sanctum_plaza', groundType: 'alloy_slab' };
    }
    if (ringId === 'ring_coast') {
        return {
            biomeId: cell.terrainElevation < 0.25 ? 'coast_salt_reef' : 'coast_rail_pier',
            groundType: cell.terrainElevation < 0.25 ? 'shallow_water' : 'alloy_slab',
        };
    }
    if (ringId === 'ring_beta') {
        return {
            biomeId: (cell.x + cell.y) % 4 === 0 ? 'beta_subcity_ruin' : 'beta_fossil_basin',
            groundType: (cell.x + cell.y) % 5 === 0 ? 'alloy_slab' : 'beta_crust',
        };
    }
    if (ringId === 'ring_alpha') {
        return {
            biomeId: cell.hasThunderstorm ? 'alpha_conduit_gorge' : 'alpha_crystal_field',
            groundType: 'crystal_glass',
        };
    }
    const elev = cell.terrainElevation ?? 0.4;
    const temp = cell.temperature ?? 16;
    const basin = cell.terrainBasinDepth ?? 0;
    if (elev >= 0.72 || temp < 2) {
        return { biomeId: 'outer_alpine_ridge', groundType: 'ash_silt' };
    }
    if (basin > 0.12 && temp >= 22) {
        return { biomeId: 'outer_warm_basin', groundType: 'loam' };
    }
    if (elev <= 0.24) {
        return { biomeId: 'outer_rift_valley', groundType: 'loam' };
    }
    if (temp > 28) {
        return { biomeId: 'outer_ash_ridge', groundType: 'ash_silt' };
    }
    return {
        biomeId: basin > 0.2 ? 'outer_riverbank' : 'outer_scrub',
        groundType: 'loam',
    };
}

function resolveEnemyPoolAndFaction(ringId, cell) {
    if (ringId === 'ring_core') {
        return {
            factionId: 'core_automaton',
            tribeId: null,
            enemyPoolIds: ['core_aegis_drone', 'core_archive_sentinel'],
        };
    }
    if (ringId === 'ring_coast') {
        return {
            factionId: 'coast_quarantine',
            tribeId: null,
            enemyPoolIds: ['coast_quarantine_skiff', 'coast_salt_crawler'],
        };
    }
    if (ringId === 'ring_beta') {
        // 100% 严守内环零枪械远程铁律：仅含冷兵器/异种部落/投石/魔石人模板
        const isXeno = (cell.x + cell.y) % 2 === 0;
        return {
            factionId: isXeno ? 'xeno_tribe' : 'beta_citadel',
            tribeId: isXeno ? 'xeno_silicon_claw' : null,
            enemyPoolIds: isXeno
                ? ['beta_xeno_spear_skirmisher', 'beta_xeno_carapace_brute']
                : ['beta_halberd_guard', 'beta_siege_catapult', 'beta_ward_golem'],
        };
    }
    if (ringId === 'ring_alpha') {
        return {
            factionId: 'alpha_swarm',
            tribeId: null,
            enemyPoolIds: ['alpha_crystal_stalker', 'alpha_arc_wisp'],
        };
    }
    return {
        factionId: 'outer_militia',
        tribeId: null,
        enemyPoolIds: ['outer_slag_crawler', 'outer_ash_hound'],
    };
}

/**
 * 纯只读投影：将底层 SimulationEngine.grid[gy][gx] 与战役层设施/聚落/迷雾/Boss 态投影为标准 WorldCellRecord。
 * 严禁写入底层 cell。
 */
export function projectWorldCellRecord(worldState, gx, gy) {
    const cell = worldState.engine.grid[gy]?.[gx];
    if (!cell) {
        throw new RangeError(`WorldCoord out of bounds: (${gx}, ${gy})`);
    }
    const ringId = classifyRingId(gx, gy, cell.exists);
    const fogState = worldState.fogGrid?.[gy]?.[gx] ?? 'unexplored';

    const settlement = worldState.settlements.find(
        (s) => s.isActive && s.coord.gx === gx && s.coord.gy === gy
    ) || null;

    const facilitiesHere = worldState.facilities.filter(
        (f) => f.coord.gx === gx && f.coord.gy === gy && !f.isSuperseded
    );

    const bossPresenceIds = worldState.bossDirector
        ? worldState.bossDirector.getActiveBossesAt(gx, gy)
        : [];

    let cellMode = 'wild_march';
    if (settlement) {
        cellMode = 'settlement_town';
    } else if (ringId === 'ring_core') {
        cellMode = 'core_sanctum';
    } else if (bossPresenceIds.some((id) => id === 'boss_chimera' || id === 'boss_custos' || id === 'boss_devourer')) {
        cellMode = 'rift_gate';
    } else if (facilitiesHere.length > 0) {
        cellMode = 'ruin_site';
    }

    const { biomeId, groundType } = resolveBiomeAndGround(ringId, cell);
    const waterLevel = groundType === 'shallow_water'
        ? 0.68
        : ringId === 'ring_outer' && cell.terrainBasinDepth > 0.25
            ? 0.48
            : 0.12;

    const maxE = worldState.engine.params?.maxCrystalEnergy ?? 100;
    const alphaRole = worldState.alphaRoleCache instanceof Map
        ? resolveDebouncedAlphaRole(worldState, gx, gy)
        : inferAlphaRole(worldState.engine, gx, gy);
    const alphaDensity = cell.crystalState === CELL_TYPE.ALPHA && !(cell.dormantTicks > 0)
        ? clamp((cell.storedEnergy ?? 0) / maxE, 0.1, 1)
        : 0;
    const betaDensity = cell.crystalState === CELL_TYPE.BETA
        ? 0.65
        : ringId === 'ring_beta'
            ? 0.45
            : 0.08;
    const ionization = clamp(
        alphaDensity * 0.55 +
            (cell.crystalClimateCharge ?? 0) * 0.35 +
            (cell.hasThunderstorm ? 0.25 : 0),
        0,
        1
    );
    const seismicPulse = clamp(
        ((cell.mantleSourceStrength ?? 0) / 25) * 0.55 +
            ((cell.mantleEnergy ?? 0) / 100) * 0.3 +
            ((cell.humanEnergyDrain ?? 0) > 0 ? 0.2 : 0),
        0,
        1
    );
    const sporeMist = alphaRole === 'frontier' ? 0.78 : ringId === 'ring_alpha' ? 0.28 : 0.05;

    const { factionId, tribeId, enemyPoolIds } = resolveEnemyPoolAndFaction(ringId, cell);
    const noiseBonus = worldState.tuningKeyNoiseField?.get(`${gx},${gy}`)?.intensity ?? 0;
    const baseThreat = ringId === 'ring_core' ? 9 : ringId === 'ring_beta' ? 7 : ringId === 'ring_alpha' ? 5 : 2;
    const threatLevel = clamp(Number((baseThreat + alphaDensity * 2 + noiseBonus).toFixed(2)), 0, 10);

    const primarySite = facilitiesHere[0] || null;
    const npcIds = settlement ? [...settlement.npcIds] : [];

    return {
        worldCoord: { gx, gy },
        worldClock: {
            seed: worldState.seed,
            eraIndex: worldState.eraIndex ?? 1,
            worldYear: worldState.worldYear ?? 0,
            microTick: worldState.microTick ?? 0,
            simulationStep: worldState.engine.timeStep ?? 0,
        },
        ringId,
        cellMode,
        fogState,
        terrain: {
            biomeId,
            altitude: cell.terrainElevation ?? 0,
            slope: cell.terrainSlope ?? 0,
            groundType,
            waterLevel,
            basinDepth: cell.terrainBasinDepth ?? 0,
            moveCost: cell.terrainMoveCost ?? 1,
        },
        climate: {
            temperature: cell.temperature ?? 20,
            humidityIndex: clamp(0.35 + (cell.verticalMotion ?? 0) * 0.4 - (cell.terrainSlope ?? 0) * 0.15, 0, 1),
            windX: cell.windX ?? 0,
            windY: cell.windY ?? 0,
            windSpeed: Number(Math.hypot(cell.windX ?? 0, cell.windY ?? 0).toFixed(3)),
            verticalMotion: cell.verticalMotion ?? 0,
            climatePotential: cell.climatePotential ?? 0,
            crystalClimateCharge: cell.crystalClimateCharge ?? 0,
            hasThunderstorm: Boolean(cell.hasThunderstorm),
        },
        crystal: {
            cellType: cell.crystalState,
            alphaRole,
            alphaDensity,
            betaDensity,
            ...getCellCrystalComposition(worldState, gx, gy),
            ionization,
            seismicPulse,
            sporeMist,
        },
        ecology: {
            factionId,
            tribeId,
            enemyPoolIds,
            threatLevel,
            bossPresenceIds,
        },
        site: {
            ruinId: primarySite ? primarySite.uid : null,
            ruinRevealState: primarySite ? primarySite.ruinRevealState : 'unknown_fog',
            ruinStratum: primarySite ? primarySite.ruinStratum : 0,
            facilityIds: facilitiesHere.map((f) => f.uid),
            npcIds,
            settlementId: settlement ? settlement.settlementId : null,
        },
    };
}

function buildMicroTerrainWeights(record) {
    /** @type {Record<string, number>} */
    const weights = {};
    for (const tile of BATTLE_TILE_TYPES) {
        weights[tile] = 0.05;
    }
    weights.open_ground = 0.45;
    if (record.terrain.waterLevel > 0.4) weights.water_channel = 0.22;
    if (record.terrain.altitude > 0.65) weights.high_ground = 0.18;
    if (record.terrain.basinDepth > 0.3) weights.low_basin = 0.16;
    if (record.crystal.cellType === CELL_TYPE.ALPHA || record.crystal.cellType === CELL_TYPE.BETA) {
        weights.crystal_vein = 0.2;
    }
    if (record.site.ruinStratum > 0) {
        weights.ruin_wall = 0.15;
        weights.destructible_pillar = 0.12;
    }
    return weights;
}

/**
 * 01 -> 02 入口切换契约：
 * - settlement_town 且 !isUnderSiege -> 直接进入独立城镇页面；
 * - 其余或围城插曲 -> 下发 EnterCellContract 给连续行军引擎。
 */
export function buildEnterCellContract(worldState, gx, gy) {
    const rec = projectWorldCellRecord(worldState, gx, gy);
    if (rec.cellMode === 'settlement_town') {
        const settlement = worldState.settlements.find((s) => s.settlementId === rec.site.settlementId);
        if (settlement && !settlement.isUnderSiege) {
            return {
                mode: 'settlement_town',
                worldCoord: rec.worldCoord,
                worldClock: rec.worldClock,
                settlement,
            };
        }
    }

    const noiseBonus = worldState.tuningKeyNoiseField?.get(`${gx},${gy}`)?.intensity ?? 0;
    const adjacentSettlementSupport = worldState.settlements.some(
        (s) => s.isActive && Math.max(Math.abs(s.coord.gx - gx), Math.abs(s.coord.gy - gy)) <= 1
    );

    return {
        mode: 'march_combat',
        worldCoord: rec.worldCoord,
        worldClock: rec.worldClock,
        ringId: rec.ringId,
        cellMode: rec.cellMode === 'settlement_town' ? 'wild_march' : rec.cellMode,
        rowsToClear: ROWS_PER_WORLD_CELL,
        climateSnapshot: rec.climate,
        crystalSnapshot: rec.crystal,
        terrainSnapshot: rec.terrain,
        microTerrainWeights: buildMicroTerrainWeights(rec),
        enemyPoolIds: rec.ecology.enemyPoolIds,
        threatLevel: rec.ecology.threatLevel,
        bossPresenceIds: rec.ecology.bossPresenceIds,
        tuningKeyNoiseBonus: noiseBonus,
        adjacentSettlementSupport,
    };
}

/**
 * 02 -> 01 出口回传契约：推进微时间片、标记踏足格子、登记击杀 Boss 与开洞状态。
 */
export function applyExitCellContract(worldState, exitContract, stepMicroTickFn) {
    const eventId = exitContract.eventId;
    if (eventId && worldState.appliedExitEvents?.[eventId]) {
        return { ...worldState.appliedExitEvents[eventId], duplicate: true };
    }
    const traversed = exitContract.cellsTraversed?.length
        ? exitContract.cellsTraversed
        : [exitContract.worldCoord];

    for (const c of traversed) {
        if (c.gx >= 0 && c.gx < WORLD_SIZE && c.gy >= 0 && c.gy < WORLD_SIZE) {
            markVisited(worldState, c);
            advanceSiteRevealState(worldState, c, 'rumored', 'player_visit');
            worldState.playerCoord = { gx: c.gx, gy: c.gy };
        }
    }

    if (Array.isArray(exitContract.slainBossIds) && worldState.bossDirector) {
        for (const bossId of exitContract.slainBossIds) {
            worldState.bossDirector.recordBossSlain(worldState, bossId);
        }
    }

    let severedVeinsCount = 0;
    if (Array.isArray(exitContract.destroyedCrystalVeins)) {
        for (const vein of exitContract.destroyedCrystalVeins) {
            const c = vein?.worldCoord || vein;
            const gx = Math.floor(c?.gx ?? c?.x ?? -1);
            const gy = Math.floor(c?.gy ?? c?.y ?? -1);
            if (gx < 0 || gx >= WORLD_SIZE || gy < 0 || gy >= WORLD_SIZE) continue;
            const cell = worldState.engine?.grid?.[gy]?.[gx];
            if (severAlphaCrystal(cell)) {
                suspendDisconnectedAlpha(worldState.engine, cell);
                openAlphaBreach(worldState, { gx, gy });
                severedVeinsCount++;
                recordCausalEvent(worldState, {
                    category: 'player_vein_severed',
                    coord: { gx, gy },
                    summary: `玩家于 (${gx},${gy}) 切断 Alpha 晶脉，晶体退出活网并进入休眠`,
                });
            }
        }
    }

    const ticks = exitContract.timeSliceTicks ?? Math.floor((exitContract.rowsAdvanced || 0) / ROWS_PER_WORLD_CELL);
    for (let i = 0; i < ticks; i++) {
        stepMicroTickFn(worldState);
    }

    worldState.alphaNetworkTelemetry = computeAlphaNetworkSnapshot(worldState);

    const receipt = {
        ticksAdvanced: ticks,
        microTick: worldState.microTick,
        playerCoord: { ...worldState.playerCoord },
        severedVeinsCount,
        alphaNetworkTelemetry: worldState.alphaNetworkTelemetry,
    };
    if (eventId) {
        worldState.appliedExitEvents ??= {};
        worldState.appliedExitEvents[eventId] = receipt;
    }
    return receipt;
}

/**
 * 推进 1 次世界微时间片（引擎演化 -> 同步网格真实聚落 -> 定期适应性生物 -> 噪声衰减 -> Boss 迁徙 -> 自动涌现观察与商队）。
 */
export function advanceWorldMicroTick(worldState) {
    const prevActiveCities = (worldState.settlements || []).filter((s) => s.isActive && s.livingWitnessCount > 0);
    worldState.microTick = (worldState.microTick || 0) + 1;
    worldState.engine.update();
    for (let y = 0; y < worldState.engine.height; y++) {
        for (let x = 0; x < worldState.engine.width; x++) {
            const cell = worldState.engine.grid[y][x];
            if (cell.crystalState === CELL_TYPE.ALPHA || worldState.alphaRoleCache?.has(`${x},${y}`)) {
                updateAlphaRole(worldState, x, y);
            }
        }
    }
    stepProgressiveBetaMining(worldState);
    stepExcavationTeams(worldState);
    worldState.settlements = syncSettlementsFromGrid(worldState.engine, worldState.settlements);
    spawnPeriodicAdaptiveBio(worldState);
    decayTuningKeyNoise(worldState);
    if (worldState.bossDirector) {
        worldState.bossDirector.stepBossMigration(worldState, projectWorldCellRecord);
    }
    observeEmergentWorldEvents(worldState, prevActiveCities);
    worldState.alphaNetworkTelemetry = computeAlphaNetworkSnapshot(worldState);
    return worldState.microTick;
}
