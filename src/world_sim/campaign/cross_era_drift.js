import { CELL_TYPE } from '../cell.js';
import {
    CORE_RADIUS,
    MACRO_TILE_SIZE,
    MAX_CREEP_CELLS_PER_ERA,
    WORLD_CENTER,
    WORLD_SIZE,
} from './constants.js';
import {
    classifyRingId,
    seedMultiPointHumansAndBio,
    spawnAdaptiveBioCluster,
    syncSettlementsFromGrid,
} from './island_canon_init.js';
import { stepProgressiveBetaMining } from './cell_adapter.js';
import {
    buildEraStoryDigest,
    buildTierConsistentSettlementName,
    formatDominantCauseLabel,
    recordCausalEvent,
    runSimulationLogicAudit,
} from './causal_chronicle.js';
import {
    recomputeSettlementHostility,
    stepCenturyKnowledgeInheritance,
} from './knowledge_and_legends.js';

export const coordKey = (c) => `${c.gx},${c.gy}`;

const TILES_PER_AXIS = Math.ceil(WORLD_SIZE / MACRO_TILE_SIZE);

function getMacroTileRing(tx, ty) {
    /** @type {Record<string, number>} */
    const counts = {};
    for (let dy = 0; dy < MACRO_TILE_SIZE; dy++) {
        for (let dx = 0; dx < MACRO_TILE_SIZE; dx++) {
            const gx = tx * MACRO_TILE_SIZE + dx;
            const gy = ty * MACRO_TILE_SIZE + dy;
            if (gx >= WORLD_SIZE || gy >= WORLD_SIZE) continue;
            const ring = classifyRingId(gx, gy, true);
            counts[ring] = (counts[ring] || 0) + 1;
        }
    }
    let bestRing = 'ring_outer';
    let bestCount = -1;
    for (const [ring, cnt] of Object.entries(counts)) {
        if (cnt > bestCount) {
            bestRing = ring;
            bestCount = cnt;
        }
    }
    return bestRing;
}

function isAnchoredMacroTile(tx, ty, tileRing) {
    if (tileRing === 'ring_core' || tileRing === 'ring_coast') return true;
    const cx = tx * MACRO_TILE_SIZE + 1;
    const cy = ty * MACRO_TILE_SIZE + 1;
    if (Math.hypot(cx - WORLD_CENTER.gx, cy - WORLD_CENTER.gy) <= CORE_RADIUS + 1) return true;
    return false;
}

/**
 * 构建单次跨世（70–150 年）6 大连贯微板块的有界浅表地质蠕移映射（|dx|, |dy| <= MAX_CREEP_CELLS_PER_ERA = 2 格/百年）。
 */
function buildMacroTileCreepMap(rng, years = 100) {
    const tileRings = Array.from({ length: TILES_PER_AXIS }, (_, ty) =>
        Array.from({ length: TILES_PER_AXIS }, (_, tx) => getMacroTileRing(tx, ty))
    );

    const plateCount = 6;
    const scale = Math.max(0.7, Math.min(1.5, years / 100));
    const maxStep = Math.max(1, Math.min(MAX_CREEP_CELLS_PER_ERA, Math.round(MAX_CREEP_CELLS_PER_ERA * scale)));
    const nonzeroDirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
        { dx: maxStep, dy: 0 },
        { dx: -maxStep, dy: 0 },
        { dx: 0, dy: maxStep },
        { dx: 0, dy: -maxStep },
    ];
    const plateDrifts = Array.from({ length: plateCount }, (_, p) => {
        // 至少前 4 个板块保持显著移动，确保真实挤压/拉张断层带出现
        if (p < 4 || rng() < 0.72) {
            return nonzeroDirs[(p * 2 + Math.floor(rng() * 3)) % nonzeroDirs.length];
        }
        return { dx: 0, dy: 0 };
    });

    const creepMap = new Map();
    for (let ty = 0; ty < TILES_PER_AXIS; ty++) {
        for (let tx = 0; tx < TILES_PER_AXIS; tx++) {
            const ring = tileRings[ty][tx];
            if (isAnchoredMacroTile(tx, ty, ring)) {
                creepMap.set(`${tx},${ty}`, { dx: 0, dy: 0, plateId: -1 });
                continue;
            }
            const cx = tx * MACRO_TILE_SIZE + 1;
            const cy = ty * MACRO_TILE_SIZE + 1;
            const angle = Math.atan2(cy - WORLD_CENTER.gy, cx - WORLD_CENTER.gx) + Math.PI;
            const warp = Math.sin(cx * 0.14 + cy * 0.11) * 0.35;
            const plateId = Math.floor(((angle / (2 * Math.PI)) * plateCount + warp + plateCount)) % plateCount;
            const drift = plateDrifts[plateId];
            creepMap.set(`${tx},${ty}`, { dx: drift.dx, dy: drift.dy, plateId });
        }
    }
    return creepMap;
}

const clampElev = (v) => Math.max(0.04, Math.min(0.96, v));
const clampNum = (v, min, max) => Math.max(min, Math.min(max, v));

const DYNASTY_EPITHETS = ['灰炉', '裂谷', '寒脊', '风廊', '晶礁', '余烬'];

/**
 * 依据 6 大微板块蠕移映射，仅在板块真实汇聚/拉张交界处产生连贯山脊抬升与裂谷下切。
 */
export function applyCrossEraTectonicRelief(engine, creepMap, years = 100, rng = Math.random) {
    let upliftedCells = 0;
    let riftedCells = 0;
    let maxDeltaElevation = 0;
    const yearScale = clampNum(years / 100, 0.7, 1.5);

    const applyDelta = (gx, gy, delta) => {
        if (gx < 0 || gx >= WORLD_SIZE || gy < 0 || gy >= WORLD_SIZE) return;
        const cell = engine.grid[gy]?.[gx];
        if (!cell || !cell.exists) return;
        const ring = classifyRingId(gx, gy, true);
        if (ring === 'ring_core' || ring === 'ring_coast') return;

        const prev = cell.terrainElevation ?? 0.4;
        const next = clampElev(prev + delta);
        const actualDelta = Math.abs(next - prev);
        if (actualDelta <= 0.0001) return;
        cell.terrainElevation = next;
        if (next > prev) upliftedCells++;
        else riftedCells++;
        if (actualDelta > maxDeltaElevation) maxDeltaElevation = actualDelta;
    };

    for (let ty = 0; ty < TILES_PER_AXIS; ty++) {
        for (let tx = 0; tx < TILES_PER_AXIS; tx++) {
            const shiftA = creepMap.get(`${tx},${ty}`) || { dx: 0, dy: 0, plateId: -1 };

            if (tx + 1 < TILES_PER_AXIS) {
                const shiftR = creepMap.get(`${tx + 1},${ty}`) || { dx: 0, dy: 0, plateId: -1 };
                const convX = shiftA.dx - shiftR.dx;
                if (convX !== 0 && shiftA.plateId !== shiftR.plateId) {
                    const bx = (tx + 1) * MACRO_TILE_SIZE;
                    const delta = (convX > 0
                        ? +(0.065 + Math.min(2, convX) * 0.03)
                        : -(0.055 + Math.min(2, -convX) * 0.025)) * yearScale;
                    for (let by = ty * MACRO_TILE_SIZE; by < (ty + 1) * MACRO_TILE_SIZE; by++) {
                        applyDelta(bx - 1, by, delta);
                        applyDelta(bx, by, delta);
                        applyDelta(bx - 2, by, delta * 0.45);
                        applyDelta(bx + 1, by, delta * 0.45);
                    }
                }
            }

            if (ty + 1 < TILES_PER_AXIS) {
                const shiftD = creepMap.get(`${tx},${ty + 1}`) || { dx: 0, dy: 0, plateId: -1 };
                const convY = shiftA.dy - shiftD.dy;
                if (convY !== 0 && shiftA.plateId !== shiftD.plateId) {
                    const by = (ty + 1) * MACRO_TILE_SIZE;
                    const delta = (convY > 0
                        ? +(0.065 + Math.min(2, convY) * 0.03)
                        : -(0.055 + Math.min(2, -convY) * 0.025)) * yearScale;
                    for (let bx = tx * MACRO_TILE_SIZE; bx < (tx + 1) * MACRO_TILE_SIZE; bx++) {
                        applyDelta(bx, by - 1, delta);
                        applyDelta(bx, by, delta);
                        applyDelta(bx, by - 2, delta * 0.45);
                        applyDelta(bx, by + 1, delta * 0.45);
                    }
                }
            }
        }
    }

    // 每世 1 处局域盆地缓沉（半径 2，避开核心高原与海边孤礁）
    const basinCandidates = [];
    for (let y = 4; y < WORLD_SIZE - 4; y++) {
        for (let x = 4; x < WORLD_SIZE - 4; x++) {
            const c = engine.grid[y][x];
            if (!c.exists) continue;
            const ring = classifyRingId(x, y, true);
            if (ring === 'ring_outer' || ring === 'ring_beta') {
                basinCandidates.push({ x, y });
            }
        }
    }
    if (basinCandidates.length > 0) {
        const pick = basinCandidates[Math.floor(rng() * basinCandidates.length)];
        for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
                const dist = Math.hypot(dx, dy);
                if (dist <= 2.1) {
                    applyDelta(pick.x + dx, pick.y + dy, -0.055 * yearScale * (1 - dist / 2.6));
                }
            }
        }
    }

    return {
        plateCount: 6,
        upliftedCells,
        riftedCells,
        maxDeltaElevation: Number(maxDeltaElevation.toFixed(3)),
    };
}

