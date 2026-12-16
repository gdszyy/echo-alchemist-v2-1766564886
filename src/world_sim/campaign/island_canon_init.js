import { CELL_TYPE } from '../cell.js';
import { DEFAULT_PARAMS } from '../params.js';
import {
    CORE_RADIUS,
    DEEP_ANCHOR_SIPHON_COORDS,
    WORLD_CENTER,
    WORLD_SIZE,
} from './constants.js';
import { buildTierConsistentSettlementName } from './causal_chronicle.js';
import { initSettlementKnowledge } from './knowledge_and_legends.js';

/**
 * 经实测验证的晶石 + 生物动态稳态模拟参数：
 * 保证开局即处于活跃 Alpha 环带与中心 Beta 盆地共存稳态，绝不很快全员 Beta；
 * 同时保证多点人类与适应性生物可持续演化而不堆满地图。
 */
export const CAMPAIGN_STEADY_STATE_PARAMS = Object.freeze({
    ...DEFAULT_PARAMS,
    maxRadius: 26,
    minRadius: 12,
    mantleTimeScale: 0.005,
    mantleEnergyLevel: 20,
    edgeGenerationEnergy: 6.5,
    edgeGenerationWidth: 3.4,
    edgeGenerationOffset: 7.2,
    expansionThreshold: 180,
    shrinkThreshold: 0,
    climateBaseTemp: 24,
    diffusionRate: 0.09,
    climateBaseReturnRate: 0.06,
    mantleClimateAnomalyScale: 10,
    terrainElevationCooling: 38,
    terrainMantleHeatDamping: 0.72,
    terrainClimateSlopeResistance: 6.5,
    terrainClimateBarrierThreshold: 0.25,
    terrainBasinHeatRetention: 0.80,
    terrainOrographicStormBoost: 24,
    thunderstormThreshold: 32,
    alphaClimateThermalBias: 10,
    betaClimateThermalBias: -4,
    windAcceleration: 0.08,
    terrainWindChannelBoost: 0.45,
    terrainGeologyRate: 0.005,
    terrainErosionRate: 0.002,
    alphaEnergyDemand: 4.0,
    mantleAbsorption: 0.22,
    // Surface vents exhaust over geological time; a subset remains deep-fed.
    alphaMantleVentPeriod: 13,
    alphaMantleVentSlots: 4,
    alphaTransientVentLifetime: 425,
    alphaTransientVentLifetimeSpread: 175,
    crystalMantleAbsorptionThreshold: 28,
    crystalMantleLocalMargin: 5.0,
    expansionCost: 22,
    maxCrystalEnergy: 100,
    energySharingRate: 1.0,
    energySharingLimit: 1.3,
    energyDecayRate: 0.18,
    thunderstormEnergy: 4,
    alphaDormantGraceTicks: 3,
    initialAlphaDelaySteps: 999999,
    initialBioSpeciesCount: 0,
    initialHumanSpawn: false,
    bioAutoSpawnCount: 0,
    bioMaxSettlementCells: 10,
    bioExpansionCost: 52,
    bioSmallSettlementSize: 4,
    bioSmallSettlementSurvivalBonus: 0.45,
    competitionPenalty: 2.2,
    minProsperityGrowth: 0.52,
    humanProsperityGrowth: 0.65,
    humanProsperityDecay: 0.42,
    humanExpansionThreshold: 128,
    humanMigrationThreshold: 30,
    humanCrystalDamageReduction: 0.58,
    alphaRadiationDamage: 5.5,
    betaMiningRate: 0,
    betaMiningMinRate: 0,
});

/**
 * 根据格子坐标判定其所属五大空间圈层（60×60 母图，1 格 = 1 km × 1 km，圆心 (30,30)）。
 */
export function classifyRingId(gx, gy, _exists = true) {
    const r = Math.hypot(gx - WORLD_CENTER.gx, gy - WORLD_CENTER.gy);
    if (r <= CORE_RADIUS) return 'ring_core';
    if (gx >= 51 && gy >= 21 && gy <= 39 && r >= 22) return 'ring_coast';
    if (r <= 14) return 'ring_beta';
    if (r <= 20) return 'ring_alpha';
    return 'ring_outer';
}

