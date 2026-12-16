import {
    BOSS_IDS,
    WORLD_CENTER,
    WORLD_SIZE,
} from './constants.js';

const chebyshev = (a, b) => Math.max(Math.abs(a.gx - b.gx), Math.abs(a.gy - b.gy));
const cKey = (c) => `${c.gx},${c.gy}`;

/**
 * 全部 17 位 Boss 的环境偏好与生态位规范（100% 对齐 world-march/01 §4）。
 * 所有 ring_beta Boss 均显式锁定 zeroFirearms: true。
 */
export const BOSS_ECOLOGY_SPECS = Object.freeze({
    boss_watermill_warden: {
        bossId: 'boss_watermill_warden',
        ringId: 'ring_outer',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['水渠湿润反光与水波纹', '低频机械震颤脉冲', '河滩碾坊石轮传闻'],
        scoreCell: (r) =>
            (r.ringId === 'ring_outer' ? 50 : -100) +
            r.terrain.waterLevel * 30 +
            (r.crystal.seismicPulse >= 0.3 ? 18 : 0) +
            (r.crystal.alphaDensity <= 0.2 ? 12 : -15),
    },
    boss_outpost_automaton: {
        bossId: 'boss_outpost_automaton',
        ringId: 'ring_outer',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['霜纹与热浪交替闪烁', '局部风速显著抬升', '第2/3层锈蚀铜制风向标'],
        scoreCell: (r) =>
            (r.ringId === 'ring_outer' ? 50 : -100) +
            r.terrain.altitude * 24 +
            r.terrain.slope * 20 +
            r.climate.humidityIndex * 15,
    },
    boss_slag_forger: {
        bossId: 'boss_slag_forger',
        ringId: 'ring_outer',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['地表色温偏暖飘散灰烬', '低湿度干燥热风', '第1层焦黑矿渣与废铁箍'],
        scoreCell: (r) =>
            (r.ringId === 'ring_outer' ? 50 : -100) +
            Math.max(0, r.climate.temperature - 15) * 0.8 +
            (1 - r.climate.humidityIndex) * 18 +
            r.crystal.betaDensity * 14,
    },
    boss_ignis: {
        bossId: 'boss_ignis',
        ringId: 'ring_alpha',
        movementMode: 'migrant',
        zeroFirearms: false,
        clues: ['琥珀热浪扭曲', '低湿灼热无雨', '高频灼热声子蜂鸣'],
        scoreCell: (r) =>
            (r.ringId === 'ring_alpha' ? 50 : -100) +
            (r.climate.temperature >= 35 ? 25 : r.climate.temperature * 0.4) +
            r.crystal.alphaDensity * 22 +
            (1 - r.climate.humidityIndex) * 12,
    },
    boss_glacies: {
        bossId: 'boss_glacies',
        ringId: 'ring_alpha',
        movementMode: 'migrant',
        zeroFirearms: false,
        clues: ['冰蓝霜纹骤降', '高湿冷雾冰晶', '冻裂运输带残骸'],
        scoreCell: (r) =>
            (r.ringId === 'ring_alpha' ? 50 : -100) +
            (r.climate.temperature <= 0 ? 30 : -r.climate.temperature * 0.4) +
            r.climate.humidityIndex * 20 +
            r.terrain.altitude * 12,
    },
    boss_devourer: {
        bossId: 'boss_devourer',
        ringId: 'ring_alpha',
        movementMode: 'migrant',
        zeroFirearms: false,
        clues: ['低盆地地形下陷告警', '低频强吸能脉冲', '周边小怪密度抽空'],
        scoreCell: (r) =>
            (r.ringId === 'ring_alpha' ? 50 : -100) +
            (1 - r.terrain.altitude) * 20 +
            r.crystal.alphaDensity * 25 +
            r.crystal.seismicPulse * 20,
    },
    boss_viridis: {
        bossId: 'boss_viridis',
        ringId: 'ring_alpha',
        movementMode: 'migrant',
        zeroFirearms: false,
        clues: ['翠绿孢雾飘絮', '高温高湿闷热', '邻格植被枯萎侵蚀'],
        scoreCell: (r) =>
            (r.ringId === 'ring_alpha' ? 50 : -100) +
            r.crystal.sporeMist * 32 +
            r.climate.humidityIndex * 20 +
            (r.crystal.alphaRole === 'frontier' ? 18 : 0),
    },
    boss_tesla: {
        bossId: 'boss_tesla',
        ringId: 'ring_alpha',
        movementMode: 'migrant',
        zeroFirearms: false,
        clues: ['青紫电弧与雷暴轰鸣', '电离仪表爆表', '主动音叉易引反扑'],
        scoreCell: (r) =>
            (r.ringId === 'ring_alpha' ? 50 : -100) +
            r.crystal.ionization * 30 +
            (r.climate.hasThunderstorm ? 25 : 0) +
            (r.crystal.alphaRole === 'conduit' ? 18 : 0),
    },
    boss_chimera: {
        bossId: 'boss_chimera',
        ringId: 'ring_alpha',
        movementMode: 'migrant',
        zeroFirearms: false,
        clues: ['冷热双色剧烈对冲', '焦黑玻璃化地形', '酸雾热浪交替渗出'],
        scoreCell: (r) =>
            (r.ringId === 'ring_alpha' ? 50 : -100) +
            r.crystal.alphaDensity * 16 +
            r.crystal.betaDensity * 16 +
            Math.abs(r.climate.temperature - 20) * 0.5,
    },
    boss_micro: {
        bossId: 'boss_micro',
        ringId: 'ring_beta',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['第3层六角蜂窝白瓷残垣', '多重回声分裂波纹', '初代生物培养翼记录'],
        scoreCell: (r) =>
            (r.ringId === 'ring_beta' ? 50 : -100) +
            r.crystal.betaDensity * 22 +
            (r.site.ruinStratum === 3 ? 20 : 0),
    },
    boss_tribe_chieftain: {
        bossId: 'boss_tribe_chieftain',
        ringId: 'ring_beta',
        movementMode: 'migrant',
        zeroFirearms: true,
        clues: ['低频Beta晶鼓敲击声', '硅-碳角质碎片与硅尖标枪', '高Beta矿尘低Alpha辐射'],
        scoreCell: (r) =>
            (r.ringId === 'ring_beta' ? 50 : -100) +
            r.crystal.betaDensity * 26 +
            (1 - r.crystal.alphaDensity) * 18,
    },
    boss_resonance_behemoth: {
        bossId: 'boss_resonance_behemoth',
        ringId: 'ring_beta',
        movementMode: 'migrant',
        zeroFirearms: true,
        clues: ['沉重均匀踏地次声震波', '高Beta矿尘惨白微光', '音叉低频压制杂音'],
        scoreCell: (r) =>
            (r.ringId === 'ring_beta' ? 50 : -100) +
            r.crystal.betaDensity * 28 +
            r.crystal.seismicPulse * 20 +
            r.terrain.slope * 12,
    },
    boss_hijacked_golem: {
        bossId: 'boss_hijacked_golem',
        ringId: 'ring_beta',
        movementMode: 'event',
        zeroFirearms: true,
        clues: ['安全Beta弧段突现强电离脉冲', '城邦铜钟乱鸣重锤砸地', '回音串频劫持警报'],
        scoreCell: (r) => (r.ringId === 'ring_beta' ? 40 : -100),
    },
    boss_custos: {
        bossId: 'boss_custos',
        ringId: 'ring_beta',
        movementMode: 'stationary',
        zeroFirearms: true,
        clues: ['第3层无尖角白瓷阶梯与双锁柱', '音叉强制加密频段校验', '教团冷兵器禁卫哨戒'],
        scoreCell: (r) =>
            (r.ringId === 'ring_beta' ? 50 : -100) +
            Math.max(0, 12 - Math.hypot(r.worldCoord.gx - WORLD_CENTER.gx, r.worldCoord.gy - WORLD_CENTER.gy)) * 4,
    },
    boss_ouroboros: {
        bossId: 'boss_ouroboros',
        ringId: 'ring_core',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['六角蜂窝自修复金属地面', '全频段六相轮转共鸣', '高稳态无自然雷暴'],
        scoreCell: (r) =>
            (r.ringId === 'ring_core' ? 60 : -100) +
            r.crystal.seismicPulse * 15,
    },
    boss_arche: {
        bossId: 'boss_arche',
        ringId: 'ring_core',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['360°环形舱体最高共鸣', '多层永恒时代权限门', '回音记忆日志剧烈波动'],
        scoreCell: (r) =>
            r.worldCoord.gx === WORLD_CENTER.gx && r.worldCoord.gy === WORLD_CENTER.gy ? 999 : -999,
    },
    boss_quarantine_leviathan: {
        bossId: 'boss_quarantine_leviathan',
        ringId: 'ring_coast',
        movementMode: 'stationary',
        zeroFirearms: false,
        clues: ['海岸浅滩水位骤升', '海盐雾气水下电离波纹', '完整个人实验舱环形轮廓'],
        scoreCell: (r) =>
            (r.ringId === 'ring_coast' ? 60 : -100) +
            r.terrain.waterLevel * 20 +
            r.crystal.ionization * 15,
    },
});

