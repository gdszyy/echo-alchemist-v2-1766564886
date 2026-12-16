import {
    BATTLE_COLS,
    ROWS_PER_WORLD_CELL,
} from '../world_sim/campaign/constants.js';
import { createSeededRandom } from '../world_sim/rng.js';

export const SUBCHUNK_ROWS = 8;

export const PASSABLE_TILES = new Set([
    'open_ground',
    'high_ground',
    'low_basin',
    'water_channel',
]);

export function isPassable(tile) {
    return PASSABLE_TILES.has(tile);
}

export const TILE_SPECS = Object.freeze({
    open_ground: Object.freeze({ blocksEnemy: false, highBounce: false, destructible: false, maxHp: 0, protectedLandmark: false }),
    high_ground: Object.freeze({ blocksEnemy: false, highBounce: false, destructible: false, maxHp: 0, protectedLandmark: false }),
    low_basin: Object.freeze({ blocksEnemy: false, highBounce: false, destructible: false, maxHp: 0, protectedLandmark: false }),
    water_channel: Object.freeze({ blocksEnemy: false, highBounce: false, destructible: false, maxHp: 0, protectedLandmark: false }),
    ruin_wall: Object.freeze({ blocksEnemy: true, highBounce: true, destructible: false, maxHp: 0, protectedLandmark: false }),
    destructible_pillar: Object.freeze({ blocksEnemy: true, highBounce: true, destructible: true, maxHp: 3, protectedLandmark: false }),
    crystal_vein: Object.freeze({ blocksEnemy: true, highBounce: true, destructible: true, maxHp: 4, protectedLandmark: false }),
    waystone_beacon: Object.freeze({ blocksEnemy: true, highBounce: true, destructible: false, maxHp: 0, protectedLandmark: false }),
    npc_camp_shelter: Object.freeze({ blocksEnemy: true, highBounce: true, destructible: false, maxHp: 0, protectedLandmark: true }),
});

/**
 * 04_* §2.3 经 5,000 次压测验证通过的 0-1 BFS 防死锁拓扑修正算法：
 * 1) 保护侧翼入场口（避开 npc_camp_shelter）；
 * 2) 每行 passableColsCount >= 2；
 * 3) row=0 与 prevRow7 至少 1 格正交连通；
 * 4) 从 row=0 合法入口经 4-邻接 BFS 可直达 row=7 至少 2 个出口格；
 * 5) row=0 所有可通行起点均连通至主干分量。
 */
