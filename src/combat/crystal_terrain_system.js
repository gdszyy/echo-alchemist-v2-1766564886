/**
 * src/combat/crystal_terrain_system.js — [Ver 16.0] Alpha / Beta 晶石战场地形机关引擎
 *
 * 严格遵循 docs/design/campaign/02_100f_level_design_and_campaign.md §2：
 * - 复用 6 列战斗网格与 AABB / hexagon 碰撞几何
 * - 空间防死锁守恒：occupiedCells <= 4, minOpenColsPerRow >= 2, minRowsAboveDefeatLine >= 2
 * - Beta 永不复活为 Alpha（allowBetaResurrection === false）
 * - 三档性能预算兼容：perfQualityLevel === 'low' 时 0 shadowBlur、0 额外粒子
 */

import { CONFIG } from '../config.js';
import { audio } from '../audio.js';
import {
    CRYSTAL_TERRAIN_CONSTRAINTS,
    CRYSTAL_TERRAIN_DB,
} from '../campaign/crystal_terrain_config.js';

let _nextTerrainId = 1;

export function getTerrainGridMetrics(game) {
    const bounds = typeof game?.sys_getCombatBounds === 'function'
        ? game.sys_getCombatBounds()
        : {
            left: Number.isFinite(game?.combatGridLeftX) ? game.combatGridLeftX : 0,
            right: Number.isFinite(game?.combatGridRightX) ? game.combatGridRightX : (game?.width || 360),
        };
    const cols = Math.max(1, Math.floor(Number(CONFIG?.gameplay?.enemyCols) || 6));
    const gridW = Math.max(1, (bounds.right - bounds.left) || game?.width || 360);
    const cellW = Number(game?.enemyWidth) > 0 ? game.enemyWidth : (gridW / cols);
    const cellH = Number(game?.enemyHeight) > 0 ? game.enemyHeight : cellW;
    const topY = Number.isFinite(game?.combatGridTopY) ? game.combatGridTopY : (cellH * 1.5);
    const defeatLineY = Number.isFinite(game?.defeatLineY) ? game.defeatLineY : (Number(game?.height) > 0 ? game.height * 0.72 : 480);
    const defeatRow = Math.max(4, Math.floor((defeatLineY - topY) / cellH));
    return { left: bounds.left, right: bounds.left + cols * cellW, cols, cellW, cellH, topY, defeatLineY, defeatRow };
}

function _computeTerrainBounds(metrics, col, row, colsSpan = 1, rowsSpan = 1) {
    const x = metrics.left + col * metrics.cellW;
    const cy = metrics.topY + row * metrics.cellH;
    const width = colsSpan * metrics.cellW;
    const height = rowsSpan * metrics.cellH;
    const y = cy - height * 0.5;
    return {
        x,
        y,
        width,
        height,
        cx: x + width * 0.5,
        cy,
    };
}

export function createTerrainEntity(typeId, col, row, opts = {}) {
    const cfg = CRYSTAL_TERRAIN_DB[typeId];
    if (!cfg) return null;
    const metrics = opts.metrics || getTerrainGridMetrics(opts.game);
    const colsSpan = Math.max(1, Math.floor(Number(opts.colsSpan || cfg.footprint?.cols || 1)));
    const rowsSpan = Math.max(1, Math.floor(Number(opts.rowsSpan || cfg.footprint?.rows || 1)));
    const baseHp = Math.max(1, Number(opts.roundBaseHp) || 12);
    const box = _computeTerrainBounds(metrics, col, row, colsSpan, rowsSpan);

    let maxHp = 10;
    if (cfg.hpRatioOfRoundBase > 0) {
        maxHp = Math.max(cfg.minHp, Math.round(baseHp * cfg.hpRatioOfRoundBase));
    } else if (typeId === 'alpha_collector_conduit_net') {
        const role = opts.netRole === 'reservoir' ? 'reservoir' : 'collector';
        const ratio = role === 'reservoir' ? cfg.reservoirHpRatio : cfg.collectorHpRatio;
        maxHp = Math.max(10, Math.round(baseHp * (ratio || 1.2)));
    } else {
        maxHp = 999999;
    }

    const sealPool = cfg.authSealPool || ['pierce', 'pyro', 'cryo', 'lightning', 'venom', 'reaction'];
    const authSeal = opts.authSeal || sealPool[(col + row + (opts.round || 1)) % sealPool.length];
    const overloadThreshold = (opts.round >= 51 && opts.round <= 55 && cfg.stormOverloadThreshold)
        ? cfg.stormOverloadThreshold
        : (cfg.overloadThreshold || 6);

    return {
        uid: opts.uid || `ct_${_nextTerrainId++}`,
        typeId,
        name: cfg.name,
        crystalPhase: cfg.crystalPhase,
        alphaRole: cfg.alphaRole || null,
        collisionShape: cfg.collisionShape || 'aabb',
        col,
        row,
        colsSpan,
        rowsSpan,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        cx: box.cx,
        cy: box.cy,
        hp: maxHp,
        maxHp,
        active: true,
        hitFlashFrames: 0,
        destructible: Boolean(cfg.destructible),
        mineralized: false,
        turnHitCount: 0,
        overloadThreshold,
        aegisState: 'active',
        burnTicks: 0,
        poisonTicks: 0,
        frozenTurns: 0,
        netRole: opts.netRole || null,
        pairId: opts.pairId || null,
        chargeTurns: 0,
        severedTurnsLeft: 0,
        authSeal,
        decodeProgress: 0,
        decodeHitsRequired: cfg.decodeHitsRequired || 3,
        allyTurnsLeft: 0,
        isMemoryPillar: Boolean(opts.isMemoryPillar),
        hitByShotIds: new Set(),
    };
}

