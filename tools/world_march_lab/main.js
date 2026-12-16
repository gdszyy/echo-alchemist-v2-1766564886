import {
    BATTLE_COLS,
    ROWS_PER_WORLD_CELL,
    WORLD_SIZE,
} from '../../src/world_sim/campaign/constants.js';
import { classifyRingId } from '../../src/world_sim/campaign/island_canon_init.js';
import {
    buildEnterCellContract,
    buildEraStoryDigest,
    buildOrAssembleFacility,
    canSpawnCaravan,
    computeSensoryClues,
    createCampaignWorldSession,
    getActiveSettlementCount,
    getCellCrystalComposition,
    getEcosystemMetrics,
    handlePlayerDeathAndReincarnate,
    loadCampaignFromStorage,
    markVisited,
    openAlphaBreach,
    projectWorldCellRecord,
    runSimulationLogicAudit,
    saveCampaignToStorage,
    sealAlphaBreach,
    stepWorldMicroTick,
    triggerActiveTuningKeyScan,
    upgradeFacility,
} from '../../src/world_sim/campaign/campaign_world_session.js';
import {
    commitCombatRunToSession,
    evaluateCombatHitWithWorldMechanics,
    projectMarchBoardToCombatPayload,
} from '../../src/world_march/combat_march_adapter.js';
import {
    buildSettlementTownState,
    executeTownAction,
} from '../../src/world_march/settlement_town_adapter.js';
import { createSeededRandom } from '../../src/world_sim/rng.js';
import {
    enforceDeadlockFreeTopology,
    isPassable,
    verifyChunkTopology,
} from '../../src/world_march/terrain_chunk_generator.js';
import {
    ENEMY_ELEMENTS,
    PROJECTILE_CHANNELS,
    applyStaggerHalt,
    computeElementDamageMultiplier,
    evaluateBetaGolemHijack,
    resolveElementalReactions,
    resolveWindCycloneSplash,
} from '../../src/world_march/enemy_element_mechanics.js';
import { ContinuousMarchEngine } from '../../src/world_march/continuous_march_engine.js';

const $ = (id) => document.getElementById(id);

let session = null;
let selectedCoord = { gx: 7, gy: 30 };
let basemapMode = 'eco';
let autoTimer = null;
let marchEngine = null;
let currentMarchPreset = 'boss';
let bfsChunk = null;
let bfsPrevRow7 = Array(BATTLE_COLS).fill(true);
let bfsBeforeSnapshot = null;
let currentBrush = 'ruin_wall';

const worldLogs = [];
const marchLogs = [];

function pushLog(arr, elId, msg) {
    arr.unshift(`[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${msg}`);
    if (arr.length > 40) arr.pop();
    const el = $(elId);
    if (el) {
        el.innerHTML = arr.map((l) => `<div class="log-line">${l}</div>`).join('');
    }
}

function initSession(seed) {
    if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
        $('btn-auto-sim').textContent = '▶ 自动演化';
    }
    session = createCampaignWorldSession({ seed: seed || 'echo-demo-2026' });
    selectedCoord = { ...session.spawnCoord };
    const m = getEcosystemMetrics(session);
    pushLog(
        worldLogs,
        'world-log',
        `稳态世界重建完成：Alpha=${m.alphaCells} Beta=${m.betaCells} 人类聚落=${m.activeSettlementCount} 多样物种=${m.totalSpecies}(兴旺=${m.thrivingNonHumanCount})`
    );
    initMarchEngine(currentMarchPreset);
    initSandboxGrid();
    renderAll();
}

/* ==================== TAB 1: WORLD MAP & CROSS-ERA ==================== */
const RING_COLORS = {
    ring_core: '#854d0e',
    ring_beta: '#075985',
    ring_alpha: '#581c87',
    ring_outer: '#1e293b',
    ring_coast: '#115e59',
};

const RING_RGB = {
    ring_core: [133, 77, 14],
    ring_beta: [7, 89, 133],
    ring_alpha: [88, 28, 135],
    ring_outer: [30, 41, 59],
    ring_coast: [17, 94, 89],
};

function lerpRgb(c1, c2, t) {
    const k = Math.max(0, Math.min(1, t));
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * k);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * k);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * k);
    return `rgb(${r}, ${g}, ${b})`;
}

function getElevationColor(elev) {
    if (elev < 0.20) return lerpRgb([15, 76, 92], [29, 111, 122], elev / 0.20);
    if (elev < 0.48) return lerpRgb([45, 106, 79], [116, 140, 88], (elev - 0.20) / 0.28);
    if (elev < 0.72) return lerpRgb([166, 138, 100], [141, 91, 76], (elev - 0.48) / 0.24);
    return lerpRgb([203, 213, 225], [248, 250, 252], (elev - 0.72) / 0.28);
}

function getTemperatureColor(temp) {
    const clamped = Math.max(-12, Math.min(36, temp ?? 16));
    if (clamped < 2) return lerpRgb([49, 46, 129], [37, 99, 235], (clamped + 12) / 14);
    if (clamped < 12) return lerpRgb([37, 99, 235], [6, 182, 212], (clamped - 2) / 10);
    if (clamped < 22) return lerpRgb([16, 185, 129], [132, 204, 22], (clamped - 12) / 10);
    return lerpRgb([245, 158, 11], [239, 68, 68], (clamped - 22) / 14);
}