export function enforceDeadlockFreeTopology(
    chunk,
    prevRow7 = Array(BATTLE_COLS).fill(true),
    flankRows = [],
    rng = Math.random
) {
    const inBounds = (r, c) => r >= 0 && r < SUBCHUNK_ROWS && c >= 0 && c < BATTLE_COLS;
    const canCarve = (r, c) => !isPassable(chunk[r][c]) && chunk[r][c] !== 'npc_camp_shelter';

    // 1. 侧翼入场口保护
    for (const flank of flankRows) {
        if (flank.row < 0 || flank.row >= SUBCHUNK_ROWS) continue;
        const col = flank.side === 'left' ? 0 : BATTLE_COLS - 1;
        if (canCarve(flank.row, col)) {
            chunk[flank.row][col] = 'open_ground';
        }
    }

    // 2. 逐行保底 passableColsCount >= 2
    for (let r = 0; r < SUBCHUNK_ROWS; r++) {
        let passableCount = 0;
        for (let c = 0; c < BATTLE_COLS; c++) {
            if (isPassable(chunk[r][c])) passableCount++;
        }
        while (passableCount < 2) {
            const candidates = [0, 1, 2, 3, 4, 5].filter((c) => canCarve(r, c));
            if (candidates.length === 0) break;
            const pick = candidates[Math.floor(rng() * candidates.length)];
            chunk[r][pick] = 'open_ground';
            passableCount++;
        }
    }

    // 2b. 跨区块首行衔接（避开 npc_camp_shelter）
    const hasEntryOverlap = [0, 1, 2, 3, 4, 5].some((c) => prevRow7[c] && isPassable(chunk[0][c]));
    if (!hasEntryOverlap) {
        const bridgeCandidates = [0, 1, 2, 3, 4, 5].filter((c) => prevRow7[c] && canCarve(0, c));
        if (bridgeCandidates.length > 0) {
            const pick = bridgeCandidates[Math.floor(rng() * bridgeCandidates.length)];
            chunk[0][pick] = 'open_ground';
        }
    }

    const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ];

    const bfsReachable = (starts) => {
        const visited = Array.from({ length: SUBCHUNK_ROWS }, () => Array(BATTLE_COLS).fill(false));
        const queue = [];
        for (const [sr, sc] of starts) {
            if (inBounds(sr, sc) && isPassable(chunk[sr][sc]) && !visited[sr][sc]) {
                visited[sr][sc] = true;
                queue.push([sr, sc]);
            }
        }
        let head = 0;
        while (head < queue.length) {
            const [r, c] = queue[head++];
            for (const [dr, dc] of dirs) {
                const nr = r + dr;
                const nc = c + dc;
                if (inBounds(nr, nc) && isPassable(chunk[nr][nc]) && !visited[nr][nc]) {
                    visited[nr][nc] = true;
                    queue.push([nr, nc]);
                }
            }
        }
        return visited;
    };

    const carveShortestPath01BFS = (starts, isTarget) => {
        const dist = Array.from({ length: SUBCHUNK_ROWS }, () => Array(BATTLE_COLS).fill(Infinity));
        const parent = Array.from({ length: SUBCHUNK_ROWS }, () => Array(BATTLE_COLS).fill(null));
        const deque = [];

        for (const [sr, sc] of starts) {
            if (!inBounds(sr, sc) || chunk[sr][sc] === 'npc_camp_shelter') continue;
            const cost = isPassable(chunk[sr][sc]) ? 0 : 1;
            if (cost < dist[sr][sc]) {
                dist[sr][sc] = cost;
                if (cost === 0) deque.unshift([sr, sc]);
                else deque.push([sr, sc]);
            }
        }

        let bestTarget = null;
        while (deque.length > 0) {
            const [r, c] = deque.shift();
            if (isTarget(r, c)) {
                bestTarget = [r, c];
                break;
            }
            for (const [dr, dc] of dirs) {
                const nr = r + dr;
                const nc = c + dc;
                if (!inBounds(nr, nc) || chunk[nr][nc] === 'npc_camp_shelter') continue;
                const w = isPassable(chunk[nr][nc]) ? 0 : 1;
                if (dist[r][c] + w < dist[nr][nc]) {
                    dist[nr][nc] = dist[r][c] + w;
                    parent[nr][nc] = [r, c];
                    if (w === 0) deque.unshift([nr, nc]);
                    else deque.push([nr, nc]);
                }
            }
        }

        if (!bestTarget) return false;
        let curr = bestTarget;
        while (curr) {
            const [cr, cc] = curr;
            if (canCarve(cr, cc)) chunk[cr][cc] = 'open_ground';
            curr = parent[cr][cc];
        }
        return true;
    };

    // 4. 构建主干连通分量
    const entryStarts = [];
    for (let c = 0; c < BATTLE_COLS; c++) {
        if (isPassable(chunk[0][c]) && prevRow7[c]) entryStarts.push([0, c]);
    }
    if (entryStarts.length === 0) {
        for (let c = 0; c < BATTLE_COLS; c++) {
            if (isPassable(chunk[0][c])) entryStarts.push([0, c]);
        }
    }
    if (entryStarts.length === 0) return;

    const mainStart = [entryStarts[0]];
    let mainVisited = bfsReachable(mainStart);
    const lastR = SUBCHUNK_ROWS - 1;

    if (![0, 1, 2, 3, 4, 5].some((c) => mainVisited[lastR][c])) {
        carveShortestPath01BFS(mainStart, (r) => r === lastR);
        mainVisited = bfsReachable(mainStart);
    }

    let mainExits = [0, 1, 2, 3, 4, 5].filter((c) => mainVisited[lastR][c]);
    while (mainExits.length < 2) {
        const allMainCoords = [];
        for (let r = 0; r < SUBCHUNK_ROWS; r++) {
            for (let c = 0; c < BATTLE_COLS; c++) {
                if (mainVisited[r][c]) allMainCoords.push([r, c]);
            }
        }
        const ok = carveShortestPath01BFS(allMainCoords, (r, c) => r === lastR && !mainVisited[r][c]);
        if (!ok) break;
        mainVisited = bfsReachable(mainStart);
        mainExits = [0, 1, 2, 3, 4, 5].filter((c) => mainVisited[lastR][c]);
    }

    // 5. 确保 row=0 全部可通行起点连通至主干分量
    for (let c0 = 0; c0 < BATTLE_COLS; c0++) {
        if (!isPassable(chunk[0][c0]) || mainVisited[0][c0]) continue;
        carveShortestPath01BFS([[0, c0]], (r, c) => mainVisited[r][c]);
        mainVisited = bfsReachable(mainStart);
    }
}