function _buildOccupiedMatrix(metrics, enemies = [], terrains = []) {
    const rowsCount = Math.max(8, metrics.defeatRow + 1);
    const grid = Array.from({ length: rowsCount }, () => Array(metrics.cols).fill(false));

    const markRect = (col, row, cs, rs) => {
        for (let r = row; r < row + rs; r++) {
            if (r < 0 || r >= rowsCount) continue;
            for (let c = col; c < col + cs; c++) {
                if (c < 0 || c >= metrics.cols) continue;
                grid[r][c] = true;
            }
        }
    };

    for (const e of enemies) {
        if (!e || !e.active) continue;
        const ec = Math.max(0, Math.min(metrics.cols - 1, Math.floor(((e.pos?.x ?? metrics.left) - metrics.left) / metrics.cellW)));
        const er = Math.max(0, Math.round(((e.pos?.y ?? metrics.topY) - metrics.topY) / metrics.cellH));
        const cs = Math.max(1, Math.floor(e.gridCols || 1));
        const rs = Math.max(1, Math.floor(e.gridRows || 1));
        markRect(ec, er, cs, rs);
    }

    for (const t of terrains) {
        if (!t || !t.active) continue;
        markRect(t.col, t.row, t.colsSpan || 1, t.rowsSpan || 1);
    }

    return grid;
}

function _canPlaceTerrain(grid, metrics, typeId, col, row, colsSpan, rowsSpan, existingTerrains, currentOccupiedCells, budgetCells) {
    if (currentOccupiedCells + colsSpan * rowsSpan > budgetCells) return false;
    if (currentOccupiedCells + colsSpan * rowsSpan > CRYSTAL_TERRAIN_CONSTRAINTS.maxTotalOccupiedCells) return false;
    if (col < 0 || col + colsSpan > metrics.cols) return false;
    const maxAllowedRow = Math.max(1, metrics.defeatRow - CRYSTAL_TERRAIN_CONSTRAINTS.minRowsAboveDefeatLine);
    if (row < 1 || row + rowsSpan > maxAllowedRow) return false;

    if (typeId === 'alpha_resonant_prism' && (col === 0 || col === metrics.cols - 1)) {
        return false;
    }

    for (let r = row; r < row + rowsSpan; r++) {
        if (r >= grid.length) return false;
        let rowOccupied = 0;
        for (let c = 0; c < metrics.cols; c++) {
            if (grid[r][c]) rowOccupied++;
        }
        if (metrics.cols - (rowOccupied + colsSpan) < CRYSTAL_TERRAIN_CONSTRAINTS.minOpenColsPerRow) {
            return false;
        }
        for (let c = col; c < col + colsSpan; c++) {
            if (grid[r][c]) return false;
        }
    }

    return true;
}

function _markGrid(grid, col, row, cs, rs) {
    for (let r = row; r < row + rs; r++) {
        if (r < 0 || r >= grid.length) continue;
        for (let c = col; c < col + cs; c++) {
            if (c >= 0 && c < grid[r].length) grid[r][c] = true;
        }
    }
}

function hasTerrainAccess(game, opts = {}) {
    const engine = game.campaignMarchEngine || game.marchEngine;
    if (opts.force || engine?.steps > 0 || engine?.totalRowsAdvanced > 0) return true;
    const node = opts.node || game.currentNode;
    if (opts.crystalNode || node?.type === 'crystal' || node?.type === 'crystal_vein') return true;
    const session = game.worldSession || engine?.session || game.campaignWorldSession;
    const start = session?.spawnCoord || engine?.startTile;
    const player = session?.playerCoord || engine?.playerTile;
    if (!start || !player) return false;
    const sx = start.gx ?? start.x, sy = start.gy ?? start.y;
    const px = player.gx ?? player.x, py = player.gy ?? player.y;
    return [sx, sy, px, py].every(Number.isFinite) && (sx !== px || sy !== py);
}

// 行军棋盘直接发布地形，不经过随机生成器。保留剧本机关和地图明确标出的矿脉。
export function alignCampaignTerrainForBattle(game) {
    if (!Array.isArray(game.crystalTerrains)) return;
    const metrics = getTerrainGridMetrics(game);
    const advanced = hasTerrainAccess(game);
    game.crystalTerrains = game.crystalTerrains.filter(t => {
        if (!t?.marchKey) return true;
        if (!advanced && !t.marchVein) return false;
        Object.assign(t, _computeTerrainBounds(metrics, t.col, t.row, t.colsSpan, t.rowsSpan));
        return true;
    });
}