function renderWorldCanvas() {
    const canvas = $('world-canvas');
    const ctx = canvas.getContext('2d');
    const cellPx = canvas.width / WORLD_SIZE;

    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const raw = session.engine.grid[y][x];
            if (!raw.exists) {
                ctx.fillStyle = '#0a0e17';
            } else if (basemapMode === 'eco') {
                if (raw.crystalState === 'ALPHA') {
                    ctx.fillStyle = '#9333ea';
                } else if (raw.crystalState === 'BETA') {
                    ctx.fillStyle = '#0ea5e9';
                } else if (raw.crystalState === 'BIO') {
                    ctx.fillStyle = raw.bioAttributes?.speciesId === 0
                        ? '#4ade80'
                        : (raw.bioAttributes?.color || '#f472b6');
                } else {
                    const ringRgb = RING_RGB[classifyRingId(x, y, true)] || [30, 41, 59];
                    const elev = raw.terrainElevation ?? 0.4;
                    const shade = 0.72 + elev * 0.62;
                    const rr = Math.min(255, Math.round(ringRgb[0] * shade));
                    const gg = Math.min(255, Math.round(ringRgb[1] * shade));
                    const bb = Math.min(255, Math.round(ringRgb[2] * shade));
                    ctx.fillStyle = `rgb(${rr}, ${gg}, ${bb})`;
                }
            } else if (basemapMode === 'elevation') {
                ctx.fillStyle = getElevationColor(raw.terrainElevation ?? 0.4);
            } else if (basemapMode === 'ring') {
                ctx.fillStyle = RING_COLORS[classifyRingId(x, y, true)] || '#334155';
            } else if (basemapMode === 'crystal') {
                ctx.fillStyle =
                    raw.crystalState === 'ALPHA' ? '#9333ea' :
                    raw.crystalState === 'BETA' ? '#38bdf8' : '#1e293b';
            } else if (basemapMode === 'temp') {
                ctx.fillStyle = getTemperatureColor(raw.temperature);
            } else {
                const fog = session.fogGrid[y][x];
                ctx.fillStyle =
                    fog === 'visited' ? '#475569' :
                    fog === 'scouted' ? '#334155' :
                    fog === 'sensed_clue' ? '#1e293b' : '#0f131c';
            }
            ctx.fillRect(x * cellPx, y * cellPx, cellPx - 0.3, cellPx - 0.3);

            if (raw.exists && basemapMode === 'elevation' && (raw.terrainSlope ?? 0) > 0.28) {
                ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
                ctx.lineWidth = 1;
                ctx.strokeRect(x * cellPx + 0.5, y * cellPx + 0.5, cellPx - 1.2, cellPx - 1.2);
            }
        }
    }

    if ($('ov-climate')?.checked) {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
        ctx.lineWidth = 1.1;
        for (let y = 0; y < WORLD_SIZE; y++) {
            for (let x = 0; x < WORLD_SIZE; x++) {
                const raw = session.engine.grid[y][x];
                if (!raw.exists) continue;
                const wx = raw.windX ?? 0;
                const wy = raw.windY ?? 0;
                const speed = Math.hypot(wx, wy);
                if (x % 2 === 0 && y % 2 === 0 && speed >= 0.08) {
                    const cx = (x + 0.5) * cellPx;
                    const cy = (y + 0.5) * cellPx;
                    const len = Math.min(cellPx * 0.9, 3.5 + speed * 4.2);
                    const ux = wx / speed;
                    const uy = wy / speed;
                    const ex = cx + ux * len;
                    const ey = cy + uy * len;
                    ctx.beginPath();
                    ctx.moveTo(cx - ux * len * 0.3, cy - uy * len * 0.3);
                    ctx.lineTo(ex, ey);
                    ctx.lineTo(ex - ux * 3 - uy * 2.2, ey - uy * 3 + ux * 2.2);
                    ctx.moveTo(ex, ey);
                    ctx.lineTo(ex - ux * 3 + uy * 2.2, ey - uy * 3 - ux * 2.2);
                    ctx.stroke();
                }
                if (raw.hasThunderstorm) {
                    const lx = (x + 0.5) * cellPx;
                    const ly = (y + 0.5) * cellPx;
                    ctx.fillStyle = '#fde047';
                    ctx.beginPath();
                    ctx.moveTo(lx + 1, ly - 4.2);
                    ctx.lineTo(lx - 2.6, ly + 0.4);
                    ctx.lineTo(lx + 0.3, ly + 0.4);
                    ctx.lineTo(lx - 1, ly + 4.2);
                    ctx.lineTo(lx + 2.6, ly - 0.4);
                    ctx.lineTo(lx - 0.3, ly - 0.4);
                    ctx.closePath();
                    ctx.fill();
                }
            }
        }
    }

    if ($('ov-noise').checked) {
        for (const [k, entry] of session.tuningKeyNoiseField.entries()) {
            const [nx, ny] = k.split(',').map(Number);
            ctx.fillStyle = `rgba(251, 146, 60, ${0.18 + entry.intensity * 0.3})`;
            ctx.fillRect(nx * cellPx, ny * cellPx, cellPx, cellPx);
        }
    }

    if ($('ov-facilities').checked) {
        for (const f of session.facilities) {
            if (f.isSuperseded) continue;
            ctx.fillStyle =
                f.status === 'player_upgraded' ? '#facc15' :
                f.status === 'buried' ? '#64748b' :
                f.origin === 'player_legacy' ? '#38bdf8' : '#e2e8f0';
            ctx.fillRect(f.coord.gx * cellPx + 3.5, f.coord.gy * cellPx + 3.5, cellPx - 7, cellPx - 7);
        }
    }

    if ($('ov-settlements').checked) {
        // 聚落外环标记
        for (const s of session.settlements) {
            if (!s.isActive) continue;
            ctx.strokeStyle = s.isUnderSiege ? '#fb923c' : '#bbf7d0';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc((s.coord.gx + 0.5) * cellPx, (s.coord.gy + 0.5) * cellPx, cellPx * 0.55, 0, Math.PI * 2);
            ctx.stroke();
        }
        // 混相晶脉微标记（Beta 中掺杂 Alpha 时绘制紫青斜线）
        for (let y = 0; y < WORLD_SIZE; y++) {
            for (let x = 0; x < WORLD_SIZE; x++) {
                const raw = session.engine.grid[y][x];
                if (!raw.exists || raw.crystalState !== 'BETA') continue;
                const comp = getCellCrystalComposition(session, x, y);
                if (comp.isMixedAlphaBeta) {
                    ctx.strokeStyle = 'rgba(216, 180, 254, 0.85)';
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.moveTo(x * cellPx + 1.5, (y + 1) * cellPx - 1.5);
                    ctx.lineTo((x + 1) * cellPx - 1.5, y * cellPx + 1.5);
                    ctx.stroke();
                }
            }
        }
        // 在途游商小队沿真实地形路径折线移动（绝不横穿 Alpha）
        for (const c of session.caravans || []) {
            if (!c.alive) continue;
            if (Array.isArray(c.path) && c.path.length > 1) {
                ctx.save();
                ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
                ctx.lineWidth = 1.3;
                ctx.setLineDash([3, 2]);
                ctx.beginPath();
                const startIdx = Math.max(0, c.pathIndex ?? 0);
                for (let i = startIdx; i < c.path.length; i++) {
                    const pt = c.path[i];
                    const px = (pt.gx + 0.5) * cellPx;
                    const py = (pt.gy + 0.5) * cellPx;
                    if (i === startIdx) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.stroke();
                ctx.restore();
            }

            ctx.fillStyle = (c.hp ?? 100) < 55 ? '#fb923c' : '#facc15';
            const px = (c.coord.gx + 0.5) * cellPx;
            const py = (c.coord.gy + 0.5) * cellPx;
            ctx.beginPath();
            ctx.moveTo(px, py - 4);
            ctx.lineTo(px + 4, py);
            ctx.lineTo(px, py + 4);
            ctx.lineTo(px - 4, py);
            ctx.closePath();
            ctx.fill();
        }
    }

    if ($('ov-bosses').checked) {
        for (const b of Object.values(session.bossDirector.placements)) {
            if (!b.active) continue;
            ctx.fillStyle = '#f87171';
            ctx.fillRect(b.coord.gx * cellPx + 2.5, b.coord.gy * cellPx + 2.5, cellPx - 5, cellPx - 5);
        }
    }

    if ($('ov-migration')?.checked) {
        // 废弃旧址标记 (×)
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.6;
        for (const ab of session.abandonedSites || []) {
            const ax = (ab.coord.gx + 0.5) * cellPx;
            const ay = (ab.coord.gy + 0.5) * cellPx;
            ctx.beginPath();
            ctx.moveTo(ax - 3.5, ay - 3.5);
            ctx.lineTo(ax + 3.5, ay + 3.5);
            ctx.moveTo(ax + 3.5, ay - 3.5);
            ctx.lineTo(ax - 3.5, ay + 3.5);
            ctx.stroke();
        }
        // 百年迁徙轨迹折线
        for (const mig of session.lastEraMigrations || []) {
            if (!mig.path || mig.path.length < 2) continue;
            ctx.save();
            ctx.strokeStyle = mig.type === 'town_splintered' ? '#f59e0b' : '#fb7185';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            mig.path.forEach((pt, idx) => {
                const px = (pt.gx + 0.5) * cellPx;
                const py = (pt.gy + 0.5) * cellPx;
                if (idx === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            });
            ctx.stroke();
            ctx.restore();

            const lastPt = mig.path[mig.path.length - 1];
            const tx = (lastPt.gx + 0.5) * cellPx;
            const ty = (lastPt.gy + 0.5) * cellPx;
            ctx.fillStyle = mig.type === 'town_splintered' ? '#f59e0b' : '#fb7185';
            ctx.beginPath();
            ctx.arc(tx, ty, 3, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    if ($('ov-archaeology')?.checked) {
        for (const f of session.facilities || []) {
            if (f.isSuperseded) continue;
            if (f.ruinRevealState === 'identified') {
                ctx.strokeStyle = '#38bdf8';
                ctx.lineWidth = 1.6;
                ctx.strokeRect(f.coord.gx * cellPx + 1.5, f.coord.gy * cellPx + 1.5, cellPx - 3, cellPx - 3);
            } else if (f.ruinRevealState === 'rumored') {
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
                ctx.lineWidth = 1;
                ctx.strokeRect(f.coord.gx * cellPx + 2, f.coord.gy * cellPx + 2, cellPx - 4, cellPx - 4);
            }
        }
        for (const leg of session.legends || []) {
            if (leg.state === 'dead_text' && leg.buriedCoord) {
                const lx = (leg.buriedCoord.gx + 0.5) * cellPx;
                const ly = (leg.buriedCoord.gy + 0.5) * cellPx;
                ctx.fillStyle = '#a855f7';
                ctx.beginPath();
                ctx.moveTo(lx, ly - 4);
                ctx.lineTo(lx + 4, ly);
                ctx.lineTo(lx, ly + 4);
                ctx.lineTo(lx - 4, ly);
                ctx.closePath();
                ctx.fill();
            }
        }
        for (const team of session.excavationTeams || []) {
            const sponsor = (session.settlements || []).find((s) => s.settlementId === team.sponsorSettlementId);
            const tx = (team.targetCoord.gx + 0.5) * cellPx;
            const ty = (team.targetCoord.gy + 0.5) * cellPx;
            if (sponsor) {
                ctx.save();
                ctx.strokeStyle = '#fbbf24';
                ctx.lineWidth = 1.4;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo((sponsor.coord.gx + 0.5) * cellPx, (sponsor.coord.gy + 0.5) * cellPx);
                ctx.lineTo(tx, ty);
                ctx.stroke();
                ctx.restore();
            }
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(tx, ty, cellPx * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (team.excavationProgress || 0.25));
            ctx.stroke();
            ctx.fillStyle = '#fde047';
            ctx.font = '9px sans-serif';
            ctx.fillText('⛏', tx - 4, ty + 3);
        }
    }

    // 破壁开洞标记
    for (const br of session.breachCells?.values() || []) {
        ctx.strokeStyle = br.sealed ? '#38bdf8' : '#fb923c';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(br.coord.gx * cellPx + 2, br.coord.gy * cellPx + 2, cellPx - 4, cellPx - 4);
    }

    // 玩家所在位置（亮橙十字）
    const pPos = session.playerCoord || session.spawnCoord;
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc((pPos.gx + 0.5) * cellPx, (pPos.gy + 0.5) * cellPx, cellPx * 0.65, 0, Math.PI * 2);
    ctx.stroke();

    // 当前选中格高亮框
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.strokeRect(selectedCoord.gx * cellPx + 1, selectedCoord.gy * cellPx + 1, cellPx - 2, cellPx - 2);
}

function renderWorldInspector() {
    const rec = projectWorldCellRecord(session, selectedCoord.gx, selectedCoord.gy);
    const pPos = session.playerCoord || session.spawnCoord;
    const rawCell = session.engine.grid[rec.worldCoord.gy]?.[rec.worldCoord.gx];
    const bioCiv = rawCell?.crystalState === 'BIO' ? (rawCell.bioAttributes?.civilizationLevel ?? 0) : null;
    const civStatus = bioCiv !== null
        ? ` · 文明 ${(bioCiv * 100).toFixed(0)}% (${bioCiv >= 0.45 ? '可转化Beta文明' : '未达45%门槛'})`
        : '';
    const items = [
        ['选中格 / 玩家位置', `(${rec.worldCoord.gx},${rec.worldCoord.gy}) · 玩家(${pPos.gx},${pPos.gy})`],
        ['圈层 / 地貌 / 迷雾', `${rec.ringId} · ${rec.terrain.biomeId} · ${rec.fogState}${civStatus}`],
        ['海拔 / 坡度 / 盆地', `${rec.terrain.altitude.toFixed(2)} · 坡${rec.terrain.slope.toFixed(2)} · 盆${rec.terrain.basinDepth.toFixed(2)}`],
        ['温度 / 风速 / 雷暴', `${rec.climate.temperature.toFixed(1)}℃ · 风${rec.climate.windSpeed.toFixed(2)} · ${rec.climate.hasThunderstorm ? '雷暴' : '晴'}`],
        ['晶石 / Alpha相', `${rec.crystal.cellType} / ${rec.crystal.alphaRole ?? '—'}`],
        ['晶石配比 / 开采度', `Beta ${(rec.crystal.betaFraction * 100).toFixed(0)}% · Alpha ${(rec.crystal.alphaFraction * 100).toFixed(0)}% · 已采 ${rec.crystal.minedBetaPct.toFixed(1)}%`],
        ['驻留 Boss / 阵营', `${rec.ecology.bossPresenceIds.join(', ') || '无'} · ${rec.ecology.factionId}(T${rec.ecology.threatLevel})`],
        ['设施 / 已解锁蓝图', `${rec.site.facilityIds.join(', ') || '无'} · ${[...session.metaUnlockedBlueprints].join(',')}`],
    ];
    $('world-inspector').innerHTML = items
        .map(([k, v]) => `<div class="kv-item"><div class="k">${k}</div><div class="v">${v}</div></div>`)
        .join('');

    const m = getEcosystemMetrics(session);
    const cz = m.climateZones;
    const ecoItems = [
        ['Alpha / Beta / 空地', `${m.alphaCells} / ${m.betaCells} / ${m.emptyCells}`],
        ['总生物占岛率', `${(m.bioRatio * 100).toFixed(1)}% (${m.bioCells}/${m.landCells})`],
        ['人类聚落 / 非人兴旺', `${m.activeSettlementCount} 座 (${m.humanCells}格) · ${m.thrivingNonHumanCount}/${m.totalSpecies} 种`],
        ['温度跨度 / 雷暴 / 风速', `${m.minTemp}..${m.maxTemp}℃ (Δ${m.tempSpan}℃) · 雷暴${m.stormCount} · 风${m.maxWindSpeed}`],
        ['海拔跨度 / 陡坡阻断', `${m.minElevation}..${m.maxElevation} (Δ${m.elevationSpan}) · 陡坡${m.steepBarrierCount}格`],
        ['四温带 (寒/凉/温/暖)', `${cz.alpine} / ${cz.cool} / ${cz.mild} / ${cz.warm} 格`],
        ['混相晶脉 / 游商小队', `${m.mixedAlphaBetaCells} 格混相 · 游商 ${m.caravanCount} 支 (地下秘道=${session.secretBetaTunnel?.discovered ? '已发现' : '未发现'})`],
    ];
    $('eco-metrics-view').innerHTML = ecoItems
        .map(([k, v]) => `<div class="kv-item"><div class="k">${k}</div><div class="v">${v}</div></div>`)
        .join('');

    const neighbors = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = selectedCoord.gx + dx;
        const ny = selectedCoord.gy + dy;
        if (nx >= 0 && nx < WORLD_SIZE && ny >= 0 && ny < WORLD_SIZE) {
            neighbors.push(projectWorldCellRecord(session, nx, ny));
        }
    }
    const clues = computeSensoryClues(rec, neighbors, getActiveSettlementCount(session));
    const clueEntries = [
        ['1.温度升降', `${clues.temperature.tag} (${clues.temperature.value.toFixed(0)}℃)`],
        ['2.海拔坡度', `${clues.altitudeSlope.tag} (alt=${clues.altitudeSlope.altitude.toFixed(2)})`],
        ['3.电离增强', `${clues.ionization.active ? '高电离' : '平稳'} (${clues.ionization.value.toFixed(2)})`],
        ['4.孢雾浓度', `${clues.sporeMist.active ? '高孢雾' : '微弱'} (${clues.sporeMist.value.toFixed(2)})`],
        ['5.声子脉动', `${clues.seismicPulse.active ? '强震' : '静默'} (${clues.seismicPulse.value.toFixed(2)})`],
        ['6.商队地层', `地层${clues.caravanStratum.ruinStratum} · 商队${clues.caravanStratum.caravanRumorsAvailable ? '活跃' : '停摆'}`],
    ];
    $('clues-view').innerHTML = clueEntries
        .map(([k, v]) => `<div class="kv-item"><div class="k">${k}</div><div class="v">${v}</div></div>`)
        .join('');

    $('legends-view').innerHTML = session.legends.length === 0
        ? '当前尚无自然涌现传说（在聚落旁破壁开洞且推进演化可观察自然目击/城毁无名灾变/商队传递）'
        : session.legends
              .map((l) => `• <b>${l.type}</b> [${l.state}] 音叉关联=${l.associatedWithTuningKey} 知情城=${l.knownBySettlementIds.length} 保真=${l.fidelity}`)
              .join('<br/>');

    const townEl = $('town-adapter-view');
    if (townEl) {
        const activeList = (session.settlements || []).filter((s) => s.isActive);
        let focusSt = activeList.find((s) => s.coord.gx === selectedCoord.gx && s.coord.gy === selectedCoord.gy) || null;
        if (!focusSt && activeList.length > 0) {
            focusSt = [...activeList].sort(
                (a, b) =>
                    Math.hypot(a.coord.gx - selectedCoord.gx, a.coord.gy - selectedCoord.gy) -
                    Math.hypot(b.coord.gx - selectedCoord.gx, b.coord.gy - selectedCoord.gy)
            )[0];
        }
        const townState = focusSt ? buildSettlementTownState(session, focusSt.settlementId) : null;
        if (!townState) {
            townEl.innerHTML = '<div style="color:var(--muted)">当前无活跃人类聚落。</div>';
        } else {
            const attCls = townState.attitude === 'welcoming' ? 'pass' : townState.attitude === 'guarded' ? 'warn' : 'fail';
            const provHtml = townState.tavernProverbs.length > 0
                ? townState.tavernProverbs.slice(0, 4).map((p) => `<span class="badge cog-${p.state}" style="margin:2px 4px 2px 0">${p.text}</span>`).join('')
                : '<span style="color:var(--muted)">暂无常识/民俗传闻</span>';
            const compassHtml = townState.liraCompassTargets.length > 0
                ? townState.liraCompassTargets
                      .slice(0, 3)
                      .map((t) => `${t.uid}(${t.coord.gx},${t.coord.gy}·${t.bearing} ${t.distanceKm}km · T${t.activeTier})`)
                      .join(' | ')
                : '尚无前世/升级重型工坊';
            townEl.innerHTML = `
                <div class="kv-grid" style="margin-bottom:6px">
                    <div class="kv-item"><div class="k">目标聚落</div><div class="v">${townState.name} (${townState.coord.gx},${townState.coord.gy})</div></div>
                    <div class="kv-item"><div class="k">音叉外交态度</div><div class="v"><span class="badge ${attCls}">${townState.attitudeLabel} (敌意=${townState.hostility})</span></div></div>
                    <div class="kv-item"><div class="k">商铺价格倍率 / 魔石人</div><div class="v">${townState.services.priceMultiplier}x · 协防魔石=${townState.services.canRecruitGolemGuard ? '可招募' : '未解锁'}</div></div>
                    <div class="kv-item"><div class="k">附近未揭名遗迹线索</div><div class="v">${townState.ruinLeads.length} 处</div></div>
                </div>
                <div style="margin-bottom:4px"><b>酒馆谚语与认知：</b>${provHtml}</div>
                <div style="font-size:12px;color:var(--muted)"><b>Lira 罗盘指向：</b>${compassHtml}</div>
            `;
            const inquireBtn = $('btn-town-inquire');
            if (inquireBtn) {
                inquireBtn.dataset.settlementId = townState.settlementId;
                inquireBtn.disabled = townState.ruinLeads.length === 0;
            }
        }
    }
}

function renderTopStats() {
    const canonCount = session.facilities.filter((f) => f.origin === 'year0_canon').length;
    const m = getEcosystemMetrics(session);
    const aliveBosses = Object.values(session.bossDirector.placements).filter((b) => b.active).length;

    $('stat-era').textContent = String(session.eraIndex);
    $('stat-year').textContent = String(session.worldYear);
    $('stat-tick').textContent = String(session.microTick);
    $('stat-canon').textContent = `${canonCount}/48`;
    $('stat-crystals').textContent = `${m.alphaCells}/${m.betaCells}`;
    $('stat-bio').textContent = `${(m.bioRatio * 100).toFixed(1)}%`;
    $('stat-caravan').textContent = `${canSpawnCaravan(session) ? '开启' : '停摆'} (${m.caravanCount}在途)`;
    $('pill-caravan').className = `pill ${canSpawnCaravan(session) ? 'ok' : 'warn'}`;
    $('stat-bosses').textContent = String(aliveBosses);
}

/* ==================== TAB 2: CONTINUOUS MARCH ==================== */
function initMarchEngine(preset) {
    currentMarchPreset = preset;
    const ignis = session.bossDirector.placements.boss_ignis?.coord || { gx: 17, gy: 30 };
    let routeCoords = [
        { gx: 9, gy: 30 },
        ignis,
        { gx: session.spawnCoord.gx, gy: session.spawnCoord.gy },
    ];
    if (preset === 'clamp') {
        routeCoords = [{ gx: 9, gy: 30 }, { gx: 10, gy: 30 }, { gx: 11, gy: 30 }];
    } else if (preset === 'flank') {
        routeCoords = [{ gx: 14, gy: 30 }, { gx: 15, gy: 30 }];
    }

    marchEngine = new ContinuousMarchEngine({
        session,
        routeCoords,
        seed: `march-${preset}-${session.eraIndex}`,
    });

    if (preset === 'clamp') {
        marchEngine.enemies = [
            { id: 'clamp_guard', templateId: 'outer_mill_golem', row: 7, col: 2, hp: 35, enemyElement: 'beta_inert' },
        ];
        pushLog(marchLogs, 'march-log', '已装载【贴脸防线安全锁】演示：row=7 有敌怪时，卷轴推进将被安全锁强制置 0。');
    } else if (preset === 'flank') {
        for (let r = 0; r < 9; r++) {
            marchEngine.gridTiles[r][0] = 'ruin_wall';
            marchEngine.gridTiles[r][1] = 'open_ground';
        }
        marchEngine.scheduleFlankTelegraphs(2);
        pushLog(marchLogs, 'march-log', '已装载【堵墙侧翼 3 步挤出】演示：col=0 全被堵死并已预约 2 个侧翼，点步进可观察左翼内切 col=1。');
    } else {
        marchEngine.enemies = [
            { id: 'm1', templateId: 'outer_slag_crawler', row: 2, col: 2, hp: 30, enemyElement: 'pyro' },
            { id: 'm2', templateId: 'outer_vane_sentry', row: 2, col: 4, hp: 30, enemyElement: 'cryo' },
        ];
        marchEngine.groundDrops = [{ id: 'd1', row: 6, col: 1, type: 'betaRaw', amount: 3 }];
        pushLog(marchLogs, 'march-log', '已装载【外围 → Boss(ignis) → 城镇】路线（1 格 = 18 行，清屏需 3–4 回跨 1 格）。');
    }
    renderMarchView();
}

function renderMarchView(lastStep = null) {
    const gridEl = $('march-grid');
    const telMap = new Set(marchEngine.pendingFlankTelegraphs.map((t) => `${t.row},${t.col}`));
    let html = '';

    for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 6; c++) {
            const tile = marchEngine.gridTiles[r][c];
            const enemiesHere = marchEngine.enemies.filter((e) => e.hp > 0 && Math.floor(e.row) === r && Math.floor(e.col) === c);
            const dropsHere = marchEngine.groundDrops.filter((d) => Math.floor(d.row) === r && Math.floor(d.col) === c);
            const isDef = r === 8;
            const isTel = telMap.has(`${r},${c}`);

            html += `<div class="march-cell tile-${tile} ${isDef ? 'defense-row' : ''} ${isTel ? 'flank-telegraph' : ''}" data-r="${r}" data-c="${c}">`;
            html += `<div class="coord-tag">(${r},${c}) ${tile.slice(0, 6)}${isTel ? ' ⚠侧翼预告' : ''}</div>`;
            for (const e of enemiesHere) {
                const cls = e.isBoss ? 'boss' : e.staggered ? 'staggered' : '';
                html += `<div class="enemy-badge ${cls}">${e.isBoss ? '👑 ' : ''}${e.templateId.slice(0, 12)} HP:${e.hp}</div>`;
            }
            for (const d of dropsHere) {
                html += `<div class="drop-badge">◆ ${d.type}+${d.amount}</div>`;
            }
            html += `</div>`;
        }
    }
    gridEl.innerHTML = html;

    const townBox = $('town-overlay');
    if (marchEngine.mode === 'settlement_town') {
        townBox.classList.add('active');
        $('town-name').textContent = marchEngine.activeSettlement?.name || '余烬边镇';
    } else {
        townBox.classList.remove('active');
    }

    const tele = [
        ['引擎模式', marchEngine.mode],
        ['单格进度 (1km=18行)', `${marchEngine.pendingCellRows} / ${ROWS_PER_WORLD_CELL} 行`],
        ['累计推进总行', `${marchEngine.totalRowsAdvanced} 行`],
        ['上步 raw→final', lastStep ? `${lastStep.rawAdvanceRows} → ${lastStep.finalRows} 行` : '—'],
        ['硬刹车原因', lastStep ? lastStep.brakeReason : 'none'],
        ['先手整备动量', `+${marchEngine.momentumPrepBonus}`],
        ['已吸纳掉落物', String(marchEngine.collectedDrops.length)],
        ['同步微时间片', String(session.microTick)],
    ];
    $('march-telemetry').innerHTML = tele
        .map(([k, v]) => `<div class="kv-item"><div class="k">${k}</div><div class="v">${v}</div></div>`)
        .join('');

    const adapterEl = $('combat-adapter-view');
    if (adapterEl) {
        const curCoord = marchEngine.forwardSliceBuffer?.[0]?.worldCoord || session.playerCoord || session.spawnCoord;
        const enter = buildEnterCellContract(session, curCoord.gx, curCoord.gy);
        const payload = projectMarchBoardToCombatPayload(marchEngine, enter);
        const terrainTxt = payload.terrainEntities.length > 0
            ? payload.terrainEntities.map((t) => `${t.name}@(${t.row},${t.col})`).join(' · ')
            : '无障碍实体';
        const adapterItems = [
            ['CRYSTAL_TERRAIN_DB 投影', `${payload.terrainEntities.length}/4 个 (${terrainTxt})`],
            ['ring_beta 零枪械锁', payload.spawnQueue.zeroFirearmsEnforced ? '已锁定 (zeroFirearms)' : `常规 (${enter.ringId || 'ring_outer'})`],
            ['战场环境共振', `${payload.environmentModifiers.temperature.toFixed(1)}℃ · 雷暴=${payload.environmentModifiers.hasThunderstorm} · 孢雾=${payload.environmentModifiers.sporeMist.toFixed(2)}`],
            ['待写回跨格数', `${payload.combatTelemetry.cellAdvanceCount} 格 · 敌=${payload.spawnQueue.liveEnemies.length}`],
        ];
        adapterEl.innerHTML = adapterItems
            .map(([k, v]) => `<div class="kv-item"><div class="k">${k}</div><div class="v">${v}</div></div>`)
            .join('');
    }
}

/* ==================== TAB 3: 0-1 BFS & ELEMENT SANDBOX ==================== */
function initSandboxGrid() {
    const rng = createSeededRandom('sandbox-bfs');
    bfsChunk = Array.from({ length: 8 }, () =>
        Array.from({ length: 6 }, () => (rng() < 0.55 ? 'ruin_wall' : 'open_ground'))
    );
    bfsChunk[2][1] = 'npc_camp_shelter';
    bfsChunk[2][2] = 'npc_camp_shelter';
    bfsChunk[3][1] = 'npc_camp_shelter';
    bfsChunk[3][2] = 'npc_camp_shelter';
    bfsBeforeSnapshot = null;
    renderSandboxGrid();
    renderElementMatrix();
}

function renderSandboxGrid() {
    const el = $('bfs-grid');
    let html = '';
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 6; c++) {
            const tile = bfsChunk[r][c];
            const newlyCarved =
                bfsBeforeSnapshot &&
                !isPassable(bfsBeforeSnapshot[r][c]) &&
                isPassable(tile);
            html += `<div class="bfs-cell tile-${tile} ${newlyCarved ? 'carved-highlight' : ''}" data-br="${r}" data-bc="${c}">
                <span style="opacity:0.6">(${r},${c})</span>
                <b>${tile === 'npc_camp_shelter' ? '⛺营地' : tile}</b>
            </div>`;
        }
    }
    el.innerHTML = html;

    const check = verifyChunkTopology(bfsChunk, bfsPrevRow7);
    const badges = [
        [`行最小可通列 >= 2 (当前=${check.minPassablePerRow})`, check.minPassablePerRow >= 2],
        ['row=0 与上块衔接', check.entryConnected],
        ['全起点 4-邻接直达 >= 2 出口', check.allStartsReachTwoExits],
        ['总体拓扑无死锁', check.ok],
    ];
    $('bfs-badges').innerHTML = badges
        .map(([label, ok]) => `<span class="badge ${ok ? 'pass' : 'fail'}">${ok ? '✓' : '✗'} ${label}</span>`)
        .join('');
}

