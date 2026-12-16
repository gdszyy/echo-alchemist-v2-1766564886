import { CONFIG } from '../config.js';
import { calcCampaignRoundBaseEnemyHp } from '../combat/damage_calc.js';
import { createTerrainEntity, getTerrainGridMetrics } from '../combat/crystal_terrain_system.js';
import { Enemy } from '../entities/enemy.js';
import { CELL_TYPE } from '../world_sim/cell.js';
import { createSeededRandom } from '../world_sim/rng.js';
import { BATTLE_COLS, BATTLE_VISIBLE_ROWS, BOSS_IDS } from '../world_sim/campaign/constants.js';
import {
    buildEnterCellContract,
    createCampaignWorldSession,
    deserializeCampaignSession,
    loadCampaignFromStorage,
    saveCampaignToStorage,
} from '../world_sim/campaign/campaign_world_session.js';
import { ContinuousMarchEngine, DEFENSE_LINE_ROW } from '../world_march/continuous_march_engine.js';
import { commitCombatRunToSession, projectMarchBoardToCombatPayload } from '../world_march/combat_march_adapter.js';
import { reconcileSettlementPurchases } from '../world_march/settlement_town_adapter.js';
import { CAMPAIGN_META_STORAGE_KEY, getCampaignMetaState, isCampaign100fMode, syncCampaignExtractCheckpoint } from './campaign_meta_economy.js';

const MARCH_CHECKPOINT_VERSION = 2;
const RUN_STATE_STORAGE_KEY = 'echo_alchemist_run_state';
const MARCH_RUNTIME_FIELDS = [
    'worldSession', 'marchEngine', '_campaignMarchRuntime', 'marchCombatPayload', 'campaignMarchEngine',
];
const DIRECTIONS = [[1, 0], [0, -1], [0, 1], [-1, 0]];
const FALLBACK_BOSS_NAMES = Object.freeze({
    boss_watermill_warden: '水磨站守卫',
    boss_outpost_automaton: '哨塔自动机',
    boss_slag_forger: '熔渣锻匠',
    boss_tribe_chieftain: '硅甲大酋长·卡拉克',
    boss_resonance_behemoth: '共振晶甲巨兽',
    boss_hijacked_golem: '失控巨型守城魔石人',
    boss_quarantine_leviathan: '孤礁检疫巨械·塞壬',
});
const MARCH_FIELDS = [
    'turnCount', 'startRound', 'mode', 'activeSettlement', 'workshopCoord', 'workshopCampType',
    'currentRingId', 'gridTiles', 'gridWorldCoords', 'enemies', 'detachedFollowerIds', 'groundDrops', 'collectedDrops', 'pendingFlankTelegraphs',
    'forwardSliceBuffer', 'momentumPrepBonus', 'campPrepEffects', 'prepEraIndex', 'skipNextFlankTelegraph',
    'furnaceHeatReady', 'totalRowsAdvanced', 'pendingCellRows', 'completedCellsQueue', 'prevRow7Mask',
    'slainBossIdsPending', 'destroyedVeinsPending', '_nextEntityId',
];

const coordKey = ({ gx, gy }) => `${gx},${gy}`;
const getCell = (session, coord) => session.engine.grid[coord?.gy]?.[coord?.gx];
const isAlive = enemy => enemy && enemy.active !== false && enemy.hp > 0;

// 现有 60×60 账本负责坐标，主循环只在没有玩家路线时寻找下一格，不预生成整条路上的迁徙敌人。
function findAutomaticNextCell(session, from) {
    const towns = new Set(session.settlements.filter(t => t.isActive && !t.isUnderSiege).map(t => coordKey(t.coord)));
    const goals = new Set(Object.values(session.bossDirector.placements)
        .filter(b => b.active && !towns.has(coordKey(b.coord)))
        .map(b => coordKey(b.coord)));
    const queue = [{ coord: from, firstStep: null }];
    const visited = new Set([coordKey(from)]);
    let fallback = null;
    for (let i = 0; i < queue.length; i++) {
        const { coord, firstStep } = queue[i];
        if (firstStep && goals.has(coordKey(coord))) return firstStep;
        if (firstStep && session.fogGrid?.[coord.gy]?.[coord.gx] !== 'visited') fallback ??= firstStep;
        for (const [dx, dy] of DIRECTIONS) {
            const next = { gx: coord.gx + dx, gy: coord.gy + dy };
            const key = coordKey(next);
            if (visited.has(key) || !getCell(session, next)?.exists) continue;
            visited.add(key);
            queue.push({ coord: next, firstStep: firstStep || next });
        }
    }
    return fallback || queue[1]?.firstStep || null;
}