function isNearAlpha(engine, gx, gy, radius = 2) {
    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            if (engine.grid[gy + dy]?.[gx + dx]?.crystalState === CELL_TYPE.ALPHA) {
                return true;
            }
        }
    }
    return false;
}

function clearHumanCell(cell) {
    cell.crystalState = CELL_TYPE.EMPTY;
    cell.prosperity = 0;
    cell.bioAttributes = null;
    cell.migrant = null;
}

function snapshotHumanComponents(engine, previousSettlements = []) {
    const visited = Array.from({ length: WORLD_SIZE }, () => Array(WORLD_SIZE).fill(false));
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    const snapshots = [];
    const usedPrevIds = new Set();
    const usedNames = new Set();

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = engine.grid[y][x];
            if (visited[y][x] || !c.exists || c.crystalState !== CELL_TYPE.BIO || c.bioAttributes?.speciesId !== 0) {
                continue;
            }
            const cells = [];
            const q = [[x, y]];
            visited[y][x] = true;
            for (let head = 0; head < q.length; head++) {
                const [cx, cy] = q[head];
                cells.push(engine.grid[cy][cx]);
                for (const [dx, dy] of dirs) {
                    const nx = cx + dx;
                    const ny = cy + dy;
                    if (nx < 0 || nx >= WORLD_SIZE || ny < 0 || ny >= WORLD_SIZE || visited[ny][nx]) continue;
                    const nc = engine.grid[ny][nx];
                    if (nc.exists && nc.crystalState === CELL_TYPE.BIO && nc.bioAttributes?.speciesId === 0) {
                        visited[ny][nx] = true;
                        q.push([nx, ny]);
                    }
                }
            }
            const avgX = Math.round(cells.reduce((s, cell) => s + cell.x, 0) / cells.length);
            const avgY = Math.round(cells.reduce((s, cell) => s + cell.y, 0) / cells.length);
            let rep = cells[0];
            let bestD = Infinity;
            for (const cell of cells) {
                const d = Math.hypot(cell.x - avgX, cell.y - avgY);
                if (d < bestD) {
                    bestD = d;
                    rep = cell;
                }
            }
            let matched = null;
            let bestMatchD = 6;
            for (const prev of previousSettlements) {
                if (usedPrevIds.has(prev.settlementId)) continue;
                const d = Math.hypot(prev.coord.gx - rep.x, prev.coord.gy - rep.y);
                if (d < bestMatchD) {
                    bestMatchD = d;
                    matched = prev;
                }
            }
            if (matched) usedPrevIds.add(matched.settlementId);
            const n = cells.length;
            const ringId = classifyRingId(rep.x, rep.y, true);
            const tier = n <= 4 ? 'village' : n <= 8 ? 'town' : 'citadel';
            const name = buildTierConsistentSettlementName(
                ringId,
                tier,
                { gx: rep.x, gy: rep.y },
                usedNames,
                matched?.name ?? null
            );
            usedNames.add(name);
            snapshots.push({
                cells,
                coord: { gx: rep.x, gy: rep.y },
                ringId,
                cellCount: n,
                tier,
                avgTemp: cells.reduce((s, cell) => s + (cell.temperature ?? 16), 0) / n,
                avgProsperity: cells.reduce((s, cell) => s + (cell.prosperity ?? 60), 0) / n,
                avgCiv: cells.reduce((s, cell) => s + (cell.bioAttributes?.civilizationLevel ?? 0.35), 0) / n,
                optMinTemp: cells.reduce((s, cell) => s + (cell.bioAttributes?.minTemp ?? 2), 0) / n,
                optMaxTemp: cells.reduce((s, cell) => s + (cell.bioAttributes?.maxTemp ?? 30), 0) / n,
                settlementId: matched?.settlementId ?? `snap_${ringId}_${rep.x}_${rep.y}`,
                name,
                dynastyIndex: matched?.dynastyIndex ?? 1,
            });
        }
    }
    return snapshots;
}

/**
 * 50×50 真实网格 Dijkstra 迁徙寻路：受 terrainMoveCost、陡坡峭壁（>0.36）、Alpha 禁区与雷暴约束，
 * 并基于路途总代价与严寒/陡坡步数计算真实减员率。
 */