function renderElementMatrix() {
    const table = $('elem-matrix');
    let html = '<tr><th>敌\\弹</th>' + PROJECTILE_CHANNELS.map((c) => `<th>${c}</th>`).join('') + '</tr>';
    for (const elem of ENEMY_ELEMENTS) {
        html += `<tr><th>${elem}</th>`;
        for (const ch of PROJECTILE_CHANNELS) {
            const m = computeElementDamageMultiplier(elem, ch);
            const cls = m > 1 ? 'mult-weak' : m <= 0.65 ? 'mult-resist' : m < 1 ? 'mult-mid' : 'mult-base';
            html += `<td class="${cls}">${m.toFixed(2)}x</td>`;
        }
        html += '</tr>';
    }
    table.innerHTML = html;
}

function renderAuditAndChronicle() {
    const report = runSimulationLogicAudit(session);
    const verdictEl = $('audit-verdict');
    if (verdictEl) {
        verdictEl.textContent = `${report.verdict} ${report.passedCount}/${report.totalCount} (Era ${report.eraIndex})`;
        verdictEl.className = `badge ${report.verdict === 'PASS' ? 'pass' : report.verdict === 'WARN' ? 'warn' : 'fail'}`;
    }

    const checksEl = $('audit-checks-list');
    if (checksEl) {
        checksEl.innerHTML = report.checks
            .map((chk) => {
                const cls = chk.status === 'PASS' ? 'pass' : chk.status === 'WARN' ? 'warn' : 'fail';
                return `<div class="audit-row">
                    <div>
                        <b>${chk.label}</b>
                        <div class="detail">${chk.id} · ${chk.detail}</div>
                    </div>
                    <span class="badge ${cls}">${chk.status}</span>
                </div>`;
            })
            .join('');
    }

    const digest = buildEraStoryDigest(session);
    const storyEl = $('story-digest-view');
    if (storyEl) {
        storyEl.innerHTML = digest.eras.length === 0
            ? '<div style="color:var(--muted)">初始第 1 世尚无跨世事件；推进微时间片或点击「演进 3 世并生成百年编年史」可观察完整因果叙事。</div>'
            : digest.eras
                  .map((era) => `<div class="story-era-block">
                      <h4>${era.headline}</h4>
                      ${era.paragraphs
                          .map((p) => `<div class="story-line"><span class="trace-tag">${p.traceTag}</span>${p.story}</div>`)
                          .join('')}
                  </div>`)
                  .join('');
    }

    const knEl = $('knowledge-legend-view');
    if (knEl) {
        const domainShort = {
            alpha_hazard_lore: 'Alpha避险',
            beta_refining_craft: 'Beta工艺',
            golem_shielding_lore: '魔石屏蔽',
            climate_pass_lore: '山口认知',
            crown_era_relic_lore: '遗迹考证',
        };
        const stHtml = (session.settlements || [])
            .filter((s) => s.isActive)
            .map((s) => {
                const pills = Object.entries(s.knowledge || {})
                    .map(([k, r]) => {
                        const prov = r.proverb ? `「${r.proverb}」` : '';
                        return `<span class="badge cog-${r.state}" style="margin-right:4px;margin-bottom:3px">${domainShort[k] || k}: ${r.score}(${r.state})${prov}</span>`;
                    })
                    .join('');
                return `<div class="event-card">
                    <div class="event-card-head">
                        <b>${s.name}</b>
                        <span style="color:var(--muted);font-size:11px">${s.tier} · 音叉敌意=${s.hostilityToTuningKey ?? 0}</span>
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:2px">${pills}</div>
                </div>`;
            })
            .join('');
        const teamsList = (session.excavationTeams || [])
            .map((t) => `<li>${t.sponsorSettlementId} → (${t.targetCoord.gx},${t.targetCoord.gy}) 进度 ${(t.excavationProgress * 100).toFixed(0)}%</li>`)
            .join('');
        const legList = (session.legends || [])
            .map((l) => `<li><b>${l.type}</b> <span class="badge ${l.causalValence === 'benevolent_aid' ? 'pass' : l.causalValence === 'hostile_breach' ? 'fail' : 'warn'}">${l.causalValence || 'neutral'}</span> [${l.state}] · 扭曲神话=${Boolean(l.distortedToMyth)}</li>`)
            .join('');
        const excavHtml = `<div style="margin-top:6px;font-size:12px;color:var(--muted)">在途挖掘队: ${(session.excavationTeams || []).length} 支 · 传奇记录: ${(session.legends || []).length} 则 · 魔石人屏蔽解锁=${Boolean(session.unlockedBetaGolemSummon)}</div>`
            + (teamsList ? `<ul style="margin:4px 0 4px 16px;font-size:12px">${teamsList}</ul>` : '')
            + (legList ? `<ul style="margin:4px 0 0 16px;font-size:12px">${legList}</ul>` : '');
        knEl.innerHTML = stHtml + excavHtml;
    }

    const eventsEl = $('causal-events-list');
    if (eventsEl) {
        const events = [...(session.causalLedger?.events || [])].reverse().slice(0, 60);
        eventsEl.innerHTML = events.length === 0
            ? '<div style="color:var(--muted)">尚无结构化因果事件记录。</div>'
            : events
                  .map((e) => {
                      const locBtn = e.coord
                          ? `<button class="btn" data-locate="${e.coord.gx},${e.coord.gy}">📍 (${e.coord.gx},${e.coord.gy})</button>`
                          : '';
                      const parentTxt = e.causedBy?.length ? `← ${e.causedBy.join(', ')}` : '源起事件';
                      return `<div class="event-card">
                          <div class="event-card-head">
                              <span><span class="trace-tag">${e.eventId}</span><b>${e.title}</b></span>
                              <span>${locBtn}</span>
                          </div>
                          <div style="color:var(--muted);font-size:11px">Era ${e.eraIndex} · 纪年 ${e.worldYear} · ${parentTxt} · 主因=${e.dominantCause || '—'}</div>
                          <div style="margin-top:4px">${e.story}</div>
                          <pre class="evidence-pre">${JSON.stringify(e.evidence)}</pre>
                      </div>`;
                  })
                  .join('');
    }
}

