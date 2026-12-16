import { CELL_TYPE } from '../cell.js';
import { WORLD_SIZE } from './constants.js';
import { classifyRingId, spawnAdaptiveBioCluster } from './island_canon_init.js';
import { getCellCrystalComposition } from './crystal_mining.js';
import { recordCausalEvent } from './causal_chronicle.js';
import {
    advanceSiteRevealState,
    recomputeSettlementHostility,
    transferTraderKnowledge,
} from './knowledge_and_legends.js';

const keyOf = (gx, gy) => `${gx},${gy}`;

const FOG_RANK = Object.freeze({
    unexplored: 0,
    sensed_clue: 1,
    scouted: 2,
    visited: 3,
});

function promoteFog(fogGrid, gx, gy, targetState) {
    if (gx < 0 || gx >= WORLD_SIZE || gy < 0 || gy >= WORLD_SIZE) return;
    const cur = fogGrid[gy][gx];
    if (FOG_RANK[targetState] > FOG_RANK[cur]) {
        fogGrid[gy][gx] = targetState;
    }
}

export function createFogState(spawnCoord) {
    const fogGrid = Array.from({ length: WORLD_SIZE }, () =>
        Array.from({ length: WORLD_SIZE }, () => 'unexplored')
    );
    promoteFog(fogGrid, spawnCoord.gx, spawnCoord.gy, 'visited');
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            promoteFog(fogGrid, spawnCoord.gx + dx, spawnCoord.gy + dy, 'sensed_clue');
        }
    }
    return {
        fogGrid,
        tuningKeyNoiseField: new Map(),
    };
}

export function applyPassiveResonance(worldState, coord) {
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            promoteFog(worldState.fogGrid, coord.gx + dx, coord.gy + dy, 'sensed_clue');
        }
    }
}

export function triggerActiveTuningKeyScan(worldState, coord, radius = 3) {
    const scanR = Math.max(2, Math.min(3, Math.round(radius)));
    for (let dy = -scanR; dy <= scanR; dy++) {
        for (let dx = -scanR; dx <= scanR; dx++) {
            promoteFog(worldState.fogGrid, coord.gx + dx, coord.gy + dy, 'scouted');
        }
    }

    const noiseR = 2;
    for (let dy = -noiseR; dy <= noiseR; dy++) {
        for (let dx = -noiseR; dx <= noiseR; dx++) {
            const nx = coord.gx + dx;
            const ny = coord.gy + dy;
            if (nx < 0 || nx >= WORLD_SIZE || ny < 0 || ny >= WORLD_SIZE) continue;
            const dist = Math.max(Math.abs(dx), Math.abs(dy));
            const intensity = dist === 0 ? 1.0 : dist === 1 ? 0.7 : 0.45;
            worldState.tuningKeyNoiseField.set(keyOf(nx, ny), {
                intensity,
                remainingTicks: 4,
            });
        }
    }
    return { scannedRadius: scanR, noiseCells: worldState.tuningKeyNoiseField.size };
}

export function decayTuningKeyNoise(worldState) {
    for (const [k, entry] of worldState.tuningKeyNoiseField.entries()) {
        entry.remainingTicks -= 1;
        if (entry.remainingTicks <= 0) {
            worldState.tuningKeyNoiseField.delete(k);
        }
    }
}

export function markVisited(worldState, coord) {
    promoteFog(worldState.fogGrid, coord.gx, coord.gy, 'visited');
    applyPassiveResonance(worldState, coord);
}

/**
 * 计算 6 大可量化环境梯度端倪通道（对齐 world-march/01 §3.2）。
 */
export function computeSensoryClues(cellRecord, neighborRecords = [], activeSettlementCount = 0) {
    const maxNeighborTempDelta = neighborRecords.reduce(
        (maxD, n) => Math.max(maxD, Math.abs(n.climate.temperature - cellRecord.climate.temperature)),
        0
    );

    const tempTag = cellRecord.climate.temperature < -15
        ? 'freezing'
        : cellRecord.climate.temperature > 45
            ? 'scorching'
            : maxNeighborTempDelta >= 15
                ? 'thermal_shear'
                : 'mild';

    const altitudeTag = cellRecord.terrain.altitude > 0.70
        ? 'highland'
        : cellRecord.terrain.altitude < 0.25
            ? 'deep_basin'
            : cellRecord.terrain.slope > 0.35
                ? 'steep_cliff'
                : 'level';

    return {
        temperature: {
            active: tempTag !== 'mild',
            tag: tempTag,
            value: cellRecord.climate.temperature,
            maxNeighborDelta: maxNeighborTempDelta,
        },
        altitudeSlope: {
            active: altitudeTag !== 'level',
            tag: altitudeTag,
            altitude: cellRecord.terrain.altitude,
            slope: cellRecord.terrain.slope,
        },
        ionization: {
            active: cellRecord.crystal.ionization >= 0.55 || cellRecord.climate.hasThunderstorm,
            value: cellRecord.crystal.ionization,
            hasThunderstorm: cellRecord.climate.hasThunderstorm,
        },
        sporeMist: {
            active: cellRecord.crystal.sporeMist >= 0.40,
            value: cellRecord.crystal.sporeMist,
        },
        seismicPulse: {
            active: cellRecord.crystal.seismicPulse >= 0.50,
            value: cellRecord.crystal.seismicPulse,
        },
        caravanStratum: {
            active: cellRecord.site.ruinStratum > 0 || activeSettlementCount >= 2,
            ruinStratum: cellRecord.site.ruinStratum,
            caravanRumorsAvailable: activeSettlementCount >= 2,
        },
    };
}

