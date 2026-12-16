import { CELL_TYPE } from '../cell.js';
import { WORLD_SIZE } from './constants.js';
import { classifyRingId } from './island_canon_init.js';
import { isCellMixedBetaVein, recordCausalEvent } from './causal_chronicle.js';
import { applyKnowledgeGain } from './knowledge_and_legends.js';

const keyOf = (gx, gy) => `${gx},${gy}`;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export const BETA_MINING_MIN_CIV = 0.30;
export const BETA_CIV_CONVERSION_MIN_CIV = 0.45;

function countAdjacentAlpha(engine, gx, gy) {
    let count = 0;
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (engine.grid[gy + dy]?.[gx + dx]?.crystalState === CELL_TYPE.ALPHA) {
                count++;
            }
        }
    }
    return count;
}

function buildDepositForCell(engine, cell) {
    const alphaAdj = countAdjacentAlpha(engine, cell.x, cell.y);
    if (cell.crystalState === CELL_TYPE.ALPHA) {
        return {
            initialBetaFraction: 0.10,
            betaFraction: 0.08,
            alphaFraction: 0.82,
            minedBetaTotal: 0,
            alphaIntrusions: 0,
        };
    }
    if (cell.crystalState === CELL_TYPE.BETA) {
        const ring = classifyRingId(cell.x, cell.y, true);
        const initialBeta = ring === 'ring_beta' || ring === 'ring_core' ? 0.80 : 0.62;
        const alphaFrac = alphaAdj > 0 ? Math.min(0.32, alphaAdj * 0.09) : 0;
        return {
            initialBetaFraction: initialBeta,
            betaFraction: initialBeta,
            alphaFraction: alphaFrac,
            minedBetaTotal: 0,
            alphaIntrusions: 0,
        };
    }
    return {
        initialBetaFraction: 0,
        betaFraction: 0,
        alphaFraction: alphaAdj > 0 ? Math.min(0.18, alphaAdj * 0.06) : 0,
        minedBetaTotal: 0,
        alphaIntrusions: 0,
    };
}

/**
 * 为 60×60 网格构建零污染侧边晶脉储量账本（绝不向底层 Cell 写入自定义字段）。
 * 记录每格 Beta 占比、Alpha 占比与已开采百分比。
 */
export function initCrystalDeposits(engine) {
    const deposits = new Map();
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const cell = engine.grid[y]?.[x];
            if (!cell || !cell.exists) continue;
            deposits.set(keyOf(x, y), buildDepositForCell(engine, cell));
        }
    }
    return deposits;
}

/**
 * 若底层 engine.update() 使某格晶石相发生自然演变（如 Alpha 衰变回 Beta 或新建晶石），同步更新侧边账本。
 */
export function syncDepositWithGridCell(worldState, gx, gy) {
    if (!worldState.crystalDeposits) {
        worldState.crystalDeposits = initCrystalDeposits(worldState.engine);
    }
    const cell = worldState.engine.grid[gy]?.[gx];
    if (!cell || !cell.exists) return null;

    const k = keyOf(gx, gy);
    let dep = worldState.crystalDeposits.get(k);
    if (!dep) {
        dep = buildDepositForCell(worldState.engine, cell);
        worldState.crystalDeposits.set(k, dep);
        return dep;
    }

    if (cell.crystalState === CELL_TYPE.ALPHA) {
        dep.alphaFraction = Math.max(dep.alphaFraction, 0.72);
    } else if (cell.crystalState === CELL_TYPE.BETA && dep.betaFraction <= 0.02 && dep.initialBetaFraction === 0) {
        const fresh = buildDepositForCell(worldState.engine, cell);
        dep.initialBetaFraction = fresh.initialBetaFraction;
        dep.betaFraction = fresh.betaFraction;
        dep.alphaFraction = Math.max(dep.alphaFraction, fresh.alphaFraction);
    }
    return dep;
}

/**
 * 纯只读查询单格晶石混相占比与开采度。
 */