function attachRuntime(game, session, round, randomDraws = 0) {
    const seed = `${session.seed}:march:${session.eraIndex}`;
    const engine = new ContinuousMarchEngine({ session, seed, round });
    const random = createSeededRandom(seed);
    for (let i = 0; i < randomDraws; i++) random();
    const runtime = {
        engine, randomDraws, autoRoute: true, lastSteppedRound: null,
        rowOrigins: Array(BATTLE_VISIBLE_ROWS).fill(null),
        terrainByKey: new Map(), warnedVeinCoords: new Set(),
    };
    engine.rng = () => {
        runtime.randomDraws++;
        return random();
    };
    session.round = round;
    // 两组名字指向同一会话，供现有 WP-2/3/4 消费者使用。跨世仍由 WP-2 结算。
    game.worldSession = game.campaignWorldSession = session;
    game.marchEngine = game.campaignMarchEngine = engine;
    game._campaignMarchRuntime = runtime;
    game.marchCombatPayload = null;
    return runtime;
}

export function initializeCampaignMarchRuntime(game, { session, routeCoords = [], autoRoute = true, round = game?.round || 1 } = {}) {
    if (!isCampaign100fMode(game)) return null;
    if (game._campaignMarchRuntime) return game.marchEngine;
    let world = session || game.worldSession || game.campaignWorldSession;
    if (!world) {
        const account = getCampaignMetaState(game);
        world = account.worldSave ? deserializeCampaignSession(account.worldSave) : createCampaignWorldSession();
    }
    const runtime = attachRuntime(game, world, round);
    runtime.autoRoute = autoRoute;
    enqueueCampaignMarchRoute(game, routeCoords);
    return runtime.engine;
}

export function enqueueCampaignMarchRoute(game, routeCoords = []) {
    if (!isCampaign100fMode(game) || !game.marchEngine) return 0;
    const route = routeCoords.filter(coord => Number.isInteger(coord?.gx) && Number.isInteger(coord?.gy)
        && getCell(game.worldSession, coord)?.exists);
    game.marchEngine.enqueueRouteCells(route.map(({ gx, gy }) => ({ gx, gy })));
    return route.length;
}

function refillRoute(game) {
    const engine = game.marchEngine;
    if (engine.forwardSliceBuffer.length || !game._campaignMarchRuntime.autoRoute) return;
    const session = game.worldSession;
    const next = findAutomaticNextCell(session, engine.workshopCoord || session.playerCoord);
    if (next) enqueueCampaignMarchRoute(game, [next]);
}

function flushCombatEvents(game, arrival = null) {
    const { marchEngine: engine, worldSession: session } = game;
    if (!engine || !session || (!arrival && !engine.slainBossIdsPending.length && !engine.destroyedVeinsPending.length)) return null;
    // 行军本身已在每满 18 行时推进世界。独立战果回写不能用出口适配器的默认时间片。
    return commitCombatRunToSession(session, engine, {
        cellsTraversed: [arrival || session.playerCoord], rowsAdvanced: 0, timeSliceTicks: 0,
    });
}