/**
 * 额外设定（默认未发现）：极少数贯通阿尔法阻隔带的深层化石贝塔地道，入口紧邻高危阿尔法边缘。
 */
export function createSecretBetaTunnelStub() {
    return {
        discovered: false,
        outerEntrance: { gx: 42, gy: 46 },
        innerEntrance: { gx: 36, gy: 40 },
        interiorType: 'fossil_beta_bore',
        entranceHazard: 'high_alpha_edge',
    };
}

export function getActiveSettlementCount(worldState) {
    return worldState.settlements.filter((s) => s.isActive && s.livingWitnessCount > 0).length;
}

export function canSpawnCaravan(worldState) {
    const active = worldState.settlements.filter((s) => s.isActive && s.livingWitnessCount > 0 && !s.isUnderSiege);
    for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
            if (findSafeTraderPath(worldState, active[i], active[j])) return true;
        }
    }
    return false;
}

/**
 * 真实物理破壁开洞（玩家主动破开 Alpha 阻隔格或邻域，释放活跃 Alpha 溢流通道）。
 */
export function openAlphaBreach(worldState, coord) {
    const key = keyOf(coord.gx, coord.gy);
    const cell = worldState.engine.grid[coord.gy]?.[coord.gx];
    if (!cell || !cell.exists) return { ok: false, reason: 'invalid_coord' };

    const previous = worldState.breachCells.get(key);
    if (previous && !previous.sealed) return { ok: true, coord: { ...coord }, alreadyOpen: true };
    const tick = worldState.microTick || 0;
    const playerWasPresent = worldState.playerCoord?.gx === coord.gx && worldState.playerCoord?.gy === coord.gy;
    const tuningKeyObserved = Boolean(worldState.tuningKeyNoiseField?.get(key)?.intensity);
    worldState.breachCells.set(key, {
        coord: { gx: coord.gx, gy: coord.gy },
        openedAtTick: tick,
        playerWasPresent,
        tuningKeyObserved,
        sealed: false,
        followers: previous?.followers || [],
        witnessedSettlementIds: previous?.witnessedSettlementIds || [],
        history: [...(previous?.history || []), { action: 'open', tick, playerWasPresent, tuningKeyObserved }],
    });
    return { ok: true, coord: { gx: coord.gx, gy: coord.gy } };
}

/**
 * 真实物理封洞（用惰性 Beta 回填阻断 Alpha 溢流）。
 */
export function sealAlphaBreach(worldState, coord) {
    const key = keyOf(coord.gx, coord.gy);
    const cell = worldState.engine.grid[coord.gy]?.[coord.gx];
    if (!cell || !cell.exists) return { ok: false, reason: 'invalid_coord' };
    const existing = worldState.breachCells.get(key);
    if (!existing) return { ok: false, reason: 'breach_not_found' };
    if (existing.sealed) return { ok: true, coord: { ...coord }, alreadySealed: true };
    existing.sealed = true;
    existing.sealedAtTick = worldState.microTick || 0;
    existing.history ??= [];
    existing.history.push({ action: 'seal', tick: existing.sealedAtTick });
    return { ok: true, coord: { gx: coord.gx, gy: coord.gy } };
}