export function getCellCrystalComposition(worldState, gx, gy) {
    const cell = worldState.engine?.grid[gy]?.[gx];
    const dep = worldState.crystalDeposits?.get(keyOf(gx, gy));
    if (!dep) {
        const fallbackAlpha = cell?.crystalState === CELL_TYPE.ALPHA ? 0.82 : 0;
        const fallbackBeta = cell?.crystalState === CELL_TYPE.BETA ? 0.62 : 0;
        return {
            betaFraction: fallbackBeta,
            alphaFraction: fallbackAlpha,
            initialBetaFraction: fallbackBeta,
            minedBetaPct: 0,
            isMixedAlphaBeta: false,
        };
    }
    const minedBetaPct = dep.initialBetaFraction > 0
        ? clamp((dep.minedBetaTotal / dep.initialBetaFraction) * 100, 0, 100)
        : 0;
    return {
        betaFraction: Number(dep.betaFraction.toFixed(3)),
        alphaFraction: Number(dep.alphaFraction.toFixed(3)),
        initialBetaFraction: Number(dep.initialBetaFraction.toFixed(3)),
        minedBetaPct: Number(minedBetaPct.toFixed(1)),
        isMixedAlphaBeta: isCellMixedBetaVein(cell, dep),
    };
}

/**
 * 渐进式百分比 Beta 采掘与邻接 Alpha 掺杂突破：
 * - 单次微时间片只采掘一小部分百分比（3%–8%），按真实采出百分比（ΔminedPct）换算繁荣与文明增量；
 * - 不可一口气挖空整块 Beta 区域；
 * - 若该 Beta 格紧邻活跃 Alpha，挖掘留下的空隙会诱发 Alpha 掺入（alphaFraction 上升），
 *   造成辐射反噬，并在 alphaFraction >= 0.50 时击穿转化为 ALPHA 晶石，或耗尽转为 EMPTY。
 */