function findHabitableExodusRoute(engine, origin, targetRingId, optTemp, avoidedCoords = []) {
    const N = WORLD_SIZE;
    const total = N * N;
    const dist = new Float64Array(total).fill(Infinity);
    const prev = new Int32Array(total).fill(-1);
    const visited = new Uint8Array(total);
    const startIdx = origin.gy * N + origin.gx;
    dist[startIdx] = 0;

    const heap = [[0, startIdx]];
    const popMin = () => {
        const top = heap[0];
        const last = heap.pop();
        if (heap.length > 0) {
            heap[0] = last;
            let i = 0;
            while (true) {
                let smallest = i;
                const l = i * 2 + 1;
                const r = i * 2 + 2;
                if (l < heap.length && heap[l][0] < heap[smallest][0]) smallest = l;
                if (r < heap.length && heap[r][0] < heap[smallest][0]) smallest = r;
                if (smallest === i) break;
                [heap[i], heap[smallest]] = [heap[smallest], heap[i]];
                i = smallest;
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

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (heap.length > 0) {
        const [d, u] = popMin();
        if (visited[u] || d > 95) continue;
        visited[u] = 1;
        const ux = u % N;
        const uy = Math.floor(u / N);
        const uCell = engine.grid[uy][ux];

        for (const [dx, dy] of dirs) {
            const vx = ux + dx;
            const vy = uy + dy;
            if (vx < 0 || vx >= N || vy < 0 || vy >= N) continue;
            const vCell = engine.grid[vy][vx];
            if (!vCell.exists || vCell.crystalState === CELL_TYPE.ALPHA) continue;
            if (Math.abs((vCell.terrainElevation ?? 0.4) - (uCell.terrainElevation ?? 0.4)) > 0.36) continue;

            let stepCost = vCell.terrainMoveCost ?? 1;
            if (Math.abs((vCell.temperature ?? 16) - optTemp) > 10) stepCost += 3.5;
            if (vCell.hasThunderstorm) stepCost += 2.5;
            if (isNearAlpha(engine, vx, vy, 1)) stepCost += 6.0;

            const v = vy * N + vx;
            const nd = d + stepCost;
            if (nd < dist[v]) {
                dist[v] = nd;
                prev[v] = u;
                pushHeap([nd, v]);
            }
        }
    }

    const searchRing = targetRingId === 'ring_alpha' ? 'ring_outer' : targetRingId;
    let bestTarget = null;
    let bestScore = -Infinity;
    for (let y = 2; y < N - 2; y++) {
        for (let x = 2; x < N - 2; x++) {
            const idx = y * N + x;
            if (!Number.isFinite(dist[idx])) continue;
            const c = engine.grid[y][x];
            if (!c.exists || c.crystalState !== CELL_TYPE.EMPTY) continue;
            if ((c.terrainSlope ?? 0) > 0.28) continue;
            const r = classifyRingId(x, y, true);
            if (r !== searchRing && !(searchRing === 'ring_beta' && r === 'ring_outer')) continue;
            const dOrigin = Math.hypot(x - origin.gx, y - origin.gy);
            if (dOrigin < 4 || dOrigin > 24) continue;
            if (isNearAlpha(engine, x, y, 2)) continue;
            if (avoidedCoords.some((a) => Math.hypot(a.gx - x, a.gy - y) < 5)) continue;

            const score = 24 - Math.abs((c.temperature ?? 16) - optTemp) * 1.6 -
                (c.terrainSlope ?? 0) * 20 +
                (c.terrainBasinDepth ?? 0) * 14 -
                dist[idx] * 0.25;
            if (score > bestScore) {
                bestScore = score;
                bestTarget = { gx: x, gy: y, idx, pathCost: dist[idx], temperature: c.temperature ?? 16 };
            }
        }
    }

    if (!bestTarget) return null;

    const path = [];
    let cur = bestTarget.idx;
    let harshSteps = 0;
    while (cur !== -1) {
        const px = cur % N;
        const py = Math.floor(cur / N);
        path.push({ gx: px, gy: py });
        const pc = engine.grid[py][px];
        if (Math.abs((pc.temperature ?? 16) - optTemp) > 10 || (pc.terrainSlope ?? 0) > 0.26 || pc.hasThunderstorm) {
            harshSteps++;
        }
        cur = prev[cur];
    }
    path.reverse();

    const attritionRatio = clampNum(0.32 + bestTarget.pathCost * 0.011 + harshSteps * 0.04, 0.35, 0.82);
    return {
        target: { gx: bestTarget.gx, gy: bestTarget.gy },
        targetTemp: bestTarget.temperature,
        path,
        pathCost: Number(bestTarget.pathCost.toFixed(1)),
        harshSteps,
        attritionRatio: Number(attritionRatio.toFixed(2)),
    };
}

function applyDynastyTurnover(worldState, snap, years, envStress, chronicle, parentEvtIds = []) {
    // 仅中镇与大城邦在稳定留守后才记入朝代更替；小村不单独刷朝代称号
    if (snap.cellCount < 5) return snap.dynastyIndex;
    const prob = envStress >= 3.0 ? 1.0 : clampNum(0.45 + (years - 70) / 140, 0.45, 0.98);
    if (worldState.rng() > prob) return snap.dynastyIndex;

    const nextDynasty = (snap.dynastyIndex || 1) + 1;
    const epithet = DYNASTY_EPITHETS[(nextDynasty + worldState.eraIndex) % DYNASTY_EPITHETS.length];
    const baseName = snap.name.replace(/·第\d+朝.*$/, '');
    const nextName = `${baseName}·第${nextDynasty}朝(${epithet})`;

    const targetSettlement = worldState.settlements.find(
        (s) => s.settlementId === snap.settlementId || Math.hypot(s.coord.gx - snap.coord.gx, s.coord.gy - snap.coord.gy) < 6
    );
    if (targetSettlement) {
        targetSettlement.dynastyIndex = nextDynasty;
        targetSettlement.name = nextName;
        for (const lid of targetSettlement.knownLegendIds || []) {
            const leg = worldState.legends?.find((l) => l.legendId === lid);
            if (leg) {
                leg.fidelity = Math.max(0.25, Number(((leg.fidelity ?? 0.9) - 0.08).toFixed(2)));
            }
        }
    }
    const line = `${baseName} 在 ${years} 年间历经朝代更替（第 ${nextDynasty} 朝·${epithet}）`;
    chronicle.push(line);
    recordCausalEvent(worldState, {
        category: 'dynasty_turnover',
        causedBy: parentEvtIds,
        actors: [snap.settlementId],
        coord: snap.coord,
        dominantCause: envStress >= 2.2 ? 'climate_volatility' : 'dynasty_succession',
        evidence: {
            years,
            dynastyIndex: nextDynasty,
            epithet,
            envStress: Number(envStress.toFixed(2)),
        },
        title: `${baseName} 第 ${nextDynasty} 朝更替（${epithet}）`,
        story: line,
    });
    return nextDynasty;
}

function solveCenturyBioNicheShift(engine, worldState) {
    let bioShifted = 0;
    let bioAdapted = 0;
    const rng = worldState.rng;
    const toProcess = [];

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = engine.grid[y][x];
            if (!c.exists || c.crystalState !== CELL_TYPE.BIO || !c.bioAttributes || c.bioAttributes.speciesId === 0) {
                continue;
            }
            const a = c.bioAttributes;
            const t = c.temperature ?? 16;
            const outExtreme = t < a.survivalMinTemp || t > a.survivalMaxTemp;
            const outComfort = t < a.minTemp - 6 || t > a.maxTemp + 6;
            if (outExtreme || outComfort) {
                toProcess.push({ cell: c, outExtreme });
            }
        }
    }

    for (const item of toProcess) {
        const { cell, outExtreme } = item;
        if (cell.crystalState !== CELL_TYPE.BIO || !cell.bioAttributes) continue;
        const attrs = cell.bioAttributes;
        const midTemp = (attrs.minTemp + attrs.maxTemp) / 2;

        let bestSpot = null;
        let bestScore = -Infinity;
        for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nx = cell.x + dx;
                const ny = cell.y + dy;
                const nc = engine.grid[ny]?.[nx];
                if (!nc || !nc.exists || nc.crystalState !== CELL_TYPE.EMPTY) continue;
                if (Math.abs((nc.terrainElevation ?? 0.4) - (cell.terrainElevation ?? 0.4)) > 0.36) continue;
                if (isNearAlpha(engine, nx, ny, 1)) continue;
                const score = -Math.abs((nc.temperature ?? 16) - midTemp) - Math.hypot(dx, dy) * 0.5;
                if (score > bestScore && Math.abs((nc.temperature ?? 16) - midTemp) + 1 < Math.abs((cell.temperature ?? 16) - midTemp)) {
                    bestScore = score;
                    bestSpot = nc;
                }
            }
        }

        if (bestSpot) {
            if (rng() < 0.7) {
                bestSpot.crystalState = CELL_TYPE.BIO;
                bestSpot.prosperity = Math.max(45, (cell.prosperity ?? 70) * 0.78);
                bestSpot.bioAttributes = { ...attrs };
                bioShifted++;
            }
            clearHumanCell(cell);
        } else if (outExtreme) {
            if (rng() < 0.3) {
                const nt = cell.temperature ?? 16;
                const newId = worldState.nextBioSpeciesId || 120;
                worldState.nextBioSpeciesId = newId + 1;
                cell.bioAttributes = {
                    ...attrs,
                    speciesId: newId,
                    color: `hsl(${(newId * 53) % 360}, 72%, 58%)`,
                    minTemp: nt - 10,
                    maxTemp: nt + 10,
                    survivalMinTemp: nt - 24,
                    survivalMaxTemp: nt + 24,
                };
                cell.prosperity = Math.max(45, (cell.prosperity ?? 65) * 0.72);
                bioAdapted++;
            } else {
                clearHumanCell(cell);
            }
        }
    }

    return { bioShifted, bioAdapted };
}

function enforceCenturyBioCarryingCapacity(engine, worldState) {
    const rng = worldState.rng;
    let landCells = 0;
    const bySpecies = new Map();

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = engine.grid[y][x];
            if (!c.exists) continue;
            landCells++;
            if (c.crystalState === CELL_TYPE.BIO && c.bioAttributes && c.bioAttributes.speciesId !== 0) {
                const spId = c.bioAttributes.speciesId;
                if (!bySpecies.has(spId)) bySpecies.set(spId, []);
                bySpecies.get(spId).push(c);
            }
        }
    }

    let culled = 0;
    // 1. 单个过度扩张非人物种 (>16格) 触发百年过牧/冬季回落
    for (const [, cells] of bySpecies.entries()) {
        if (cells.length <= 16) continue;
        const trimRatio = 0.30 + rng() * 0.15;
        const targetRemove = Math.min(cells.length - 8, Math.floor(cells.length * trimRatio));
        const ranked = [...cells].sort((a, b) => (a.prosperity ?? 60) - (b.prosperity ?? 60));
        for (let i = 0; i < targetRemove; i++) {
            clearHumanCell(ranked[i]);
            culled++;
        }
    }

    // 2. 全岛非人生物总承载上限（<= 5.5% 陆地），回落至 ~4.2% 并保底保留至少 2 支兴旺物种
    const softCap = Math.floor(landCells * 0.055);
    const targetFloor = Math.floor(landCells * 0.042);
    const liveList = [];
    const liveBySpecies = new Map();
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = engine.grid[y][x];
            if (c.exists && c.crystalState === CELL_TYPE.BIO && c.bioAttributes && c.bioAttributes.speciesId !== 0) {
                liveList.push(c);
                const spId = c.bioAttributes.speciesId;
                if (!liveBySpecies.has(spId)) liveBySpecies.set(spId, []);
                liveBySpecies.get(spId).push(c);
            }
        }
    }

    if (liveList.length > softCap) {
        const sortedSpecies = [...liveBySpecies.entries()].sort((a, b) => b[1].length - a[1].length);
        const protectedSpecies = new Set(sortedSpecies.slice(0, 2).map(([id]) => id));
        let remaining = liveList.length;
        for (const [spId, cells] of sortedSpecies) {
            if (remaining <= targetFloor) break;
            const minKeep = protectedSpecies.has(spId) ? 6 : 3;
            if (cells.length <= minKeep) continue;
            const ranked = [...cells].sort((a, b) => (a.prosperity ?? 60) - (b.prosperity ?? 60));
            const canTrim = Math.min(cells.length - minKeep, remaining - targetFloor);
            for (let i = 0; i < canTrim; i++) {
                clearHumanCell(ranked[i]);
                remaining--;
                culled++;
            }
        }
    }

    return culled;
}

