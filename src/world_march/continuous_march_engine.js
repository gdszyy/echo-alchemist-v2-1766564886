import { calcCampaignRoundBaseEnemyHp } from '../combat/damage_calc.js';
import {
    BATTLE_COLS,
    BATTLE_VISIBLE_ROWS,
    ROWS_PER_WORLD_CELL,
} from '../world_sim/campaign/constants.js';
import {
    applyExitCellContract,
    buildEnterCellContract,
    recordMarchBreachTraffic,
    stepWorldMicroTick,
} from '../world_sim/campaign/campaign_world_session.js';
import { classifyRingId } from '../world_sim/campaign/island_canon_init.js';
import { createSeededRandom } from '../world_sim/rng.js';
import { expandWorldCellToMarchStrip, isPassable } from './terrain_chunk_generator.js';

export const NORMAL_ADVANCE_TRIGGER_ROWS = 3;
export const CLEAR_SURGE_MIN_ROWS = 4;
export const CLEAR_SURGE_MAX_ROWS = 6;
export const MAX_FLANK_SPAWNS_PER_TURN = 2;
export const FLANK_SAFE_ROW_MIN = 1;
export const FLANK_SAFE_ROW_MAX = 4;
export const DEFENSE_LINE_ROW = 8;
export const MAX_MOMENTUM_PREP = 6;

const RING_ENEMY_HP_MULTIPLIERS = Object.freeze({
    ring_outer: 1.0,
    ring_alpha: 1.25,
    ring_beta: 1.5,
    ring_core: 1.85,
    ring_coast: 1.35,
});
const CAMP_PREP_REWARDS = Object.freeze({
    freeRerollCount: { cost: 1, value: 1 },
    anvilHeatBonus: { cost: 1, value: 1 },
    repairDiscountPct: { cost: 2, value: 0.25 },
    feverPreHeat: { cost: 2, value: 2.0 },
    dualStationEnabled: { cost: 3, value: true },
});
const GATE_PREP_REWARDS = Object.freeze({
    preAimSegments: { cost: 1, value: 1 },
    bonusSp: { cost: 2, value: 1 },
});
const PREP_CAMPS = new Set(['settlement_town', 'ruin_site', 'npc_camp_shelter', 'key_landmark']);
const PREP_GATES = new Set(['boss_encounter', 'high_risk_gate']);

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/**
 * 连续行军核心战斗引擎（02_* §1–§3 纯数据实现，零 DOM/Canvas 依赖）。
 * 直接消费 Phase 1 的 EnterCellContract / ExitCellContract 与 04_* 微地形展开区块。
 */
export class ContinuousMarchEngine {
    constructor({ session, routeCoords = [], seed = 'march-engine', round = 1 }) {
        this.session = session;
        this.rng = createSeededRandom(seed);
        this.turnCount = 0;
        this.startRound = Math.max(1, Math.floor(Number(round) || 1));
        this.mode = 'march_combat';
        this.activeSettlement = null;
        this.workshopCoord = session?.playerCoord;
        this.workshopCampType = null;
        this.currentRingId = this.workshopCoord
            ? classifyRingId(this.workshopCoord.gx, this.workshopCoord.gy)
            : 'ring_outer';

        /** @type {string[][]} 9×6 可视战场 */
        this.gridTiles = Array.from({ length: BATTLE_VISIBLE_ROWS }, () =>
            Array.from({ length: BATTLE_COLS }, () => 'open_ground')
        );
        this.gridWorldCoords = Array.from({ length: BATTLE_VISIBLE_ROWS }, () =>
            this.workshopCoord ? { ...this.workshopCoord } : null);
        /** @type {Array<Object>} */
        this.enemies = [];
        this.detachedFollowerIds = [];
        /** @type {Array<Object>} */
        this.groundDrops = [];
        /** @type {Array<Object>} */
        this.collectedDrops = [];
        /** @type {Array<{col:number, row:number, templateId:string, enemyElement:string}>} */
        this.pendingFlankTelegraphs = [];
        /** @type {Array<Object>} */
        this.forwardSliceBuffer = [];

        this.momentumPrepBonus = 0;
        this.campPrepEffects = {};
        this.prepEraIndex = session?.eraIndex;
        this.lastMomentumBrakeSlice = null;
        this.skipNextFlankTelegraph = false;
        this.furnaceHeatReady = false;
        this.totalRowsAdvanced = 0;
        this.pendingCellRows = 0;
        this.currentRouteIndex = 0;
        this.currentCellRowProgress = new Map();
        this.completedCellsQueue = [];
        this.prevRow7Mask = Array(BATTLE_COLS).fill(true);
        this.slainBossIdsPending = [];
        this.destroyedVeinsPending = [];
        this._nextEntityId = 1;

        this.enqueueRouteCells(routeCoords);
    }