export class BossEcologyDirector {
    constructor() {
        /** @type {Record<string, {bossId:string, coord:{gx:number,gy:number}, ringId:string, active:boolean}>} */
        this.placements = {};
    }

    /**
     * 为全部 17 位 Boss 分配当世最高适应度坐标（互不重格；arche 锁定 (30,30)；外围 3 精英距 spawnCoord 4..12 格）。
     */
    placeAllBosses(worldState, projectCell) {
        this.placements = {};
        const usedCoords = new Set();

        const pickBest = (ringFilter, predicate, scoreFn) => {
            let bestCoord = null;
            let bestScore = -Infinity;
            for (let y = 0; y < WORLD_SIZE; y++) {
                for (let x = 0; x < WORLD_SIZE; x++) {
                    if (!worldState.engine.grid[y][x].exists) continue;
                    const key = `${x},${y}`;
                    if (usedCoords.has(key)) continue;
                    const rec = projectCell(worldState, x, y);
                    if (ringFilter && rec.ringId !== ringFilter) continue;
                    if (predicate && !predicate(rec)) continue;
                    const s = scoreFn(rec);
                    if (s > bestScore) {
                        bestScore = s;
                        bestCoord = { gx: x, gy: y };
                    }
                }
            }
            return bestCoord;
        };

        // 1. 绝对定点：boss_arche 锁定圆心 (30, 30)
        this.placements.boss_arche = {
            bossId: 'boss_arche',
            coord: { gx: WORLD_CENTER.gx, gy: WORLD_CENTER.gy },
            ringId: 'ring_core',
            active: !worldState.slainBossIdsThisRun.has('boss_arche'),
        };
        usedCoords.add(cKey(this.placements.boss_arche.coord));

        // 2. boss_ouroboros 锁定 ring_core (r <= 3)
        const ouroCoord = pickBest(
            'ring_core',
            (r) => Math.hypot(r.worldCoord.gx - WORLD_CENTER.gx, r.worldCoord.gy - WORLD_CENTER.gy) <= 3,
            BOSS_ECOLOGY_SPECS.boss_ouroboros.scoreCell
        ) || { gx: WORLD_CENTER.gx - 1, gy: WORLD_CENTER.gy };
        this.placements.boss_ouroboros = {
            bossId: 'boss_ouroboros',
            coord: ouroCoord,
            ringId: 'ring_core',
            active: !worldState.slainBossIdsThisRun.has('boss_ouroboros'),
        };
        usedCoords.add(cKey(ouroCoord));

        // 3. boss_quarantine_leviathan 锁定 ring_coast
        const coastCoord = pickBest(
            'ring_coast',
            null,
            BOSS_ECOLOGY_SPECS.boss_quarantine_leviathan.scoreCell
        ) || { gx: 53, gy: 30 };
        this.placements.boss_quarantine_leviathan = {
            bossId: 'boss_quarantine_leviathan',
            coord: coastCoord,
            ringId: 'ring_coast',
            active: !worldState.slainBossIdsThisRun.has('boss_quarantine_leviathan'),
        };
        usedCoords.add(cKey(coastCoord));

        // 4. boss_hijacked_golem 绑定 ring_beta 隔离城邦坐标（常态待机 active: false）
        const betaCity = worldState.settlements.find((s) => s.ringId === 'ring_beta') || { coord: { gx: 23, gy: 23 } };
        this.placements.boss_hijacked_golem = {
            bossId: 'boss_hijacked_golem',
            coord: { gx: betaCity.coord.gx, gy: betaCity.coord.gy },
            ringId: 'ring_beta',
            active: Boolean(betaCity.isUnderSiege) && !worldState.slainBossIdsThisRun.has('boss_hijacked_golem'),
        };
        usedCoords.add(cKey(betaCity.coord));

        // 5. 外围 3 精英优先落在距 spawnCoord 切比雪夫 4..12 格内
        const outerElites = ['boss_watermill_warden', 'boss_outpost_automaton', 'boss_slag_forger'];
        for (const id of outerElites) {
            const spec = BOSS_ECOLOGY_SPECS[id];
            const coord =
                pickBest(
                    'ring_outer',
                    (r) => {
                        const d = chebyshev(r.worldCoord, worldState.spawnCoord);
                        return d >= 4 && d <= 12;
                    },
                    spec.scoreCell
                ) || pickBest('ring_outer', null, spec.scoreCell);
            if (coord) {
                this.placements[id] = {
                    bossId: id,
                    coord,
                    ringId: 'ring_outer',
                    active: !worldState.slainBossIdsThisRun.has(id),
                };
                usedCoords.add(cKey(coord));
            }
        }

        // 6. 其余 Boss 按各自所属圈层最高 HabitatScore 落位
        for (const id of BOSS_IDS) {
            if (this.placements[id]) continue;
            const spec = BOSS_ECOLOGY_SPECS[id];
            const coord = pickBest(spec.ringId, null, spec.scoreCell);
            if (coord) {
                this.placements[id] = {
                    bossId: id,
                    coord,
                    ringId: spec.ringId,
                    active: !worldState.slainBossIdsThisRun.has(id),
                };
                usedCoords.add(cKey(coord));
            }
        }

        return this.placements;
    }

