import { CELL_TYPE } from '../cell.js';
import { severAlphaCrystal, suspendDisconnectedAlpha } from '../crystal_layer.js';
import { SimulationEngine } from '../engine.js';
import { WORLD_SIZE } from './constants.js';
import { CAMPAIGN_STEADY_STATE_PARAMS } from './island_canon_init.js';
import { createCampaignRandom } from './world_save_serializer.js';

export const ALPHA_NETWORK_FACTOR_MIN = 0.0;
export const ALPHA_NETWORK_FACTOR_MAX = 1.45;
export const ALPHA_LOW_SIGNAL_THRESHOLD = 0.20;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/**
 * 统计引擎网格中的活跃/休眠 Alpha 格与 Beta 格。
 */
export function countAlphaCells(engine) {
    let activeAlphaCells = 0;
    let dormantAlphaCells = 0;
    let betaCells = 0;
    const width = engine?.width ?? WORLD_SIZE;
    const height = engine?.height ?? WORLD_SIZE;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const cell = engine?.grid?.[y]?.[x];
            if (!cell || !cell.exists) continue;
            if (cell.crystalState === CELL_TYPE.ALPHA) {
                if ((cell.dormantTicks ?? 0) > 0) {
                    dormantAlphaCells++;
                } else {
                    activeAlphaCells++;
                }
            } else if (cell.crystalState === CELL_TYPE.BETA) {
                betaCells++;
            }
        }
    }

    return {
        activeAlphaCells,
        dormantAlphaCells,
        totalAlphaCells: activeAlphaCells + dormantAlphaCells,
        betaCells,
    };
}

/**
 * 在第 0 年稳态预热完成后锁定全岛基准 Alpha 规模 A_ref（跨世不重算）。
 */
export function lockInitialAlphaReference(session) {
    const counts = countAlphaCells(session?.engine);
    const refAlphaCells = Math.max(1, counts.activeAlphaCells || counts.totalAlphaCells);
    session.alphaNetworkRef = {
        refAlphaCells,
        lockedAtYear: session?.worldYear ?? 0,
    };
    return session.alphaNetworkRef;
}

/**
 * 基于实时活跃 Alpha 格数与 A_ref 计算当前局外载波快照与 AlphaNetworkFactor。
 */
export function computeAlphaNetworkSnapshot(session, engineOverride = null) {
    const engine = engineOverride || session?.engine;
    const counts = countAlphaCells(engine);
    const refAlphaCells = Math.max(
        1,
        session?.alphaNetworkRef?.refAlphaCells || counts.activeAlphaCells || counts.totalAlphaCells || 1
    );
    const alphaRatio = Number((counts.activeAlphaCells / refAlphaCells).toFixed(4));
    const alphaNetworkFactor = Number(
        clamp(alphaRatio, ALPHA_NETWORK_FACTOR_MIN, ALPHA_NETWORK_FACTOR_MAX).toFixed(4)
    );

    return {
        activeAlphaCells: counts.activeAlphaCells,
        dormantAlphaCells: counts.dormantAlphaCells,
        totalAlphaCells: counts.totalAlphaCells,
        refAlphaCells,
        alphaRatio,
        alphaNetworkFactor,
        isLowSignal: alphaRatio < ALPHA_LOW_SIGNAL_THRESHOLD,
        isZeroSignal: counts.activeAlphaCells === 0,
    };
}