export function recordCampaignBossDefeated(game, enemy) {
    if (!isCampaign100fMode(game) || !game.marchEngine) return false;
    if (!enemy || enemy.type !== 'boss' || enemy.active !== false || !(enemy.hp <= 0)) return false;
    const type = enemy.marchTemplateId || enemy.bossType;
    if (typeof type !== 'string') return false;
    const bossId = type === 'mikro' ? 'boss_micro' : type.startsWith('boss_') ? type : `boss_${type}`;
    if (!BOSS_IDS.includes(bossId)) return false;
    if (!enemy.marchBossEncounterId) {
        // Arena checkpoints rebuild Enemy separately. Reattach the saved encounter before the loot event.
        const entry = game.marchEngine.enemies.find(item =>
            item.isBoss && item.id === enemy.marchEnemyId && item.templateId === bossId);
        if (entry?.worldBossKey) enemy.marchBossEncounterId = entry.worldBossKey;
    }
    if (bossId === 'boss_arche') {
        const placement = game.worldSession.bossDirector?.placements?.boss_arche;
        const encounter = game.marchEngine.enemies.find(item => item.isBoss
            && item.id === enemy.marchEnemyId && item.templateId === bossId
            && item.worldBossKey === enemy.marchBossEncounterId);
        const coord = placement?.coord;
        if (!placement?.active || placement.ringId !== 'ring_core' || coord?.gx !== 30 || coord?.gy !== 30
            || enemy.marchBossEncounterId !== `boss_arche@${coord.gx},${coord.gy}`
            || !encounter || !(game.enemies || []).includes(enemy)) return false;
    }
    if (game.worldSession.slainBossIdsThisRun.has(bossId)) return false;
    game.marchEngine.recordBossDefeated(bossId);
    for (const slice of game.marchEngine.forwardSliceBuffer) {
        if (!slice.bossIds?.includes(bossId)) continue;
        slice.bossIds = slice.bossIds.filter(id => id !== bossId);
        slice.spawns = slice.spawns.filter(spawn => spawn.templateId !== bossId);
        if (!slice.spawns.some(spawn => spawn.isBoss)) slice.brakeTag = 'none';
    }
    flushCombatEvents(game);
    if (bossId === 'boss_arche' && game.worldSession.slainBossIdsThisRun.has(bossId)) {
        enemy._legalCampaignArcheKill = true;
    }
    return true;
}

export function recordCampaignCrystalVeinDestroyed(game, terrain, hitResult) {
    if (!isCampaign100fMode(game) || !game.marchEngine || !terrain?.marchVein) return false;
    if (!hitResult?.destroyed && !hitResult?.overloaded && !hitResult?.severedNetwork) return false;
    const worldCoord = terrain.marchWorldCoord;
    if (getCell(game.worldSession, worldCoord)?.crystalState !== CELL_TYPE.ALPHA) return false;
    game.marchEngine.recordCrystalVeinDestroyed({ worldCoord, col: terrain.col, row: terrain.row });
    flushCombatEvents(game);
    return true;
}

function adoptLiveEnemies(game, metrics, skipMarchMovement = false) {
    const engine = game.marchEngine;
    const previous = new Map(engine.enemies.map(enemy => [enemy.id, enemy]));
    engine.enemies = (game.enemies || []).filter(isAlive).map(enemy => {
        enemy.marchEnemyId ??= `arena_${engine._nextEntityId++}`;
        const prior = previous.get(enemy.marchEnemyId);
        if (enemy.type === 'boss' && prior?.worldBossKey) enemy.marchBossEncounterId ??= prior.worldBossKey;
        const col = (enemy.pos.x - metrics.left) / metrics.cellW - 0.5;
        // Bosses in their entrance animation are logically already at the landing position.
        const y = enemy._pendingEntrance || enemy.entranceTimer > 0 ? enemy.dropTargetY : enemy.pos.y;
        return {
            ...prior,
            id: enemy.marchEnemyId,
            templateId: enemy.marchTemplateId || enemy.bossType || prior?.templateId || 'arena_enemy',
            worldBossKey: enemy.marchBossEncounterId ?? prior?.worldBossKey,
            enemyElement: enemy.marchEnemyElement || prior?.enemyElement || 'none',
            hp: enemy.hp,
            maxHp: enemy.maxHp,
            row: Math.max(0, (y - metrics.topY) / metrics.cellH),
            col: Math.max(0, Math.min(BATTLE_COLS - 1, Math.round(col))),
            isBoss: enemy.type === 'boss',
            // 现有 Arena 已执行敌人行动。行军只叠加卷轴平移，不再额外走半格。
            staggered: skipMarchMovement || Boolean(prior?.staggered),
        };
    });
}