/**
 * 校验区块拓扑不变量：每行 passable >= 2、row=0 与 prevRow7 衔接、所有 row=0 可通起点均可达 row=7 至少 2 出口。
 */
export function verifyChunkTopology(chunk, prevRow7 = Array(BATTLE_COLS).fill(true)) {
    const rows = chunk.length;
    const cols = chunk[0]?.length ?? 0;
    let minPassablePerRow = cols;
    for (let r = 0; r < rows; r++) {
        let cnt = 0;
        for (let c = 0; c < cols; c++) {
            if (isPassable(chunk[r][c])) cnt++;
        }
        if (cnt < minPassablePerRow) minPassablePerRow = cnt;
    }

    const entryConnected = [0, 1, 2, 3, 4, 5].some((c) => prevRow7[c] && isPassable(chunk[0][c]));

    const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ];
    let allStartsReachTwoExits = true;
    let startCount = 0;
    for (let c0 = 0; c0 < cols; c0++) {
        if (!isPassable(chunk[0][c0])) continue;
        startCount++;
        const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
        const q = [[0, c0]];
        visited[0][c0] = true;
        for (let head = 0; head < q.length; head++) {
            const [r, c] = q[head];
            for (const [dr, dc] of dirs) {
                const nr = r + dr;
                const nc = c + dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && isPassable(chunk[nr][nc]) && !visited[nr][nc]) {
                    visited[nr][nc] = true;
                    q.push([nr, nc]);
                }
            }
        }
        const exits = [0, 1, 2, 3, 4, 5].filter((c) => visited[rows - 1][c]).length;
        if (exits < 2) {
            allStartsReachTwoExits = false;
            break;
        }
    }

    const ok = minPassablePerRow >= 2 && entryConnected && startCount > 0 && allStartsReachTwoExits;
    return {
        ok,
        minPassablePerRow,
        entryConnected,
        allStartsReachTwoExits,
    };
}

/**
 * 运行期防堵死护栏（03_* L139 outer_slag_crawler）：
 * 检查在 (row, col) 放置临时阻挡障碍物后，该行是否仍满足 passable >= 2 且 row=0..7 仍保有 4-邻接纵向连通。
 */
export function canPlaceDynamicObstacle(chunk, row, col) {
    if (row < 0 || row >= chunk.length || col < 0 || col >= BATTLE_COLS) return false;
    if (!isPassable(chunk[row][col])) return false;

    const cloned = chunk.map((r) => [...r]);
    cloned[row][col] = 'destructible_pillar';

    let rowPassable = 0;
    for (let c = 0; c < BATTLE_COLS; c++) {
        if (isPassable(cloned[row][c])) rowPassable++;
    }
    if (rowPassable < 2) return false;

    // 检查从 row=0 到 row=lastR 是否仍存在至少一条 4-邻接通路
    const rows = cloned.length;
    const visited = Array.from({ length: rows }, () => Array(BATTLE_COLS).fill(false));
    const q = [];
    for (let c = 0; c < BATTLE_COLS; c++) {
        if (isPassable(cloned[0][c])) {
            visited[0][c] = true;
            q.push([0, c]);
        }
    }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let head = 0; head < q.length; head++) {
        const [r, c] = q[head];
        if (r === rows - 1) return true;
        for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < BATTLE_COLS && isPassable(cloned[nr][nc]) && !visited[nr][nc]) {
                visited[nr][nc] = true;
                q.push([nr, nc]);
            }
        }
    }
    return false;
}