/** Record only live combat entities actually carried across a route cell. */
export function recordMarchBreachTraffic(worldState, traversed, enemies, playerCoord = worldState.playerCoord) {
    const crossed = [];
    const arrivals = [];
    const live = new Map((enemies || []).filter(enemy => enemy.hp > 0 && enemy.enemyElement === 'alpha_resonant')
        .map(enemy => [enemy.id, enemy]));
    for (const breach of worldState.breachCells?.values() || []) {
        breach.followers ??= [];
        breach.witnessedSettlementIds ??= [];
        for (const follower of breach.followers) {
            if (!follower.detached && follower.alive) follower.alive = live.has(follower.id);
        }
    }
    for (const coord of traversed || []) {
        const crossing = worldState.breachCells?.get(keyOf(coord.gx, coord.gy));
        if (crossing && !crossing.sealed) {
            for (const [id, enemy] of live) {
                if (enemy.worldCoord?.gx !== coord.gx || enemy.worldCoord?.gy !== coord.gy) continue;
                if (!crossing.followers.some(follower => follower.id === id && follower.alive)) {
                    crossing.history ??= [];
                    const crossedOrder = crossing.history.length;
                    crossing.history.push({ action: 'cross', tick: worldState.microTick || 0, enemyId: id });
                    const follower = { id, alive: true, crossedAtTick: worldState.microTick || 0,
                        crossedOrder,
                        coord: { ...coord }, tuningKeyObserved: crossing.tuningKeyObserved,
                        playerOpenedBreach: crossing.playerWasPresent };
                    crossing.followers.push(follower);
                    crossed.push({ follower, enemy });
                }
            }
        }
        for (const breach of worldState.breachCells?.values() || []) {
            for (const follower of breach.followers || []) {
                if (!follower.alive) continue;
                const enemy = live.get(follower.id);
                if (follower.detached) {
                    const distance = Math.max(Math.abs(follower.coord.gx - coord.gx), Math.abs(follower.coord.gy - coord.gy));
                    if (distance > 1 || (distance > 0 && worldState.breachCells?.get(keyOf(coord.gx, coord.gy))?.sealed)) continue;
                    const cell = worldState.engine.grid[coord.gy]?.[coord.gx];
                    if (!cell?.exists) continue;
                } else if (enemy?.worldCoord?.gx !== coord.gx || enemy?.worldCoord?.gy !== coord.gy) continue;
                follower.coord = { ...coord };
                const city = worldState.settlements.find(item => item.isActive
                    && item.coord.gx === coord.gx && item.coord.gy === coord.gy);
                if (!city) continue;
                city.isUnderSiege = true;
                if (follower.reachedSettlementId !== city.settlementId) {
                    follower.reachedSettlementId = city.settlementId;
                    follower.reachedAtTick = worldState.microTick || 0;
                    breach.history ??= [];
                    follower.reachedOrder = breach.history.length;
                    breach.history.push({ action: 'arrive', tick: follower.reachedAtTick,
                        enemyId: follower.id, settlementId: city.settlementId });
                    arrivals.push({ follower, city });
                }
                const playerPresent = playerCoord?.gx === coord.gx && playerCoord?.gy === coord.gy;
                if (playerPresent && city.livingWitnessCount > 0 && follower.tuningKeyObserved && follower.playerOpenedBreach
                    && !breach.witnessedSettlementIds.includes(city.settlementId)) {
                    breach.witnessedSettlementIds.push(city.settlementId);
                    follower.witnessedAtTick = worldState.microTick || 0;
                    follower.witnessedOrder = breach.history.length;
                    breach.history.push({ action: 'witness', tick: follower.witnessedAtTick,
                        enemyId: follower.id, settlementId: city.settlementId });
                    recordCausalEvent(worldState, {
                        category: 'breach_siege_witness', actors: [follower.id, city.settlementId], coord,
                        dominantCause: 'witnessed_follower_arrival',
                        evidence: { crossedAtTick: follower.crossedAtTick, sealedAtTick: breach.sealedAtTick ?? null,
                            reachedAtTick: follower.reachedAtTick, witnessedAtTick: follower.witnessedAtTick },
                        title: '聚落目击尾随者入城',
                        story: '目击记录等待协防或离城结果，不预判持钥者的责任。',
                    });
                }
            }
        }
    }
    for (const breach of worldState.breachCells?.values() || []) {
        for (const follower of breach.followers || []) {
            if (follower.witnessedAtTick == null || follower.blameResolved) continue;
            const city = worldState.settlements.find(item => item.settlementId === follower.reachedSettlementId);
            if (!city || !city.isUnderSiege || !follower.alive
                || (playerCoord?.gx === city.coord.gx && playerCoord?.gy === city.coord.gy)) continue;
            if (!worldState.legends.some(legend => legend.type === 'TUNING_KEY_DOOMBRINGER'
                && legend.sourceSettlementId === city.settlementId)) {
                recordEmergentBreachOutcome(worldState, {
                    settlementId: city.settlementId, playerEnteredCity: true,
                    breachOpened: true, breachSealed: breach.sealed,
                    followerPassedBeforeSeal: true, cityDestroyed: false,
                });
            }
            follower.blameResolved = true;
        }
    }
    return { crossed, arrivals };
}

/**
 * 定期投放适应当地环境的随机生物物种（仅当总生物占比 < 18% 时投放，确保多样性而不堆满地图）。
 */
export function spawnPeriodicAdaptiveBio(worldState) {
    if ((worldState.microTick || 0) % 35 !== 0) return null;

    let land = 0;
    let bio = 0;
    const empties = [];
    for (let y = 3; y < WORLD_SIZE - 3; y++) {
        for (let x = 3; x < WORLD_SIZE - 3; x++) {
            const c = worldState.engine.grid[y][x];
            if (!c.exists) continue;
            land++;
            if (c.crystalState === CELL_TYPE.BIO) {
                bio++;
            } else if (c.crystalState === CELL_TYPE.EMPTY) {
                const ring = classifyRingId(x, y, true);
                if (ring === 'ring_core') continue;
                let nearAlpha = false;
                for (let dy = -1; dy <= 1 && !nearAlpha; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (worldState.engine.grid[y + dy]?.[x + dx]?.crystalState === CELL_TYPE.ALPHA) {
                            nearAlpha = true;
                            break;
                        }
                    }
                }
                if (!nearAlpha) empties.push(c);
            }
        }
    }

    if (land === 0 || bio / land >= 0.18 || empties.length === 0) return null;

    const pick = empties[Math.floor(worldState.rng() * empties.length)];
    const id = worldState.nextBioSpeciesId || 101;
    worldState.nextBioSpeciesId = id + 1;
    const placed = spawnAdaptiveBioCluster(worldState.engine, pick.x, pick.y, {
        speciesId: id,
        color: `hsl(${(id * 53) % 360}, 72%, 58%)`,
        size: 2,
        tolerance: 15,
    });
    return { speciesId: id, coord: { gx: pick.x, gy: pick.y }, placed };
}