function createLiveEnemy(game, entry, metrics, round) {
    const bossKey = entry.templateId === 'boss_micro' ? 'mikro' : entry.templateId?.replace(/^boss_/, '');
    const isBigBoss = entry.templateId === 'boss_arche' || entry.templateId === 'boss_ouroboros';
    const useBossFactory = entry.isBoss && CONFIG.balance.bossConfigs[bossKey];
    let enemy = useBossFactory ? game.spawn_spawnBoss?.(bossKey, isBigBoss) : null;
    if (!enemy) {
        const x = metrics.left + (entry.col + 0.5) * metrics.cellW;
        const y = metrics.topY + entry.row * metrics.cellH;
        enemy = new Enemy(x, y, metrics.cellW, metrics.cellH, entry.hp, entry.maxHp, entry.isBoss ? 'boss' : 'normal', [], game);
        if (entry.isBoss) {
            enemy.bossType = bossKey;
            enemy.bossName = FALLBACK_BOSS_NAMES[entry.templateId] || '晶石首领';
            enemy.isBigBoss = isBigBoss;
            enemy._moveInterval = 3;
            enemy._moveCooldown = 0;
            enemy._pendingEntrance = true;
            enemy._entranceStartY = y - metrics.cellH;
            enemy.dropTargetY = y;
            enemy.initSprite?.();
        }
        game.enemies.push(enemy);
    } else {
        // 使用现有可玩的 Boss 行为与演出。数值使用行军派生 HP，不再叠加旧峰值表。
        enemy.hp = enemy.displayHp = enemy.delayedHp = enemy.greenHp = entry.hp;
        enemy.maxHp = entry.maxHp;
        if (enemy.affixes.includes('radiantAegis')) {
            enemy.radiantAegis = 0;
            enemy._initRadiantAegis();
        }
    }
    if (entry.isBoss) {
        game._bossSpawnCount = (game._bossSpawnCount || 0) + 1;
        game._lastBossSpawnRound = round;
        enemy.ringId = game.marchEngine.currentRingId;
        enemy.marchBossEncounterId = entry.worldBossKey;
    }
    enemy._spawnColIndex = entry.col;
    enemy.marchEnemyId = entry.id;
    enemy.marchTemplateId = entry.templateId;
    enemy.marchEnemyElement = entry.enemyElement;
    return enemy;
}

function applyLiveEnemies(game, entries, metrics, round) {
    const detached = new Set(game.marchEngine.detachedFollowerIds || []);
    if (detached.size) game.enemies = (game.enemies || []).filter(enemy => !detached.has(enemy.marchEnemyId));
    const live = new Map((game.enemies || []).filter(isAlive).map(enemy => [enemy.marchEnemyId, enemy]));
    // 先接入普通敌人，再让既有 Boss 工厂处理进场实际体积重叠。
    for (const entry of [...entries.filter(e => !e.isBoss), ...entries.filter(e => e.isBoss)]) {
        const existing = live.get(entry.id);
        const enemy = existing || createLiveEnemy(game, entry, metrics, round);
        if (enemy._pendingEntrance || enemy.entranceTimer > 0) {
            if (existing) enemy.dropTargetY = metrics.topY + entry.row * metrics.cellH;
            continue;
        }
        if (existing) enemy.pos.y = metrics.topY + entry.row * metrics.cellH;
        enemy.dropTargetY = enemy.pos.y;
    }
}