function cloneEngineForPreview(sourceEngine) {
    const width = sourceEngine?.width ?? WORLD_SIZE;
    const height = sourceEngine?.height ?? WORLD_SIZE;
    const params = { ...CAMPAIGN_STEADY_STATE_PARAMS, ...(sourceEngine?.params || {}) };
    const clone = new SimulationEngine(width, height, params, { seed: 'vein-cut-preview' });

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const src = sourceEngine.grid[y][x];
            const dst = clone.grid[y][x];
            Object.assign(dst, src);
            dst.energyFlow = Array.isArray(src.energyFlow) ? src.energyFlow.map((f) => ({ ...f })) : [];
            dst.migrant = src.migrant ? { ...src.migrant } : null;
            if (src.bioAttributes) {
                dst.bioAttributes = { ...src.bioAttributes };
            } else {
                delete dst.bioAttributes;
            }
        }
    }

    clone.timeStep = sourceEngine.timeStep ?? 0;
    clone.cycleCount = sourceEngine.cycleCount ?? 0;
    clone.noiseOffsetX = sourceEngine.noiseOffsetX;
    clone.noiseOffsetY = sourceEngine.noiseOffsetY;
    clone.edgeSupplyPoints = structuredClone(sourceEngine.edgeSupplyPoints || []);
    clone.humanEnergyBases = structuredClone(sourceEngine.humanEnergyBases || []);
    clone.humanRespawnPoint = structuredClone(sourceEngine.humanRespawnPoint || null);
    clone.bioExtinctionStep = sourceEngine.bioExtinctionStep;
    clone.isFirstSpawn = Boolean(sourceEngine.isFirstSpawn);
    clone.initialAlphaSeeded = Boolean(sourceEngine.initialAlphaSeeded);
    const randomState = sourceEngine.random?.snapshot?.();
    if (randomState) clone.random = createCampaignRandom(randomState.seed, randomState.draws);
    return clone;
}

/**
 * 纯只读沙盘推演：在浅拷贝引擎上模拟切断目标晶脉后的连锁休眠/退化与 AlphaNetworkFactor 变化。
 * 绝不修改真实 session.engine。
 */
export function previewVeinCutImpact(session, targetCoords = []) {
    const beforeSnap = computeAlphaNetworkSnapshot(session);
    const clone = cloneEngineForPreview(session.engine);
    const width = clone.width;
    const height = clone.height;

    const cutSet = new Set();
    const cutCoords = [];
    for (const c of targetCoords || []) {
        const gx = Math.floor(c?.gx ?? c?.x ?? -1);
        const gy = Math.floor(c?.gy ?? c?.y ?? -1);
        if (gx < 0 || gx >= width || gy < 0 || gy >= height) continue;
        const key = `${gx},${gy}`;
        if (!cutSet.has(key)) {
            cutSet.add(key);
            cutCoords.push({ gx, gy });
        }
    }

    const beforeActiveKeys = new Set();
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const cell = clone.grid[y][x];
            if (cell.exists && cell.crystalState === CELL_TYPE.ALPHA && (cell.dormantTicks ?? 0) === 0) {
                beforeActiveKeys.add(`${x},${y}`);
            }
        }
    }

    for (const { gx, gy } of cutCoords) {
        const cell = clone.grid[gy][gx];
        if (!cell || !cell.exists) continue;
        if (severAlphaCrystal(cell)) suspendDisconnectedAlpha(clone, cell);
    }

    const grace = Math.max(1, Math.floor(clone.params?.alphaDormantGraceTicks ?? 3));
    const steps = grace + 2;
    for (let i = 0; i < steps; i++) {
        clone.update();
    }

    const newlyDormantCoords = [];
    const newlyBetaCoords = [];
    for (const key of beforeActiveKeys) {
        if (cutSet.has(key)) continue;
        const [gx, gy] = key.split(',').map(Number);
        const cell = clone.grid[gy][gx];
        if (cell.crystalState === CELL_TYPE.BETA) {
            newlyBetaCoords.push({ gx, gy });
        } else if (cell.crystalState === CELL_TYPE.ALPHA && (cell.dormantTicks ?? 0) > 0) {
            newlyDormantCoords.push({ gx, gy });
        }
    }

    const afterSnap = computeAlphaNetworkSnapshot(session, clone);

    return {
        cutCoords,
        newlyDormantCoords,
        newlyBetaCoords,
        alphaRatioBefore: beforeSnap.alphaRatio,
        alphaRatioAfter: afterSnap.alphaRatio,
        factorBefore: beforeSnap.alphaNetworkFactor,
        factorAfter: afterSnap.alphaNetworkFactor,
        activeBefore: beforeSnap.activeAlphaCells,
        activeAfter: afterSnap.activeAlphaCells,
        activeLost: beforeSnap.activeAlphaCells - afterSnap.activeAlphaCells,
        triggersLowSignalWarning: afterSnap.isLowSignal,
    };
}
