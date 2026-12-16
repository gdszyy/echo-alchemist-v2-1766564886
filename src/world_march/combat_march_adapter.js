import {
    CRYSTAL_TERRAIN_CONSTRAINTS,
    CRYSTAL_TERRAIN_DB,
} from '../campaign/crystal_terrain_config.js';
import { applyExitCellContract, advanceWorldMicroTick } from '../world_sim/campaign/cell_adapter.js';
import { BATTLE_COLS, ROWS_PER_WORLD_CELL } from '../world_sim/campaign/constants.js';
import {
    applyStaggerHalt,
    computeElementDamageMultiplier,
    evaluateBetaGolemHijack,
    resolveElementalReactions,
    resolveTileShockwave,
} from './enemy_element_mechanics.js';

export function mapMicroTileToCrystalTerrainType(tileType, crystalSnapshot = {}) {
    if (tileType === 'crystal_vein') {
        return crystalSnapshot.cellType === 'ALPHA' ? 'alpha_resonant_prism' : 'beta_vein_cluster';
    }
    if (tileType === 'destructible_pillar') {
        return 'stasis_vat_barrier';
    }
    if (tileType === 'ruin_wall') {
        return (crystalSnapshot.alphaDensity ?? 0) >= 0.45 ? 'self_repair_aegis_wall' : 'stasis_vat_barrier';
    }
    if (tileType === 'waystone_beacon') {
        return 'eternity_auth_pylon';
    }
    return null;
}

/**
 * 将 6×9 连续行军战场投影为与 src/combat/crystal_terrain_system.js 兼容的只读载荷。
 * 严格遵守空间防死锁守恒：最多 4 格地形实体、每行至少 2 列开放通道、绝不越过防线前 2 行、Beta 永不复活为 Alpha。
 */
export function projectMarchBoardToCombatPayload(marchEngine, enterContract = {}, opts = {}) {
    const gridTiles = marchEngine?.gridTiles || [];
    const defeatRow = Math.max(4, Number(opts.defeatRow) || 8);
    const maxTerrainRow = defeatRow - CRYSTAL_TERRAIN_CONSTRAINTS.minRowsAboveDefeatLine;
    const roundBaseHp = Math.max(8, Number(opts.roundBaseHp) || 20);
    const crystalSnapshot = enterContract.crystalSnapshot || {};

    const terrainEntities = [];
    let totalOccupiedCells = 0;

    for (let r = 0; r < gridTiles.length && r <= maxTerrainRow; r++) {
        if (totalOccupiedCells >= CRYSTAL_TERRAIN_CONSTRAINTS.maxTotalOccupiedCells) break;
        const rowTiles = gridTiles[r] || [];
        let openCols = 0;
        for (let c = 0; c < BATTLE_COLS; c++) {
            const t = rowTiles[c];
            if (t === 'open_ground' || t === 'high_ground' || t === 'low_basin' || t === 'water_channel') {
                openCols++;
            }
        }

        for (let c = 0; c < BATTLE_COLS; c++) {
            if (totalOccupiedCells >= CRYSTAL_TERRAIN_CONSTRAINTS.maxTotalOccupiedCells) break;
            if (openCols < CRYSTAL_TERRAIN_CONSTRAINTS.minOpenColsPerRow) break;

            const tileType = rowTiles[c];
            const typeId = mapMicroTileToCrystalTerrainType(tileType, crystalSnapshot);
            if (!typeId) continue;

            const cfg = CRYSTAL_TERRAIN_DB[typeId];
            if (!cfg) continue;

            const ratio = cfg.hpRatioOfRoundBase ?? 1.0;
            const maxHp = cfg.destructible ? Math.max(6, Math.round(roundBaseHp * ratio)) : 999999;

            terrainEntities.push({
                typeId,
                name: cfg.name,
                crystalPhase: cfg.crystalPhase,
                col: c,
                row: r,
                colsSpan: 1,
                rowsSpan: 1,
                collisionShape: cfg.collisionShape || 'aabb',
                destructible: Boolean(cfg.destructible),
                maxHp,
                allowBetaResurrection: false,
            });
            totalOccupiedCells++;
        }
    }

    const liveEnemies = (marchEngine?.enemies || [])
        .filter((e) => e.hp > 0)
        .map((e) => ({
            id: e.id,
            templateId: e.templateId,
            enemyElement: e.enemyElement || 'none',
            row: e.row,
            col: e.col,
            hp: e.hp,
            maxHp: e.maxHp ?? e.hp,
            isBoss: Boolean(e.isBoss || e.isEliteOrBoss),
        }));

    const flankTelegraphs = (marchEngine?.pendingFlankTelegraphs || []).map((t) => ({
        col: t.col,
        row: t.row,
        templateId: t.templateId,
        enemyElement: t.enemyElement || 'none',
    }));

    const activeBossIds = liveEnemies.filter((e) => e.isBoss).map((e) => e.templateId);
    const currentSlice = marchEngine?.forwardSliceBuffer?.[0] || null;
    const currentCoord = enterContract.worldCoord
        || currentSlice?.worldCoord
        || marchEngine?.session?.playerCoord
        || { gx: 0, gy: 0 };

    return {
        terrainEntities,
        spawnQueue: {
            liveEnemies,
            flankTelegraphs,
            zeroFirearmsEnforced: enterContract.ringId === 'ring_beta',
        },
        environmentModifiers: {
            temperature: enterContract.climateSnapshot?.temperature ?? 16,
            windSpeed: enterContract.climateSnapshot?.windSpeed ?? 0,
            hasThunderstorm: Boolean(enterContract.climateSnapshot?.hasThunderstorm),
            ionization: enterContract.crystalSnapshot?.ionization ?? 0,
            sporeMist: enterContract.crystalSnapshot?.sporeMist ?? 0,
            waterLevel: enterContract.terrainSnapshot?.waterLevel ?? 0.1,
            tuningKeyNoiseBonus: enterContract.tuningKeyNoiseBonus ?? 0,
        },
        combatTelemetry: {
            currentCoord,
            rowsAdvancedThisCell: marchEngine?.pendingCellRows ?? 0,
            rowsToClear: enterContract.rowsToClear ?? ROWS_PER_WORLD_CELL,
            cellAdvanceCount: marchEngine?.completedCellsQueue?.length ?? 0,
            mode: marchEngine?.mode || 'march_combat',
            activeBossIds,
        },
    };
}