    _getEnemyHp(ringId) {
        const round = this.session?.round ?? (this.startRound + Math.max(0, this.turnCount - 1));
        return calcCampaignRoundBaseEnemyHp(round, 'campaign_100f') * (RING_ENEMY_HP_MULTIPLIERS[ringId] ?? 1);
    }

    _resetPrepForNewLife() {
        const eraIndex = this.session?.eraIndex;
        if (this.prepEraIndex === eraIndex) return;
        this.prepEraIndex = eraIndex;
        this.momentumPrepBonus = 0;
        this.campPrepEffects = {};
        this.lastMomentumBrakeSlice = null;
        this.skipNextFlankTelegraph = false;
        this.furnaceHeatReady = false;
    }

    /** 结算停靠整备，不产生货币。传入 reward 时仅消费指定选项所需的点数。 */
    redeemMomentumPrepBonus({ campType, reward = null } = {}) {
        this._resetPrepForNewLife();
        const effects = {
            freeRerollCount: 0,
            anvilHeatBonus: 0,
            repairDiscountPct: 0,
            feverPreHeat: 0,
            dualStationEnabled: false,
            preAimSegments: 0,
            bonusSp: 0,
        };
        const rewards = PREP_CAMPS.has(campType) ? CAMP_PREP_REWARDS : PREP_GATES.has(campType) ? GATE_PREP_REWARDS : null;
        if (!rewards) return effects;

        const points = clamp(Math.floor(Number(this.momentumPrepBonus) || 0), 0, MAX_MOMENTUM_PREP);
        if (reward !== null) {
            const choice = Object.hasOwn(rewards, reward) ? rewards[reward] : null;
            if (!choice || points < choice.cost) return effects;
            effects[reward] = choice.value;
            this.momentumPrepBonus = points - choice.cost;
        } else {
            for (const [key, { cost, value }] of Object.entries(rewards)) {
                if (points >= cost) effects[key] = value;
            }
            this.momentumPrepBonus = 0;
        }
        if (PREP_CAMPS.has(campType)) {
            for (const key of Object.keys(CAMP_PREP_REWARDS)) {
                if (effects[key]) this.campPrepEffects[key] = effects[key];
            }
        } else if (effects.preAimSegments > 0) {
            this.skipNextFlankTelegraph = true;
        }
        return effects;
    }

    /**
     * 登记战斗内击杀的 Boss ID，随下一次世界出口契约回写。
     */
    recordBossDefeated(bossId) {
        if (!bossId) return;
        if (!this.slainBossIdsPending.includes(bossId)) {
            this.slainBossIdsPending.push(bossId);
        }
        for (const e of this.enemies) {
            if (e.isBoss && e.templateId === bossId) {
                e.hp = 0;
            }
        }
    }

    /**
     * 登记战斗内摧毁的 Alpha 晶脉格，随下一次世界出口契约回写世界模拟。
     */
    recordCrystalVeinDestroyed({ worldCoord, crystalPhase = 'ALPHA', col = 0, row = 0 } = {}) {
        const coord = worldCoord || this.session?.playerCoord;
        if (!coord) return;
        this.destroyedVeinsPending.push({
            worldCoord: { gx: coord.gx, gy: coord.gy },
            crystalPhase,
            col,
            row,
        });
    }