/**
 * 为新构建的 SimulationEngine 实例播种符合晶冕纪正典的地貌、中心 Beta 盆地、
 * 中环断裂带（留 2 处天然缺口弧段）的活跃 Alpha 源带与 7 座深锚吸能井。
 */
export function applyIslandCanonTerrainSeed(engine) {
    const cx = WORLD_CENTER.gx;
    const cy = WORLD_CENTER.gy;

    for (let y = 0; y < Math.min(WORLD_SIZE, engine.height); y++) {
        for (let x = 0; x < Math.min(WORLD_SIZE, engine.width); x++) {
            const cell = engine.grid[y][x];
            const r = Math.hypot(x - cx, y - cy);
            const ringId = classifyRingId(x, y, cell.exists);

            if (r <= 27.5) {
                cell.exists = true;
            }
            if (ringId === 'ring_coast' && x >= 52 && x <= 55 && y >= 24 && y <= 36) {
                cell.exists = true;
                cell.terrainElevation = Math.max(0.18, cell.terrainElevation || 0.25);
            }
            if (!cell.exists) continue;

            const scale = WORLD_SIZE / 50;
            const dx = (x - cx) / scale;
            const dy = (y - cy) / scale;
            const rNorm = r / scale;
            const nwDist = Math.abs(Math.hypot(dx + 10.5, dy + 9.5) - 6.5);
            const nwRidge = Math.max(0, 1 - nwDist / 2.6) * 0.62;
            const neSpur = Math.max(0, 1 - Math.hypot((dx - 11) * 0.75, (dy + 10) * 1.15) / 4.8) * 0.48;
            const riftDist = Math.abs(dy + 0.65 * dx - 2.0) / Math.hypot(1, 0.65);
            const riftCut = (rNorm > 5 && rNorm < 21.5) ? Math.max(0, 1 - riftDist / 1.8) * 0.46 : 0;
            const seBasin = Math.max(0, 1 - Math.hypot(dx - 10.5, dy - 10.0) / 5.8) * 0.46;
            const sRim = Math.max(0, 1 - Math.hypot((dx - 2) * 0.65, (dy - 14.5) * 1.35) / 3.6) * 0.48;
            const baseElev = 0.36 + ((cell.terrainElevation ?? 0.5) - 0.5) * 0.35;
            cell.terrainElevation = Math.max(
                0.04,
                Math.min(0.96, baseElev + nwRidge + neSpur + sRim - riftCut - seBasin)
            );

            cell.mantleEnergy = 20;
            cell.temperature = 16;

            if (ringId === 'ring_core') {
                cell.terrainElevation = Math.max(0.72, Math.min(0.92, cell.terrainElevation));
                cell.crystalState = CELL_TYPE.BETA;
                cell.storedEnergy = 0;
            } else if (ringId === 'ring_beta') {
                cell.crystalState = (x * 3 + y * 5) % 5 === 0 ? CELL_TYPE.BETA : CELL_TYPE.EMPTY;
                cell.storedEnergy = 0;
            } else if (ringId === 'ring_alpha') {
                const ang = Math.atan2(y - cy, x - cx);
                // 留出 2 处天然缺口（方便玩家绕行潜入 vs 强行开洞）
                const inGap = Math.abs(ang - 0.55) < 0.22 || Math.abs(ang + 2.55) < 0.22;
                if (r >= 15.5 && r <= 18.2 && !inGap) {
                    cell.mantleSourceStrength = 38;
                    cell.mantleEnergy = 48;
                    cell.crystalState = CELL_TYPE.ALPHA;
                    cell.storedEnergy = 45;
                    cell.isAbsorbing = true;
                } else {
                    cell.crystalState = CELL_TYPE.EMPTY;
                    cell.storedEnergy = 0;
                }
                if ((x + y) % 7 === 0 && !inGap) {
                    cell.hasThunderstorm = true;
                    cell.crystalClimateCharge = 0.72;
                }
            } else if (ringId === 'ring_outer') {
                // 外围仅保留零星浅表 Beta 矿脉，保持开阔宜居陆地
                cell.crystalState = (x * 7 + y * 11) % 13 === 0 ? CELL_TYPE.BETA : CELL_TYPE.EMPTY;
                cell.storedEnergy = 0;
            } else if (ringId === 'ring_coast') {
                cell.terrainElevation = Math.max(0.18, Math.min(0.38, cell.terrainElevation));
                cell.crystalState = CELL_TYPE.EMPTY;
                cell.storedEnergy = 0;
                cell.crystalClimateCharge = 0.52;
            }
        }
    }

    for (const siphon of DEEP_ANCHOR_SIPHON_COORDS) {
        const cell = engine.grid[siphon.gy]?.[siphon.gx];
        if (!cell) continue;
        cell.exists = true;
        cell.mantleSourceStrength = Math.max(cell.mantleSourceStrength || 0, 40);
        cell.mantleEnergy = Math.max(cell.mantleEnergy || 0, 62);
        if (siphon.ringId === 'ring_alpha') {
            cell.crystalState = CELL_TYPE.ALPHA;
            cell.storedEnergy = 55;
        }
    }
    engine.initialAlphaSeeded = true;
}