/**
 * 在纯数据层将元素软抗性、四重元素反应、环境共振、串频劫持与零位移硬直统一结算。
 */
export function evaluateCombatHitWithWorldMechanics({
    enemy,
    projectileChannel,
    baseDamage = 10,
    envContext = {},
    boardTiles = null,
    allEnemies = [],
    battleContext = {},
}) {
    const enemyElement = enemy?.enemyElement || 'none';
    const elementMultiplier = computeElementDamageMultiplier(enemyElement, projectileChannel);
    const reactionRes = resolveElementalReactions(enemy, projectileChannel, envContext);

    const hijackResult = (enemy?.isBetaGolem || enemy?.templateId === 'beta_city_rough_golem')
        ? evaluateBetaGolemHijack(enemy, allEnemies, envContext.crystal || {})
        : { hijacked: false };

    const shouldStagger = projectileChannel === 'wind'
        || projectileChannel === 'cryo'
        || Boolean(battleContext.triggerStagger);
    const staggerResult = shouldStagger
        ? applyStaggerHalt(enemy)
        : { applied: false, mode: 'none' };

    const shockwaveResult = Array.isArray(boardTiles)
        ? resolveTileShockwave(enemy, boardTiles, allEnemies, baseDamage)
        : { shockwaveTriggered: false, affectedIds: [] };

    const finalDamage = Math.max(
        1,
        Math.round(baseDamage * elementMultiplier * (1 + (reactionRes.bonusDamageRatio || 0)))
    );

    return {
        finalDamage,
        elementMultiplier,
        reactions: reactionRes.reactions,
        bonusDamageRatio: reactionRes.bonusDamageRatio,
        stripShield: reactionRes.stripShield,
        interruptCharge: reactionRes.interruptCharge,
        extraChainHops: reactionRes.extraChainHops,
        clearSporeMistTurns: reactionRes.clearSporeMistTurns,
        hijackResult,
        staggerResult,
        shockwaveResult,
    };
}

export function buildExitContractFromCombatRun(marchEngine, combatResult = {}) {
    const completed = marchEngine?.completedCellsQueue || [];
    const fallbackCoord = marchEngine?.session?.playerCoord || { gx: 0, gy: 0 };
    const cellsTraversed = Array.isArray(combatResult.cellsTraversed) && combatResult.cellsTraversed.length > 0
        ? combatResult.cellsTraversed
        : completed.length > 0
            ? completed.map((c) => c.worldCoord || c)
            : [fallbackCoord];

    const rowsAdvanced = Number.isFinite(combatResult.rowsAdvanced)
        ? combatResult.rowsAdvanced
        : (marchEngine?.totalRowsAdvanced ?? 0);

    const pendingBosses = Array.isArray(marchEngine?.slainBossIdsPending) ? marchEngine.slainBossIdsPending : [];
    const combatBosses = Array.isArray(combatResult.slainBossIds) ? combatResult.slainBossIds : [];
    const slainBossIds = Array.from(new Set([...pendingBosses, ...combatBosses]));

    const pendingVeins = Array.isArray(marchEngine?.destroyedVeinsPending) ? marchEngine.destroyedVeinsPending : [];
    const combatVeins = Array.isArray(combatResult.destroyedCrystalVeins) ? combatResult.destroyedCrystalVeins : [];
    const destroyedCrystalVeins = [...pendingVeins, ...combatVeins];

    const timeSliceTicks = Number.isFinite(combatResult.timeSliceTicks)
        ? combatResult.timeSliceTicks
        : Math.max(1, completed.length || Math.floor(rowsAdvanced / ROWS_PER_WORLD_CELL));

    return {
        worldCoord: cellsTraversed[cellsTraversed.length - 1] || fallbackCoord,
        cellsTraversed,
        rowsAdvanced,
        slainBossIds,
        destroyedCrystalVeins,
        timeSliceTicks,
    };
}

export function commitCombatRunToSession(session, marchEngine, combatResult = {}) {
    const exitContract = buildExitContractFromCombatRun(marchEngine, combatResult);
    const applied = applyExitCellContract(session, exitContract, advanceWorldMicroTick);
    if (marchEngine && Array.isArray(marchEngine.completedCellsQueue)) {
        marchEngine.completedCellsQueue = [];
    }
    if (marchEngine && Array.isArray(marchEngine.slainBossIdsPending)) {
        marchEngine.slainBossIdsPending = [];
    }
    if (marchEngine && Array.isArray(marchEngine.destroyedVeinsPending)) {
        marchEngine.destroyedVeinsPending = [];
    }
    return {
        exitContract,
        ...applied,
    };
}