function hasNearbyUnminedBeta(engine, gx, gy, radius = 3) {
    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            const nc = engine.grid[gy + dy]?.[gx + dx];
            if (nc && nc.exists && nc.crystalState === CELL_TYPE.BETA) return true;
        }
    }
    return false;
}

function adjustSettlementCivilization(cells, delta) {
    for (const c of cells) {
        if (c.crystalState === CELL_TYPE.BIO && c.bioAttributes) {
            const cur = c.bioAttributes.civilizationLevel ?? 0.34;
            c.bioAttributes.civilizationLevel = clampNum(cur + delta, 0.28, 0.92);
        }
    }
}

function computeStressBreakdown(engine, snap, liveCells, newAvgTemp) {
    const tempDelta = newAvgTemp - snap.avgTemp;
    const coldExposure = Math.max(0, snap.optMinTemp - newAvgTemp);
    const heatExposure = Math.max(0, newAvgTemp - snap.optMaxTemp);
    const thermalShift = Math.abs(tempDelta) >= 3.0 ? Math.abs(tempDelta) * 0.55 : 0;
    const slopeHazard = liveCells.filter((c) => (c.terrainSlope ?? 0) > 0.30).length * 1.1;
    const alphaThreat = isNearAlpha(engine, snap.coord.gx, snap.coord.gy, 2) ? 3.2 : 0;
    const stormHazard = liveCells.some((c) => c.hasThunderstorm) ? 1.0 : 0;

    const stressBreakdown = {
        coldExposure: Number(coldExposure.toFixed(2)),
        heatExposure: Number(heatExposure.toFixed(2)),
        thermalShift: Number(thermalShift.toFixed(2)),
        slopeHazard: Number(slopeHazard.toFixed(2)),
        alphaThreat: Number(alphaThreat.toFixed(2)),
        stormHazard: Number(stormHazard.toFixed(2)),
    };

    const envStress = coldExposure + heatExposure + thermalShift + slopeHazard + alphaThreat + stormHazard;
    const candidates = [
        ['tectonic_cooling', coldExposure + (tempDelta < -2 ? thermalShift : 0)],
        ['tectonic_warming', heatExposure + (tempDelta > 2 ? thermalShift : 0)],
        ['tectonic_cliff_uplift', slopeHazard],
        ['alpha_encroachment', alphaThreat],
        ['orographic_storm', stormHazard],
        ['climate_volatility', thermalShift],
    ].sort((a, b) => b[1] - a[1]);

    const dominantCause = candidates[0][1] > 0 ? candidates[0][0] : 'climate_volatility';
    return { envStress, tempDelta, stressBreakdown, dominantCause };
}

/**
 * Stage 3：百年尺度分层聚落迁徙/折损/朝代更替与生物生态位求解器（输出完整因果事件链）。
 */