function renderAll() {
    renderTopStats();
    renderWorldCanvas();
    renderWorldInspector();
    renderAuditAndChronicle();
}

/* ==================== EVENT BINDINGS ==================== */
document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`panel-${btn.dataset.tab}`).classList.add('active');
    });
});

document.querySelectorAll('[data-basemap]').forEach((btn) => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('[data-basemap]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        basemapMode = btn.dataset.basemap;
        renderWorldCanvas();
    });
});

['ov-climate', 'ov-migration', 'ov-facilities', 'ov-bosses', 'ov-settlements', 'ov-archaeology', 'ov-noise'].forEach((id) => {
    $(id)?.addEventListener('change', renderWorldCanvas);
});

$('world-canvas').addEventListener('click', (ev) => {
    const rect = ev.target.getBoundingClientRect();
    const gx = Math.max(0, Math.min(WORLD_SIZE - 1, Math.floor(((ev.clientX - rect.left) / rect.width) * WORLD_SIZE)));
    const gy = Math.max(0, Math.min(WORLD_SIZE - 1, Math.floor(((ev.clientY - rect.top) / rect.height) * WORLD_SIZE)));
    selectedCoord = { gx, gy };
    renderWorldCanvas();
    renderWorldInspector();
});

$('btn-rebuild').addEventListener('click', () => initSession($('seed-input').value.trim()));