/**
 * 在指定坐标投放适应当地实时温度的聚落种子群（人类 speciesId=0 或非人生物 speciesId>=101）。
 */
export function spawnAdaptiveBioCluster(engine, cx, cy, { speciesId, color, size = 2, tolerance = 15 } = {}) {
    const origin = engine.grid[cy]?.[cx];
    if (!origin || !origin.exists) return 0;
    const temp = Number.isFinite(origin.temperature) ? origin.temperature : 20;
    const isHuman = speciesId === 0;
    const originRing = classifyRingId(cx, cy, true);
    const defaultCiv = isHuman
        ? (originRing === 'ring_beta' ? 0.48 : 0.34)
        : 0.16;

    let placed = 0;
    for (let r = 0; r <= 3 && placed < size; r++) {
        for (let dy = -r; dy <= r && placed < size; dy++) {
            for (let dx = -r; dx <= r && placed < size; dx++) {
                const c = engine.grid[cy + dy]?.[cx + dx];
                if (!c || !c.exists || c.crystalState !== CELL_TYPE.EMPTY) continue;
                c.crystalState = CELL_TYPE.BIO;
                c.prosperity = isHuman ? 82 : 76;
                c.storedEnergy = 0;
                c.bioAttributes = {
                    minTemp: temp - tolerance,
                    maxTemp: temp + tolerance,
                    survivalMinTemp: temp - tolerance - 14,
                    survivalMaxTemp: temp + tolerance + 14,
                    prosperityGrowth: isHuman ? 0.62 : 0.68,
                    prosperityDecay: 0.45,
                    expansionThreshold: isHuman ? 115 : 108,
                    miningReward: 10,
                    migrationThreshold: 32,
                    alphaRadiationDamage: 5.5,
                    crystalDamageReduction: isHuman ? 0.58 : 0.48,
                    civilizationLevel: defaultCiv,
                    settlementSize: size,
                    speciesId,
                    color,
                };
                placed++;
            }
        }
    }
    return placed;
}

function collectSafeHabitableCandidates(engine, targetRing, usedSpots) {
    const candidates = [];
    for (let y = 2; y < WORLD_SIZE - 2; y++) {
        for (let x = 2; x < WORLD_SIZE - 2; x++) {
            const c = engine.grid[y][x];
            if (!c.exists || c.crystalState !== CELL_TYPE.EMPTY) continue;
            if ((c.terrainSlope ?? 0) > 0.32) continue;
            if (classifyRingId(x, y, true) !== targetRing) continue;
            if (usedSpots.some((u) => Math.hypot(u.x - x, u.y - y) < 8)) continue;
            let nearAlpha = false;
            for (let dy = -2; dy <= 2 && !nearAlpha; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                    if (engine.grid[y + dy]?.[x + dx]?.crystalState === CELL_TYPE.ALPHA) {
                        nearAlpha = true;
                        break;
                    }
                }
            }
            if (!nearAlpha) {
                candidates.push({
                    x,
                    y,
                    temperature: Number.isFinite(c.temperature) ? c.temperature : 16,
                });
            }
        }
    }
    return candidates;
}