export function spawnCampaignTerrainForRound(game, round, actConfig = null, opts = {}) {
    if (!game) return [];
    const mode = game.campaignMode || 'standard_20f';
    if (mode === 'standard_20f' && !opts.force) return [];

    const r = Math.max(1, Math.floor(Number(round) || 1));
    if (!hasTerrainAccess(game, opts) || (r < 4 && !opts.force)) {
        game.crystalTerrains = [];
        return [];
    }

    const metrics = opts.metrics || getTerrainGridMetrics(game);
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const roundBaseHp = Math.max(8, Number(opts.roundBaseHp) || 12);

    const actNum = actConfig?.act || Math.min(5, Math.floor((r - 1) / 20) + 1);
    const defaultBudgetByAct = actNum <= 2 ? 2 : (actNum <= 4 ? 3 : 4);
    const budgetCells = Math.min(
        CRYSTAL_TERRAIN_CONSTRAINTS.maxTotalOccupiedCells,
        Number(opts.budgetCells ?? actConfig?.terrainBudgetCells ?? defaultBudgetByAct) || 2
    );

    const pool = Array.isArray(opts.terrainPool) && opts.terrainPool.length > 0
        ? opts.terrainPool
        : (Array.isArray(actConfig?.terrainPool) && actConfig.terrainPool.length > 0
            ? actConfig.terrainPool
            : ['beta_vein_cluster']);

    const unlockedPool = pool.filter(id => {
        const cfg = CRYSTAL_TERRAIN_DB[id];
        return cfg && (opts.force || r >= cfg.unlockRound);
    });
    if (unlockedPool.length === 0) {
        game.crystalTerrains = [];
        return [];
    }

    const terrains = [];
    const grid = _buildOccupiedMatrix(metrics, game.enemies || [], []);
    let occupiedCells = 0;

    // Deterministic candidate pick with guaranteed fallback
    const desiredCount = opts.desiredCount || (actNum >= 4 && r >= 74 ? 2 : 1);
    for (let attempt = 0; attempt < desiredCount * 8 && terrains.length < desiredCount; attempt++) {
        const typeId = unlockedPool[(attempt + Math.floor(rng() * unlockedPool.length)) % unlockedPool.length];
        const cfg = CRYSTAL_TERRAIN_DB[typeId];
        if (!cfg) continue;

        if (typeId === 'alpha_collector_conduit_net') {
            if (occupiedCells + 2 > budgetCells) continue;
            const cRow = 1 + Math.floor(rng() * 2);
            const cCol = Math.floor(rng() * metrics.cols);
            const rRow = Math.min(metrics.defeatRow - 3, cRow + 2);
            const rCol = (cCol + 2 + Math.floor(rng() * 2)) % metrics.cols;
            if (
                _canPlaceTerrain(grid, metrics, typeId, cCol, cRow, 1, 1, terrains, occupiedCells, budgetCells)
                && _canPlaceTerrain(grid, metrics, typeId, rCol, rRow, 1, 1, terrains, occupiedCells + 1, budgetCells)
            ) {
                const pairId = `net_${r}_${_nextTerrainId}`;
                const collector = createTerrainEntity(typeId, cCol, cRow, { metrics, roundBaseHp, round: r, netRole: 'collector', pairId });
                const reservoir = createTerrainEntity(typeId, rCol, rRow, { metrics, roundBaseHp, round: r, netRole: 'reservoir', pairId });
                if (collector && reservoir) {
                    terrains.push(collector, reservoir);
                    _markGrid(grid, cCol, cRow, 1, 1);
                    _markGrid(grid, rCol, rRow, 1, 1);
                    occupiedCells += 2;
                }
            }
            continue;
        }

        const cs = cfg.footprint?.cols || 1;
        const rs = cfg.footprint?.rows || 1;
        const maxRow = Math.max(2, metrics.defeatRow - CRYSTAL_TERRAIN_CONSTRAINTS.minRowsAboveDefeatLine - rs);
        const row = 2 + Math.floor(rng() * Math.max(1, maxRow - 1));
        const minCol = typeId === 'alpha_resonant_prism' ? 1 : 0;
        const maxCol = typeId === 'alpha_resonant_prism' ? (metrics.cols - 2) : (metrics.cols - cs);
        const col = minCol + Math.floor(rng() * Math.max(1, maxCol - minCol + 1));

        if (_canPlaceTerrain(grid, metrics, typeId, col, row, cs, rs, terrains, occupiedCells, budgetCells)) {
            const entity = createTerrainEntity(typeId, col, row, { metrics, roundBaseHp, round: r });
            if (entity) {
                terrains.push(entity);
                _markGrid(grid, col, row, cs, rs);
                occupiedCells += cs * rs;
            }
        }
    }

    game.crystalTerrains = terrains;
    return terrains;
}

export function getTerrainGlobalEnemyDamageMult(game) {
    const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
    let lockedPylons = 0;
    for (const t of terrains) {
        if (!t || !t.active) continue;
        if (t.typeId === 'eternity_auth_pylon' && (t.allyTurnsLeft || 0) <= 0) {
            lockedPylons++;
        }
    }
    if (lockedPylons <= 0) return 1.0;
    const per = CRYSTAL_TERRAIN_DB.eternity_auth_pylon.enemyDamageReductionPerPylon || 0.12;
    const cap = CRYSTAL_TERRAIN_DB.eternity_auth_pylon.maxGlobalReduction || 0.36;
    return Math.max(0.5, 1.0 - Math.min(cap, lockedPylons * per));
}

export function isEnemyLinkedToAlphaNet(game, enemy) {
    if (!game || !enemy) return false;
    const terrains = Array.isArray(game.crystalTerrains) ? game.crystalTerrains : [];
    return terrains.some(t =>
        t && t.active && t.typeId === 'alpha_collector_conduit_net'
        && !t.mineralized && (t.severedTurnsLeft || 0) <= 0
    );
}

export function cutAlphaConduitBySkillOrField(game) {
    const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
    let cutCount = 0;
    for (const t of terrains) {
        if (t && t.active && t.typeId === 'alpha_collector_conduit_net' && !t.mineralized && (t.severedTurnsLeft || 0) <= 0) {
            t.severedTurnsLeft = 1;
            cutCount++;
        }
    }
    if (cutCount > 0 && game) {
        game.skillPoints = Math.min((game.maxSkillPoints || 3), (game.skillPoints || 0) + 1);
    }
    return cutCount;
}

function _applyProjectileBounce(proj, terrain, isHexPrism = false) {
    if (!proj || !proj.vel) return;
    const dx = (proj.pos?.x ?? terrain.cx) - terrain.cx;
    const dy = (proj.pos?.y ?? terrain.cy) - terrain.cy;
    const horizontal = dx || dy
        ? Math.abs(dx) * terrain.height > Math.abs(dy) * terrain.width
        : Math.abs(proj.vel.x) > Math.abs(proj.vel.y);
    const axis = horizontal ? 'x' : 'y';
    const normal = Math.sign(horizontal ? dx : dy) || -Math.sign(proj.vel[axis]) || 1;
    if (isHexPrism) {
        // 60-degree prism deflection
        const angle = (proj.vel.x >= 0 ? 1 : -1) * (Math.PI / 5);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const vx = proj.vel.x * cos - proj.vel.y * sin;
        const vy = proj.vel.x * sin + proj.vel.y * cos;
        proj.vel.x = vx;
        proj.vel.y = vy;
    }
    // 碰撞检测使用外接盒，棱镜折射也必须移出该盒，不能只改变速度。
    const center = horizontal ? terrain.cx : terrain.cy;
    const halfSize = (horizontal ? terrain.width : terrain.height) * 0.5;
    const radius = Number(proj.radius) || 6;
    if (proj.pos) proj.pos[axis] = center + normal * (halfSize + radius + 1);
    proj.vel[axis] = normal * Math.abs(proj.vel[axis]);
}

export function resolveProjectileTerrainHit(game, proj, terrain, opts = {}) {
    const result = applyTerrainImpact(game, proj, terrain, opts);
    if (!game || game.suppressCombatEffects || !result.damage) return result;

    // @perf-impact: use the budgeted spark pool, with text and hit flash only on low.
    const { cx, cy, y } = terrain;
    game.spawn_createFloatingText?.(cx, y - 5, `-${result.damage}`, '#fff1cc', 13);
    if (result.fragmentsGained > 0) {
        game.spawn_createFloatingText?.(cx, cy + 5, `+${result.fragmentsGained}碎片`, '#67e8f9', 13);
    }
    if (game.perfQualityLevel !== 'low') {
        const count = result.destroyed ? 10 : 3;
        const budget = game.perfQualityLevel === 'medium' ? Math.ceil(count / 2) : count;
        const tint = terrain.typeId === 'beta_vein_cluster' ? '#facc15' : '#7dd3fc';
        for (let i = 0; i < budget; i++) game.spawn_createParticle?.(cx, cy, tint, 'spark');
    }
    return result;
}

