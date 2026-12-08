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
    const y = metrics.topY + row * metrics.cellH;
    const width = colsSpan * metrics.cellW;
    const height = rowsSpan * metrics.cellH;
    return {
        x,
        y,
        width,
        height,
        cx: x + width * 0.5,
        cy: y + height * 0.5,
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
    if (typeId === 'beta_vein_cluster') {
        maxHp = Math.max(6, Math.round(baseHp * (cfg.hpRatioOfRoundBase || 0.65)));
    } else if (typeId === 'stasis_vat_barrier') {
        maxHp = Math.max(12, Math.round(baseHp * (cfg.hpRatioOfRoundBase || 1.8)));
    } else if (typeId === 'self_repair_aegis_wall') {
        maxHp = Math.max(18, Math.round(baseHp * (cfg.hpRatioOfRoundBase || 2.6)));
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

export function spawnCampaignTerrainForRound(game, round, actConfig = null, opts = {}) {
    if (!game) return [];
    const mode = game.campaignMode || 'standard_20f';
    if (mode === 'standard_20f' && !opts.force) return [];

    const r = Math.max(1, Math.floor(Number(round) || 1));
    if (r < 4 && !opts.force) {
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
    if (isHexPrism) {
        // 60-degree prism deflection
        const angle = (proj.vel.x >= 0 ? 1 : -1) * (Math.PI / 5);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const vx = proj.vel.x * cos - proj.vel.y * sin;
        const vy = proj.vel.x * sin + proj.vel.y * cos;
        proj.vel.x = vx;
        proj.vel.y = vy;
        return;
    }
    const dx = (proj.pos?.x ?? terrain.cx) - terrain.cx;
    const dy = (proj.pos?.y ?? terrain.cy) - terrain.cy;
    if (Math.abs(dx / Math.max(1, terrain.width)) > Math.abs(dy / Math.max(1, terrain.height))) {
        proj.vel.x = -proj.vel.x;
    } else {
        proj.vel.y = -proj.vel.y;
    }
}

export function resolveProjectileTerrainHit(game, proj, terrain, opts = {}) {
    if (!terrain || !terrain.active || !proj) return { hit: false };

    const cfg = CRYSTAL_TERRAIN_DB[terrain.typeId];
    if (!cfg) return { hit: false };

    const rawDamage = Math.max(1, Number(opts.damage ?? proj.damage ?? 1));
    const dmgAttr = String(opts.attr || proj.dominantElement || proj.primaryAttr || 'kinetic').toLowerCase();
    const isPierce = Boolean(proj.pierce || proj.config?.pierce || dmgAttr === 'pierce');
    const isExplosive = Boolean(proj.explosive || proj.config?.explosive || dmgAttr === 'explosive' || dmgAttr === 'pyro');
    const isBounce = Boolean(proj.bounce || proj.config?.bounce || dmgAttr === 'bounce' || dmgAttr === 'wind');
    const isPrismShot = Boolean(proj.config?.refinedForm === 'prism' || dmgAttr === 'reaction' || opts.isSkillPulse);

    if (terrain.typeId === 'beta_vein_cluster') {
        let mult = 1.0;
        if (isPierce || isExplosive) mult = 1.25;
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
        if (terrain.aegisState === 'active') {
            if (!isPierce) _applyProjectileBounce(proj, terrain, false);
            return { hit: true, reflected: true, damage: 0 };
        }
        const mult = cfg.ventDamageTakenMult || 1.4;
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
        return { hit: true, destroyed: false, damage: dmg };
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
        const invX = Math.abs(dir.x) > 1e-6 ? (1 / dir.x) : 1e9;
        const invY = Math.abs(dir.y) > 1e-6 ? (1 / dir.y) : 1e9;
        const t1 = (t.x - origin.x) * invX;
        const t2 = (t.x + t.width - origin.x) * invX;
        const t3 = (t.y - origin.y) * invY;
        const t4 = (t.y + t.height - origin.y) * invY;
        const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
        const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
        if (tmax >= 0 && tmin <= tmax && tmin <= maxDist && tmin >= 0) {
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
            } else if ((t.severedTurnsLeft || 0) > 0) {
                t.severedTurnsLeft--;
            } else if (!t.mineralized && t.netRole === 'reservoir') {
                t.chargeTurns = (t.chargeTurns || 0) + 1;
                events.push({ type: 'alpha_net_charge', terrainUid: t.uid, chargeTurns: t.chargeTurns });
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
                        : (cfg.endTurnRepairMissingHpPct || 0.35);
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

    return events;
}

export function renderCrystalTerrains(ctx, game, perfQualityLevel = 'high') {
    if (!ctx || !game || !Array.isArray(game.crystalTerrains) || game.crystalTerrains.length === 0) return;
    const isLowPerf = perfQualityLevel === 'low';

    ctx.save();
    for (const t of game.crystalTerrains) {
        if (!t || !t.active) continue;

        let fill = '#475569';
        let stroke = '#94a3b8';
        if (t.mineralized) {
            fill = '#334155';
            stroke = '#64748b';
        } else if (t.typeId === 'beta_vein_cluster') {
            fill = '#422006';
            stroke = '#f59e0b';
        } else if (t.typeId === 'alpha_resonant_prism') {
            fill = '#2e1065';
            stroke = '#c084fc';
        } else if (t.typeId === 'stasis_vat_barrier') {
            fill = '#082f49';
            stroke = '#38bdf8';
        } else if (t.typeId === 'alpha_collector_conduit_net') {
            fill = t.netRole === 'collector' ? '#3b0764' : '#1e1b4b';
            stroke = '#a855f7';
        } else if (t.typeId === 'self_repair_aegis_wall') {
            fill = t.aegisState === 'active' ? '#164e63' : '#7c2d12';
            stroke = t.aegisState === 'active' ? '#67e8f9' : '#fb923c';
        } else if (t.typeId === 'eternity_auth_pylon') {
            fill = (t.allyTurnsLeft || 0) > 0 ? '#064e3b' : '#1e293b';
            stroke = (t.allyTurnsLeft || 0) > 0 ? '#34d399' : '#fbbf24';
        }

        if (!isLowPerf) {
            ctx.shadowColor = stroke;
            ctx.shadowBlur = 8;
        } else {
            ctx.shadowBlur = 0;
        }

        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;

        if (t.collisionShape === 'hexagon') {
            const cx = t.cx;
            const cy = t.cy;
            const rx = t.width * 0.44;
            const ry = t.height * 0.44;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const a = (Math.PI / 3) * i - Math.PI / 6;
                const px = cx + Math.cos(a) * rx;
                const py = cy + Math.sin(a) * ry;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // 1..6 physical overload pips (zero text clutter)
            if (!t.mineralized) {
                const pips = Math.min(6, t.overloadThreshold || 6);
                const lit = Math.min(pips, t.turnHitCount || 0);
                const startX = cx - ((pips - 1) * 5) * 0.5;
                for (let p = 0; p < pips; p++) {
                    ctx.fillStyle = p < lit ? '#f472b6' : '#1e293b';
                    ctx.fillRect(startX + p * 5 - 1.5, t.y + t.height - 6, 3, 3);
                }
            }
        } else {
            ctx.fillRect(t.x + 2, t.y + 2, Math.max(4, t.width - 4), Math.max(4, t.height - 4));
            ctx.strokeRect(t.x + 2, t.y + 2, Math.max(4, t.width - 4), Math.max(4, t.height - 4));
        }

        // HP bar for destructible terrains
        if (t.destructible && t.maxHp > 0 && t.maxHp < 99999) {
            const ratio = Math.max(0, Math.min(1, t.hp / t.maxHp));
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#090d16';
            ctx.fillRect(t.x + 4, t.y + t.height - 6, t.width - 8, 3);
            ctx.fillStyle = stroke;
            ctx.fillRect(t.x + 4, t.y + t.height - 6, Math.round((t.width - 8) * ratio), 3);
        }
    }

    // Conduit link lines between collector & reservoir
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
    }
    ctx.restore();
}