function applyLiveTerrain(game, payload, metrics, round, roundBaseHp) {
    const { terrainByKey, rowOrigins, engine } = game._campaignMarchRuntime;
    const scripted = game.enemies.some(enemy => isAlive(enemy) && enemy.type === 'boss')
        ? (game.crystalTerrains || []).filter(terrain => !terrain.marchKey)
        : [];
    // 首领自身生成的机关优先保留，避免覆盖机关、叠加碰撞体或超出投影预算。
    if (scripted.length) {
        const boss = game.enemies.find(enemy => isAlive(enemy) && enemy.type === 'boss');
        const encounter = boss?.marchBossEncounterId || boss?.marchEnemyId;
        if (encounter) scripted.forEach((terrain, index) => {
            if (!terrain._marchStableUid) {
                terrain.uid = `marchboss:${encounter}:${terrain.typeId}:${terrain.col}:${index}`;
                terrain._marchStableUid = true;
            }
        });
        game.crystalTerrains = scripted;
        return;
    }
    const terrain = [];
    for (const tile of payload.terrainEntities) {
        const origin = rowOrigins[tile.row];
        if (!origin) continue;
        const key = `${origin.serial}:${tile.col}`;
        const isVein = engine.gridTiles[tile.row][tile.col] === 'crystal_vein';
        const cell = getCell(game.worldSession, origin.worldCoord);
        const typeId = isVein ? (cell?.crystalState === CELL_TYPE.ALPHA ? 'alpha_resonant_prism' : 'beta_vein_cluster') : tile.typeId;
        let entity = terrainByKey.get(key);
        if (entity?.active === false) continue;
        if (!entity || (entity.typeId !== typeId && !entity.mineralized)) {
            entity = createTerrainEntity(typeId, tile.col, tile.row, {
                metrics, round, roundBaseHp, uid: `march:${key}`,
                colsSpan: tile.colsSpan, rowsSpan: tile.rowsSpan,
            });
            entity.marchKey = key;
            entity.marchWorldCoord = origin.worldCoord;
            entity.marchVein = isVein;
            terrainByKey.set(key, entity);
        }
        entity.row = tile.row;
        entity.y = metrics.topY + tile.row * metrics.cellH;
        entity.cy = entity.y + entity.height / 2;
        if (isVein && typeId === 'alpha_resonant_prism') {
            const coord = coordKey(origin.worldCoord);
            if (!game._campaignMarchRuntime.warnedVeinCoords.has(coord)) {
                game.phase_warnCampaignVein?.(entity);
                if (entity._ecaCutWarningSent) game._campaignMarchRuntime.warnedVeinCoords.add(coord);
            }
        }
        terrain.push(entity);
    }
    const boardRows = new Set(rowOrigins.filter(Boolean).map(origin => `${origin.serial}`));
    for (const key of terrainByKey.keys()) {
        if (!boardRows.has(key.split(':')[0])) terrainByKey.delete(key);
    }
    game.crystalTerrains = terrain;
}

function publishCombatBoard(game, round, updateArena = true) {
    const session = game.worldSession;
    const engine = game.marchEngine;
    const coord = engine.workshopCoord || session.playerCoord;
    const enter = buildEnterCellContract(session, coord.gx, coord.gy);
    const metrics = getTerrainGridMetrics(game);
    const roundBaseHp = calcCampaignRoundBaseEnemyHp(round, 'campaign_100f');
    const payload = projectMarchBoardToCombatPayload(engine, enter, {
        roundBaseHp, defeatRow: Math.min(DEFENSE_LINE_ROW, metrics.defeatRow),
    });
    const bossKeys = new Map(engine.enemies.filter(enemy => enemy.worldBossKey)
        .map(({ id, worldBossKey }) => [id, worldBossKey]));
    for (const entry of payload.spawnQueue.liveEnemies) {
        const worldBossKey = bossKeys.get(entry.id);
        if (worldBossKey) entry.worldBossKey = worldBossKey;
    }
    if (updateArena) {
        applyLiveEnemies(game, payload.spawnQueue.liveEnemies, metrics, round);
        // 首领工厂可能清除落点重叠的敌人。两侧都以实际战场留下的实体为准。
        const liveIds = new Set(game.enemies.filter(isAlive).map(enemy => enemy.marchEnemyId));
        engine.enemies = engine.enemies.filter(enemy => liveIds.has(enemy.id));
        payload.spawnQueue.liveEnemies = payload.spawnQueue.liveEnemies.filter(enemy => liveIds.has(enemy.id));
        applyLiveTerrain(game, payload, metrics, round, roundBaseHp);
    }
    game.marchCombatPayload = payload;
    return payload;
}

/** Run once at the existing end-of-round boundary. Opening steps only fill an empty encounter. */
export function stepCampaignMarchTurn(game, { round = game?.round || 1, opening = false, overkillBonus = 0, scheduleFlanksCount = 0 } = {}) {
    if (!isCampaign100fMode(game) || game.gameOver) return null;
    const engine = initializeCampaignMarchRuntime(game);
    const runtime = game._campaignMarchRuntime;
    if (!opening && runtime.lastSteppedRound === round) return null;
    if (!opening) runtime.lastSteppedRound = round;
    game.enemies ??= [];
    game.worldSession.round = round;
    adoptLiveEnemies(game, getTerrainGridMetrics(game), true);
    if (opening && engine.mode === 'settlement_town') {
        engine.mode = 'march_combat';
        engine.workshopCampType = null;
        engine.activeSettlement = null;
    }
    refillRoute(game);
    const leading = engine.forwardSliceBuffer.slice();
    const beforeRows = engine.totalRowsAdvanced;
    const result = engine.executeTurnMarchStep({ overkillBonus, scheduleFlanksCount });
    const rows = leading.slice(0, result.finalRows).map((slice, i) => ({ worldCoord: slice.worldCoord, serial: beforeRows + i }));
    runtime.rowOrigins = [...rows.reverse(), ...runtime.rowOrigins].slice(0, BATTLE_VISIBLE_ROWS);
    flushCombatEvents(game, engine.mode === 'settlement_town' ? engine.workshopCoord : null);
    return { ...result, payload: publishCombatBoard(game, round) };
}