function countAdjAlpha(engine, gx, gy) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (engine.grid[gy + dy]?.[gx + dx]?.crystalState === CELL_TYPE.ALPHA) n++;
        }
    }
    return n;
}

/**
 * 游商小队真实地形寻路（Dijkstra）：
 * - 不可穿越虚空、ALPHA 晶石与峭壁（高程差 > 0.36）；
 * - 未发现地下化石贝塔秘道时严禁跨越 ring_alpha 环带；
 * - 避开 Alpha 邻接高危带并受地形移动代价约束。
 */
export function findTraderSquadPath(engine, from, to, allowedRing, allowCrossAlpha = false, blockedCoords = new Set()) {
    if (!engine?.grid?.[from?.gy]?.[from?.gx]?.exists || !engine.grid[to?.gy]?.[to?.gx]?.exists) return null;
    const N = WORLD_SIZE;
    const total = N * N;
    const dist = new Float64Array(total).fill(Infinity);
    const prev = new Int32Array(total).fill(-1);
    const visited = new Uint8Array(total);
    const startIdx = from.gy * N + from.gx;
    const goalIdx = to.gy * N + to.gx;
    dist[startIdx] = 0;

    const heap = [[0, startIdx]];
    const popMin = () => {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length > 0) {
            heap[0] = last;
            let i = 0;
            while (true) {
                let s = i;
                const l = i * 2 + 1;
                const r = i * 2 + 2;
                if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
                if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
                if (s === i) break;
                [heap[i], heap[s]] = [heap[s], heap[i]];
                i = s;
            }
        }
        return top;
    };
    const pushHeap = (item) => {
        heap.push(item);
        let i = heap.length - 1;
        while (i > 0) {
            const p = Math.floor((i - 1) / 2);
            if (heap[p][0] <= heap[i][0]) break;
            [heap[p], heap[i]] = [heap[i], heap[p]];
            i = p;
        }
    };

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    while (heap.length > 0) {
        const [d, u] = popMin();
        if (u === goalIdx) break;
        if (visited[u] || d > 180) continue;
        visited[u] = 1;
        const ux = u % N;
        const uy = Math.floor(u / N);
        const uCell = engine.grid[uy][ux];

        for (const [dx, dy] of dirs) {
            const vx = ux + dx;
            const vy = uy + dy;
            if (vx < 0 || vx >= N || vy < 0 || vy >= N) continue;
            if (blockedCoords.has(keyOf(vx, vy))) continue;
            const vCell = engine.grid[vy][vx];
            if (!vCell.exists || vCell.crystalState === CELL_TYPE.ALPHA) continue;
            if (Math.abs((vCell.terrainElevation ?? 0.4) - (uCell.terrainElevation ?? 0.4)) > 0.36) continue;

            // A caravan has physical width and cannot pass diagonally between
            // sealed, void, Alpha, or cliff-side orthogonal cells.
            if (dx !== 0 && dy !== 0) {
                const sides = [{ x: vx, y: uy }, { x: ux, y: vy }];
                const blockedSide = sides.some(({ x, y }) => {
                    const side = engine.grid[y][x];
                    const ring = classifyRingId(x, y, true);
                    return !side.exists || side.crystalState === CELL_TYPE.ALPHA || blockedCoords.has(keyOf(x, y))
                        || (!allowCrossAlpha && ring === 'ring_alpha')
                        || (!allowCrossAlpha && allowedRing && ring !== allowedRing && ring !== 'ring_coast')
                        || Math.abs((side.terrainElevation ?? 0.4) - (uCell.terrainElevation ?? 0.4)) > 0.36
                        || Math.abs((side.terrainElevation ?? 0.4) - (vCell.terrainElevation ?? 0.4)) > 0.36;
                });
                if (blockedSide) continue;
            }

            const vRing = classifyRingId(vx, vy, true);
            if (!allowCrossAlpha && vRing === 'ring_alpha') continue;
            if (!allowCrossAlpha && allowedRing && vRing !== allowedRing && vRing !== 'ring_coast') continue;

            const adjA = countAdjAlpha(engine, vx, vy);
            const diag = dx !== 0 && dy !== 0 ? 1.35 : 1.0;
            const stepCost = (vCell.terrainMoveCost ?? 1) * diag + adjA * 8;
            const v = vy * N + vx;
            const nd = d + stepCost;
            if (nd < dist[v]) {
                dist[v] = nd;
                prev[v] = u;
                pushHeap([nd, v]);
            }
        }
    }

    if (!Number.isFinite(dist[goalIdx])) return null;
    const path = [];
    let cur = goalIdx;
    while (cur !== -1) {
        path.push({ gx: cur % N, gy: Math.floor(cur / N) });
        cur = prev[cur];
    }
    path.reverse();
    return path;
}