const doStepTick = (n) => {
    stepWorldMicroTick(session, n);
    const m = getEcosystemMetrics(session);
    pushLog(
        worldLogs,
        'world-log',
        `推进 +${n} 微时间片 -> tick=${session.microTick} | A=${m.alphaCells} B=${m.betaCells} Bio=${(m.bioRatio * 100).toFixed(1)}% 商队=${m.caravanCount}`
    );
    renderAll();
};

$('btn-global-tick').addEventListener('click', () => doStepTick(1));
$('btn-step-5').addEventListener('click', () => doStepTick(5));
$('btn-step-25').addEventListener('click', () => doStepTick(25));

$('btn-auto-sim').addEventListener('click', () => {
    if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
        $('btn-auto-sim').textContent = '▶ 自动演化';
    } else {
        autoTimer = setInterval(() => {
            stepWorldMicroTick(session, 1);
            renderAll();
        }, 280);
        $('btn-auto-sim').textContent = '⏸ 暂停演化';
    }
});

const doCrossEra = () => {
    const evo = handlePlayerDeathAndReincarnate(session);
    const m = getEcosystemMetrics(session);
    const tec = evo.tectonicSummary;
    const era = evo.eraSummary;
    const tecTxt = tec ? ` | 6板块抬升 ${tec.upliftedCells} · 裂谷 ${tec.riftedCells}` : '';
    const msTxt = era ? ` · 耗时 ${era.solveDurationMs}ms` : '';
    pushLog(
        worldLogs,
        'world-log',
        `☠ 死亡跨世 +${evo.yearsDelta} 年 -> Era ${evo.eraIndex} | 出生点 (${evo.spawnCoord.gx},${evo.spawnCoord.gy}) | Alpha=${m.alphaCells} 聚落=${m.activeSettlementCount} ΔT=${m.tempSpan}℃${tecTxt}${msTxt}`
    );
    if (era?.chronicle?.length) {
        for (const line of era.chronicle.slice(0, 4)) {
            pushLog(worldLogs, 'world-log', `📜 百年纪事: ${line}`);
        }
    }
    renderAll();
};
$('btn-global-era').addEventListener('click', doCrossEra);
$('btn-world-era').addEventListener('click', doCrossEra);