export function prepareCampaignMarchBattle(game) {
    if (!isCampaign100fMode(game) || game.gameOver) return null;
    initializeCampaignMarchRuntime(game);
    if (!game.marchCombatPayload && game.enemies?.some(isAlive)) {
        // 旧版战役暂存没有投影。先接管已恢复的战场，不能再刷一波。
        adoptLiveEnemies(game, getTerrainGridMetrics(game));
        return publishCombatBoard(game, game.round, false);
    }
    for (let i = 0; i < 3 && !(game.enemies || []).some(isAlive); i++) {
        // A gate or a town can cause one legal zero-distance step before combat becomes available.
        stepCampaignMarchTurn(game, { opening: true });
    }
    return game.marchCombatPayload;
}

function snapshotTerrain(terrain) {
    // 安全检查点没有在途弹丸，按投射物对象索引的临时表无需跨存档。
    const { _shotPassCounts, hitByShotIds, ...saved } = terrain;
    return { ...saved, hitByShotIds: [...(hitByShotIds || [])] };
}

function restoreTerrain(terrain) {
    return { ...terrain, hitByShotIds: new Set(terrain.hitByShotIds) };
}

export function saveCampaignMarchCheckpoint(game) {
    if (!isCampaign100fMode(game)) return null;
    const engine = initializeCampaignMarchRuntime(game);
    const runtime = game._campaignMarchRuntime;
    const extract = syncCampaignExtractCheckpoint(game);
    adoptLiveEnemies(game, getTerrainGridMetrics(game));
    let world;
    // Adapt the world serializer into the same atomic localStorage write as the existing run checkpoint.
    saveCampaignToStorage(game.worldSession, { setItem(_key, json) { world = JSON.parse(json); } });
    return {
        version: MARCH_CHECKPOINT_VERSION,
        world,
        engine: Object.fromEntries(MARCH_FIELDS.map(key => [key, engine[key]])),
        brakeIndex: engine.forwardSliceBuffer.indexOf(engine.lastMomentumBrakeSlice),
        randomDraws: runtime.randomDraws,
        rowOrigins: runtime.rowOrigins,
        autoRoute: runtime.autoRoute,
        lastSteppedRound: runtime.lastSteppedRound,
        terrain: (game.crystalTerrains || []).map(snapshotTerrain),
        terrainByKey: [...runtime.terrainByKey].map(([key, tile]) => [key, snapshotTerrain(tile)]),
        warnedVeinCoords: [...runtime.warnedVeinCoords],
        ...extract,
    };
}