export function findSafeTraderPath(worldState, origin, destination) {
    if (!origin?.coord || !destination?.coord || origin.isUnderSiege || destination.isUnderSiege) return null;
    if (origin.coord.gx === destination.coord.gx && origin.coord.gy === destination.coord.gy) return null;
    const blocked = new Set([...worldState.breachCells || []]
        .filter(([, breach]) => breach.sealed).map(([key]) => key));
    const engine = worldState.engine;
    if (origin.ringId === destination.ringId) {
        return findTraderSquadPath(engine, origin.coord, destination.coord, origin.ringId, false, blocked);
    }
    const tunnel = worldState.secretBetaTunnel;
    if (!tunnel?.discovered || !tunnel.outerEntrance || !tunnel.innerEntrance) return null;
    const startsOutside = origin.ringId === 'ring_outer' || origin.ringId === 'ring_coast';
    const endsOutside = destination.ringId === 'ring_outer' || destination.ringId === 'ring_coast';
    if (startsOutside === endsOutside) return null;
    const first = startsOutside ? tunnel.outerEntrance : tunnel.innerEntrance;
    const second = startsOutside ? tunnel.innerEntrance : tunnel.outerEntrance;
    const sections = [[origin.coord, first], [first, second], [second, destination.coord]]
        .map(([from, to]) => findTraderSquadPath(engine, from, to, null, true, blocked));
    if (sections.some(path => !path)) return null;
    return [...sections[0], ...sections[1].slice(1), ...sections[2].slice(1)];
}

// Local stock belongs to a settlement, not to the merchant currently displaying it.
export function initializeSettlementMarkets(worldState) {
    worldState.tradeMarkets ??= {};
    for (const city of worldState.settlements || []) {
        worldState.tradeMarkets[city.settlementId] ??= {
            stock: 6,
            initialStock: 6,
            dispatched: 0,
            delivered: 0,
            purchaseIds: [],
        };
    }
}

export function getSettlementTradeStatus(worldState, settlementId) {
    const city = worldState?.settlements?.find(item => item.settlementId === settlementId && item.isActive);
    if (!city) return null;
    const peers = worldState.settlements.filter(other => other.settlementId !== settlementId
        && other.isActive && other.livingWitnessCount > 0 && !other.isUnderSiege);
    const connectedSettlementIds = city.isUnderSiege ? [] : peers
        .filter(other => findSafeTraderPath(worldState, city, other))
        .map(other => other.settlementId);
    const stock = Math.max(0, worldState.tradeMarkets?.[settlementId]?.stock ?? 6);
    const isolated = connectedSettlementIds.length === 0;
    const supplyMultiplier = (isolated ? 1.25 : 1) * (1 + Math.max(0, 6 - stock) * 0.05);
    return { settlementId, stock, isolated, connectedSettlementIds, supplyMultiplier };
}

/**
 * 真实物理游商小队演进：
 * - 不存在跨越阿尔法晶石环带的直线常驻商队；仅在同圈层活跃聚落间按真实可行路径派遣个体游商小队；
 * - 遵循基础地形与生态法则：不能跨峭壁/虚空，遭遇异族生物或第三方部落触发战斗减员，靠近 Alpha 受伤乃至覆灭。
 */