function solveCenturySettlementsAndBio(worldState, snapshots, years, { tectonicEvtId, climateEvtId } = {}) {
    const engine = worldState.engine;
    const migrations = [];
    const chronicle = [];
    const avoidedCoords = snapshots.map((s) => ({ ...s.coord }));
    let projectedSettlements = snapshots.length;
    const survivingSnapshots = [];
    const migrationMap = new Map();
    const dynastyTurnedIds = new Set();

    for (const snap of snapshots) {
        const liveCells = snap.cells.filter(
            (c) => c.exists && c.crystalState === CELL_TYPE.BIO && c.bioAttributes?.speciesId === 0
        );
        const tier = (snap.cellCount >= 9 || snap.avgCiv >= 0.52)
            ? 'citadel'
            : (snap.cellCount >= 5 && snap.avgProsperity >= 72)
                ? 'town'
                : 'village';

        if (liveCells.length === 0) {
            const optTemp = (snap.optMinTemp + snap.optMaxTemp) / 2;
            const route = findHabitableExodusRoute(engine, snap.coord, snap.ringId, optTemp, avoidedCoords);
            worldState.abandonedSites = [
                ...(worldState.abandonedSites || []).slice(-15),
                { coord: { ...snap.coord }, name: snap.name, eraIndex: worldState.eraIndex, reason: 'climate_shock_exodus' },
            ];
            const effAttr = route ? Math.min(0.85, Number((route.attritionRatio + 0.08).toFixed(2))) : 1;
            if (route && effAttr < 0.78) {
                const placed = spawnAdaptiveBioCluster(engine, route.target.gx, route.target.gy, {
                    speciesId: 0,
                    color: '#4ade80',
                    size: 1,
                    tolerance: 14,
                });
                if (placed > 0) {
                    const cc = engine.grid[route.target.gy]?.[route.target.gx];
                    if (cc?.crystalState === CELL_TYPE.BIO) cc.prosperity = 42;
                    avoidedCoords.push(route.target);
                    const attritionPct = Math.round(effAttr * 100);
                    migrations.push({
                        type: 'exodus_migrated',
                        tier,
                        settlementName: snap.name,
                        from: { ...snap.coord },
                        to: { ...route.target },
                        path: route.path,
                        attritionPct,
                    });
                    const story = `${snap.name} 因气候剧震弃址举村逃往 (${route.target.gx},${route.target.gy})，途中折损 ${attritionPct}% 人口`;
                    chronicle.push(story);
                    recordCausalEvent(worldState, {
                        category: 'settlement_exodus',
                        causedBy: [climateEvtId].filter(Boolean),
                        actors: [snap.settlementId],
                        coord: route.target,
                        dominantCause: 'climate_volatility',
                        evidence: {
                            from: snap.coord,
                            to: route.target,
                            attritionPct,
                            pathLen: route.path.length,
                            stressBreakdown: { thermalShift: 6 },
                        },
                        title: `${snap.name} 剧震弃址迁徙`,
                        story,
                    });
                    continue;
                }
            }
            migrations.push({
                type: 'exodus_perished',
                tier,
                settlementName: snap.name,
                from: { ...snap.coord },
                to: null,
                path: route?.path || [],
                attritionPct: 100,
            });
            const story = `${snap.name} 在百年气候剧变中弃址覆灭，留下废弃旧址`;
            chronicle.push(story);
            recordCausalEvent(worldState, {
                category: 'settlement_exodus',
                causedBy: [climateEvtId].filter(Boolean),
                actors: [snap.settlementId],
                coord: snap.coord,
                dominantCause: 'climate_volatility',
                evidence: { from: snap.coord, attritionPct: 100, stressBreakdown: { thermalShift: 6 } },
                title: `${snap.name} 途中覆灭`,
                story,
            });
            continue;
        }

        const n = liveCells.length;
        const newAvgTemp = liveCells.reduce((s, c) => s + (c.temperature ?? 16), 0) / n;
        const optTemp = (snap.optMinTemp + snap.optMaxTemp) / 2;
        const { envStress, tempDelta, stressBreakdown, dominantCause } = computeStressBreakdown(
            engine,
            snap,
            liveCells,
            newAvgTemp
        );
        const causeLabel = formatDominantCauseLabel(dominantCause);
        const parentEvtId = dominantCause === 'tectonic_cliff_uplift' ? tectonicEvtId : climateEvtId;

        if (tier === 'village' && envStress >= 3.5) {
            for (const c of liveCells) clearHumanCell(c);
            const route = findHabitableExodusRoute(engine, snap.coord, snap.ringId, optTemp, avoidedCoords);
            worldState.abandonedSites = [
                ...(worldState.abandonedSites || []).slice(-15),
                { coord: { ...snap.coord }, name: snap.name, eraIndex: worldState.eraIndex, reason: dominantCause },
            ];
            if (route && route.attritionRatio < 0.78) {
                const survivors = Math.max(1, Math.min(3, Math.round(snap.cellCount * (1 - route.attritionRatio))));
                const placed = spawnAdaptiveBioCluster(engine, route.target.gx, route.target.gy, {
                    speciesId: 0,
                    color: '#4ade80',
                    size: survivors,
                    tolerance: 14,
                });
                if (placed > 0) {
                    avoidedCoords.push(route.target);
                    const remnantPros = Math.max(40, Math.round(snap.avgProsperity * (1 - route.attritionRatio * 0.55)));
                    for (let dy = -2; dy <= 2; dy++) {
                        for (let dx = -2; dx <= 2; dx++) {
                            const cc = engine.grid[route.target.gy + dy]?.[route.target.gx + dx];
                            if (cc?.crystalState === CELL_TYPE.BIO && cc.bioAttributes?.speciesId === 0) {
                                cc.prosperity = remnantPros;
                            }
                        }
                    }
                    const attritionPct = Math.round(route.attritionRatio * 100);
                    migrations.push({
                        type: 'exodus_migrated',
                        tier,
                        settlementName: snap.name,
                        from: { ...snap.coord },
                        to: { ...route.target },
                        path: route.path,
                        attritionPct,
                    });
                    const story = `${snap.name} 因「${causeLabel}」(Δ${tempDelta.toFixed(1)}℃, stress=${envStress.toFixed(1)})举村迁至 (${route.target.gx},${route.target.gy})，途中折损 ${attritionPct}% 人口`;
                    chronicle.push(story);
                    recordCausalEvent(worldState, {
                        category: 'settlement_exodus',
                        causedBy: [parentEvtId].filter(Boolean),
                        actors: [snap.settlementId],
                        coord: route.target,
                        dominantCause,
                        evidence: {
                            from: snap.coord,
                            to: route.target,
                            tempDelta: Number(tempDelta.toFixed(1)),
                            envStress: Number(envStress.toFixed(2)),
                            stressBreakdown,
                            pathLen: route.path.length,
                            attritionPct,
                        },
                        title: `${snap.name} 举村迁徙 (${causeLabel})`,
                        story,
                    });
                    continue;
                }
            }
            migrations.push({
                type: 'exodus_perished',
                tier,
                settlementName: snap.name,
                from: { ...snap.coord },
                to: null,
                path: route?.path || [],
                attritionPct: 100,
            });
            const story = `${snap.name} 因「${causeLabel}」被迫弃址但无安全通道可达，在迁徙途中覆灭`;
            chronicle.push(story);
            recordCausalEvent(worldState, {
                category: 'settlement_exodus',
                causedBy: [parentEvtId].filter(Boolean),
                actors: [snap.settlementId],
                coord: snap.coord,
                dominantCause,
                evidence: { from: snap.coord, envStress: Number(envStress.toFixed(2)), stressBreakdown, attritionPct: 100 },
                title: `${snap.name} 迁徙覆灭`,
                story,
            });
        } else if (tier === 'town' && envStress >= 8.0) {
            for (const c of liveCells) clearHumanCell(c);
            const route = findHabitableExodusRoute(engine, snap.coord, snap.ringId, optTemp, avoidedCoords);
            worldState.abandonedSites = [
                ...(worldState.abandonedSites || []).slice(-15),
                { coord: { ...snap.coord }, name: snap.name, eraIndex: worldState.eraIndex, reason: dominantCause },
            ];
            if (route) {
                const effAttr = clampNum(route.attritionRatio * 0.88, 0.30, 0.72);
                const survivors = Math.max(2, Math.min(4, Math.round(snap.cellCount * (1 - effAttr))));
                spawnAdaptiveBioCluster(engine, route.target.gx, route.target.gy, {
                    speciesId: 0,
                    color: '#4ade80',
                    size: survivors,
                    tolerance: 14,
                });
                avoidedCoords.push(route.target);
                const attritionPct = Math.round(effAttr * 100);
                migrations.push({
                    type: 'exodus_migrated',
                    tier,
                    settlementName: snap.name,
                    from: { ...snap.coord },
                    to: { ...route.target },
                    path: route.path,
                    attritionPct,
                });
                const story = `${snap.name} 遭极端「${causeLabel}」弃镇迁至 (${route.target.gx},${route.target.gy})，折损 ${attritionPct}%`;
                chronicle.push(story);
                recordCausalEvent(worldState, {
                    category: 'settlement_exodus',
                    causedBy: [parentEvtId].filter(Boolean),
                    actors: [snap.settlementId],
                    coord: route.target,
                    dominantCause,
                    evidence: { from: snap.coord, to: route.target, envStress: Number(envStress.toFixed(2)), stressBreakdown, attritionPct },
                    title: `${snap.name} 弃镇大迁徙`,
                    story,
                });
            }
        } else if (tier === 'town' && envStress >= 3.0) {
            const ranked = [...liveCells].sort((a, b) => (b.terrainSlope ?? 0) - (a.terrainSlope ?? 0));
            const trimCount = Math.max(1, Math.floor(liveCells.length * 0.35));
            for (let i = 0; i < trimCount && liveCells.length - i > 2; i++) {
                clearHumanCell(ranked[i]);
            }
            for (let i = trimCount; i < ranked.length; i++) {
                ranked[i].prosperity = Math.max(42, Math.round((ranked[i].prosperity ?? 70) * 0.72));
            }
            let splinterEvtId = parentEvtId;
            const route = projectedSettlements < 7
                ? findHabitableExodusRoute(engine, snap.coord, snap.ringId, optTemp, avoidedCoords)
                : null;
            if (route) {
                spawnAdaptiveBioCluster(engine, route.target.gx, route.target.gy, {
                    speciesId: 0,
                    color: '#4ade80',
                    size: 2,
                    tolerance: 14,
                });
                projectedSettlements++;
                avoidedCoords.push(route.target);
                const attritionPct = Math.round(route.attritionRatio * 75);
                migrations.push({
                    type: 'town_splintered',
                    tier,
                    settlementName: snap.name,
                    from: { ...snap.coord },
                    to: { ...route.target },
                    path: route.path,
                    attritionPct,
                });
                const story = `${snap.name} 受「${causeLabel}」影响原地收缩并分出一支难民赴 (${route.target.gx},${route.target.gy}) 另立新村`;
                chronicle.push(story);
                const splEvt = recordCausalEvent(worldState, {
                    category: 'settlement_splinter',
                    causedBy: [parentEvtId].filter(Boolean),
                    actors: [snap.settlementId],
                    coord: route.target,
                    dominantCause,
                    evidence: { from: snap.coord, to: route.target, envStress: Number(envStress.toFixed(2)), stressBreakdown, attritionPct },
                    title: `${snap.name} 难民分支迁建`,
                    story,
                });
                splinterEvtId = splEvt.eventId;
            }
            adjustSettlementCivilization(liveCells, -0.04);
            survivingSnapshots.push({ snap, envStress, parentEvtIds: [splinterEvtId].filter(Boolean) });
        } else if (tier === 'citadel' && envStress >= 2.2) {
            const ranked = [...liveCells].sort(
                (a, b) => Math.hypot(b.x - snap.coord.gx, b.y - snap.coord.gy) - Math.hypot(a.x - snap.coord.gx, a.y - snap.coord.gy)
            );
            const trimCount = Math.min(Math.max(0, liveCells.length - 4), Math.floor(liveCells.length * 0.28));
            for (let i = 0; i < trimCount; i++) {
                clearHumanCell(ranked[i]);
            }
            const prosCap = Math.max(55, Math.round(108 - envStress * 3.5));
            for (let i = trimCount; i < ranked.length; i++) {
                ranked[i].prosperity = Math.min(ranked[i].prosperity ?? 80, prosCap);
                if (ranked[i].bioAttributes) {
                    ranked[i].bioAttributes.prosperityGrowth = Math.max(0.38, (ranked[i].bioAttributes.prosperityGrowth ?? 0.62) * 0.85);
                }
            }
            adjustSettlementCivilization(ranked.slice(trimCount), -0.05);
            const story = `${snap.name}（大城邦）硬扛「${causeLabel}」(stress=${envStress.toFixed(1)})，发展受限并收缩外围 ${trimCount} 格`;
            chronicle.push(story);
            const endEvt = recordCausalEvent(worldState, {
                category: 'settlement_endure',
                causedBy: [parentEvtId].filter(Boolean),
                actors: [snap.settlementId],
                coord: snap.coord,
                dominantCause,
                evidence: { trimmedCells: trimCount, prosperityCap: prosCap, envStress: Number(envStress.toFixed(2)), stressBreakdown },
                title: `${snap.name} 硬扛受限`,
                story,
            });
            survivingSnapshots.push({ snap, envStress, parentEvtIds: [endEvt.eventId] });
        } else {
            const hasBeta = hasNearbyUnminedBeta(engine, snap.coord.gx, snap.coord.gy, 3);
            if (snap.cellCount >= 8 && snap.avgProsperity >= 80 && hasBeta) {
                adjustSettlementCivilization(liveCells, 0.05);
            } else if (!hasBeta) {
                adjustSettlementCivilization(liveCells, -0.03);
            }
            survivingSnapshots.push({ snap, envStress, parentEvtIds: [climateEvtId].filter(Boolean) });
        }
    }

    // 先执行百年自然饥荒与部落兼并（剔除衰亡聚落），再仅对真正存活且未衰亡的聚落结算朝代更替（彻底消除同世悖论）
    const declinedIds = new Set();
    const postComps = snapshotHumanComponents(engine, worldState.settlements);
    if (postComps.length > 7) {
        let outerCount = postComps.filter((s) => s.ringId === 'ring_outer').length;
        let betaCount = postComps.filter((s) => s.ringId === 'ring_beta').length;
        const smallComps = postComps
            .filter((s) => s.cellCount <= 5)
            .sort((a, b) => a.avgProsperity - b.avgProsperity);
        let remainingTotal = postComps.length;
        for (const comp of smallComps) {
            if (remainingTotal <= 6) break;
            if (comp.ringId === 'ring_outer' && outerCount <= 2) continue;
            if (comp.ringId === 'ring_beta' && betaCount <= 1) continue;
            if (worldState.rng() < 0.65) {
                for (const c of comp.cells) clearHumanCell(c);
                declinedIds.add(comp.settlementId);
                worldState.abandonedSites = [
                    ...(worldState.abandonedSites || []).slice(-15),
                    { coord: { ...comp.coord }, name: comp.name, eraIndex: worldState.eraIndex, reason: 'century_decline' },
                ];
                const story = `${comp.name} 在百年饥荒与部落兼并中自然衰亡`;
                chronicle.push(story);
                recordCausalEvent(worldState, {
                    category: 'settlement_decline',
                    causedBy: [climateEvtId].filter(Boolean),
                    actors: [comp.settlementId],
                    coord: comp.coord,
                    dominantCause: 'century_famine_decline',
                    evidence: { cellCount: comp.cellCount, avgProsperity: Number(comp.avgProsperity.toFixed(1)), remainingTotal: remainingTotal - 1 },
                    title: `${comp.name} 饥荒衰亡`,
                    story,
                });
                remainingTotal--;
                if (comp.ringId === 'ring_outer') outerCount--;
                if (comp.ringId === 'ring_beta') betaCount--;
            }
        }
    }

    for (const item of survivingSnapshots) {
        if (declinedIds.has(item.snap.settlementId)) continue;
        const stillAlive = item.snap.cells.filter(
            (c) => c.exists && c.crystalState === CELL_TYPE.BIO && c.bioAttributes?.speciesId === 0
        ).length;
        if (stillAlive < 5) continue;
        const prevD = item.snap.dynastyIndex || 1;
        const nextD = applyDynastyTurnover(worldState, item.snap, years, item.envStress, chronicle, item.parentEvtIds);
        if (nextD > prevD) {
            dynastyTurnedIds.add(item.snap.settlementId);
        }
    }

    // 百年新暖谷拓荒：仅在外围偏少 (<3) 且全岛聚落 <6 时自然建立 1 座新拓荒村
    const afterComps = snapshotHumanComponents(engine, worldState.settlements);
    const outerClusterCount = afterComps.filter((s) => s.ringId === 'ring_outer').length;
    if (afterComps.length < 6 && (outerClusterCount < 2 || (outerClusterCount < 3 && worldState.rng() < 0.45))) {
        const frontierCands = [];
        for (let y = 3; y < WORLD_SIZE - 3; y++) {
            for (let x = 3; x < WORLD_SIZE - 3; x++) {
                const c = engine.grid[y][x];
                if (!c.exists || c.crystalState !== CELL_TYPE.EMPTY) continue;
                if (classifyRingId(x, y, true) !== 'ring_outer') continue;
                if ((c.terrainSlope ?? 0) > 0.24) continue;
                if ((c.temperature ?? 16) < 10 || (c.temperature ?? 16) > 24) continue;
                if (isNearAlpha(engine, x, y, 3)) continue;
                if (avoidedCoords.some((a) => Math.hypot(a.gx - x, a.gy - y) < 9)) continue;
                frontierCands.push({ gx: x, gy: y, basin: c.terrainBasinDepth ?? 0 });
            }
        }
        if (frontierCands.length > 0) {
            frontierCands.sort((a, b) => b.basin - a.basin);
            const pick = frontierCands[Math.floor(worldState.rng() * Math.min(8, frontierCands.length))];
            const placed = spawnAdaptiveBioCluster(engine, pick.gx, pick.gy, {
                speciesId: 0,
                color: '#4ade80',
                size: 2,
                tolerance: 14,
            });
            if (placed > 0) {
                const story = `流民与游商后裔于新暖谷 (${pick.gx},${pick.gy}) 拓荒建立新村落`;
                chronicle.push(story);
                recordCausalEvent(worldState, {
                    category: 'frontier_founding',
                    causedBy: [climateEvtId].filter(Boolean),
                    coord: { gx: pick.gx, gy: pick.gy },
                    dominantCause: 'new_habitable_basin',
                    evidence: { basinDepth: Number(pick.basin.toFixed(2)), placedCells: placed },
                    title: `暖谷 (${pick.gx},${pick.gy}) 拓荒建村`,
                    story,
                });
            }
        }
    }

    const { bioShifted, bioAdapted } = solveCenturyBioNicheShift(engine, worldState);
    const bioCulled = enforceCenturyBioCarryingCapacity(engine, worldState);
    for (const mig of migrations) {
        if (mig.settlementName) {
            const st = (worldState.settlements || []).find((s) => s.name === mig.settlementName);
            if (st) migrationMap.set(st.settlementId, { attritionPct: mig.attritionPct });
        }
    }
    worldState.lastEraMigrations = migrations;
    worldState.lastEraChronicle = chronicle;
    return {
        migrations,
        chronicle,
        bioShifted,
        bioAdapted,
        bioCulled,
        migrationMap,
        dynastyTurnedIds,
        climateEvtId,
    };
}