const TERRAIN_ELEMENTS = ['pyro', 'cryo', 'lightning', 'venom', 'wind', 'laser', 'overcharge'];

function applyTerrainImpact(game, proj, terrain, opts) {
    if (!terrain || !terrain.active || !proj) return { hit: false };

    const cfg = CRYSTAL_TERRAIN_DB[terrain.typeId];
    if (!cfg) return { hit: false };

    terrain.hitFlashFrames = 6;
    const rawDamage = Math.max(1, Number(opts.damage ?? proj.config?.damage ?? proj.launchDamage ?? proj.damage ?? 1) || 1);
    const dmgAttr = String(opts.attr || proj.dominantElement || proj.primaryAttr || 'kinetic').toLowerCase();
    const isPierce = Boolean(proj.pierce || proj.config?.pierce || dmgAttr === 'pierce');
    const isExplosive = Boolean(proj.explosive || proj.config?.explosive || dmgAttr === 'explosive' || dmgAttr === 'pyro');
    const isBounce = Boolean(proj.bounce || proj.config?.bounce || dmgAttr === 'bounce' || dmgAttr === 'wind');
    const isPrismShot = Boolean(proj.config?.refinedForm === 'prism' || dmgAttr === 'reaction' || opts.isSkillPulse);

    if (terrain.typeId === 'beta_vein_cluster') {
        const mult = isPierce ? cfg.damageTakenMult.pierce : isExplosive ? cfg.damageTakenMult.explosive : 1;
        const dmg = Math.max(1, Math.round(rawDamage * mult));
        terrain.hp -= dmg;
        if (terrain.hp <= 0) {
            terrain.hp = 0;
            terrain.active = false;
            const [minF, maxF] = cfg.onDestroy.fragmentsRange || [6, 18];
            const frags = minF + Math.floor((Math.random()) * (maxF - minF + 1));
            if (game) {
                game.runFragments = (game.runFragments || 0) + frags;
                game.skillPoints = Math.min((game.maxSkillPoints || 3), (game.skillPoints || 0) + (cfg.onDestroy.spChargeGain || 0.35));
            }
            return { hit: true, destroyed: true, fragmentsGained: frags, damage: dmg };
        }
        if (!isPierce) _applyProjectileBounce(proj, terrain, false);
        return { hit: true, destroyed: false, damage: dmg };
    }

    if (terrain.typeId === 'alpha_resonant_prism') {
        if (terrain.mineralized) {
            // Irreversible BETA rubble: pure solid bounce, zero Alpha bonuses
            _applyProjectileBounce(proj, terrain, false);
            return { hit: true, mineralized: true, alphaBonusApplied: false };
        }
        terrain.turnHitCount = (terrain.turnHitCount || 0) + 1;
        const shotId = proj.id || proj.uid || proj;
        const prevCount = terrain._shotPassCounts?.get(shotId) || 0;
        if (!terrain._shotPassCounts) terrain._shotPassCounts = new Map();
        terrain._shotPassCounts.set(shotId, prevCount + 1);

        const freeHit = prevCount < (cfg.freeDurabilityHitsPerShot || 2);
        const curAmp = Number(proj._prismDamageAmp || 0);
        const nextAmp = Math.min(cfg.damageAmpCap || 0.66, curAmp + (cfg.damageAmpPerHit || 0.22));
        proj._prismDamageAmp = nextAmp;
        proj.damage = Math.round(Math.max(1, Number(proj.damage || rawDamage)) * (1 + (nextAmp - curAmp)));

        if (proj.config && cfg.bonusElementStacks) {
            for (const key of ['pyro', 'cryo', 'lightning', 'venom']) {
                if ((proj.config[key] || 0) > 0) {
                    proj.config[key] += cfg.bonusElementStacks;
                    break;
                }
            }
        }
        _applyProjectileBounce(proj, terrain, true);

        let overloaded = false;
        if (terrain.turnHitCount >= (terrain.overloadThreshold || 6)) {
            overloaded = true;
            terrain.mineralized = true;
            terrain.crystalPhase = 'BETA';
            if (game && Array.isArray(game.enemies)) {
                const metrics = getTerrainGridMetrics(game);
                for (const enemy of game.enemies) {
                    if (enemy && enemy.active && !enemy.isBoss && enemy.type !== 'boss' && enemy.pos) {
                        enemy.pos.y += metrics.cellH;
                    }
                }
            }
        }

        return {
            hit: true,
            freeDurability: freeHit,
            damageAmp: nextAmp,
            turnHitCount: terrain.turnHitCount,
            overloaded,
            mineralized: terrain.mineralized,
        };
    }

    if (terrain.typeId === 'stasis_vat_barrier') {
        let mult = 1.0;
        if (isBounce || dmgAttr === 'cryo') mult = 1.5;
        const dmg = Math.max(1, Math.round(rawDamage * mult));
        terrain.hp -= dmg;
        if (terrain.hp <= 0) {
            terrain.hp = 0;
            terrain.active = false;
            const sterile = isPierce || dmgAttr === 'pyro' || dmgAttr === 'venom' || (proj.config?.pyro > 0) || (proj.config?.venom > 0);
            if (sterile) {
                const frags = cfg.onSterileDestroy?.fragmentsBonus || 10;
                if (game) game.runFragments = (game.runFragments || 0) + frags;
                return { hit: true, destroyed: true, sterile: true, spawnedCount: 0, fragmentsGained: frags, damage: dmg };
            }
            const frags = cfg.onBruteDestroy?.guaranteedFragments || 8;
            if (game) game.runFragments = (game.runFragments || 0) + frags;
            return { hit: true, destroyed: true, sterile: false, spawnedCount: cfg.onBruteDestroy?.spawnEchoSpawnCount || 1, fragmentsGained: frags, damage: dmg };
        }
        if (!isPierce) _applyProjectileBounce(proj, terrain, false);
        return { hit: true, destroyed: false, damage: dmg };
    }

    if (terrain.typeId === 'alpha_collector_conduit_net') {
        if (terrain.mineralized) {
            if (!isPierce) _applyProjectileBounce(proj, terrain, false);
            return { hit: true, mineralized: true };
        }
        const dmg = Math.max(1, Math.round(rawDamage));
        terrain.hp -= dmg;
        if (terrain.hp <= 0) {
            terrain.hp = 0;
            terrain.active = false;
            if (terrain.netRole === 'collector') {
                // Sever paired reservoir
                const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
                for (const peer of terrains) {
                    if (peer && peer.active && peer.pairId === terrain.pairId && peer.netRole === 'reservoir') {
                        peer.severedTurnsLeft = 1;
                        peer._mineralizePending = true;
                    }
                }
                return { hit: true, destroyed: true, severedNetwork: true, damage: dmg };
            }
            // Reservoir exploded: 12% MaxHP true shock inside 140px
            const radius = cfg.onChargedReservoirDestroyed?.aoeRadiusPx || 140;
            const pct = cfg.onChargedReservoirDestroyed?.maxHpTrueDmgPct || 0.12;
            const bossScale = cfg.onChargedReservoirDestroyed?.bossDmgScale || 0.5;
            let hitEnemies = 0;
            if (game && Array.isArray(game.enemies)) {
                for (const e of game.enemies) {
                    if (!e || !e.active || !e.pos) continue;
                    const dist = Math.hypot(e.pos.x - terrain.cx, e.pos.y - terrain.cy);
                    if (dist <= radius) {
                        const isBoss = Boolean(e.isBoss || e.type === 'boss');
                        const trueDmg = Math.max(1, Math.round((e.maxHp || e.hp || 20) * pct * (isBoss ? bossScale : 1)));
                        if (typeof e.takeDamage === 'function') {
                            e.takeDamage(trueDmg, null, 'true_aoe');
                        } else {
                            e.hp = Math.max(0, (e.hp || 0) - trueDmg);
                        }
                        hitEnemies++;
                    }
                }
            }
            return { hit: true, destroyed: true, reservoirExplosion: true, hitEnemies, damage: dmg };
        }
        if (!isPierce) _applyProjectileBounce(proj, terrain, false);
        return { hit: true, destroyed: false, damage: dmg };
    }

    if (terrain.typeId === 'self_repair_aegis_wall') {
        const active = terrain.aegisState === 'active';
        const elemental = isPrismShot || proj.config?.isLaser || TERRAIN_ELEMENTS.some(
            key => dmgAttr === key || proj.config?.[key] > 0 || proj[key] > 0
        );
        const activeMult = isPierce || isExplosive || elemental ? 1 : 0.5;
        const mult = active ? activeMult : cfg.ventDamageTakenMult;
        const dmg = Math.max(1, Math.round(rawDamage * mult));
        terrain.hp -= dmg;
        if (dmgAttr === 'pyro' || (proj.config?.pyro > 0)) terrain.burnTicks = Math.max(terrain.burnTicks, 2);
        if (dmgAttr === 'venom' || (proj.config?.venom > 0)) terrain.poisonTicks = Math.max(terrain.poisonTicks, 2);
        if (dmgAttr === 'cryo' || (proj.config?.cryo > 0)) terrain.frozenTurns = Math.max(terrain.frozenTurns, 1);

        if (terrain.hp <= 0) {
            terrain.hp = 0;
            terrain.active = false;
            // Expose enemies directly behind this wall's columns
            if (game && Array.isArray(game.enemies)) {
                const metrics = getTerrainGridMetrics(game);
                const minX = terrain.x - 4;
                const maxX = terrain.x + terrain.width + 4;
                for (const e of game.enemies) {
                    if (!e || !e.active || !e.pos) continue;
                    if (e.pos.x >= minX && e.pos.x <= maxX && e.pos.y <= terrain.cy + metrics.cellH * 0.5) {
                        e.shield = 0;
                        e.shieldCharges = 0;
                        e._aegisExposedTurns = Math.max(e._aegisExposedTurns || 0, cfg.onDestroy?.exposeBackColumnTurns || 2);
                    }
                }
            }
            return { hit: true, destroyed: true, exposedBackColumn: true, damage: dmg };
        }
        const reflected = active && !isPierce && !!proj.vel;
        if (reflected) _applyProjectileBounce(proj, terrain);
        return { hit: true, destroyed: false, reflected, damage: dmg };
    }

    if (terrain.typeId === 'eternity_auth_pylon') {
        if ((terrain.allyTurnsLeft || 0) > 0) {
            // Ally relay splits a 50% echo projectile and grants +15% SP
            if (game) {
                game.skillPoints = Math.min((game.maxSkillPoints || 3), (game.skillPoints || 0) + (cfg.onDecodedConvertToAlly?.spChargeGainPerPass || 0.15));
            }
            return {
                hit: true,
                allyRelay: true,
                splitRatio: cfg.onDecodedConvertToAlly?.echoSplitDamageRatio || 0.5,
            };
        }
        const seal = terrain.authSeal;
        const matched = isPrismShot
            || dmgAttr === seal
            || (seal === 'pierce' && isPierce)
            || (seal !== 'reaction' && (Number(proj.config?.[seal]) || 0) > 0);
        if (matched) {
            terrain.decodeProgress = (terrain.decodeProgress || 0) + 1;
            if (terrain.decodeProgress >= (terrain.decodeHitsRequired || 3)) {
                terrain.decodeProgress = 0;
                terrain.allyTurnsLeft = cfg.onDecodedConvertToAlly?.durationTurns || 2;
                if (typeof game?.boss_onAuthPylonConverted === 'function') {
                    game.boss_onAuthPylonConverted(terrain);
                }
                return { hit: true, matched: true, convertedToAlly: true, allyTurnsLeft: terrain.allyTurnsLeft };
            }
            return { hit: true, matched: true, decodeProgress: terrain.decodeProgress };
        }
        if (!isPierce) _applyProjectileBounce(proj, terrain, false);
        return { hit: true, matched: false, mismatchDamageMult: cfg.mismatchDamageMult || 0.25 };
    }

    return { hit: false };
}