export function stepProgressiveBetaMining(worldState) {
    const engine = worldState.engine;
    if (!worldState.crystalDeposits) {
        worldState.crystalDeposits = initCrystalDeposits(engine);
    }

    let minedCellsCount = 0;
    let totalDeltaPct = 0;
    let civConvertedCount = 0;
    let alphaBreakthroughs = 0;
    const minedVeinsThisTick = new Set();
    const creditedSettlements = new Set();

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const miner = engine.grid[y][x];
            if (!miner.exists || miner.crystalState !== CELL_TYPE.BIO || !miner.bioAttributes) continue;
            const civ = clamp(miner.bioAttributes.civilizationLevel ?? 0, 0, 0.95);
            // 仅达到最低采掘组织度 (>= 0.30) 的部落/生物才能开采 Beta 晶石
            if (civ < BETA_MINING_MIN_CIV) continue;

            // 查找相邻可开采的 Beta 晶脉格
            const neighbors = engine.getNeighbors(x, y);
            let targetVein = null;
            let targetDep = null;
            for (const n of neighbors) {
                if (n.crystalState !== CELL_TYPE.BETA) continue;
                const vk = keyOf(n.x, n.y);
                if (minedVeinsThisTick.has(vk)) continue;
                const dep = syncDepositWithGridCell(worldState, n.x, n.y);
                if (!dep || dep.betaFraction <= 0.02) continue;
                // 若混入过多 Alpha 且文明度不足以防护，停止继续深挖
                if (dep.alphaFraction >= 0.42 && civ < 0.65) continue;
                targetVein = n;
                targetDep = dep;
                break;
            }
            if (!targetVein || !targetDep) continue;

            minedVeinsThisTick.add(keyOf(targetVein.x, targetVein.y));
            const extractBeta = Math.min(targetDep.betaFraction, 0.03 + civ * 0.05);
            targetDep.betaFraction = Math.max(0, targetDep.betaFraction - extractBeta);
            targetDep.minedBetaTotal += extractBeta;

            const deltaMinedPct = extractBeta / Math.max(0.1, targetDep.initialBetaFraction);
            minedCellsCount++;
            totalDeltaPct += deltaMinedPct;

            // 严格文明转化门槛：仅 civilizationLevel >= 0.45 才能将开采的 Beta 转化为文明程度；
            // 低于门槛的原始部落仅能粗放采掘换取少量生存繁荣，文明度增量为 0。
            if (civ >= BETA_CIV_CONVERSION_MIN_CIV) {
                miner.prosperity = Math.min(165, (miner.prosperity ?? 60) + deltaMinedPct * 24);
                miner.bioAttributes.civilizationLevel = Math.min(0.95, civ + deltaMinedPct * 0.08);
                civConvertedCount++;
            } else {
                miner.prosperity = Math.min(135, (miner.prosperity ?? 60) + deltaMinedPct * 14);
            }

            // 邻接活跃 Alpha 掺杂逻辑
            const alphaAdj = countAdjacentAlpha(engine, targetVein.x, targetVein.y);
            if (alphaAdj > 0) {
                targetDep.alphaFraction = Math.min(
                    0.95,
                    targetDep.alphaFraction + extractBeta * (0.42 + alphaAdj * 0.22)
                );
                targetDep.alphaIntrusions++;
            }

            if (targetDep.alphaFraction >= 0.20) {
                miner.prosperity = Math.max(1, miner.prosperity - targetDep.alphaFraction * 4.5);
            }

            if (civ >= BETA_CIV_CONVERSION_MIN_CIV && Array.isArray(worldState.settlements)) {
                let nearestSt = null;
                let bestDist = Infinity;
                for (const st of worldState.settlements) {
                    if (!st.isActive) continue;
                    const d = Math.hypot(st.coord.gx - x, st.coord.gy - y);
                    if (d <= 4 && d < bestDist) {
                        bestDist = d;
                        nearestSt = st;
                    }
                }
                if (nearestSt && !creditedSettlements.has(nearestSt.settlementId)) {
                    creditedSettlements.add(nearestSt.settlementId);
                    applyKnowledgeGain(nearestSt, 'beta_refining_craft', 1, worldState, 'beta_vein_mining');
                    if (targetDep.alphaIntrusions > 0 && targetDep.alphaFraction >= 0.25) {
                        applyKnowledgeGain(nearestSt, 'alpha_hazard_lore', 2, worldState, 'alpha_intrusion_lesson');
                    }
                }
            }

            if (targetDep.alphaFraction >= 0.50) {
                targetVein.crystalState = CELL_TYPE.ALPHA;
                targetVein.storedEnergy = Math.max(38, targetVein.storedEnergy || 0);
                targetVein.mantleEnergy = Math.max(38, targetVein.mantleEnergy || 0);
                alphaBreakthroughs++;
                recordCausalEvent(worldState, {
                    category: 'beta_mining_breakthrough',
                    coord: { gx: targetVein.x, gy: targetVein.y },
                    dominantCause: 'alpha_encroachment',
                    evidence: {
                        alphaFraction: Number(targetDep.alphaFraction.toFixed(3)),
                        minedBetaPct: Number(((targetDep.minedBetaTotal / Math.max(0.1, targetDep.initialBetaFraction)) * 100).toFixed(1)),
                        minerCiv: Number(civ.toFixed(2)),
                    },
                    title: `采掘穿透诱发 (${targetVein.x},${targetVein.y}) 阿尔法晶潮涌入`,
                    story: `聚落矿工深挖 (${targetVein.x},${targetVein.y}) 贝塔矿脉后留下空隙，邻接阿尔法掺入达 ${(targetDep.alphaFraction * 100).toFixed(0)}%，该格转化为活性 Alpha。`,
                });
            } else if (targetDep.betaFraction <= 0.02) {
                targetVein.crystalState = CELL_TYPE.EMPTY;
            }
        }
    }

    return {
        minedCellsCount,
        totalDeltaPct: Number(totalDeltaPct.toFixed(3)),
        civConvertedCount,
        alphaBreakthroughs,
    };
}