    /**
     * 每 3 个微时间片允许迁徙型 Boss 沿邻域最大适应度方向移动最多 1 格；已击杀 Boss 绝不移动或复活。
     */
    stepBossMigration(worldState, projectCell) {
        if ((worldState.microTick || 0) % 3 !== 0) return [];

        const occupied = new Set(Object.values(this.placements).map((p) => cKey(p.coord)));
        const moved = [];

        for (const [id, entry] of Object.entries(this.placements)) {
            if (worldState.slainBossIdsThisRun.has(id)) {
                entry.active = false;
                continue;
            }
            const spec = BOSS_ECOLOGY_SPECS[id];
            if (!spec || spec.movementMode !== 'migrant' || !entry.active) continue;

            const currentRec = projectCell(worldState, entry.coord.gx, entry.coord.gy);
            let bestCoord = entry.coord;
            let bestScore = spec.scoreCell(currentRec);

            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nx = entry.coord.gx + dx;
                    const ny = entry.coord.gy + dy;
                    if (nx < 0 || nx >= WORLD_SIZE || ny < 0 || ny >= WORLD_SIZE) continue;
                    if (!worldState.engine.grid[ny][nx].exists) continue;
                    const key = `${nx},${ny}`;
                    if (occupied.has(key)) continue;
                    const rec = projectCell(worldState, nx, ny);
                    if (rec.ringId !== spec.ringId) continue;

                    // 音叉噪声吸引加成
                    const noiseAttraction = worldState.tuningKeyNoiseField.size > 0
                        ? Math.max(0, 10 - chebyshev({ gx: nx, gy: ny }, worldState.playerCoord || worldState.spawnCoord)) * 0.6
                        : 0;
                    const score = spec.scoreCell(rec) + noiseAttraction;
                    if (score > bestScore + 1.5) {
                        bestScore = score;
                        bestCoord = { gx: nx, gy: ny };
                    }
                }
            }