export function resolveLaserTerrainRay(game, origin, dir, maxDist = 900) {
    const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
    const hits = [];
    for (const t of terrains) {
        if (!t || !t.active) continue;
        // Ray-AABB intersection
        let tmin = 0;
        let tmax = maxDist;
        for (const axis of ['x', 'y']) {
            const near = t[axis] - origin[axis];
            const far = near + (axis === 'x' ? t.width : t.height);
            if (Math.abs(dir[axis]) < 1e-6) {
                if (near > 0 || far < 0) tmax = -1;
                continue;
            }
            const a = near / dir[axis];
            const b = far / dir[axis];
            tmin = Math.max(tmin, Math.min(a, b));
            tmax = Math.min(tmax, Math.max(a, b));
        }
        if (tmin <= tmax) {
            const hitX = origin.x + dir.x * tmin;
            const hitY = origin.y + dir.y * tmin;
            let hitType = 'crystal_node';
            if (t.typeId === 'alpha_resonant_prism' && !t.mineralized) hitType = 'crystal_prism';
            else if (t.typeId === 'self_repair_aegis_wall' && t.aegisState === 'active') hitType = 'crystal_wall';
            hits.push({ terrain: t, dist: tmin, x: hitX, y: hitY, hitType });
        }
    }
    hits.sort((a, b) => a.dist - b.dist);
    return hits;
}