function pickThermalNicheSpot(engine, targetRing, usedSpots, rng, slotIndex, totalSlots) {
    const candidates = collectSafeHabitableCandidates(engine, targetRing, usedSpots);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.temperature - b.temperature);
    const bucketSize = Math.max(1, Math.floor(candidates.length / Math.max(1, totalSlots)));
    const start = Math.min(candidates.length - 1, slotIndex * bucketSize);
    const end = slotIndex === totalSlots - 1
        ? candidates.length
        : Math.min(candidates.length, start + bucketSize);
    const idx = start + Math.floor(rng() * Math.max(1, end - start));
    return candidates[idx];
}

/**
 * 落点多处人类聚落（外围主宜居带 3 处 + 内环隔离贝塔城邦 2 处）与 6 支按当地环境自适应的非人物种（外围 4 支 + 内环 2 支）。
 * 按冷/温/暖分位生态位落点，使高山/裂谷/盆地形成差异化适应物种。
 */
export function seedMultiPointHumansAndBio(engine, rng, startSpeciesId = 101) {
    const used = [];
    const humanClusters = [];
    const humanRings = ['ring_outer', 'ring_outer', 'ring_outer', 'ring_beta', 'ring_beta'];
    const outerHumanTotal = 3;
    const innerHumanTotal = 2;
    let outerHumanIdx = 0;
    let innerHumanIdx = 0;
    for (const ringT of humanRings) {
        const slotIdx = ringT === 'ring_outer' ? outerHumanIdx++ : innerHumanIdx++;
        const totalSlots = ringT === 'ring_outer' ? outerHumanTotal : innerHumanTotal;
        const spot = pickThermalNicheSpot(engine, ringT, used, rng, slotIdx, totalSlots);
        if (spot) {
            used.push(spot);
            const placed = spawnAdaptiveBioCluster(engine, spot.x, spot.y, {
                speciesId: 0,
                color: '#4ade80',
                size: 3,
                tolerance: 14,
            });
            if (placed > 0) humanClusters.push({ gx: spot.x, gy: spot.y });
        }
    }

    let nextId = startSpeciesId;
    const bioRings = ['ring_outer', 'ring_outer', 'ring_outer', 'ring_outer', 'ring_beta', 'ring_beta'];
    const outerBioTotal = 4;
    const innerBioTotal = 2;
    let outerBioIdx = 0;
    let innerBioIdx = 0;
    for (const ringT of bioRings) {
        const slotIdx = ringT === 'ring_outer' ? outerBioIdx++ : innerBioIdx++;
        const totalSlots = ringT === 'ring_outer' ? outerBioTotal : innerBioTotal;
        const spot = pickThermalNicheSpot(engine, ringT, used, rng, slotIdx, totalSlots);
        if (spot) {
            used.push(spot);
            const id = nextId++;
            spawnAdaptiveBioCluster(engine, spot.x, spot.y, {
                speciesId: id,
                color: `hsl(${(id * 53) % 360}, 72%, 58%)`,
                size: 2,
                tolerance: 10,
            });
        }
    }

    return { humanClusters, nextSpeciesId: nextId };
}

/**
 * 预热世界至晶石稳态 + 活体生态稳态（先 140 步晶石稳态，再播多点人类与适应性生物跑 60 步）。
 */
export function warmupIslandSteadyState(engine, rng) {
    for (let t = 0; t < 140; t++) {
        engine.update();
    }
    const { humanClusters, nextSpeciesId } = seedMultiPointHumansAndBio(engine, rng, 101);
    for (let t = 0; t < 60; t++) {
        engine.update();
    }
    return { humanClusters, nextSpeciesId };
}