$('btn-move-player').addEventListener('click', () => {
    session.playerCoord = { ...selectedCoord };
    markVisited(session, selectedCoord);
    pushLog(worldLogs, 'world-log', `🚶 玩家移动至 (${selectedCoord.gx},${selectedCoord.gy})，同步点亮迷雾`);
    renderAll();
});

$('btn-open-breach').addEventListener('click', () => {
    const res = openAlphaBreach(session, selectedCoord);
    pushLog(
        worldLogs,
        'world-log',
        res.ok
            ? `⛏ 已在 (${selectedCoord.gx},${selectedCoord.gy}) 物理破壁开洞（激活 Alpha 溢流源，推进演化可观察自然后果）`
            : `破壁失败：${res.reason}`
    );
    renderAll();
});

$('btn-seal-breach').addEventListener('click', () => {
    sealAlphaBreach(session, selectedCoord);
    pushLog(worldLogs, 'world-log', `🧱 已用惰性 Beta 回填 (${selectedCoord.gx},${selectedCoord.gy}) 封洞`);
    renderAll();
});

$('btn-scan-key').addEventListener('click', () => {
    const res = triggerActiveTuningKeyScan(session, selectedCoord, 3);
    pushLog(worldLogs, 'world-log', `🔔 在 (${selectedCoord.gx},${selectedCoord.gy}) 主动扫描 R=${res.scannedRadius}，写入 ${res.noiseCells} 格持续 4 微时间片声子噪声`);
    renderAll();
});