    /**
     * 预加载路线上的大地图格子至前方切片缓冲区。
     */
    enqueueRouteCells(routeCoords = []) {
        for (const coord of routeCoords) {
            const enter = buildEnterCellContract(this.session, coord.gx, coord.gy);
            if (enter.mode === 'settlement_town') {
                this.forwardSliceBuffer.push({
                    worldCoord: coord,
                    ringId: enter.settlement.ringId,
                    cellMode: 'settlement_town',
                    rowTiles: Array(BATTLE_COLS).fill('open_ground'),
                    spawns: [],
                    drops: [],
                    brakeTag: 'settlement_town',
                    settlement: enter.settlement,
                    slopeMod: 0,
                    terrainResistMod: 0,
                });
                continue;
            }

            const chunk = expandWorldCellToMarchStrip(enter, {
                prevRow7: this.prevRow7Mask,
                flankRows: [],
                includeShelter: enter.cellMode === 'ruin_site',
                rng: this.rng,
            });
            this.prevRow7Mask = chunk.row7PassableMask;

            const slopeMod = enter.terrainSnapshot.slope > 0.35 ? -1.0 : enter.terrainSnapshot.slope < 0.12 ? 1.0 : 0;
            const terrainResistMod = enter.terrainSnapshot.groundType === 'alloy_slab' ? 0.5 : 0;
            const hp = this._getEnemyHp(enter.ringId);

            for (let localRow = 0; localRow < ROWS_PER_WORLD_CELL; localRow++) {
                let brakeTag = 'none';
                const spawns = [];

                if (enter.bossPresenceIds?.length > 0 && localRow === 12) {
                    brakeTag = 'boss_encounter';
                    const templateId = enter.bossPresenceIds[0];
                    spawns.push({
                        id: `boss_${this._nextEntityId++}`,
                        templateId,
                        worldBossKey: `${templateId}@${coord.gx},${coord.gy}`,
                        isBoss: true,
                        isEliteOrBoss: true,
                        col: 2,
                        hp,
                        enemyElement: enter.ringId === 'ring_beta' ? 'beta_inert' : 'alpha_resonant',
                    });
                } else if ((enter.cellMode === 'rift_gate' || enter.cellMode === 'core_sanctum') && localRow === 0) {
                    brakeTag = 'high_risk_gate';
                } else if (
                    (enter.cellMode === 'ruin_site' || chunk.tiles[localRow].includes('npc_camp_shelter')) &&
                    localRow === 2
                ) {
                    brakeTag = 'key_landmark';
                }

                // 在部分切片行放置常规小怪（站在可通行格上）
                if (localRow % 2 === 1 && spawns.length === 0) {
                    const passCols = [];
                    for (let c = 0; c < BATTLE_COLS; c++) {
                        if (isPassable(chunk.tiles[localRow][c])) passCols.push(c);
                    }
                    if (passCols.length > 0) {
                        const chosenCol = passCols[localRow % passCols.length];
                        const pool = enter.enemyPoolIds || ['outer_slag_crawler'];
                        spawns.push({
                            id: `enemy_${this._nextEntityId++}`,
                            templateId: pool[localRow % pool.length],
                            isBoss: false,
                            isEliteOrBoss: false,
                            col: chosenCol,
                            hp,
                            enemyElement: enter.ringId === 'ring_beta' ? 'beta_inert'
                                : enter.ringId === 'ring_alpha' ? 'alpha_resonant' : 'none',
                        });
                    }
                }

                this.forwardSliceBuffer.push({
                    worldCoord: coord,
                    ringId: enter.ringId,
                    cellMode: enter.cellMode,
                    localRow,
                    rowTiles: chunk.tiles[localRow],
                    spawns,
                    drops: localRow % 3 === 0 ? [{ id: `drop_${this._nextEntityId++}`, col: 1, type: 'betaRaw', amount: 2 }] : [],
                    brakeTag,
                    bossIds: brakeTag === 'boss_encounter' ? [...enter.bossPresenceIds] : [],
                    slopeMod,
                    terrainResistMod,
                });
            }
        }
    }