/**
 * 执行一次 70–150 年宏观跨世演进（四阶段快慢时间尺度解耦）：
 * 1) 6 块连贯微板块蠕移 + 板块交界挤压山脊/拉张裂谷；
 * 2) 20 步快松弛：推进底层引擎重算新地形气候、风场、雷暴与环形晶石稳态；
 * 3) 百年尺度分层聚落迁徙/折损/朝代更替 & 非人生物生态位迁移求解器；
 * 4) 10 步真实底层引擎收口融合。
 */
export function stepCrossEraEvolution(worldState, yearsDelta, rng = worldState.rng) {
    const tStart = Date.now();
    const years = typeof yearsDelta === 'number'
        ? Math.max(70, Math.min(150, Math.round(yearsDelta)))
        : 70 + Math.floor(rng() * 81);

    worldState.worldYear = (worldState.worldYear || 0) + years;
    worldState.eraIndex = (worldState.eraIndex || 0) + 1;

    // 跨世前先快照网格真实人类聚落、海拔与温度场（用于可追溯因果检验）
    const preEraSnapshots = snapshotHumanComponents(worldState.engine, worldState.settlements);
    const elevBefore = worldState.engine.grid.map((row) => row.map((c) => c.terrainElevation ?? 0.4));
    const tempBefore = worldState.engine.grid.map((row) => row.map((c) => c.temperature ?? 16));

    // Stage 1：6 块连贯微板块蠕移 + 板块边界山脊/裂谷形变
    const creepMap = buildMacroTileCreepMap(rng, years);
    const tectonicSummary = applyCrossEraTectonicRelief(worldState.engine, creepMap, years, rng);
    worldState.lastTectonicSummary = tectonicSummary;
    const tectonicEvt = recordCausalEvent(worldState, {
        category: 'tectonic_shift',
        dominantCause: 'plate_tectonics',
        evidence: { ...tectonicSummary, years },
        title: `6 微板块挤压抬升 ${tectonicSummary.upliftedCells} 格 · 裂谷下切 ${tectonicSummary.riftedCells} 格`,
        story: `历经 ${years} 年浅表地质蠕移，6 块微板块交界带发生挤压摩擦与拉张下切：抬升山脊 ${tectonicSummary.upliftedCells} 格、下切裂谷 ${tectonicSummary.riftedCells} 格（最大高差 Δ${tectonicSummary.maxDeltaElevation}）。`,
    });

    // Stage 2：快变量（气候风场、地形坡度/盆地与环形晶石）20 步真实松弛
    for (let t = 0; t < 20; t++) {
        worldState.engine.update();
    }

    let upliftTotal = 0;
    let upliftCooled = 0;
    let riftTotal = 0;
    let riftWarmed = 0;
    let minT = Infinity;
    let maxT = -Infinity;
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = worldState.engine.grid[y][x];
            if (!c.exists) continue;
            const dE = (c.terrainElevation ?? 0.4) - elevBefore[y][x];
            const dT = (c.temperature ?? 16) - tempBefore[y][x];
            if (dE > 0.04) {
                upliftTotal++;
                if (dT < 0) upliftCooled++;
            } else if (dE < -0.04) {
                riftTotal++;
                if (dT > 0) riftWarmed++;
            }
            if (c.temperature < minT) minT = c.temperature;
            if (c.temperature > maxT) maxT = c.temperature;
        }
    }
    const upliftCoolingRatio = upliftTotal > 0 ? Number((upliftCooled / upliftTotal).toFixed(3)) : 1;
    const riftWarmingRatio = riftTotal > 0 ? Number((riftWarmed / riftTotal).toFixed(3)) : 1;
    const climateEvt = recordCausalEvent(worldState, {
        category: 'climate_shift',
        causedBy: [tectonicEvt.eventId],
        dominantCause: 'orographic_convection',
        evidence: {
            upliftTotal,
            upliftCooled,
            upliftCoolingRatio,
            riftTotal,
            riftWarmed,
            riftWarmingRatio,
            tempRange: `${minT.toFixed(1)}..${maxT.toFixed(1)}℃`,
        },
        title: `气候重塑：温域 ${minT.toFixed(1)}..${maxT.toFixed(1)}℃（抬升降温 ${(upliftCoolingRatio * 100).toFixed(0)}%）`,
        story: `受地貌升降驱动，迎风坡对流与海拔直减率重排全岛热力图（${minT.toFixed(1)}..${maxT.toFixed(1)}℃）：抬升区降温符合率 ${(upliftCoolingRatio * 100).toFixed(0)}%，裂谷升温符合率 ${(riftWarmingRatio * 100).toFixed(0)}%。`,
    });

    // Stage 3：百年慢变量（聚落分层迁徙/折损/朝代更替 + 非人生物生态位迁徙）
    const eraSummary = solveCenturySettlementsAndBio(worldState, preEraSnapshots, years, {
        tectonicEvtId: tectonicEvt.eventId,
        climateEvtId: climateEvt.eventId,
    });

    // Stage 4：10 步真实引擎收口融合（含高文明城邦的跨世渐进 Beta 采掘）
    for (let t = 0; t < 10; t++) {
        worldState.engine.update();
        if (t % 3 === 0) {
            stepProgressiveBetaMining(worldState);
        }
    }

    for (const fac of worldState.facilities) {
        if (fac.facilityId === 'fac_fusion_furnace') {
            fac.catalyticCoreDegraded = true;
        }

        if (fac.isDeepAnchored || fac.ringId === 'ring_core' || fac.ringId === 'ring_coast') {
            fac.driftHistory.push({ era: worldState.eraIndex, dx: 0, dy: 0 });
            continue;
        }

        const tx = Math.floor(fac.coord.gx / MACRO_TILE_SIZE);
        const ty = Math.floor(fac.coord.gy / MACRO_TILE_SIZE);
        const shift = creepMap.get(`${tx},${ty}`) || { dx: 0, dy: 0 };

        let dx = shift.dx;
        let dy = shift.dy;
        let nx = fac.coord.gx + dx;
        let ny = fac.coord.gy + dy;

        if (
            nx < 0 || nx >= WORLD_SIZE || ny < 0 || ny >= WORLD_SIZE ||
            classifyRingId(nx, ny, true) !== fac.ringId
        ) {
            dx = 0;
            dy = 0;
            nx = fac.coord.gx;
            ny = fac.coord.gy;
        }

        fac.coord = { gx: nx, gy: ny };
        fac.driftHistory.push({ era: worldState.eraIndex, dx, dy });

        if (fac.status === 'player_upgraded') {
            continue;
        }

        const roll = rng();
        if (fac.status === 'intact_base' || fac.status === 'player_built') {
            if (roll < 0.18) {
                fac.status = 'buried';
            } else if (roll < 0.42) {
                fac.status = 'damaged';
                fac.needsStructuralRepair = true;
            } else if (roll < 0.48) {
                fac.status = 'destroyed_salvageable';
                fac.needsStructuralRepair = true;
            }
        } else if (fac.status === 'buried') {
            if (roll < 0.25) {
                fac.status = 'damaged';
                fac.needsStructuralRepair = true;
            }
        } else if (fac.status === 'damaged') {
            if (roll < 0.16) {
                fac.status = 'buried';
            }
        }
    }

    // 同步网格真实聚落；若不足 2 处则按新一世宜居地补齐多点人类与适应性生物
    worldState.settlements = syncSettlementsFromGrid(worldState.engine, worldState.settlements);
    if (worldState.settlements.length < 2) {
        const seeded = seedMultiPointHumansAndBio(
            worldState.engine,
            rng,
            worldState.nextBioSpeciesId || 120
        );
        worldState.nextBioSpeciesId = seeded.nextSpeciesId;
        worldState.settlements = syncSettlementsFromGrid(worldState.engine, worldState.settlements);
    }

    stepCenturyKnowledgeInheritance(worldState, worldState.settlements, years, {
        migrationMap: eraSummary.migrationMap,
        dynastyTurnedIds: eraSummary.dynastyTurnedIds,
        climateEvtId: eraSummary.climateEvtId,
    });
    recomputeSettlementHostility(worldState);

    const auditReport = runSimulationLogicAudit(worldState);
    const eraStory = buildEraStoryDigest(worldState, worldState.eraIndex);
    const solveDurationMs = Date.now() - tStart;
    return {
        yearsDelta: years,
        worldYear: worldState.worldYear,
        eraIndex: worldState.eraIndex,
        tectonicSummary,
        eraSummary: {
            ...eraSummary,
            auditReport,
            eraStory,
            solveDurationMs,
        },
    };
}