export function tickCrystalTerrainEndOfTurn(game) {
    const terrains = Array.isArray(game?.crystalTerrains) ? game.crystalTerrains : [];
    const metrics = getTerrainGridMetrics(game);
    const events = [];
    let telegraphCue = false;

    for (const t of terrains) {
        if (!t || !t.active) continue;

        if (t.typeId === 'beta_vein_cluster') {
            const cfg = CRYSTAL_TERRAIN_DB.beta_vein_cluster.onEnemyTurnTick;
            for (const e of (game?.enemies || [])) {
                if (!e || !e.active || !e.pos) continue;
                const dist = Math.hypot(e.pos.x - t.cx, e.pos.y - t.cy);
                if (dist <= metrics.cellW * 1.35) {
                    if (typeof e.addShield === 'function') {
                        e.addShield(cfg.grantShieldCharges || 1);
                    } else {
                        e.shieldCharges = (e.shieldCharges || 0) + (cfg.grantShieldCharges || 1);
                    }
                    events.push({ type: 'beta_shield_tick', terrainUid: t.uid });
                }
            }
        } else if (t.typeId === 'alpha_resonant_prism') {
            const hits = t.turnHitCount || 0;
            if (!t.mineralized && hits >= 3 && hits <= 5) {
                events.push({ type: 'prism_resonance_shock', terrainUid: t.uid, hits });
            }
            t.turnHitCount = 0;
            t._shotPassCounts?.clear?.();
        } else if (t.typeId === 'alpha_collector_conduit_net') {
            if (t._mineralizePending) {
                t.mineralized = true;
                t.crystalPhase = 'BETA';
                t._mineralizePending = false;
                events.push({ type: 'reservoir_mineralized', terrainUid: t.uid });
                telegraphCue = true;   // 雷管化 → 进入 BETA 预警，敲一次预警音
            } else if ((t.severedTurnsLeft || 0) > 0) {
                t.severedTurnsLeft--;
            } else if (!t.mineralized && t.netRole === 'reservoir') {
                t.chargeTurns = (t.chargeTurns || 0) + 1;
                events.push({ type: 'alpha_net_charge', terrainUid: t.uid, chargeTurns: t.chargeTurns });
                telegraphCue = true;   // 蓄能回合 → 下回合释能预告
            }
        } else if (t.typeId === 'self_repair_aegis_wall') {
            if (t.frozenTurns > 0) {
                t.frozenTurns--;
                events.push({ type: 'aegis_repair_skipped_frozen', terrainUid: t.uid });
            } else {
                const cfg = CRYSTAL_TERRAIN_DB.self_repair_aegis_wall;
                const missing = Math.max(0, t.maxHp - t.hp);
                if (missing > 0) {
                    const rate = (t.burnTicks > 0 || t.poisonTicks > 0)
                        ? (cfg.suppressedRepairPctOnDot || 0.10)
                        : cfg.endTurnRepairMissingHpPct;
                    t.hp = Math.min(t.maxHp, t.hp + Math.max(1, Math.round(missing * rate)));
                }
            }
            if (t.burnTicks > 0) t.burnTicks--;
            if (t.poisonTicks > 0) t.poisonTicks--;
            t.aegisState = t.aegisState === 'active' ? 'vent' : 'active';
        } else if (t.typeId === 'eternity_auth_pylon') {
            if ((t.allyTurnsLeft || 0) > 0) {
                t.allyTurnsLeft--;
            }
        }
    }

    // #8 活体晶石预警音效：每个回合结算只敲一次（audio 内部自带 260ms 冷却防炸音）
    if (telegraphCue && !game?.suppressCombatEffects) {
        audio.playCrystalTelegraph?.();
    }

    return events;
}