export function stepCaravanAgents(worldState) {
    initializeSettlementMarkets(worldState);
    const activeCities = worldState.settlements.filter((s) => s.isActive && s.livingWitnessCount > 0 && !s.isUnderSiege);
    const caravanAllowed = canSpawnCaravan(worldState);
    worldState.caravanActive = caravanAllowed;

    if (!worldState.caravans) worldState.caravans = [];

    // 1. 仅在同圈层（外围 ↔ 外围，或内环 ↔ 内环）或已发现秘道时，沿真实地形路径派出游商小队
    if (caravanAllowed && worldState.caravans.length < 2 && (worldState.microTick % 4 === 0)) {
        const candidates = [];
        for (const origin of activeCities) {
            for (const dest of activeCities) {
                if (origin.settlementId === dest.settlementId) continue;
                if (origin.ringId !== dest.ringId && !worldState.secretBetaTunnel?.discovered) continue;
                candidates.push({ origin, dest });
            }
        }
        if (candidates.length > 0) {
            const start = Math.floor(worldState.rng() * candidates.length);
            let pick;
            let path;
            for (let i = 0; i < candidates.length; i++) {
                const candidate = candidates[(start + i) % candidates.length];
                const candidatePath = findSafeTraderPath(worldState, candidate.origin, candidate.dest);
                if (candidatePath && candidatePath.length >= 2) {
                    pick = candidate;
                    path = candidatePath;
                    break;
                }
            }
            if (path && path.length >= 2) {
                const originMarket = worldState.tradeMarkets[pick.origin.settlementId];
                const cargoUnits = Math.min(1, originMarket.stock);
                originMarket.stock -= cargoUnits;
                originMarket.dispatched += cargoUnits;
                worldState.caravans.push({
                    id: `squad_${worldState.microTick}_${worldState.caravans.length + 1}`,
                    kind: 'nomadic_trader_squad',
                    fromId: pick.origin.settlementId,
                    toId: pick.dest.settlementId,
                    ringId: pick.origin.ringId,
                    coord: { gx: path[0].gx, gy: path[0].gy },
                    targetCoord: { gx: pick.dest.coord.gx, gy: pick.dest.coord.gy },
                    path,
                    pathIndex: 0,
                    hp: 100,
                    maxHp: 100,
                    combatPower: 18,
                    carriedLegendIds: [...pick.origin.knownLegendIds],
                    alive: true,
                    skirmishes: 0,
                    alphaDamageTaken: 0,
                    cargoUnits,
                });
            }
        }
    }

    // 2. 逐格推进游商小队并结算地形阻断、Alpha 辐射伤害与异族/第三方部落冲突
    const nextCaravans = [];
    for (const c of worldState.caravans) {
        if (!c.alive) continue;
        const destination = activeCities.find(city => city.settlementId === c.toId);
        const routeOrigin = { coord: c.coord, ringId: classifyRingId(c.coord.gx, c.coord.gy) };
        const curCell = worldState.engine.grid[c.coord.gy]?.[c.coord.gx];
        let nextIdx = (c.pathIndex ?? 0) + 1;
        let nextPt = c.path?.[nextIdx];

        if (!nextPt) {
            const replan = findSafeTraderPath(worldState, routeOrigin, destination);
            if (!replan || replan.length < 2) {
                c.waitingForRoute = true;
                nextCaravans.push(c);
                continue;
            }
            c.path = replan;
            c.pathIndex = 0;
            nextIdx = 1;
            nextPt = replan[1];
        }

        let gridCell = worldState.engine.grid[nextPt.gy]?.[nextPt.gx];
        const cliffBlocked = curCell && gridCell &&
            Math.abs((gridCell.terrainElevation ?? 0.4) - (curCell.terrainElevation ?? 0.4)) > 0.36;
        if (!destination || !gridCell || !gridCell.exists || cliffBlocked
            || gridCell.crystalState === CELL_TYPE.ALPHA || worldState.breachCells?.get(keyOf(nextPt.gx, nextPt.gy))?.sealed) {
            const replan = findSafeTraderPath(worldState, routeOrigin, destination);
            if (!replan || replan.length < 2) {
                c.waitingForRoute = true;
                nextCaravans.push(c);
                continue;
            }
            c.path = replan;
            c.pathIndex = 0;
            nextIdx = 1;
            nextPt = replan[1];
            gridCell = worldState.engine.grid[nextPt.gy]?.[nextPt.gx];
        }

        c.pathIndex = nextIdx;
        c.waitingForRoute = false;
        c.coord = { gx: nextPt.gx, gy: nextPt.gy };

        // Alpha 晶石直接/邻接辐射伤害
        const comp = getCellCrystalComposition(worldState, c.coord.gx, c.coord.gy);
        const adjAlpha = countAdjAlpha(worldState.engine, c.coord.gx, c.coord.gy);
        let alphaDmg = 0;
        if (gridCell.crystalState === CELL_TYPE.ALPHA) {
            alphaDmg = 55;
        } else if (adjAlpha > 0 || comp.alphaFraction >= 0.35) {
            alphaDmg = adjAlpha * 20 + (comp.alphaFraction >= 0.35 ? 12 : 0);
        }
        if (alphaDmg > 0) {
            c.hp = Math.max(0, (c.hp ?? 100) - alphaDmg);
            c.alphaDamageTaken = (c.alphaDamageTaken ?? 0) + alphaDmg;
            if (c.hp <= 0) {
                c.alive = false;
                recordCausalEvent(worldState, {
                    category: 'trader_loss',
                    actors: [c.id],
                    coord: c.coord,
                    dominantCause: 'alpha_encroachment',
                    evidence: { squadId: c.id, ringId: c.ringId, alphaDmg, alphaDamageTaken: c.alphaDamageTaken },
                    title: `游商小队 ${c.id} 遭 Alpha 辐射覆灭`,
                    story: `游商小队 ${c.id} 在 (${c.coord.gx},${c.coord.gy}) 逼近高危阿尔法晶潮，承受 ${alphaDmg} 点辐射伤害后全员折损。`,
                });
                continue;
            }
        }

        // 遇到异族生物或第三方部落触发真实交战
        const distOrigin = Math.hypot(c.coord.gx - c.path[0].gx, c.coord.gy - c.path[0].gy);
        const distDest = Math.hypot(c.coord.gx - c.targetCoord.gx, c.coord.gy - c.targetCoord.gy);
        if (gridCell.crystalState === CELL_TYPE.BIO && gridCell.bioAttributes) {
            const spId = gridCell.bioAttributes.speciesId;
            const isThirdPartyTribe = spId === 0 && distOrigin > 3 && distDest > 3;
            if (spId !== 0 || isThirdPartyTribe) {
                const foeStrength = Math.min(22, Math.max(10, Math.round((gridCell.prosperity ?? 60) * 0.16)));
                c.hp = Math.max(0, (c.hp ?? 100) - foeStrength);
                c.skirmishes = (c.skirmishes ?? 0) + 1;
                gridCell.prosperity = Math.max(1, (gridCell.prosperity ?? 60) - 10);
                recordCausalEvent(worldState, {
                    category: 'trader_skirmish',
                    actors: [c.id],
                    coord: c.coord,
                    dominantCause: isThirdPartyTribe ? 'tribal_conflict' : 'wild_bio_ambush',
                    evidence: { squadId: c.id, speciesId: spId, foeStrength, squadHpLeft: c.hp },
                    title: `游商 ${c.id} 于 (${c.coord.gx},${c.coord.gy}) 遭遇${isThirdPartyTribe ? '第三方部落冲突' : '异种生物伏击'}`,
                    story: `游商小队 ${c.id} 行至 (${c.coord.gx},${c.coord.gy}) 时遭遇${isThirdPartyTribe ? '第三方人类部落' : `异种生物(SP-${spId})`}拦截，交战损失 ${foeStrength} HP（剩余 ${c.hp}）。`,
                });
                if (c.hp <= 0) {
                    c.alive = false;
                    continue;
                }
            }
        }

        // 抵达目标聚落：交付货物并同步口述传说与实用常识
        if (c.coord.gx === c.targetCoord.gx && c.coord.gy === c.targetCoord.gy) {
            const originCity = activeCities.find((s) => s.settlementId === c.fromId);
            const destCity = activeCities.find((s) => s.settlementId === c.toId);
            if (destCity) {
                const market = worldState.tradeMarkets[destCity.settlementId];
                const delivered = Math.max(0, c.cargoUnits || 0);
                market.stock += delivered;
                market.delivered += delivered;
                const destCell = worldState.engine.grid[destCity.coord.gy]?.[destCity.coord.gx];
                if (destCell && destCell.crystalState === CELL_TYPE.BIO) {
                    destCell.prosperity = Math.min(180, (destCell.prosperity ?? 60) + 6);
                }
                for (const lid of c.carriedLegendIds) {
                    if (!destCity.knownLegendIds.includes(lid)) {
                        destCity.knownLegendIds.push(lid);
                    }
                    const leg = worldState.legends.find((l) => l.id === lid);
                    if (leg && leg.state === 'living_oral' && !leg.knownBySettlementIds.includes(destCity.settlementId)) {
                        leg.knownBySettlementIds.push(destCity.settlementId);
                    }
                }
                if (originCity) {
                    transferTraderKnowledge(originCity, destCity);
                }
                advanceSiteRevealState(worldState, destCity.coord, 'rumored', 'trader_rumor');
                recomputeSettlementHostility(worldState);
                recordCausalEvent(worldState, {
                    category: 'trader_delivery',
                    actors: [c.id, destCity.settlementId],
                    coord: destCity.coord,
                    dominantCause: 'same_ring_trade',
                    evidence: { squadId: c.id, ringId: c.ringId, hpRemaining: c.hp, skirmishes: c.skirmishes, legendsCarried: c.carriedLegendIds.length, deliveredUnits: delivered },
                    title: `游商 ${c.id} 抵达 ${destCity.name}`,
                    story: `游商小队 ${c.id} 沿 ${c.ringId} 绕险抵达 ${destCity.name}（剩余 ${c.hp} HP，交战 ${c.skirmishes} 次），传递 ${c.carriedLegendIds.length} 则口述传说。`,
                });
            }
            continue;
        }

        nextCaravans.push(c);
    }
    worldState.caravans = nextCaravans;
    return { activeSettlementCount: activeCities.length, caravanCount: nextCaravans.length, caravanAllowed };
}