/**
 * 针对单项基础轻便炉具（钉板 Y0-PIN-05 或冷炉 Y0-FURN-04）执行 P1 / P2-a / P2-b1 / P2-b2 / P2-b3 闭合规则。
 */
function dispatchPortableAtSpawn(worldState, { canonUid, facilityId, legacyPrefix, spawnCoord }) {
    const canonFac = worldState.facilities.find((f) => f.uid === canonUid);
    const isFurnace = facilityId === 'fac_fusion_furnace';

    // P1: 原厂件完好（intact_base | player_upgraded）直接随队迁运
    if (canonFac && (canonFac.status === 'intact_base' || canonFac.status === 'player_upgraded')) {
        canonFac.coord = { gx: spawnCoord.gx, gy: spawnCoord.gy };
        canonFac.ringId = 'ring_outer';
        if (isFurnace) {
            canonFac.catalyticCoreDegraded = true;
        } else {
            canonFac.activeTier = 0;
        }
        return canonFac;
    }

    // P2-a: 地表 damaged / destroyed_salvageable 原厂件搬至 spawnCoord 序章复位（复用原厂 UID，总数 +0）
    if (canonFac && (canonFac.status === 'damaged' || canonFac.status === 'destroyed_salvageable')) {
        canonFac.coord = { gx: spawnCoord.gx, gy: spawnCoord.gy };
        canonFac.ringId = 'ring_outer';
        if (isFurnace) {
            canonFac.status = canonFac.hasPlayerUpgradeHistory ? 'player_upgraded' : 'damaged';
            canonFac.needsStructuralRepair = true;
            canonFac.catalyticCoreDegraded = true;
        } else {
            canonFac.status = canonFac.hasPlayerUpgradeHistory ? 'player_upgraded' : 'intact_base';
            canonFac.activeTier = 0;
            canonFac.needsStructuralRepair = false;
        }
        return canonFac;
    }

    // P2-b: 原厂件处于地下 buried（绝对不可触碰原厂件，0 位移、0 改状态！）
    const activeLegacy = worldState.facilities.find(
        (f) =>
            f.origin === 'player_legacy' &&
            f.isPortable &&
            f.facilityId === facilityId &&
            f.status !== 'buried' &&
            !f.isSuperseded
    );

    if (activeLegacy) {
        activeLegacy.coord = { gx: spawnCoord.gx, gy: spawnCoord.gy };
        activeLegacy.ringId = 'ring_outer';
        if (activeLegacy.status === 'player_built' || activeLegacy.status === 'player_upgraded') {
            if (isFurnace) {
                activeLegacy.catalyticCoreDegraded = true;
            } else {
                activeLegacy.activeTier = 0;
            }
        } else {
            if (isFurnace) {
                activeLegacy.status = activeLegacy.hasPlayerUpgradeHistory ? 'player_upgraded' : 'damaged';
                activeLegacy.needsStructuralRepair = true;
                activeLegacy.catalyticCoreDegraded = true;
            } else {
                activeLegacy.status = activeLegacy.hasPlayerUpgradeHistory ? 'player_upgraded' : 'player_built';
                activeLegacy.activeTier = 0;
                activeLegacy.needsStructuralRepair = false;
            }
        }
        return activeLegacy;
    }

    // P2-b3: 无地表现役便携件（含双掩埋）-> 标记旧地下便携件为 superseded（不动坐标与 buried 状态），生成新序号继任件
    const buriedLegacies = worldState.facilities.filter(
        (f) =>
            f.origin === 'player_legacy' &&
            f.isPortable &&
            f.facilityId === facilityId &&
            f.status === 'buried' &&
            !f.isSuperseded
    );
    let supersedesUid = null;
    for (const oldFac of buriedLegacies) {
        oldFac.isSuperseded = true;
        supersedesUid = oldFac.uid;
    }

    const existingLegacyCount = worldState.facilities.filter(
        (f) => f.origin === 'player_legacy' && f.isPortable && f.facilityId === facilityId
    ).length;
    const newUid = `${legacyPrefix}-${existingLegacyCount + 1}`;
    const replacement = {
        uid: newUid,
        facilityId,
        origin: 'player_legacy',
        initialRingId: 'ring_outer',
        ringId: 'ring_outer',
        coord: { gx: spawnCoord.gx, gy: spawnCoord.gy },
        isDeepAnchored: false,
        isPortable: true,
        status: 'player_built',
        hasPlayerUpgradeHistory: false,
        activeTier: 0,
        catalyticCoreDegraded: isFurnace,
        needsStructuralRepair: false,
        isSuperseded: false,
        supersedesUid,
        ruinStratum: 1,
        ruinRevealState: 'identified',
        driftHistory: [],
    };
    worldState.facilities.push(replacement);
    return replacement;
}