    /**
     * 计算本回合常规补线（<3 行前推 1~2 行）或清屏赶路（4~8 行）的原始步长。
     */
    evaluateNormalOrSurgeAdvance({ overkillBonus = 0 } = {}) {
        const aliveEnemies = this.enemies.filter((e) => e.hp > 0);
        if (aliveEnemies.length === 0) {
            const headSlice = this.forwardSliceBuffer[0];
            const slopeMod = headSlice?.slopeMod ?? 0;
            const terrainResistMod = headSlice?.terrainResistMod ?? 0;
            const rawSurge = CLEAR_SURGE_MIN_ROWS + Math.floor(overkillBonus + slopeMod + terrainResistMod);
            return clamp(rawSurge, CLEAR_SURGE_MIN_ROWS, CLEAR_SURGE_MAX_ROWS);
        }

        const activeRows = new Set(aliveEnemies.map((e) => Math.floor(e.row)));
        const occupiedEnemyRows = activeRows.size;
        const minEnemyRow = Math.min(...activeRows);
        const maxEnemyRow = Math.max(...activeRows);

        // 防线安全锁：贴脸 row >= 7 禁止卷轴前推把怪拉过防线
        if (maxEnemyRow >= 7) {
            return 0;
        }

        if (occupiedEnemyRows < NORMAL_ADVANCE_TRIGGER_ROWS) {
            if (minEnemyRow >= 2 && maxEnemyRow <= 6) {
                return 2;
            }
            return 1;
        }
        return 0;
    }

    /**
     * 逐行前瞻硬刹车检查（防止清屏赶路一口气冲穿城镇、撞脸 Boss 或跳过地标）。
     */
    computeClampedAdvanceRows(rawAdvanceRows) {
        if (rawAdvanceRows <= 0 || this.forwardSliceBuffer.length === 0) {
            return { finalRows: 0, brakeReason: 'none', arrivedSettlement: null };
        }

        const limit = Math.min(rawAdvanceRows, this.forwardSliceBuffer.length);
        for (let i = 0; i < limit; i++) {
            const slice = this.forwardSliceBuffer[i];
            const coord = slice.worldCoord;
            const sealed = this.session?.breachCells?.get(`${coord.gx},${coord.gy}`)?.sealed;
            const alreadyInside = this.workshopCoord?.gx === coord.gx && this.workshopCoord?.gy === coord.gy;
            if (sealed && !alreadyInside) {
                return { finalRows: i, brakeReason: 'sealed_breach', arrivedSettlement: null };
            }
            if (slice.brakeTag === 'settlement_town') {
                // 停在城镇格之前（不冲穿城镇）
                return {
                    finalRows: i,
                    brakeReason: 'settlement_town',
                    arrivedSettlement: slice.settlement || null,
                };
            }
            if (slice.brakeTag === 'boss_encounter') {
                // 截停使 Boss 刚好进入顶部视野 row = 0（或 row = 1）
                const finalRows = Math.max(1, i + 1);
                return {
                    finalRows: Math.min(rawAdvanceRows, finalRows),
                    brakeReason: 'boss_encounter',
                    arrivedSettlement: null,
                };
            }
            if (slice.brakeTag === 'high_risk_gate' && slice !== this.lastMomentumBrakeSlice) {
                return {
                    finalRows: Math.max(0, i),
                    brakeReason: 'high_risk_gate',
                    arrivedSettlement: null,
                };
            }
            if (slice.brakeTag === 'key_landmark' && slice !== this.lastMomentumBrakeSlice) {
                return {
                    finalRows: i,
                    brakeReason: 'key_landmark',
                    arrivedSettlement: null,
                };
            }
        }

        return { finalRows: limit, brakeReason: 'none', arrivedSettlement: null };
    }

    /**
     * 1 回合提前侧翼预告（严格锁定 col=0/5, row∈[1,4], <=2 个）。
     */
    scheduleFlankTelegraphs(count = 1) {
        const capped = Math.min(MAX_FLANK_SPAWNS_PER_TURN, Math.max(0, count));
        this.pendingFlankTelegraphs = [];
        if (this.skipNextFlankTelegraph && capped > 0) {
            this.skipNextFlankTelegraph = false;
            return this.pendingFlankTelegraphs;
        }
        for (let i = 0; i < capped; i++) {
            const col = i === 0 ? 0 : BATTLE_COLS - 1;
            const row = FLANK_SAFE_ROW_MIN + Math.floor(this.rng() * (FLANK_SAFE_ROW_MAX - FLANK_SAFE_ROW_MIN + 1));
            this.pendingFlankTelegraphs.push({
                col,
                row,
                templateId: 'flank_skirmisher',
                enemyElement: 'none',
            });
        }
        return this.pendingFlankTelegraphs;
    }