/**
 * 从 engine.grid 真实存在的 CELL_TYPE.BIO (speciesId === 0) 连通分量派生并同步人类聚落清单。
 * 保证聚落兴衰、迁徙与覆灭 100% 来自真实网格状态而非控制台硬编码。
 */
export function syncSettlementsFromGrid(engine, previousSettlements = []) {
    const visited = Array.from({ length: WORLD_SIZE }, () => Array(WORLD_SIZE).fill(false));
    const components = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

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
            components.push(cells);
        }
    }

    const activeSettlements = [];
    const usedPrevIds = new Set();
    const usedNames = new Set();
    components.forEach((cells, idx) => {
        const avgX = Math.round(cells.reduce((s, c) => s + c.x, 0) / cells.length);
        const avgY = Math.round(cells.reduce((s, c) => s + c.y, 0) / cells.length);
        // 找到分量中最靠近质心的真实细胞作为坐标
        let rep = cells[0];
        let bestD = Infinity;
        for (const cell of cells) {
            const d = Math.hypot(cell.x - avgX, cell.y - avgY);
            if (d < bestD) {
                bestD = d;
                rep = cell;
            }
        }
        const ringId = classifyRingId(rep.x, rep.y, true);
        // 严格 1-对-1 匹配距离最近的先前聚落以保留名称、已知传说与 NPC 锚点（杜绝 1 对多克隆重名）
        let matched = null;
        let matchDist = 6;
        for (const prev of previousSettlements) {
            if (usedPrevIds.has(prev.settlementId)) continue;
            const d = Math.hypot(prev.coord.gx - rep.x, prev.coord.gy - rep.y);
            if (d < matchDist) {
                matchDist = d;
                matched = prev;
            }
        }
        if (matched) usedPrevIds.add(matched.settlementId);
        const settlementId = matched ? matched.settlementId : `set_${ringId}_${rep.x}_${rep.y}_${idx}`;
        const totalProsperity = Math.round(cells.reduce((s, c) => s + (c.prosperity || 0), 0));

        // 检查周围 2 格内是否有活跃 ALPHA 晶石触发围城状态
        let alphaNear = false;
        for (let dy = -2; dy <= 2 && !alphaNear; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
                const nc = engine.grid[rep.y + dy]?.[rep.x + dx];
                if (nc && nc.crystalState === CELL_TYPE.ALPHA) alphaNear = true;
            }
        }

        const tier = cells.length <= 4 ? 'village' : cells.length <= 8 ? 'town' : 'citadel';
        const avgCiv = cells.reduce((s, c) => s + (c.bioAttributes?.civilizationLevel ?? 0.34), 0) / cells.length;
        const name = buildTierConsistentSettlementName(
            ringId,
            tier,
            { gx: rep.x, gy: rep.y },
            usedNames,
            matched?.name ?? null
        );
        usedNames.add(name);
        activeSettlements.push({
            settlementId,
            name,
            ringId,
            coord: { gx: rep.x, gy: rep.y },
            cellCount: cells.length,
            tier,
            dynastyIndex: matched?.dynastyIndex ?? 1,
            isActive: true,
            isUnderSiege: alphaNear,
            livingWitnessCount: Math.max(cells.length * 10, Math.round(totalProsperity / 4)),
            hostilityToTuningKey: matched?.hostilityToTuningKey ?? 0,
            knowledge: matched?.knowledge ?? initSettlementKnowledge(ringId, tier, avgCiv),
            knownLegendIds: matched ? [...matched.knownLegendIds] : [],
            npcIds: matched ? [...matched.npcIds] : (ringId === 'ring_outer' ? ['caspar', 'vesper'] : ['vera', 'marta']),
        });
    });

    return activeSettlements;
}

/**
 * 构建第 0 年母图 48 座原厂定额设施账本（campaign/04 §4.2）。
 */