/**
 * 滑移后基于 occupiedCoords 排除集选定新一世外围觉醒坐标 spawnCoord，并执行 P1/P2 轻便设施配发闭合。
 * @param {Object} worldState
 * @param {() => number} [rng]
 */
export function resolveNewRunSpawnAndPortables(worldState, rng = worldState.rng) {
    const occupiedCoords = new Set();
    for (const f of worldState.facilities) {
        if (f.status === 'buried' || f.status === 'destroyed_salvageable') continue;
        if (f.uid === 'Y0-PIN-05' || f.uid === 'Y0-FURN-04') continue;
        occupiedCoords.add(coordKey(f.coord));
    }

    const habitableOuter = [];
    const fallbackOuter = [];
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const cell = worldState.engine.grid[y][x];
            if (classifyRingId(x, y, cell.exists) !== 'ring_outer') continue;
            const key = `${x},${y}`;
            if (occupiedCoords.has(key)) continue;
            if (cell.exists) {
                habitableOuter.push({ gx: x, gy: y });
            } else {
                fallbackOuter.push({ gx: x, gy: y });
            }
        }
    }

    const candidates = habitableOuter.length > 0 ? habitableOuter : fallbackOuter;
    const validOuterTown = (worldState.settlements || []).find(
        (s) => s.isActive && !s.isUnderSiege && s.ringId === 'ring_outer' && !occupiedCoords.has(coordKey(s.coord))
    );
    const spawnCoord = validOuterTown
        ? { gx: validOuterTown.coord.gx, gy: validOuterTown.coord.gy }
        : (candidates[Math.floor(rng() * candidates.length)] || { gx: 6, gy: 25 });
    worldState.spawnCoord = { gx: spawnCoord.gx, gy: spawnCoord.gy };

    // 若新选定的觉醒点尚无真实网格人类细胞，在网格上落点并同步聚落
    const spawnCell = worldState.engine.grid[spawnCoord.gy]?.[spawnCoord.gx];
    if (spawnCell && spawnCell.exists && !(spawnCell.crystalState === 'BIO' && spawnCell.bioAttributes?.speciesId === 0)) {
        if (spawnCell.crystalState === 'EMPTY') {
            spawnAdaptiveBioCluster(worldState.engine, spawnCoord.gx, spawnCoord.gy, {
                speciesId: 0,
                color: '#4ade80',
                size: 3,
                tolerance: 16,
            });
            worldState.settlements = syncSettlementsFromGrid(worldState.engine, worldState.settlements);
        }
    }

    const activePin = dispatchPortableAtSpawn(worldState, {
        canonUid: 'Y0-PIN-05',
        facilityId: 'fac_pinboard',
        legacyPrefix: 'PL-CAMP-PIN',
        spawnCoord,
    });
    const activeFurn = dispatchPortableAtSpawn(worldState, {
        canonUid: 'Y0-FURN-04',
        facilityId: 'fac_fusion_furnace',
        legacyPrefix: 'PL-CAMP-FURN',
        spawnCoord,
    });

    worldState.runEquippedFacilities = {
        fac_pinboard: activePin.uid,
        fac_fusion_furnace: activeFurn.uid,
    };

    return {
        spawnCoord: worldState.spawnCoord,
        activePinUid: activePin.uid,
        activeFurnUid: activeFurn.uid,
        occupiedCoordsCount: occupiedCoords.size,
    };
}

/**
 * 点亮当世营地冷炉（严格两步法：先置 catalyticCoreDegraded = false，再仅对 damaged 修复外壳，永不覆写 player_upgraded）。
 */
export function igniteSpawnFurnace(worldState, { byEliteKill = false, hasMaterials = false } = {}) {
    const alreadyUnlocked = worldState.metaUnlockedBlueprints.has('fac_fusion_furnace');
    if (!alreadyUnlocked && !byEliteKill) {
        return { ok: false, reason: 'locked_first_unlock_requires_elite' };
    }
    if (alreadyUnlocked && !byEliteKill && !hasMaterials) {
        return { ok: false, reason: 'missing_elite_or_materials' };
    }

    const furnUid = worldState.runEquippedFacilities?.fac_fusion_furnace;
    const furn = worldState.facilities.find((f) => f.uid === furnUid);
    if (!furn) return { ok: false, reason: 'missing_spawn_furnace' };

    furn.catalyticCoreDegraded = false;
    if (furn.status === 'damaged') {
        furn.status = furn.origin === 'year0_canon' ? 'intact_base' : 'player_built';
        furn.needsStructuralRepair = false;
    }
    worldState.metaUnlockedBlueprints.add('fac_fusion_furnace');
    return { ok: true, uid: furn.uid, status: furn.status };
}

/**
 * 单局内搭建/组装设施（含二次解锁纠偏：第 1 次须完成对应精英/事件，第 2 次循环起允许素材直接现场搭建）。
 * 严禁增发 year0_canon 48 座原厂定额，新建设施统一登记为 origin: 'player_legacy', status: 'player_built'。
 */
export function buildOrAssembleFacility(
    worldState,
    facilityId,
    { coord = worldState.spawnCoord, byEliteKill = false, bySiteEvent = false, hasMaterials = false } = {}
) {
    const alreadyUnlocked = worldState.metaUnlockedBlueprints.has(facilityId);
    if (!alreadyUnlocked) {
        const needsSite = facilityId === 'fac_alchemy_table' || facilityId === 'fac_trial_rig';
        const passedGate = needsSite ? (bySiteEvent || byEliteKill) : byEliteKill;
        if (!passedGate) {
            return { ok: false, reason: 'locked_first_unlock_requires_quest' };
        }
    } else if (!byEliteKill && !bySiteEvent && !hasMaterials) {
        return { ok: false, reason: 'missing_materials_or_gate' };
    }

    const existingLegacyCount = worldState.facilities.filter(
        (f) => f.origin === 'player_legacy' && f.facilityId === facilityId
    ).length;
    const tag = facilityId.replace(/^fac_/, '').toUpperCase();
    const uid = `PL-${tag}-${existingLegacyCount + 1}`;
    const ringId = classifyRingId(coord.gx, coord.gy, true);

    const record = {
        uid,
        facilityId,
        origin: 'player_legacy',
        initialRingId: ringId,
        ringId,
        coord: { gx: coord.gx, gy: coord.gy },
        isDeepAnchored: false,
        isPortable: false,
        status: 'player_built',
        hasPlayerUpgradeHistory: false,
        activeTier: 0,
        catalyticCoreDegraded: false,
        needsStructuralRepair: false,
        isSuperseded: false,
        supersedesUid: null,
        ruinStratum: 1,
        ruinRevealState: 'identified',
        driftHistory: [],
    };

    worldState.facilities.push(record);
    worldState.metaUnlockedBlueprints.add(facilityId);
    worldState.runEquippedFacilities[facilityId] = uid;
    return { ok: true, uid, facility: record };
}

/**
 * 玩家亲手升级任意一座设施（唯一能产生 player_upgraded 与 hasPlayerUpgradeHistory = true 的合法路径）。
 */
export function upgradeFacility(worldState, uid, targetTier = 1) {
    const fac = worldState.facilities.find((f) => f.uid === uid);
    if (!fac) return { ok: false, reason: 'facility_not_found' };
    fac.status = 'player_upgraded';
    fac.hasPlayerUpgradeHistory = true;
    fac.activeTier = Math.max(1, targetTier);
    fac.needsStructuralRepair = false;
    return { ok: true, uid: fac.uid, status: fac.status, activeTier: fac.activeTier };
}