    /**
     * 将上回合侧翼预告按「3 步防卡死挤出规则」实体化进场，绝不叠罗汉或站到不可通行地形。
     */
    materializeFlankTelegraphs() {
        const spawned = [];
        const isCellFree = (r, c) =>
            isPassable(this.gridTiles[r]?.[c]) &&
            !this.enemies.some((e) => e.hp > 0 && Math.floor(e.row) === r && Math.floor(e.col) === c);

        for (const tel of this.pendingFlankTelegraphs) {
            let placed = null;

            // Step 1: 同列在安全带 row ∈ [1, 4] 上下顺延
            const candidateRows = [tel.row];
            for (let d = 1; d <= 3; d++) {
                if (tel.row + d <= FLANK_SAFE_ROW_MAX) candidateRows.push(tel.row + d);
                if (tel.row - d >= FLANK_SAFE_ROW_MIN) candidateRows.push(tel.row - d);
            }
            for (const r of candidateRows) {
                if (isCellFree(r, tel.col)) {
                    placed = { row: r, col: tel.col };
                    break;
                }
            }

            // Step 2: 横向内切 1 列（col=1 或 col=4）的连通格
            if (!placed) {
                const innerCol = tel.col === 0 ? 1 : BATTLE_COLS - 2;
                for (const r of candidateRows) {
                    if (isCellFree(r, innerCol)) {
                        placed = { row: r, col: innerCol };
                        break;
                    }
                }
            }

            // Step 3: 兜底延后至 row=0 顶部空闲格
            if (!placed) {
                for (let c = 0; c < BATTLE_COLS; c++) {
                    if (isCellFree(0, c)) {
                        placed = { row: 0, col: c };
                        break;
                    }
                }
            }

            if (placed) {
                const enemy = {
                    id: `flank_${this._nextEntityId++}`,
                    templateId: tel.templateId,
                    isBoss: false,
                    isEliteOrBoss: false,
                    isFlankSpawn: true,
                    spawnedAtRow: placed.row,
                    row: placed.row,
                    col: placed.col,
                    hp: this._getEnemyHp(this.currentRingId),
                    enemyElement: tel.enemyElement,
                    staggered: false,
                    staggerImmunityTurns: 0,
                };
                this.enemies.push(enemy);
                spawned.push(enemy);
            }
        }

        this.pendingFlankTelegraphs = [];
        return spawned;
    }