$('btn-upgrade-pin').addEventListener('click', () => {
    const pinUid = session.runEquippedFacilities.fac_pinboard;
    const res = upgradeFacility(session, pinUid, 2);
    pushLog(worldLogs, 'world-log', `🔧 升级 ${pinUid} -> status=${res.status}, tier=${res.activeTier}（跨世后永不覆写）`);
    renderAll();
});

$('btn-unlock-frac').addEventListener('click', () => {
    const unlocked = session.metaUnlockedBlueprints.has('fac_fractionator');
    const res = buildOrAssembleFacility(session, 'fac_fractionator', {
        byEliteKill: !unlocked,
        hasMaterials: unlocked,
    });
    pushLog(
        worldLogs,
        'world-log',
        unlocked
            ? `⚗ 二次解锁直建分馏仪 (${res.uid}, origin=${res.facility?.origin})，48 原厂定额不变！`
            : `⚗ 首世击杀解锁并组装分馏仪 (${res.uid})，跨世后可免卡点直建`
    );
    renderAll();
});

// TAB 2 EVENTS
$('btn-march-preset-boss').addEventListener('click', () => initMarchEngine('boss'));
$('btn-march-preset-clamp').addEventListener('click', () => initMarchEngine('clamp'));
$('btn-march-preset-flank').addEventListener('click', () => initMarchEngine('flank'));
$('btn-march-reset').addEventListener('click', () => initMarchEngine(currentMarchPreset));

$('march-grid').addEventListener('click', (ev) => {
    const cell = ev.target.closest('.march-cell');
    if (!cell) return;
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    const target = marchEngine.enemies.find((e) => e.hp > 0 && Math.floor(e.row) === r && Math.floor(e.col) === c);
    if (target) {
        target.hp = 0;
        pushLog(marchLogs, 'march-log', `击杀 (${r},${c}) 的 ${target.templateId}`);
        renderMarchView();
    }
});

$('btn-march-step').addEventListener('click', () => {
    const step = marchEngine.executeTurnMarchStep({ overkillBonus: 0 });
    pushLog(marchLogs, 'march-log', `步进完成: raw=${step.rawAdvanceRows} -> final=${step.finalRows} 行, 单格=${marchEngine.pendingCellRows}/18, microTick=${session.microTick}`);
    renderMarchView(step);
    renderAll();
});

$('btn-march-clear-surge').addEventListener('click', () => {
    for (const e of marchEngine.enemies) e.hp = 0;
    const step = marchEngine.executeTurnMarchStep({ overkillBonus: 2.5 });
    pushLog(marchLogs, 'march-log', `⚡ 清屏赶路: raw=${step.rawAdvanceRows} -> final=${step.finalRows} 行, 单格=${marchEngine.pendingCellRows}/18, brake=${step.brakeReason}`);
    renderMarchView(step);
    renderAll();
});

$('btn-march-flank').addEventListener('click', () => {
    const tels = marchEngine.scheduleFlankTelegraphs(2);
    pushLog(marchLogs, 'march-log', `⚠ 预约侧翼 ×${tels.length}: ${tels.map((t) => `(${t.row},${t.col})`).join(' & ')}`);
    renderMarchView();
});

$('btn-leave-town').addEventListener('click', () => {
    marchEngine.mode = 'march_combat';
    pushLog(marchLogs, 'march-log', '离开城镇，恢复连续行军。');
    renderMarchView();
});

// TAB 3 EVENTS
document.querySelectorAll('[data-brush]').forEach((btn) => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('[data-brush]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentBrush = btn.dataset.brush;
    });
});

$('bfs-grid').addEventListener('click', (ev) => {
    const cell = ev.target.closest('.bfs-cell');
    if (!cell) return;
    const r = Number(cell.dataset.br);
    const c = Number(cell.dataset.bc);
    bfsBeforeSnapshot = null;
    if (currentBrush === 'shelter_2x2') {
        const sr = Math.min(6, r);
        const sc = Math.min(4, c);
        bfsChunk[sr][sc] = 'npc_camp_shelter';
        bfsChunk[sr][sc + 1] = 'npc_camp_shelter';
        bfsChunk[sr + 1][sc] = 'npc_camp_shelter';
        bfsChunk[sr + 1][sc + 1] = 'npc_camp_shelter';
    } else {
        bfsChunk[r][c] = currentBrush;
    }
    renderSandboxGrid();
});

$('btn-bfs-random').addEventListener('click', () => {
    const rng = createSeededRandom(String(Date.now()));
    const blockers = ['ruin_wall', 'crystal_vein', 'destructible_pillar'];
    bfsChunk = Array.from({ length: 8 }, () =>
        Array.from({ length: 6 }, () => (rng() < 0.72 ? blockers[Math.floor(rng() * blockers.length)] : 'open_ground'))
    );
    const sr = 1 + Math.floor(rng() * 6);
    const sc = Math.floor(rng() * 5);
    for (let dr = 0; dr < 2; dr++) {
        for (let dc = 0; dc < 2; dc++) {
            bfsChunk[sr + dr][sc + dc] = 'npc_camp_shelter';
        }
    }
    bfsBeforeSnapshot = null;
    renderSandboxGrid();
});

$('btn-bfs-wall').addEventListener('click', () => {
    bfsChunk = Array.from({ length: 8 }, () => Array(6).fill('ruin_wall'));
    bfsChunk[0][0] = 'open_ground';
    bfsChunk[0][1] = 'open_ground';
    bfsChunk[2][1] = 'npc_camp_shelter';
    bfsChunk[2][2] = 'npc_camp_shelter';
    bfsChunk[3][1] = 'npc_camp_shelter';
    bfsChunk[3][2] = 'npc_camp_shelter';
    bfsBeforeSnapshot = null;
    renderSandboxGrid();
});

$('btn-bfs-solve').addEventListener('click', () => {
    bfsBeforeSnapshot = bfsChunk.map((r) => [...r]);
    enforceDeadlockFreeTopology(bfsChunk, bfsPrevRow7, [{ row: 2, side: 'left' }], createSeededRandom('bfs-solve'));
    renderSandboxGrid();
});

$('btn-bfs-stress').addEventListener('click', () => {
    const rng = createSeededRandom('web-stress-500');
    const blockers = ['ruin_wall', 'destructible_pillar', 'crystal_vein'];
    let failures = 0;
    let campOverwrites = 0;
    for (let i = 0; i < 500; i++) {
        const chunk = Array.from({ length: 8 }, () =>
            Array.from({ length: 6 }, () => (rng() < 0.74 ? blockers[Math.floor(rng() * blockers.length)] : 'open_ground'))
        );
        const sr = 1 + Math.floor(rng() * 6);
        const sc = Math.floor(rng() * 5);
        for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 2; dc++) chunk[sr + dr][sc + dc] = 'npc_camp_shelter';
        }
        const g1 = Math.floor(rng() * 6);
        const g2 = (g1 + 1) % 6;
        const p7 = Array.from({ length: 6 }, (_, idx) => idx === g1 || idx === g2 || rng() > 0.5);
        enforceDeadlockFreeTopology(chunk, p7, [{ row: 2, side: 'left' }], rng);
        for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 2; dc++) {
                if (chunk[sr + dr][sc + dc] !== 'npc_camp_shelter') campOverwrites++;
            }
        }
        if (!verifyChunkTopology(chunk, p7).ok) failures++;
    }
    $('bfs-stress-msg').textContent = `500 次含 2×2 营地压测完成：失败 ${failures}/500，营地覆写 ${campOverwrites}/500（绿色高亮为新开凿通道）。`;
});