/**
 * 记录涌现事件（供底层自动观察器或测试验证使用）。
 */
export function recordEmergentBreachOutcome(
    worldState,
    { settlementId, playerEnteredCity, breachOpened, breachSealed, followerPassedBeforeSeal = false, cityDestroyed }
) {
    if (!breachOpened || (breachSealed && !followerPassedBeforeSeal)) return null;

    const targetCity = worldState.settlements.find((s) => s.settlementId === settlementId);
    const id = `legend_${worldState.eraIndex || 0}_${worldState.legends.length + 1}`;

    if (!playerEnteredCity && cityDestroyed) {
        if (targetCity) {
            targetCity.isActive = false;
            targetCity.livingWitnessCount = 0;
        }
        const legend = {
            id,
            type: 'UNNAMED_RIFT_DEMON',
            causalValence: 'neutral_catastrophe',
            state: 'dead_text',
            associatedWithTuningKey: false,
            sourceSettlementId: settlementId,
            knownBySettlementIds: [],
            fidelity: 0.4,
            mythSalience: 0.5,
            distortedToMyth: false,
            buriedCoord: targetCity?.coord ? { ...targetCity.coord } : null,
        };
        worldState.legends.push(legend);
        recomputeSettlementHostility(worldState);
        recordCausalEvent(worldState, {
            category: 'legend_emergence',
            actors: [settlementId],
            coord: targetCity?.coord || null,
            dominantCause: 'unwitnessed_breach_destruction',
            evidence: { legendId: id, type: legend.type, state: legend.state },
            title: `无名裂隙灾变传说 (${id})`,
            story: `${targetCity?.name || settlementId} 在无音叉目击记录下遭破壁灾变摧毁，遗留死文本传说 ${legend.type}。`,
        });
        return legend;
    }

    if (playerEnteredCity) {
        const legend = {
            id,
            type: 'TUNING_KEY_DOOMBRINGER',
            causalValence: 'hostile_breach',
            state: 'living_oral',
            associatedWithTuningKey: true,
            sourceSettlementId: settlementId,
            knownBySettlementIds: targetCity && targetCity.isActive ? [settlementId] : [],
            fidelity: 0.9,
            mythSalience: 0.7,
            distortedToMyth: false,
            buriedCoord: targetCity?.coord ? { ...targetCity.coord } : null,
        };
        worldState.legends.push(legend);
        if (targetCity && !targetCity.knownLegendIds.includes(id)) {
            targetCity.knownLegendIds.push(id);
        }
        recomputeSettlementHostility(worldState);
        recordCausalEvent(worldState, {
            category: 'legend_emergence',
            actors: [settlementId],
            coord: targetCity?.coord || null,
            dominantCause: 'tuning_key_witnessed_siege',
            evidence: { legendId: id, type: legend.type, state: legend.state, fidelity: legend.fidelity },
            title: `音叉引灾口述传说涌现 (${id})`,
            story: `${targetCity?.name || settlementId} 幸存者目击持音叉者破壁引来 Alpha 围城，开始流传活体口述传说 ${legend.type}。`,
        });
        return legend;
    }

    return null;
}