    /**
     * 执行单回合后半程步进：Stagger/Halt 判定 -> 侧翼落地 -> 推进/硬刹车 -> 卷轴平移与微时间片同步 -> 城镇切换。
     */
    executeTurnMarchStep({ overkillBonus = 0, scheduleFlanksCount = 0 } = {}) {
        this._resetPrepForNewLife();
        this.turnCount += 1;
        recordMarchBreachTraffic(this.session, [], this.enemies, this.workshopCoord);

        // 1. 结算 Stagger/Halt 停步与 2 回合惯性稳态免疫倒计时（绝不改变敌方坐标以外的位移）
        for (const e of this.enemies) {
            if (e.hp <= 0) continue;
            if (e.staggered) {
                e.staggered = false;
                continue;
            }
            if ((e.staggerImmunityTurns ?? 0) > 0) {
                e.staggerImmunityTurns -= 1;
            }
            // 常规小怪缓慢前移最多 0.5 行（此处保持安全不越防线）
            if (!e.isBoss && e.row < DEFENSE_LINE_ROW - 1) {
                e.row = Math.min(DEFENSE_LINE_ROW - 1, e.row + 0.5);
            }
        }

        // 2. 实体化上回合预告的侧翼单位
        const materializedFlanks = this.materializeFlankTelegraphs();

        // 3. 评估推进步长与硬刹车
        const rawAdvanceRows = this.evaluateNormalOrSurgeAdvance({ overkillBonus });
        const { finalRows, brakeReason, arrivedSettlement } = this.computeClampedAdvanceRows(rawAdvanceRows);

        if (rawAdvanceRows > finalRows && brakeReason !== 'none') {
            const brakeIndex = brakeReason === 'boss_encounter' ? finalRows - 1 : finalRows;
            const brakeSlice = this.forwardSliceBuffer[brakeIndex];
            if (brakeSlice && brakeSlice !== this.lastMomentumBrakeSlice) {
                this.momentumPrepBonus = Math.min(MAX_MOMENTUM_PREP, this.momentumPrepBonus + rawAdvanceRows - finalRows);
                this.lastMomentumBrakeSlice = brakeSlice;
            }
        }
        if (brakeReason === 'key_landmark') {
            this.workshopCampType = 'key_landmark';
            this.workshopCoord = this.forwardSliceBuffer[finalRows]?.worldCoord ?? this.workshopCoord;
        } else if (finalRows > 0) {
            this.workshopCampType = null;
        }

        // 4. 卷轴相对逆向平移 + 自动沿途拾取 + 弹出顶部新行
        const traversedKeys = [];
        const traversedSet = new Set();
        if (finalRows > 0) {
            for (const e of this.enemies) {
                if (e.hp > 0) e.row += finalRows;
            }
            for (const drop of this.groundDrops) {
                drop.row += finalRows;
            }

            // 沿途自动拾取越过 row >= BATTLE_VISIBLE_ROWS 的掉落物
            const remainingDrops = [];
            for (const drop of this.groundDrops) {
                if (drop.row >= BATTLE_VISIBLE_ROWS) {
                    this.collectedDrops.push(drop);
                } else {
                    remainingDrops.push(drop);
                }
            }
            this.groundDrops = remainingDrops;

            // 平移网格行并从前方切片缓冲区逐行压入 row=0
            for (let step = 0; step < finalRows; step++) {
                this.gridTiles.pop();
                this.gridWorldCoords.pop();
                const slice = this.forwardSliceBuffer.shift();
                if (!slice) {
                    this.gridTiles.unshift(Array(BATTLE_COLS).fill('open_ground'));
                    this.gridWorldCoords.unshift(this.workshopCoord ? { ...this.workshopCoord } : null);
                    continue;
                }
                this.gridTiles.unshift([...slice.rowTiles]);
                this.gridWorldCoords.unshift({ ...slice.worldCoord });
                this.currentRingId = slice.ringId;
                this.workshopCoord = slice.worldCoord;

                // 将先前已压入的单位下移1行已被上面统一 += finalRows 处理；新压入行放在 row = finalRows - 1 - step
                const spawnRow = finalRows - 1 - step;
                for (const sp of slice.spawns) {
                    this.enemies.push({
                        ...sp,
                        // Extant queued checkpoints still have the original spawn cell.
                        ...(sp.isBoss && { worldBossKey: sp.worldBossKey
                            ?? `${sp.templateId}@${slice.worldCoord.gx},${slice.worldCoord.gy}` }),
                        hp: this._getEnemyHp(slice.ringId),
                        row: spawnRow,
                        staggered: false,
                        staggerImmunityTurns: 0,
                    });
                }
                for (const dr of slice.drops) {
                    this.groundDrops.push({
                        ...dr,
                        row: spawnRow,
                    });
                }

                const cKey = `${slice.worldCoord.gx},${slice.worldCoord.gy}`;
                if (!traversedSet.has(cKey)) {
                    traversedSet.add(cKey);
                    traversedKeys.push(slice.worldCoord);
                }
            }

            this.totalRowsAdvanced += finalRows;
            this.pendingCellRows += finalRows;

            // 5. 每满 18 行（ROWS_PER_WORLD_CELL）触发 Phase 1 ExitCellContract 同步 world_sim 微时间片
            const completedTicks = Math.floor(this.pendingCellRows / ROWS_PER_WORLD_CELL);
            if (completedTicks > 0) {
                this.furnaceHeatReady = true;
                this.pendingCellRows %= ROWS_PER_WORLD_CELL;
                applyExitCellContract(
                    this.session,
                    {
                        eventId: `march:${this.session.eraIndex}:${this.totalRowsAdvanced}`,
                        worldCoord: traversedKeys[traversedKeys.length - 1] || this.session.playerCoord,
                        exitReason: brakeReason === 'settlement_town' ? 'arrived_settlement' : 'cell_cleared',
                        rowsAdvanced: completedTicks * ROWS_PER_WORLD_CELL,
                        cellsTraversed: traversedKeys,
                        slainBossIds: this.slainBossIdsPending.splice(0),
                        destroyedCrystalVeins: this.destroyedVeinsPending.splice(0),
                        timeSliceTicks: completedTicks,
                    },
                    (s) => stepWorldMicroTick(s, 1)
                );
            }
            for (const enemy of this.enemies) {
                enemy.worldCoord = this.gridWorldCoords[Math.floor(enemy.row)] ?? null;
            }
            const traffic = recordMarchBreachTraffic(this.session, traversedKeys, this.enemies, this.workshopCoord);
            // A surviving ordinary Alpha can trail behind the visible board. It remains a
            // world entity and re-enters combat at the settlement, rather than blocking
            // every subsequent kilometre on the current tactical defense line.
            for (const { follower, enemy } of traffic.crossed) {
                if (enemy.isBoss) continue;
                Object.assign(follower, { detached: true, templateId: enemy.templateId,
                    hp: enemy.hp, maxHp: enemy.maxHp ?? enemy.hp, col: enemy.col });
                this.detachedFollowerIds.push(enemy.id);
            }
            this.enemies = this.enemies.filter(enemy => !this.detachedFollowerIds.includes(enemy.id));
        }

        // 6. 城镇优雅收束切换
        if (brakeReason === 'settlement_town' && this.enemies.every((e) => e.hp <= 0)) {
            this.mode = 'settlement_town';
            this.workshopCampType = 'settlement_town';
            this.activeSettlement = arrivedSettlement;
            if (this.forwardSliceBuffer[0]?.brakeTag === 'settlement_town') {
                const townSlice = this.forwardSliceBuffer.shift();
                this.currentRingId = townSlice.ringId;
                this.workshopCoord = townSlice.worldCoord;
                applyExitCellContract(this.session, {
                    eventId: `arrival:${this.session.eraIndex}:${this.totalRowsAdvanced}:${townSlice.worldCoord.gx},${townSlice.worldCoord.gy}`,
                    worldCoord: townSlice.worldCoord, cellsTraversed: [townSlice.worldCoord],
                    rowsAdvanced: 0, timeSliceTicks: 0,
                }, stepWorldMicroTick);
                const traffic = recordMarchBreachTraffic(this.session, [townSlice.worldCoord], this.enemies, this.workshopCoord);
                for (const { follower } of traffic.arrivals) {
                    if (!follower.detached) continue;
                    follower.detached = false;
                    this.detachedFollowerIds = this.detachedFollowerIds.filter(id => id !== follower.id);
                    this.enemies.push({ id: follower.id, templateId: follower.templateId || 'alpha_crystal_stalker',
                        hp: follower.hp, maxHp: follower.maxHp, col: follower.col ?? 1, row: 0,
                        enemyElement: 'alpha_resonant', isBoss: false, isEliteOrBoss: false,
                        worldCoord: { ...townSlice.worldCoord } });
                    this.mode = 'march_combat';
                    this.workshopCampType = 'march_combat';
                }
            }
        }

        // 7. 为下一回合生成侧翼预告（非城镇模式下）
        if (this.mode === 'march_combat' && scheduleFlanksCount > 0) {
            this.scheduleFlankTelegraphs(scheduleFlanksCount);
        }

        return {
            rawAdvanceRows,
            finalRows,
            brakeReason,
            mode: this.mode,
            momentumPrepBonus: this.momentumPrepBonus,
            materializedFlanks,
            collectedDropsCount: this.collectedDrops.length,
        };
    }
}