$('btn-sb-eval').addEventListener('click', () => {
    const enemyElem = $('sb-enemy-elem').value;
    const attachedRaw = $('sb-attached').value;
    const channel = $('sb-channel').value;
    const mult = computeElementDamageMultiplier(enemyElem, channel);

    const enemyState = {
        id: 'sb_target',
        templateId: 'beta_city_rough_golem',
        row: 3,
        col: 2,
        hp: 100,
        enemyElement: enemyElem,
        elementTags: attachedRaw === 'none' ? [] : attachedRaw.split('+'),
        isEliteOrBoss: false,
    };
    const neighbor = { id: 'sb_neighbor', row: 3, col: 3, hp: 80, enemyElement: 'alpha_resonant' };

    const react = resolveElementalReactions(enemyState, channel, {
        tileType: $('sb-env-water').checked ? 'water_channel' : 'open_ground',
        climate: { hasThunderstorm: $('sb-env-storm').checked, temperature: 22 },
        crystal: { sporeMist: $('sb-env-spore').checked ? 0.7 : 0.1 },
    });
    const stagger = applyStaggerHalt(enemyState);
    const wind = channel === 'wind' ? resolveWindCycloneSplash(enemyState, 30, [enemyState, neighbor]) : null;
    const hijack = evaluateBetaGolemHijack(
        enemyState,
        $('sb-env-alpha-partner').checked ? [enemyState, neighbor] : [enemyState],
        { alphaDensity: 0.2 }
    );

    $('sb-result').innerHTML = [
        `<div class="log-line"><b>伤害倍率</b>: ${enemyElem} × ${channel} = <b>${mult.toFixed(2)}x</b>（软地板 >= 0.65x）</div>`,
        `<div class="log-line"><b>元素反应 & 共振</b>: [${react.reactions.join(', ') || '无'}] | 额外倍率 +${react.bonusDamageRatio} | 破盾=${react.stripShield} | 清孢雾=${react.clearSporeMistTurns}回合 | 电弧+${react.extraChainHops}</div>`,
        `<div class="log-line"><b>零位移硬直</b>: mode=${stagger.mode}, 惯性稳态免疫=${enemyState.staggerImmunityTurns}回合, 坐标=(${enemyState.row},${enemyState.col}) 未改变</div>`,
        wind ? `<div class="log-line"><b>wind 声子气旋</b>: 30% 溅射=${wind.splashDamage} 伤，命中 ${wind.affectedIds.join(',')}（0 位移）</div>` : '',
        `<div class="log-line"><b>城邦魔石人串频劫持</b>: ${hijack.hijacked ? '🚨 已触发串频劫持狂暴（无差别锤击最近单位）' : '未触发（无强 Alpha 干扰）'}</div>`,
    ].join('');
});

initSession('echo-demo-2026');

$('btn-run-audit')?.addEventListener('click', () => {
    renderAuditAndChronicle();
});

$('btn-audit-3eras')?.addEventListener('click', () => {
    for (let i = 0; i < 3; i++) {
        doCrossEra();
    }
    renderAuditAndChronicle();
});

$('causal-events-list')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-locate]');
    if (!btn) return;
    const [gx, gy] = btn.dataset.locate.split(',').map(Number);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;
    selectedCoord = { gx, gy };
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.querySelector('.tab-btn[data-tab="world"]')?.classList.add('active');
    $('panel-world')?.classList.add('active');
    renderAll();
});


// Phase 4 适配器交互绑定（真实存档/考证/战斗桥接）
$('btn-save-slot')?.addEventListener('click', () => {
    const res = saveCampaignToStorage(session, window.localStorage);
    pushLog(
        worldLogs,
        'world-log',
        res.ok
            ? `💾 已无损存档至 localStorage (${(res.bytes / 1024).toFixed(1)} KB, Era ${res.eraIndex}, 纪年 ${res.worldYear}, tick=${res.microTick})`
            : `存档失败: ${res.error}`
    );
});

$('btn-load-slot')?.addEventListener('click', () => {
    const res = loadCampaignFromStorage(window.localStorage);
    if (!res.ok || !res.session) {
        pushLog(worldLogs, 'world-log', `📂 读档失败: ${res.error || 'empty'}`);
        return;
    }
    session = res.session;
    selectedCoord = { ...session.playerCoord };
    initMarchEngine(currentMarchPreset);
    renderAll();
    pushLog(
        worldLogs,
        'world-log',
        `📂 已从 localStorage 无损恢复 (${(res.bytes / 1024).toFixed(1)} KB -> Era ${session.eraIndex}, 纪年 ${session.worldYear}, tick=${session.microTick})`
    );
});

$('btn-town-inquire')?.addEventListener('click', (ev) => {
    const stId = ev.currentTarget.dataset.settlementId;
    if (!stId) return;
    const res = executeTownAction(session, stId, 'inquire_ruin');
    pushLog(
        worldLogs,
        'world-log',
        res.ok
            ? `📜 向 ${stId} 遗文院考证成功：${res.facilityUid || '遗迹'} (${res.targetCoord.gx},${res.targetCoord.gy}) 已揭名 identified`
            : `📜 考证未果: ${res.reason}`
    );
    renderAll();
});

$('btn-adapter-hit-check')?.addEventListener('click', () => {
    const curCoord = marchEngine.forwardSliceBuffer?.[0]?.worldCoord || session.playerCoord || session.spawnCoord;
    const enter = buildEnterCellContract(session, curCoord.gx, curCoord.gy);
    const target = marchEngine.enemies.find((e) => e.hp > 0) || {
        id: 'probe_target',
        templateId: 'outer_slag_crawler',
        enemyElement: 'pyro',
        row: 3,
        col: 2,
        hp: 30,
        elementTags: ['venom'],
    };
    const hit = evaluateCombatHitWithWorldMechanics({
        enemy: target,
        projectileChannel: 'cryo',
        baseDamage: 12,
        envContext: {
            tileType: marchEngine.gridTiles[Math.floor(target.row)]?.[Math.floor(target.col)] || 'open_ground',
            climate: enter.climateSnapshot,
            crystal: enter.crystalSnapshot,
        },
        boardTiles: marchEngine.gridTiles,
        allEnemies: marchEngine.enemies,
    });
    pushLog(
        marchLogs,
        'march-log',
        `⚡ 战斗桥接结算 (${target.templateId} · ${target.enemyElement}×cryo): 伤害=${hit.finalDamage} (${hit.elementMultiplier}x), 反应=[${hit.reactions.join(',') || '无'}], 硬直=${hit.staggerResult.mode}`
    );
    renderMarchView();
});

$('btn-adapter-commit-exit')?.addEventListener('click', () => {
    const res = commitCombatRunToSession(session, marchEngine, {
        rowsAdvanced: Math.max(18, marchEngine.totalRowsAdvanced),
    });
    pushLog(
        marchLogs,
        'march-log',
        `🏁 已写回 ExitCellContract 至大地图：推进 ${res.ticksAdvanced} 微时间片 -> microTick=${res.microTick}, 玩家=(${res.playerCoord.gx},${res.playerCoord.gy})`
    );
    renderMarchView();
    renderAll();
});