export function renderCrystalTerrains(ctx, game, perfQualityLevel = 'high') {
    if (!ctx || !game || !Array.isArray(game.crystalTerrains) || game.crystalTerrains.length === 0) return;
    const isLowPerf = perfQualityLevel === 'low';
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);

    ctx.save();
    for (const t of game.crystalTerrains) {
        if (!t || !t.active) continue;

        let stroke = '#94a3b8';
        if (t.mineralized) {
            stroke = '#64748b';
        } else if (t.typeId === 'beta_vein_cluster') {
            stroke = '#f59e0b';
        } else if (t.typeId === 'alpha_resonant_prism') {
            stroke = '#c084fc';
        } else if (t.typeId === 'stasis_vat_barrier') {
            stroke = '#38bdf8';
        } else if (t.typeId === 'alpha_collector_conduit_net') {
            stroke = '#a855f7';
        } else if (t.typeId === 'self_repair_aegis_wall') {
            stroke = t.aegisState === 'active' ? '#67e8f9' : '#fb923c';
        } else if (t.typeId === 'eternity_auth_pylon') {
            stroke = (t.allyTurnsLeft || 0) > 0 ? '#34d399' : '#fbbf24';
        }

        ctx.shadowBlur = 0;

        // @perf-impact: 三档共用整像素框和短闪，不生成粒子、渐变或模糊层。
        const flash = t.hitFlashFrames || 0;
        ctx.save();
        if (flash > 0) {
            t.hitFlashFrames = flash - 1;
            ctx.translate(flash > 2 ? (flash % 2 ? -1 : 1) : 0, 0);
        }
        const rx = Math.round(t.x + 2);
        const ry = Math.round(t.y + 2);
        const rw = Math.max(8, Math.round(t.width - 4));
        const rh = Math.max(8, Math.round(t.height - 4));
        const cx = t.cx;
        const cy = t.cy;
        ctx.fillStyle = '#090b12';
        ctx.fillRect(rx + 2, ry, rw - 4, rh);
        ctx.fillRect(rx, ry + 2, rw, rh - 4);
        ctx.fillStyle = '#384054';
        ctx.fillRect(rx + 2, ry + 1, rw - 4, rh - 2);
        ctx.fillStyle = '#11131d';
        ctx.fillRect(rx + 2, ry + 3, rw - 4, rh - 5);

        if (t.mineralized) {
            // 不可逆矿化碎岩（暗灰岩体 + 裂纹）
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(rx + 2, ry + 3, rw - 4, rh - 5);
            ctx.fillStyle = '#334155';
            ctx.fillRect(rx + 4, ry + 4, rw - 8, Math.max(4, Math.floor(rh * 0.45)));
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(rx + 2, ry + 3, rw - 4, rh - 5);
            ctx.beginPath();
            ctx.moveTo(rx + 6, ry + 6);
            ctx.lineTo(cx, cy);
            ctx.lineTo(rx + rw - 7, ry + rh - 8);
            ctx.stroke();
        } else if (t.typeId === 'beta_vein_cluster') {
            // Beta 供能晶簇：裂隙黑岩底座 + 3 枚立面琥珀晶柱 + 十字供能微光（替代纯色橙框）
            if (!isLowPerf) {
                ctx.fillStyle = `rgba(245, 158, 11, ${0.07 + pulse * 0.06})`;
                ctx.beginPath();
                ctx.arc(cx, cy, Math.max(rw, rh) * 0.72, 0, Math.PI * 2);
                ctx.fill();
            }
            // 底座岩石
            const baseY = ry + Math.round(rh * 0.58);
            ctx.fillStyle = '#1c1917';
            ctx.fillRect(rx + 2, baseY, rw - 4, rh - (baseY - ry) - 4);
            ctx.fillStyle = '#44403c';
            ctx.fillRect(rx + 4, baseY + 1, rw - 8, 3);
            ctx.strokeStyle = '#78350f';
            ctx.lineWidth = 1;
            ctx.strokeRect(rx + 2, baseY, rw - 4, rh - (baseY - ry) - 4);

            // 3 根立面棱晶尖刺
            const drawSpire = (sx, sy, sw, sh, bright) => {
                ctx.fillStyle = bright ? '#d97706' : '#b45309';
                ctx.beginPath();
                ctx.moveTo(sx, sy - sh);
                ctx.lineTo(sx + sw * 0.55, sy - sh * 0.35);
                ctx.lineTo(sx + sw * 0.48, sy);
                ctx.lineTo(sx - sw * 0.48, sy);
                ctx.lineTo(sx - sw * 0.55, sy - sh * 0.35);
                ctx.closePath();
                ctx.fill();
                // 左侧高光棱面
                ctx.fillStyle = bright ? '#fcd34d' : '#fbbf24';
                ctx.beginPath();
                ctx.moveTo(sx, sy - sh);
                ctx.lineTo(sx, sy);
                ctx.lineTo(sx - sw * 0.45, sy);
                ctx.lineTo(sx - sw * 0.52, sy - sh * 0.35);
                ctx.closePath();
                ctx.fill();
                // 顶部尖点晶芒
                ctx.fillStyle = '#fef3c7';
                ctx.fillRect(Math.round(sx - 1), Math.round(sy - sh), 2, 3);
            };
            drawSpire(cx - rw * 0.24, baseY + 3, rw * 0.24, rh * 0.44, false);
            drawSpire(cx + rw * 0.24, baseY + 3, rw * 0.24, rh * 0.40, false);
            drawSpire(cx, baseY + 4, rw * 0.34, rh * 0.62, true);

            // 脉动琥珀核心
            ctx.fillStyle = `rgba(254, 240, 138, ${0.55 + pulse * 0.4})`;
            ctx.fillRect(Math.round(cx - 2), Math.round(baseY - rh * 0.22), 4, 4);
        } else if (t.collisionShape === 'hexagon' || t.typeId === 'alpha_resonant_prism') {
            // Alpha 谐振棱晶：多面紫晶六边形 + 内部折射光棱 + 1..6 过载晶格
            const hexR = Math.min(rw, rh) * 0.46;
            ctx.fillStyle = '#2e1065';
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const a = (Math.PI / 3) * i - Math.PI / 6;
                const px = cx + Math.cos(a) * hexR;
                const py = cy + Math.sin(a) * hexR;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // 内部亮面折线
            ctx.fillStyle = '#7e22ce';
            ctx.beginPath();
            ctx.moveTo(cx, cy - hexR * 0.85);
            ctx.lineTo(cx + hexR * 0.55, cy - hexR * 0.2);
            ctx.lineTo(cx, cy + hexR * 0.55);
            ctx.lineTo(cx - hexR * 0.55, cy - hexR * 0.2);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#e9d5ff';
            ctx.fillRect(Math.round(cx - 2), Math.round(cy - 3), 4, 4);

            // 1..6 physical overload pips
            const pips = Math.min(6, t.overloadThreshold || 6);
            const lit = Math.min(pips, t.turnHitCount || 0);
            const startX = cx - ((pips - 1) * 5) * 0.5;
            for (let p = 0; p < pips; p++) {
                ctx.fillStyle = p < lit ? '#f472b6' : '#1e293b';
                ctx.fillRect(Math.round(startX + p * 5 - 1.5), Math.round(t.y + t.height - 6), 3, 3);
            }
        } else if (t.typeId === 'stasis_vat_barrier') {
            // 废弃培养仓障壁：钢框玻璃仓 + 气泡冻液 + 铆钉端盖
            ctx.fillStyle = '#082f49';
            ctx.fillRect(rx, ry + 2, rw, rh - 4);
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(rx + 6, ry + 6, rw - 12, rh - 14);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(rx + 8, ry + 7, rw - 16, 3);
            // 两侧黄铜/钢制端盖
            ctx.fillStyle = '#334155';
            ctx.fillRect(rx, ry + 2, 6, rh - 4);
            ctx.fillRect(rx + rw - 6, ry + 2, 6, rh - 4);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(rx, ry + 2, rw, rh - 4);
            // 气泡
            for (let b = 0; b < 3; b++) {
                const bx = rx + 10 + ((b * 13 + Math.floor(now / 260)) % Math.max(8, rw - 20));
                const by = ry + rh - 10 - ((Math.floor(now / 180) + b * 5) % Math.max(6, rh - 16));
                ctx.fillStyle = '#bae6fd';
                ctx.fillRect(bx, by, 2, 2);
            }
        } else if (t.typeId === 'alpha_collector_conduit_net') {
            // Alpha 汲能脉网：汲能根晶 vs 储能晶核
            const isCollector = t.netRole === 'collector';
            ctx.fillStyle = isCollector ? '#3b0764' : '#1e1b4b';
            ctx.strokeStyle = isCollector ? '#c084fc' : '#818cf8';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(cx, ry + 2);
            ctx.lineTo(rx + rw - 2, cy);
            ctx.lineTo(cx, ry + rh - 2);
            ctx.lineTo(rx + 2, cy);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = isCollector ? '#f0abfc' : '#a5b4fc';
            ctx.fillRect(Math.round(cx - 3), Math.round(cy - 3), 6, 6);
        } else if (t.typeId === 'self_repair_aegis_wall') {
            // 晶冕自修复屏障：激活态亮青护壁 vs 散热态橙红格栅
            const activeAegis = t.aegisState === 'active';
            ctx.fillStyle = activeAegis ? '#0f172a' : '#431407';
            ctx.fillRect(rx, ry + 3, rw, rh - 6);
            ctx.strokeStyle = activeAegis ? '#67e8f9' : '#fb923c';
            ctx.lineWidth = 2;
            ctx.strokeRect(rx, ry + 3, rw, rh - 6);
            const slats = Math.max(3, Math.floor((rw - 8) / 8));
            for (let s = 0; s < slats; s++) {
                ctx.fillStyle = activeAegis ? '#22d3ee' : '#f97316';
                ctx.fillRect(rx + 5 + s * 8, ry + 6, 4, rh - 14);
            }
        } else if (t.typeId === 'eternity_auth_pylon') {
            // 永恒权限锁柱：黑曜符文柱 + 权限元素徽记 + 3 枚解码晶核
            const isAlly = (t.allyTurnsLeft || 0) > 0;
            ctx.fillStyle = isAlly ? '#064e3b' : '#1e293b';
            ctx.fillRect(rx + 3, ry + 2, rw - 6, rh - 4);
            ctx.strokeStyle = isAlly ? '#34d399' : '#fbbf24';
            ctx.lineWidth = 2;
            ctx.strokeRect(rx + 3, ry + 2, rw - 6, rh - 4);
            ctx.fillStyle = isAlly ? '#6ee7b7' : '#fde047';
            ctx.fillRect(Math.round(cx - 4), Math.round(cy - 6), 8, 8);
            const req = Math.max(1, t.decodeHitsRequired || 3);
            const prog = Math.min(req, t.decodeProgress || 0);
            for (let i = 0; i < req; i++) {
                ctx.fillStyle = i < prog ? '#34d399' : '#0f172a';
                ctx.fillRect(Math.round(cx - (req * 4) + i * 7), Math.round(ry + rh - 9), 4, 4);
            }
        } else {
            ctx.fillStyle = '#334155';
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 2;
            ctx.fillRect(rx, ry, rw, rh);
            ctx.strokeRect(rx, ry, rw, rh);
        }

        // HP bar + 清晰数字血量（destructible terrains）
        if (flash > 0) {
            ctx.fillStyle = `rgba(255,255,255,${flash * 0.08})`;
            ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
        }
        if (t.destructible && t.maxHp > 0 && t.maxHp < 99999) {
            const ratio = Math.max(0, Math.min(1, t.hp / t.maxHp));
            const barX = rx + 4, barY = ry + rh - 6;
            const barW = Math.max(1, rw - 8);
            const fill = Math.ceil(barW * ratio);
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#090b12';
            ctx.fillRect(barX - 1, barY - 11, barW + 2, 16);
            ctx.fillStyle = '#303547';
            ctx.fillRect(barX, barY, barW, 3);
            ctx.fillStyle = stroke;
            ctx.fillRect(barX, barY, fill, 3);
            ctx.fillStyle = '#fff1c7';
            ctx.fillRect(barX, barY, fill, 1);
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText?.(String(Math.ceil(t.hp)), Math.round(cx), barY - 1);
        }
        ctx.restore();
    }

    // Conduit link lines between collector & reservoir + animated energy beads
    const collectors = game.crystalTerrains.filter(t => t && t.active && t.typeId === 'alpha_collector_conduit_net' && t.netRole === 'collector');
    for (const colNode of collectors) {
        const resNode = game.crystalTerrains.find(t => t && t.active && t.pairId === colNode.pairId && t.netRole === 'reservoir');
        if (!resNode) continue;
        ctx.shadowBlur = 0;
        ctx.strokeStyle = resNode.severedTurnsLeft > 0 ? '#64748b' : '#c084fc';
        ctx.lineWidth = resNode.severedTurnsLeft > 0 ? 1 : 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(colNode.cx, colNode.cy);
        ctx.lineTo(resNode.cx, resNode.cy);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!(resNode.severedTurnsLeft > 0) && !isLowPerf) {
            const u = (now % 900) / 900;
            const bx = colNode.cx + (resNode.cx - colNode.cx) * u;
            const by = colNode.cy + (resNode.cy - colNode.cy) * u;
            ctx.fillStyle = '#f0abfc';
            ctx.fillRect(Math.round(bx - 2), Math.round(by - 2), 4, 4);
        }
    }
    ctx.restore();
}