            if (bestCoord.gx !== entry.coord.gx || bestCoord.gy !== entry.coord.gy) {
                occupied.delete(cKey(entry.coord));
                entry.coord = bestCoord;
                occupied.add(cKey(bestCoord));
                moved.push({ bossId: id, coord: bestCoord });
            }
        }
        return moved;
    }

    /**
     * 记录 Boss 本世击杀（写入 slainBossIdsThisRun 永久锁定同世不再生，并累加历史击杀次数）。
     */
    recordBossSlain(worldState, bossId) {
        if (!BOSS_IDS.includes(bossId) || worldState.slainBossIdsThisRun.has(bossId)) return false;
        worldState.slainBossIdsThisRun.add(bossId);
        worldState.slainBossHistory[bossId] = (worldState.slainBossHistory[bossId] || 0) + 1;
        if (this.placements[bossId]) {
            this.placements[bossId].active = false;
        }
        return true;
    }

    /**
     * 评估并触发城邦守城魔石人串频劫持：仅当开洞未封且城门电离度 >= 0.45 时激活。
     */
    evaluateHijackedGolemTrigger(worldState, { settlementId, breachOpened, breachSealed, ionization }) {
        const shouldTrigger = Boolean(breachOpened && !breachSealed && ionization >= 0.45);
        const target = worldState.settlements.find((s) => s.settlementId === settlementId);
        if (shouldTrigger && !worldState.slainBossIdsThisRun.has('boss_hijacked_golem')) {
            if (target) target.isUnderSiege = true;
            if (this.placements.boss_hijacked_golem) {
                this.placements.boss_hijacked_golem.active = true;
                if (target) {
                    this.placements.boss_hijacked_golem.coord = { gx: target.coord.gx, gy: target.coord.gy };
                }
            }
            return { triggered: true };
        }
        return { triggered: false };
    }

    getActiveBossesAt(gx, gy) {
        const ids = [];
        for (const [id, entry] of Object.entries(this.placements)) {
            if (entry.active && entry.coord.gx === gx && entry.coord.gy === gy) {
                ids.push(id);
            }
        }
        return ids;
    }
}