/**
 * 底层自动涌现观察器：
 * 在每个微时间片自动对比上一步存活聚落与当前真实聚落，观察围城/玩家是否在场/城毁/灭口，
 * 完全自底向上产生或降级传说，不依赖任何控制台人工按钮。
 */
export function observeEmergentWorldEvents(worldState, prevActiveCities = []) {
    const activeCities = worldState.settlements.filter((s) => s.isActive && s.livingWitnessCount > 0);
    const activeIds = new Set(activeCities.map((s) => s.settlementId));
    const playerPos = worldState.playerCoord || worldState.spawnCoord;

    // A living follower is a real siege even if the opening was sealed after it crossed.
    for (const city of activeCities) {
        if ([...(worldState.breachCells?.values() || [])].some(breach =>
            (breach.followers || []).some(follower => follower.alive && follower.reachedSettlementId === city.settlementId))) {
            city.isUnderSiege = true;
        }
    }

    // 2. 若上一微时间片存活的某聚落在本时间片覆灭（网格上已无对应人类细胞）
    for (const prev of prevActiveCities) {
        if (activeIds.has(prev.settlementId)) continue;
        const playerNear = Math.max(Math.abs(prev.coord.gx - playerPos.gx), Math.abs(prev.coord.gy - playerPos.gy)) <= 2;
        // 若此前未留音叉传说且玩家不在场 -> 自动留下 UNNAMED_RIFT_DEMON (dead_text，无音叉关联)
        const reachedByFollower = [...(worldState.breachCells?.values() || [])].some(breach =>
            (breach.followers || []).some(follower => follower.reachedSettlementId === prev.settlementId));
        if (!playerNear && reachedByFollower && !worldState.legends.some((l) => l.sourceSettlementId === prev.settlementId)) {
            recordEmergentBreachOutcome(worldState, {
                settlementId: prev.settlementId,
                playerEnteredCity: false,
                breachOpened: true,
                breachSealed: false,
                cityDestroyed: true,
            });
        }
    }

    // 3. 商队实体移动与传说同步/自然灭口降级
    const caravanStats = stepCaravanAgents(worldState);
    stepLegendsAndCaravans(worldState, 0, caravanStats.caravanAllowed);
    return caravanStats;
}

export function stepLegendsAndCaravans(worldState, yearsElapsed = 0, knownCaravanActive = null) {
    const activeCities = worldState.settlements.filter((s) => s.isActive && s.livingWitnessCount > 0);
    const caravanActive = knownCaravanActive ?? canSpawnCaravan(worldState);
    worldState.caravanActive = caravanActive;

    for (const legend of worldState.legends) {
        if (legend.state === 'eradicated') continue;

        const livingKnowers = legend.knownBySettlementIds.filter((sid) =>
            activeCities.some((c) => c.settlementId === sid)
        );
        legend.knownBySettlementIds = livingKnowers;

        if (legend.state === 'living_oral' && livingKnowers.length === 0) {
            legend.state = 'dead_text';
        }

        if (yearsElapsed > 0) {
            legend.fidelity = Math.max(0, Number((legend.fidelity * Math.exp(-yearsElapsed / 110)).toFixed(3)));
            // 仅正面以外（hostile_breach）高显著度传说在失真后恶化为神话禁忌；benevolent_aid 绝不反转为敌意
            if (legend.causalValence !== 'benevolent_aid' && legend.fidelity < 0.35 && legend.mythSalience >= 0.5) {
                legend.distortedToMyth = true;
            }
        }
    }
    recomputeSettlementHostility(worldState);

    return {
        activeSettlementCount: activeCities.length,
        caravanActive,
    };
}