export function restoreCampaignMarchCheckpoint(game, checkpoint) {
    if (!isCampaign100fMode(game)) return null;
    if (checkpoint == null) {
        const engine = initializeCampaignMarchRuntime(game);
        syncCampaignExtractCheckpoint(game, { version: 1, volatileAlphaExtract: 0 });
        return engine;
    }
    if (![1, MARCH_CHECKPOINT_VERSION].includes(checkpoint.version) || !checkpoint.world || !checkpoint.engine
        || !Array.isArray(checkpoint.engine.gridTiles) || checkpoint.engine.gridTiles.length !== BATTLE_VISIBLE_ROWS
        || !Array.isArray(checkpoint.engine.forwardSliceBuffer) || !Array.isArray(checkpoint.engine.enemies)
        || !Array.isArray(checkpoint.rowOrigins) || checkpoint.rowOrigins.length !== BATTLE_VISIBLE_ROWS
        || !Number.isSafeInteger(checkpoint.randomDraws) || checkpoint.randomDraws < 0) {
        throw new Error('Invalid campaign march checkpoint');
    }
    // A completed death commits the new era to the account independently of the run slot.
    const accountRaw = globalThis.localStorage?.getItem(CAMPAIGN_META_STORAGE_KEY);
    const account = accountRaw ? JSON.parse(accountRaw) : game.campaignMeta;
    if ((game._runId && account?.lastSettlementRunId === game._runId)
        || (account?.worldSave?.seed === checkpoint.world.seed
            && account.worldSave.eraIndex > checkpoint.world.eraIndex)) {
        throw new Error('Campaign run is closed after true death');
    }
    const { session } = loadCampaignFromStorage({ getItem: () => JSON.stringify(checkpoint.world) });
    const persisted = globalThis.localStorage && game.sys_getRunStateSummary?.({ discardInvalid: false })?.state;
    if (persisted?.worldMarch?.world?.seed === checkpoint.world.seed
        && persisted.worldMarch.world.eraIndex === checkpoint.world.eraIndex
        && persisted.worldMarch.world.microTick === checkpoint.world.microTick
        && (!game._runId || persisted.runId === game._runId)) {
        reconcileSettlementPurchases(session, persisted.runShopInventory);
    }
    const runtime = attachRuntime(game, session, game.round, checkpoint.randomDraws);
    const engine = runtime.engine;
    for (const key of MARCH_FIELDS) {
        if (checkpoint.engine[key] !== undefined) engine[key] = checkpoint.engine[key];
    }
    engine.lastMomentumBrakeSlice = engine.forwardSliceBuffer[checkpoint.brakeIndex] || null;
    runtime.rowOrigins = checkpoint.rowOrigins;
    // A pre-key Boss can be restored only when its active placement is corroborated by the saved arena.
    for (const entry of engine.enemies) {
        if (!entry.isBoss || !entry.isEliteOrBoss || entry.worldBossKey) continue;
        const placement = session.bossDirector.placements[entry.templateId];
        const coord = placement?.coord;
        if (!placement?.active || !Number.isInteger(coord?.gx) || !Number.isInteger(coord?.gy)) continue;
        const { gx, gy } = coord;
        if (runtime.rowOrigins.some(origin => origin?.worldCoord?.gx === gx && origin.worldCoord.gy === gy)) {
            entry.worldBossKey = `${entry.templateId}@${gx},${gy}`;
        }
    }
    runtime.autoRoute = checkpoint.autoRoute !== false;
    runtime.lastSteppedRound = checkpoint.lastSteppedRound;
    runtime.terrainByKey = new Map(checkpoint.terrainByKey.map(([key, terrain]) => [key, restoreTerrain(terrain)]));
    runtime.warnedVeinCoords = new Set(checkpoint.warnedVeinCoords || []);
    game.crystalTerrains = checkpoint.terrain.map(restoreTerrain);
    for (const terrain of game.crystalTerrains) {
        if (terrain.marchKey) runtime.terrainByKey.set(terrain.marchKey, terrain);
    }
    // Restore the world anchors before restoring pickup identities and checking the account's receipts.
    syncCampaignExtractCheckpoint(game, checkpoint);
    publishCombatBoard(game, game.round, false);
    return engine;
}

export function clearCampaignMarchRuntime(game, { clearStorage = true } = {}) {
    if (!game) return false;
    const campaign = isCampaign100fMode(game);
    if (!campaign && !MARCH_RUNTIME_FIELDS.some(field => field in game) && !('runVolatileAlphaExtract' in game)) return false;

    // 只解绑旧局别名。真死结算可能已经把下一世快照赋给 campaignWorldSession。
    const runtimeSession = game.worldSession ?? game.marchEngine?.session
        ?? game.campaignMarchEngine?.session ?? game._campaignMarchRuntime?.engine?.session;
    if (runtimeSession && game.campaignWorldSession === runtimeSession) game.campaignWorldSession = null;
    if (campaign || MARCH_RUNTIME_FIELDS.some(field => game[field] != null)) game.crystalTerrains = [];
    for (const field of MARCH_RUNTIME_FIELDS) game[field] = null;
    game.runVolatileAlphaExtract = 0;
    game._campaignExtractCursor = null;
    if (clearStorage) globalThis.localStorage?.removeItem(RUN_STATE_STORAGE_KEY);
    return true;
}