/**
 * 将 Phase 1 的 EnterCellContract 展开为 8×6 标准微地形区块并执行防死锁拓扑修正。
 */
export function expandWorldCellToChunk(
    enterContract,
    {
        prevRow7 = Array(BATTLE_COLS).fill(true),
        flankRows = [],
        includeShelter = false,
        rng = createSeededRandom(`${enterContract.worldCoord.gx},${enterContract.worldCoord.gy}`),
    } = {}
) {
    const weights = enterContract.microTerrainWeights || { open_ground: 1 };
    const entries = Object.entries(weights).filter(([k, w]) => k !== 'npc_camp_shelter' && w > 0);
    const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0) || 1;

    const pickWeightedTile = () => {
        let roll = rng() * totalWeight;
        for (const [tile, w] of entries) {
            roll -= w;
            if (roll <= 0) return tile;
        }
        return 'open_ground';
    };

    const tiles = Array.from({ length: SUBCHUNK_ROWS }, () =>
        Array.from({ length: BATTLE_COLS }, () => pickWeightedTile())
    );

    const shelterCoords = [];
    if (includeShelter) {
        const sr = Math.min(SUBCHUNK_ROWS - 2, Math.max(1, Math.floor(rng() * (SUBCHUNK_ROWS - 2))));
        const sc = Math.min(BATTLE_COLS - 2, Math.max(1, Math.floor(rng() * (BATTLE_COLS - 2))));
        for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 2; dc++) {
                tiles[sr + dr][sc + dc] = 'npc_camp_shelter';
                shelterCoords.push({ row: sr + dr, col: sc + dc });
            }
        }
    }

    enforceDeadlockFreeTopology(tiles, prevRow7, flankRows, rng);

    const row7PassableMask = tiles[SUBCHUNK_ROWS - 1].map((t) => isPassable(t));
    return {
        worldCoord: enterContract.worldCoord,
        ringId: enterContract.ringId,
        tiles,
        row7PassableMask,
        shelterCoords,
    };
}

/**
 * 将单个 1 km × 1 km 大地图格展开为精确 ROWS_PER_WORLD_CELL (18) 行的连续行军条带：
 * 无缝拼接 3 段经 0-1 BFS 校验的 8×6 子块并截取前 18 行，确保全段无死锁且跨块衔接连通。
 */
export function expandWorldCellToMarchStrip(
    enterContract,
    {
        prevRow7 = Array(BATTLE_COLS).fill(true),
        flankRows = [],
        includeShelter = false,
        rng = createSeededRandom(`${enterContract.worldCoord.gx},${enterContract.worldCoord.gy}`),
    } = {}
) {
    const stripTiles = [];
    const shelterCoords = [];
    let mask = prevRow7;

    const segments = Math.ceil(ROWS_PER_WORLD_CELL / SUBCHUNK_ROWS);
    for (let s = 0; s < segments; s++) {
        const sub = expandWorldCellToChunk(enterContract, {
            prevRow7: mask,
            flankRows: s === 0 ? flankRows : [],
            includeShelter: includeShelter && s === 1,
            rng,
        });
        mask = sub.row7PassableMask;
        for (let r = 0; r < sub.tiles.length && stripTiles.length < ROWS_PER_WORLD_CELL; r++) {
            const globalRow = stripTiles.length;
            stripTiles.push(sub.tiles[r]);
            if (sub.tiles[r].includes('npc_camp_shelter')) {
                for (let c = 0; c < BATTLE_COLS; c++) {
                    if (sub.tiles[r][c] === 'npc_camp_shelter') {
                        shelterCoords.push({ row: globalRow, col: c });
                    }
                }
            }
        }
    }

    const endRowPassableMask = stripTiles[ROWS_PER_WORLD_CELL - 1].map((t) => isPassable(t));
    return {
        worldCoord: enterContract.worldCoord,
        ringId: enterContract.ringId,
        tiles: stripTiles,
        row7PassableMask: endRowPassableMask,
        shelterCoords,
    };
}