export function createYear0FacilityLedger() {
    const specs = [
        { uid: 'Y0-SIPHON-01', facilityId: 'fac_mantle_siphon', ringId: 'ring_core', gx: 30, gy: 30, isDeepAnchored: true },
        { uid: 'Y0-SIPHON-02', facilityId: 'fac_mantle_siphon', ringId: 'ring_alpha', gx: 47, gy: 30, isDeepAnchored: true },
        { uid: 'Y0-SIPHON-03', facilityId: 'fac_mantle_siphon', ringId: 'ring_alpha', gx: 39, gy: 45, isDeepAnchored: true },
        { uid: 'Y0-SIPHON-04', facilityId: 'fac_mantle_siphon', ringId: 'ring_alpha', gx: 21, gy: 45, isDeepAnchored: true },
        { uid: 'Y0-SIPHON-05', facilityId: 'fac_mantle_siphon', ringId: 'ring_alpha', gx: 13, gy: 30, isDeepAnchored: true },
        { uid: 'Y0-SIPHON-06', facilityId: 'fac_mantle_siphon', ringId: 'ring_alpha', gx: 21, gy: 15, isDeepAnchored: true },
        { uid: 'Y0-SIPHON-07', facilityId: 'fac_mantle_siphon', ringId: 'ring_alpha', gx: 39, gy: 15, isDeepAnchored: true },

        { uid: 'Y0-RELAY-01', facilityId: 'fac_relay_tower', ringId: 'ring_core', gx: 28, gy: 30 },
        { uid: 'Y0-RELAY-02', facilityId: 'fac_relay_tower', ringId: 'ring_core', gx: 32, gy: 30 },
        { uid: 'Y0-RELAY-03', facilityId: 'fac_relay_tower', ringId: 'ring_beta', gx: 30, gy: 20 },
        { uid: 'Y0-RELAY-04', facilityId: 'fac_relay_tower', ringId: 'ring_beta', gx: 30, gy: 40 },
        { uid: 'Y0-RELAY-05', facilityId: 'fac_relay_tower', ringId: 'ring_alpha', gx: 30, gy: 13 },
        { uid: 'Y0-RELAY-06', facilityId: 'fac_relay_tower', ringId: 'ring_alpha', gx: 30, gy: 47 },
        { uid: 'Y0-RELAY-07', facilityId: 'fac_relay_tower', ringId: 'ring_alpha', gx: 16, gy: 22 },
        { uid: 'Y0-RELAY-08', facilityId: 'fac_relay_tower', ringId: 'ring_alpha', gx: 44, gy: 22 },
        { uid: 'Y0-RELAY-09', facilityId: 'fac_relay_tower', ringId: 'ring_alpha', gx: 16, gy: 38 },
        { uid: 'Y0-RELAY-10', facilityId: 'fac_relay_tower', ringId: 'ring_alpha', gx: 44, gy: 38 },
        { uid: 'Y0-RELAY-11', facilityId: 'fac_relay_tower', ringId: 'ring_outer', gx: 30, gy: 6 },
        { uid: 'Y0-RELAY-12', facilityId: 'fac_relay_tower', ringId: 'ring_outer', gx: 30, gy: 54 },

        { uid: 'Y0-PIN-01', facilityId: 'fac_pinboard', ringId: 'ring_core', gx: 30, gy: 28 },
        { uid: 'Y0-PIN-02', facilityId: 'fac_pinboard', ringId: 'ring_core', gx: 30, gy: 32 },
        { uid: 'Y0-PIN-03', facilityId: 'fac_pinboard', ringId: 'ring_beta', gx: 23, gy: 30 },
        { uid: 'Y0-PIN-04', facilityId: 'fac_pinboard', ringId: 'ring_beta', gx: 37, gy: 30 },
        { uid: 'Y0-PIN-05', facilityId: 'fac_pinboard', ringId: 'ring_outer', gx: 7, gy: 30, isPortable: true },

        { uid: 'Y0-FRAC-01', facilityId: 'fac_fractionator', ringId: 'ring_core', gx: 29, gy: 29 },
        { uid: 'Y0-FRAC-02', facilityId: 'fac_fractionator', ringId: 'ring_core', gx: 31, gy: 31 },
        { uid: 'Y0-FRAC-03', facilityId: 'fac_fractionator', ringId: 'ring_beta', gx: 24, gy: 24 },

        { uid: 'Y0-FURN-01', facilityId: 'fac_fusion_furnace', ringId: 'ring_core', gx: 29, gy: 31 },
        { uid: 'Y0-FURN-02', facilityId: 'fac_fusion_furnace', ringId: 'ring_core', gx: 31, gy: 29 },
        { uid: 'Y0-FURN-03', facilityId: 'fac_fusion_furnace', ringId: 'ring_beta', gx: 36, gy: 36 },
        { uid: 'Y0-FURN-04', facilityId: 'fac_fusion_furnace', ringId: 'ring_outer', gx: 7, gy: 31, isPortable: true },

        { uid: 'Y0-ANVIL-01', facilityId: 'fac_anvil', ringId: 'ring_core', gx: 27, gy: 29 },
        { uid: 'Y0-ANVIL-02', facilityId: 'fac_anvil', ringId: 'ring_core', gx: 33, gy: 31 },
        { uid: 'Y0-ANVIL-03', facilityId: 'fac_anvil', ringId: 'ring_beta', gx: 24, gy: 36 },

        { uid: 'Y0-ALCH-01', facilityId: 'fac_alchemy_table', ringId: 'ring_core', gx: 27, gy: 31 },
        { uid: 'Y0-ALCH-02', facilityId: 'fac_alchemy_table', ringId: 'ring_core', gx: 33, gy: 29 },
        { uid: 'Y0-ALCH-03', facilityId: 'fac_alchemy_table', ringId: 'ring_beta', gx: 36, gy: 24 },
        { uid: 'Y0-ALCH-04', facilityId: 'fac_alchemy_table', ringId: 'ring_coast', gx: 53, gy: 26 },

        { uid: 'Y0-TRIAL-01', facilityId: 'fac_trial_rig', ringId: 'ring_core', gx: 30, gy: 26 },
        { uid: 'Y0-TRIAL-02', facilityId: 'fac_trial_rig', ringId: 'ring_beta', gx: 20, gy: 30 },
        { uid: 'Y0-TRIAL-03', facilityId: 'fac_trial_rig', ringId: 'ring_beta', gx: 40, gy: 30 },
        { uid: 'Y0-TRIAL-04', facilityId: 'fac_trial_rig', ringId: 'ring_outer', gx: 30, gy: 5, ruinStratum: 2 },

        { uid: 'Y0-POD-01', facilityId: 'fac_quarantine_pod', ringId: 'ring_core', gx: 26, gy: 30 },
        { uid: 'Y0-POD-02', facilityId: 'fac_quarantine_pod', ringId: 'ring_core', gx: 34, gy: 30 },
        { uid: 'Y0-POD-03', facilityId: 'fac_quarantine_pod', ringId: 'ring_alpha', gx: 14, gy: 30 },
        { uid: 'Y0-POD-04', facilityId: 'fac_quarantine_pod', ringId: 'ring_coast', gx: 53, gy: 30 },
        { uid: 'Y0-POD-05', facilityId: 'fac_quarantine_pod', ringId: 'ring_coast', gx: 54, gy: 30 },
        { uid: 'Y0-POD-06', facilityId: 'fac_quarantine_pod', ringId: 'ring_coast', gx: 53, gy: 34 },
    ];

    return specs.map((s) => ({
        uid: s.uid,
        facilityId: s.facilityId,
        origin: 'year0_canon',
        initialRingId: s.ringId,
        ringId: s.ringId,
        coord: { gx: s.gx, gy: s.gy },
        isDeepAnchored: Boolean(s.isDeepAnchored),
        isPortable: Boolean(s.isPortable),
        status: 'intact_base',
        hasPlayerUpgradeHistory: false,
        activeTier: 0,
        catalyticCoreDegraded: s.facilityId === 'fac_fusion_furnace',
        needsStructuralRepair: false,
        isSuperseded: false,
        supersedesUid: null,
        ruinStratum: s.ruinStratum ?? 3,
        ruinRevealState: 'unknown_fog',
        driftHistory: [],
    }));
}
