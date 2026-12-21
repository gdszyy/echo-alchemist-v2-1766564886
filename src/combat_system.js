import {
    hasRelic, countRelic, calcDoomsdayTimerDamage, relicSkillCap, laserWidthMult,
    explosionMult, burnMult, frozenHitMult, venomLayers, venomTickMult, bounceHitMult
} from './relic_passives.js';
import { getPinballLedger, pinballComboMultFromPoints } from './pinball_mechanisms.js';
import { applyFiringModifiers, applyBeamModifiers } from './combat/emplacement_recipe.js';
import { recordAmmo } from './combat/ammo_diagnostics.js';
import { getCampaignModifier } from './campaign/campaign_meta_talents.js';
import { isCampaign100fMode } from './campaign/campaign_meta_economy.js';
import { prepareAmmoForShot } from './combat/ammo_magazine.js';
import { MAGAZINE_SIZE, issueMagazineSlots, continuousBeamTiming, projectileImpactBaseDamage } from './combat/projectile_recipe.js';
import {
    META_SHOP_CONFIG, ATTRIBUTES_FOR_SHOP, setDeepValue, CONFIG, RELIC_DB, SKILL_DB, POTION_SPELL_DB, BETA_GOLEM_COMBAT
} from './config.js';
import {
    Vec2, MarbleDefinition, SpecialSlot, FortuneWheel, Peg, DropBall, Enemy, SwordQi,
    SlashAnim, SonSword, Projectile, CloneSpore, Particle, SlashEffect, PierceCutEffect, CollectionBeam,
    Shockwave, LaserBeam, FloatingText, EnergyOrb, LightningBolt, FireWave,
    IceWave, DeathExplosion, showToast, BladeStormRing, BladeStormVortex, SwordScar, RewardDropEffect,
    ElectrocuteEffect, VenomEffect, WindMarkEffect,
    BounceArcEffect, ScatterBurstEffect, EchoRippleEffect,
    rotateTowards, adjustColorBrightness, lerpColor, lerp, hexToRgba, RuneLoot
} from './entities.js';
import { loot_calcRuneDrop } from './loot_system.js';
import { calcRuneColumnBonusesForBullet, parseRuneGrid } from './rune_system.js';
import { RUNE_DB, RUNEWORD_DB } from './rune_config.js';
import { UIManager, TrainingGround, TruthBook } from './systems.js';
import { audio } from './audio.js';
import { eventBus, EVENT_TYPES } from './event_bus.js';
import { playBossBreakCeremony, playBossEnrageCeremony } from './ui/ceremony_director.js';
import { sb as _sb } from './utils/perf.js';
import {
    DamageCalc,
    calcEffectiveBaseDamage,
    calcShotSynergyDampener,
    calcElementalSoftLayer,
    calcLaserContinuousTickScale,
    calcEffectivePyroBurnDamage,
    calcBounceDamageMultiplier,
    // [v15.4 · CBL] 五层纯函数（03 §B.3 唯一事实源）
    calcCompoundDepthRamp,
    calcCompoundLayerCap,
    calcCompoundEffectiveCap,
    calcCompoundUpc,
    calcCompoundLayerMult,
    calcCompoundVulnMult,
    calcCompoundRoundEnemyHp,
    calcCompoundHpScale,
    calcCompoundBossMult,
    calcCompoundFill,
    calcCompoundTau,
    clampCompoundHit,
    estimateRecipeExpectedShotDamage,
} from './combat/damage_calc.js';
import {
    // [v15.4 · 02] 技能联动中枢（唯一技能管线 / 唯一反射与共鸣入口）
    runSkillPipeline,
    isSkillOriginDamage,
    consumeBurstOnMuzzle,
    handleCrystalParry,
    onSkillRoundStart,
    onEnemyTurnStart,
    onEnemyTurnEnd,
    onSkillPointOverflow,
    addOverclock,
    computeSkillCatalystMult,
    computeSkillCatalystBreakdown,
    estimateChamberDamage,
    getSkillSynergyTier,
    getSkillSynergyConfig,
} from './combat/skill_synergy.js';
import {
    computeAttrScalingProfile,
    getAttrVfxProfile,
    getCondensedMultiplier,
    PHYSICAL_ATTR_CAPS,
    readCappedAttrLayers,
} from './combat/attribute_scaling.js';
import { CollisionSystem } from './combat/collision.js';
import { resolveLaserTerrainRay, resolveProjectileTerrainHit } from './combat/crystal_terrain_system.js';
import { getLaserBeamWidth, traceEnemyContact } from './combat/collision_shapes.js';
import { recordCausalEvent } from './world_sim/campaign/causal_chronicle.js';
import { getUiBitmap, DEFENSE_ICON_MAP } from './bitmap_icons.js';
import { normalizePotionNode, validatePotionSpellTree } from './potion_nesting.js';
import { drawPotionOrb, drawPotionTower, drawWindCircle, drawWindBlade, drawStormCore } from './pixel/spell_entities.js';
import { captureEnemyDeathBody } from './pixel/enemy_render.js';
import { captureChamberBeforeCycle, beginChamberCycle, beginMechSwapAnim, MECH_SWAP_DURATION_MS } from './pixel/emplacement_reload.js';
import { isPixelArtMode } from './render/art_mode.js';
import * as EnemyGridTools from './entities/enemy.js';
// [Ver 17.2] 分阶专属强化 / 精炼专精词条 / 毒伤斐波那契（契约 A–E）。
// 命名空间导入：缩放引擎并行落地期间不会链接失败，缺函数时自动退化。
import * as AttrScalingV2 from './combat/attribute_scaling.js';

// ─────────────────────────────────────────────────────────────────────────────
// [Ver 17.2] 战斗侧属性 SSOT 读取层：全部从「子弹自身配方」解析，不再读全局符文共鸣
// ─────────────────────────────────────────────────────────────────────────────
const V172_ATTR_KEYS = Object.freeze(['pyro', 'cryo', 'lightning', 'bounce', 'pierce', 'scatter', 'venom', 'damage', 'multicast']);

/** 子弹分阶专属强化（契约 B）。引擎未就位时返回空对象，各处按 tier 0 保守处理。 */
function v172_perksOf(recipe) {
    if (typeof AttrScalingV2.resolveBulletAttrPerks === 'function') {
        try {
            const perks = AttrScalingV2.resolveBulletAttrPerks(recipe || {});
            if (perks && typeof perks === 'object') return perks;
        } catch (_) { /* 退化 */ }
    }
    return {};
}

/** 子弹精炼专精词条（契约 C）。优先引擎解析，其次直读落盘的 `_refinementMastery`。 */
function v172_affixesOf(recipe) {
    const r = (recipe && typeof recipe === 'object') ? recipe : {};
    if (typeof AttrScalingV2.resolveBulletRefinementAffixes === 'function') {
        try {
            const out = AttrScalingV2.resolveBulletRefinementAffixes(r);
            if (out && typeof out === 'object') return out;
        } catch (_) { /* 退化 */ }
    }
    const out = {};
    const mastery = r._refinementMastery;
    if (mastery && typeof mastery === 'object') {
        for (const key of V172_ATTR_KEYS) {
            const entry = mastery[key];
            if (!entry) continue;
            const level = Math.max(0, Math.min(4, Math.floor(Number(entry.level) || 0)));
            if (level <= 0) continue;
            out[key] = {
                level,
                affixId: entry.affixId || key,
                affixName: entry.affixName || '',
                desc: entry.desc || '',
                params: (entry.params && typeof entry.params === 'object') ? entry.params : {},
            };
        }
    }
    return out;
}

/** 毒层 → 毒伤本金（契约 D 斐波那契；引擎未就位时退化为恒等）。 */
function v172_venomLayersToDamage(layers) {
    const n = Math.max(0, Number(layers) || 0);
    if (n <= 0) return 0;
    if (typeof AttrScalingV2.calcVenomFibonacciDamage === 'function') {
        try {
            const v = Number(AttrScalingV2.calcVenomFibonacciDamage(n));
            if (Number.isFinite(v) && v > 0) return v;
        } catch (_) { /* 退化 */ }
    }
    return Math.floor(n);
}

/** 取词条等级（0..4）。 */
function v172_affixLevel(affixes, key) {
    const lv = Math.floor(Number(affixes?.[key]?.level) || 0);
    return Math.max(0, Math.min(4, lv));
}

const DEATH_BODY_CAPTURE_SCALE = 2;
const REFINE_ELEMENT_KEYS = Object.freeze(['pyro', 'cryo', 'lightning', 'venom']);

function _getRefineFormRank(config, formKey) {
    const raw = config?._refine?.forms?.[formKey]?.rank;
    const rank = Number(raw);
    return Number.isFinite(rank) && rank > 0 ? Math.min(3, Math.floor(rank)) : 0;
}

function _getBulletActiveElements(config) {
    if (!config || typeof config !== 'object') return [];
    return REFINE_ELEMENT_KEYS.filter(key => (Number(config[key]) || 0) > 0);
}

function _getCombatGridMetrics(game) {
    const bounds = typeof game?.sys_getCombatBounds === 'function'
        ? game.sys_getCombatBounds()
        : { left: Number.isFinite(game?.combatGridLeftX) ? game.combatGridLeftX : 0, right: Number.isFinite(game?.combatGridRightX) ? game.combatGridRightX : (game?.width || 360) };
    const cols = Math.max(1, Math.floor(Number(CONFIG?.gameplay?.enemyCols) || 6));
    const gridW = Math.max(1, (bounds.right - bounds.left) || game?.width || 360);
    const cellW = Number(game?.enemyWidth) > 0 ? game.enemyWidth : (gridW / cols);
    const cellH = Number(game?.enemyHeight) > 0 ? game.enemyHeight : cellW;
    const topY = Number.isFinite(game?.combatGridTopY) ? game.combatGridTopY : (cellH * 1.5);
    return { left: bounds.left, right: bounds.left + cols * cellW, cols, cellW, cellH, topY };
}

function _posToGridCell(game, x, y) {
    const m = _getCombatGridMetrics(game);
    const col = Math.max(0, Math.min(m.cols - 1, Math.floor(((Number(x) || 0) - m.left) / m.cellW)));
    const row = Math.max(0, Math.round(((Number(y) || 0) - m.topY) / m.cellH));
    const cx = typeof game?.sys_getCombatColumnCenterX === 'function'
        ? game.sys_getCombatColumnCenterX(col)
        : (m.left + (col + 0.5) * m.cellW);
    const cy = m.topY + row * m.cellH;
    return { col, row, x: cx, y: cy, width: m.cellW, height: m.cellH };
}

function _isEnemyFrozenState(enemy) {
    if (!enemy) return false;
    return enemy.isFrozen === true || enemy.isFrozenCurrentTurn === true || (Number(enemy.temp) || 0) <= -80;
}

function _isEnemyChilledOrFrozenState(enemy) {
    if (!enemy) return false;
    return _isEnemyFrozenState(enemy) || (Number(enemy.temp) || 0) <= -20;
}

function _pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function _windSegmentsIntersect(a, b, c, d) {
    if (!a || !b || !c || !d) return false;
    const cross = (p1, p2, p3) => (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
    if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
        Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) {
        return false;
    }
    return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}

function _windIsBowtie(anchors) {
    if (!Array.isArray(anchors) || anchors.length !== 4) return false;
    const p = anchors;
    return _windSegmentsIntersect(p[0], p[1], p[2], p[3]) ||
           _windSegmentsIntersect(p[1], p[2], p[3], p[0]);
}

function _windLineIntersection(a, b, c, d) {
    if (!a || !b || !c || !d) return null;
    const denom = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
    if (Math.abs(denom) < 0.001) return null;
    const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / denom;
    return new Vec2(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y));
}

function _windResolveBowtieCenter(anchors, host = null) {
    if (!Array.isArray(anchors) || anchors.length < 4) return null;
    const p = anchors;
    const checkInt = (a, b, c, d) =>
        typeof host?.checkLineIntersection === 'function'
            ? host.checkLineIntersection(a, b, c, d)
            : _windSegmentsIntersect(a, b, c, d);
    const getPt = (a, b, c, d) =>
        typeof host?.getLineIntersectionPoint === 'function'
            ? host.getLineIntersectionPoint(a, b, c, d)
            : _windLineIntersection(a, b, c, d);

    let intersection = null;
    if (checkInt(p[0], p[1], p[2], p[3])) {
        intersection = getPt(p[0], p[1], p[2], p[3]);
    } else if (checkInt(p[1], p[2], p[3], p[0])) {
        intersection = getPt(p[1], p[2], p[3], p[0]);
    }
    if (!intersection) {
        intersection = getPt(p[0], p[2], p[1], p[3])
            || getPt(p[0], p[1], p[2], p[3])
            || getPt(p[1], p[2], p[3], p[0]);
    }
    if (!intersection) {
        intersection = new Vec2(
            (p[0].x + p[1].x + p[2].x + p[3].x) / 4,
            (p[0].y + p[1].y + p[2].y + p[3].y) / 4
        );
    }
    return intersection;
}

function _findOrthogonalNeighbors(game, sourceEnemy) {
    if (!game || !sourceEnemy || !sourceEnemy.pos) return [];
    const m = _getCombatGridMetrics(game);
    const srcCell = _posToGridCell(game, sourceEnemy.pos.x, sourceEnemy.pos.y);
    const result = [];
    for (const other of (game.enemies || [])) {
        if (!other || other === sourceEnemy || !other.active || !other.pos) continue;
        const oCell = _posToGridCell(game, other.pos.x, other.pos.y);
        const manhattan = Math.abs(oCell.col - srcCell.col) + Math.abs(oCell.row - srcCell.row);
        if (manhattan === 1) {
            result.push(other);
            continue;
        }
        // 多格怪/轻微偏移容错：横向或纵向相邻 1 格内
        const dx = Math.abs(other.pos.x - sourceEnemy.pos.x);
        const dy = Math.abs(other.pos.y - sourceEnemy.pos.y);
        const halfW = ((sourceEnemy.width || m.cellW) + (other.width || m.cellW)) * 0.5;
        const halfH = ((sourceEnemy.height || m.cellH) + (other.height || m.cellH)) * 0.5;
        const horizAdj = dx <= halfW + m.cellW * 0.35 && dy <= Math.max(m.cellH * 0.45, halfH * 0.45);
        const vertAdj = dy <= halfH + m.cellH * 0.35 && dx <= Math.max(m.cellW * 0.45, halfW * 0.45);
        if (horizAdj || vertAdj) result.push(other);
    }
    return result;
}

function _findNearbyNeighbors(game, sourceEnemy, maxDistCells = 1.65) {
    if (!game || !sourceEnemy || !sourceEnemy.pos) return [];
    const m = _getCombatGridMetrics(game);
    const maxPx = Math.max(m.cellW, m.cellH) * maxDistCells;
    return (game.enemies || [])
        .filter(other => other && other !== sourceEnemy && other.active && other.pos)
        .map(other => ({ other, dist: Math.hypot(other.pos.x - sourceEnemy.pos.x, other.pos.y - sourceEnemy.pos.y) }))
        .filter(item => item.dist <= maxPx + ((item.other.width || m.cellW) * 0.35))
        .sort((a, b) => a.dist - b.dist)
        .map(item => item.other);
}

function _stripEnemyShieldLayer(enemy) {
    if (!enemy) return false;
    if ((enemy.shieldCharges || 0) > 0) {
        enemy.shieldCharges = Math.max(0, enemy.shieldCharges - 1);
        return true;
    }
    if ((enemy.wardBarrier || 0) > 0) {
        enemy.wardBarrier = Math.max(0, enemy.wardBarrier - 1);
        return true;
    }
    if ((enemy.radiantAegis || 0) > 0) {
        const step = Math.max(1, Math.ceil((enemy.radiantAegisMax || enemy.radiantAegis) * 0.25));
        enemy.radiantAegis = Math.max(0, enemy.radiantAegis - step);
        return true;
    }
    if ((enemy.livingArmorHp || 0) > 0) {
        const step = Math.max(1, Math.ceil((enemy.livingArmorMax || enemy.livingArmorHp) * 0.25));
        enemy.livingArmorHp = Math.max(0, enemy.livingArmorHp - step);
        return true;
    }
    return false;
}

function _isGridPullEligibleSafe(enemy) {
    if (typeof EnemyGridTools?.isGridPullEligibleEnemy === 'function') {
        return !!EnemyGridTools.isGridPullEligibleEnemy(enemy);
    }
    return !!(
        enemy &&
        enemy.active &&
        enemy.type !== 'boss' &&
        (enemy.gridCols || 1) === 1 &&
        (enemy.gridRows || 1) === 1 &&
        !enemy.isLarge
    );
}

function _allocateVortexGridSlotsSafe(game, enemiesToPull, centerX, centerY) {
    if (typeof EnemyGridTools?.allocateVortexGridSlots === 'function') {
        const res = EnemyGridTools.allocateVortexGridSlots(game, enemiesToPull, centerX, centerY);
        if (res instanceof Map) return res;
        if (Array.isArray(res)) {
            const m = new Map();
            for (const item of res) {
                if (item?.enemy) m.set(item.enemy, item);
            }
            return m;
        }
    }
    // 安全容错回退：严格不叠格、不越界、不下拉、Boss/多格怪不位移
    const m = _getCombatGridMetrics(game);
    const eligible = (enemiesToPull || []).filter(e => _isGridPullEligibleSafe(e));
    const pullSet = new Set(eligible);
    const occupied = new Set();
    for (const e of (game?.enemies || [])) {
        if (!e || !e.active || !e.pos || pullSet.has(e)) continue;
        const cCols = Math.max(1, Math.round(e.gridCols || ((e.width || m.cellW) / m.cellW) || 1));
        const cRows = Math.max(1, Math.round(e.gridRows || ((e.height || m.cellH) / m.cellH) || 1));
        const baseCell = _posToGridCell(game, e.pos.x, e.pos.y);
        const startC = Math.max(0, baseCell.col - Math.floor((cCols - 1) / 2));
        const startR = Math.max(0, baseCell.row - Math.floor((cRows - 1) / 2));
        for (let r = startR; r < startR + cRows; r++) {
            for (let c = startC; c < Math.min(m.cols, startC + cCols); c++) {
                occupied.add(`${c},${r}`);
            }
        }
    }
    const targetCell = _posToGridCell(game, centerX, centerY);
    const sorted = eligible
        .map(e => ({ e, orig: _posToGridCell(game, e.pos.x, e.pos.y), dist: Math.hypot(e.pos.x - centerX, e.pos.y - centerY) }))
        .sort((a, b) => a.dist - b.dist);
    const slotMap = new Map();
    for (const { e, orig } of sorted) {
        let best = null;
        let bestScore = Infinity;
        const maxRow = orig.row;
        const minRow = Math.max(0, Math.min(maxRow, targetCell.row - 2));
        for (let r = minRow; r <= maxRow; r++) {
            for (let c = 0; c < m.cols; c++) {
                const key = `${c},${r}`;
                if (occupied.has(key)) continue;
                const cx = typeof game?.sys_getCombatColumnCenterX === 'function'
                    ? game.sys_getCombatColumnCenterX(c)
                    : (m.left + (c + 0.5) * m.cellW);
                const cy = m.topY + r * m.cellH;
                const d = Math.hypot(cx - centerX, cy - centerY);
                if (d < bestScore) {
                    bestScore = d;
                    best = { col: c, row: r, x: cx, y: cy, origCol: orig.col, origRow: orig.row, origX: orig.x, origY: orig.y, moved: (c !== orig.col || r !== orig.row) };
                }
            }
        }
        if (!best) {
            best = { col: orig.col, row: orig.row, x: orig.x, y: orig.y, origCol: orig.col, origRow: orig.row, origX: orig.x, origY: orig.y, moved: false };
        }
        occupied.add(`${best.col},${best.row}`);
        slotMap.set(e, best);
    }
    return slotMap;
}

function _applyVortexPullVisualSafe(enemy, cx, cy, pullRatio = 0.45) {
    if (!enemy || !enemy.active || !_isGridPullEligibleSafe(enemy)) return false;
    if (typeof EnemyGridTools?.applyVortexPullVisual === 'function') {
        return !!EnemyGridTools.applyVortexPullVisual(enemy, cx, cy, pullRatio);
    }
    const r = Math.max(0, Math.min(0.65, Number(pullRatio) || 0));
    enemy._vortexPullX = (cx - (enemy.pos?.x || 0)) * r;
    enemy._vortexPullY = (cy - (enemy.pos?.y || 0)) * r;
    return true;
}

function _commitVortexGridSnapSafe(enemy, slot) {
    if (!enemy) return false;
    if (typeof EnemyGridTools?.commitVortexGridSnap === 'function') {
        return !!EnemyGridTools.commitVortexGridSnap(enemy, slot);
    }
    enemy._vortexPullX = 0;
    enemy._vortexPullY = 0;
    if (!slot || !enemy.active || !_isGridPullEligibleSafe(enemy)) return false;
    if (enemy.pos) {
        enemy.pos.x = slot.x;
        enemy.pos.y = slot.y;
    }
    enemy.dropTargetY = slot.y;
    enemy._snapTargetX = slot.x;
    enemy._snapTargetY = slot.y;
    enemy._snapLerpTimer = 0;
    return true;
}

function projectileDamageType(config, isBounceHit, isPierceHit) {
    if (config._damageTypeOverride) return config._damageTypeOverride;
    if (isBounceHit) return 'bounce';
    if (isPierceHit) return 'pierce';
    if (_getRefineFormRank(config, 'prism') > 0 && _getBulletActiveElements(config).length >= 2) return 'prism';
    if (config.pyro > 0 || _getRefineFormRank(config, 'solar') > 0) return 'pyro';
    if (config.cryo > 0 || _getRefineFormRank(config, 'permafrost') > 0) return 'cryo';
    if (config.lightning > 0 || _getRefineFormRank(config, 'tesla') > 0) return 'lightning';
    if (config.wind > 0 || _getRefineFormRank(config, 'wind') > 0) return 'wind';
    if (config.isLaser || config.laser > 0) return 'laser';
    if (config.venom > 0 || _getRefineFormRank(config, 'plague') > 0) return 'venom';
    if (config.type === 'flying_sword' || _getRefineFormRank(config, 'sword') > 0) return 'flying_sword';
    if (config.isScatterChild || config._isClusterChild || _getRefineFormRank(config, 'cluster') > 0) return 'scatter';
    return 'damage';
}

function immutableDeathBitmap(source) {
    if (!source?.width || !source?.height) return null;
    const canvas = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(source.width, source.height)
        : document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0);
    return canvas;
}

/**
 * 致死时只保留原体的无读数位图和世界尺寸，供像素死亡动作断壳。
 * 位图模式不额外捕捉，旧调用缺少 capture 时继续走尺寸 fallback。
 */
function buildDeathSourceSnapshot(enemy, supplied = null) {
    const source = supplied || {};
    const snapshot = {
        baseArchetype: source.baseArchetype || enemy.baseArchetype || null,
        bossType: source.bossType || enemy.bossType || null,
        width: Number(source.width) || enemy.width || null,
        height: Number(source.height) || enemy.height || null,
        isFrozen: source.isFrozen ?? (!!enemy.isFrozen || enemy.temp <= -80),
        temp: Number.isFinite(source.temp) ? source.temp : (Number.isFinite(enemy.temp) ? enemy.temp : 0),
        captureCanvas: source.captureCanvas || null,
        bodyWidth: Number(source.bodyWidth) || null,
        bodyHeight: Number(source.bodyHeight) || null,
    };
    if (!snapshot.captureCanvas && isPixelArtMode()) {
        try {
            const capture = captureEnemyDeathBody(enemy, DEATH_BODY_CAPTURE_SCALE);
            if (capture?.canvas?.width > 0 && capture?.canvas?.height > 0) {
                snapshot.captureCanvas = immutableDeathBitmap(capture.canvas);
                snapshot.bodyWidth = capture.worldWidth;
                snapshot.bodyHeight = capture.worldHeight;
            }
        } catch (error) {
            console.warn('[DeathFX] body capture unavailable; using size fallback', error);
        }
    }
    return Object.freeze(snapshot);
}

// spawn_addScore applies the current score multiplier and then adds a 0.2 combo step.
// Keep quarter steps exact instead of compounding its one-decimal display rounding.
function awardKillScore(game, enemy) {
    const before = game.scoreMultiplier || 1;
    game.spawn_addScore(enemy.maxHp, enemy);
    if (hasRelic(game, 'stars_shines')) {
        game.scoreMultiplier = before + 0.25;
        game.ui_updateMultiplierUI?.();
    }
}

// 只读取列效果，不把符文元素写回配方。未绑定弹槽的法术和环境伤害不吃第一列。
function shotColumnBonuses(game, config) {
    const slot = config.slotIndex;
    if (!Number.isInteger(slot) || slot < 0 || slot >= MAGAZINE_SIZE || !Array.isArray(game.runeGrid)) return null;
    return calcRuneColumnBonusesForBullet(game.runeGrid, slot, config);
}

export const combat_system = {
// [已迁移至 src/combat/damage_calc.js] combat_calculatePlayerExpectedDamage
    // DDA 核心算法 —— 通过文件底部的 Object.assign(combat_system, DamageCalc) 注入

// [已迁移至 src/combat/damage_calc.js] combat_reportDamage
    // 汇报伤害 —— 通过文件底部的 Object.assign(combat_system, DamageCalc) 注入

/**
     * @method combat_createFloatingText
     * @description 兼容旧代码的浮动文字方法
     */
    combat_createFloatingText(x, y, text, color) {
        this.spawn_createFloatingText(x, y, text, color);
    },

    /**
     * [Ver 17.2] 毒素扩散：入参为「毒伤数值」（不再是层数）。
     * 毒伤以 venomDamage 为权威计量，扩散时按目标均分毒伤本金，绝不把伤害二次折算成层数。
     */
    combat_spreadVenomStacks(sourceEnemy, targets, totalStacks) {
        const amountToSpread = Math.max(0, Math.floor(totalStacks || 0));
        const validTargets = (targets || []).filter(target =>
            target &&
            target !== sourceEnemy &&
            target.active &&
            (typeof target.applyVenomDamage === 'function' || typeof target.applyVenom === 'function')
        );
        if (amountToSpread <= 0 || validTargets.length <= 0) return 0;

        const baseAmount = Math.floor(amountToSpread / validTargets.length);
        let remainder = amountToSpread % validTargets.length;
        let applied = 0;

        validTargets.forEach(target => {
            const amount = baseAmount + (remainder > 0 ? 1 : 0);
            if (remainder > 0) remainder -= 1;
            if (amount <= 0) return;

            if (typeof target.applyVenomDamage === 'function') target.applyVenomDamage(amount);
            else target.applyVenom(amount);
            applied += amount;
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(target.pos.x, target.pos.y - 32, `☠️+${amount}`, '#86efac', 11);
            }
        });

        return applied;
    },

    // @perf-impact: 药剂法术释放反馈 - 复用既有粒子、飞剑、闪电与冲击波入口，受 CONFIG.performance 现有预算限制。
    combat_activatePotionSpell() {
        if (this.phase !== 'combat' || this.isEnemyTurn) return;
        const unlocked = this.potionAlchemyUnlocked !== false;
        if (!unlocked) return;

        const prepared = this.preparedPotionSpell;
        if (!prepared || (prepared.charges || 0) <= 0) {
            showToast('药剂槽为空。');
            return;
        }

        const potionDef = (POTION_SPELL_DB || []).find(p => p.id === prepared.potionId);
        if (!potionDef) {
            showToast('未知药剂，无法释放。');
            return;
        }

        const applied = this.combat_applyPotionSpell(potionDef, prepared);
        if (!applied) return;
        if (hasRelic(this, 'relic_sage_apothecary')) {
            this._potionCastDamageBuffRound = this.round;
            this._potionNextShotAttrBoost = 2;
        }

        prepared.charges = Math.max(0, (Number(prepared.charges) || 0) - 1);
        if (!Array.isArray(this.knownPotionSpellIds)) this.knownPotionSpellIds = [];
        if (!this.knownPotionSpellIds.includes(potionDef.id)) this.knownPotionSpellIds.push(potionDef.id);

        this.ui?.updateSkillBar?.(this.skillPoints || 0, this.activeSkills || []);
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

    combat_getPotionVfxProfile(potionDef) {
        const raw = potionDef?.vfxProfile || {};
        return {
            spellType: potionDef?.spellType || 'burst',
            formId: potionDef?.formId || 'bottle',
            nestingMode: potionDef?.nestingMode || 'shatter',
            slotType: potionDef?.slotType || raw.slotType || null,
            targetMode: raw.targetMode || 'cluster_center',
            shatterStyle: raw.shatterStyle || 'blast',
            trailMode: raw.trailMode || raw.burstMode || 'spark',
            burstMode: raw.burstMode || raw.trailMode || 'spark',
            label: raw.label || potionDef?.name || '药剂碎裂',
            radius: Number.isFinite(raw.radius) ? raw.radius : 92,
        };
    },

    combat_resolvePotionVfxPoint(targets = [], opts = {}) {
        if (opts.point && Number.isFinite(opts.point.x) && Number.isFinite(opts.point.y)) {
            return { x: opts.point.x, y: opts.point.y };
        }

        const targetMode = opts.targetMode || 'cluster_center';
        if (targetMode === 'ammo_socket') {
            return { x: this.width / 2, y: Math.max(80, this.height - 82) };
        }

        const list = (Array.isArray(targets) ? targets : [targets]).filter(e => e && e.pos);
        if (list.length <= 0) {
            return { x: this.width / 2, y: Math.max(90, this.height * 0.32) };
        }

        if (targetMode === 'primary_enemy' || targetMode === 'selected_targets') {
            return { x: list[0].pos.x, y: list[0].pos.y };
        }

        const sum = list.reduce((acc, e) => {
            acc.x += e.pos.x;
            acc.y += e.pos.y;
            return acc;
        }, { x: 0, y: 0 });
        return { x: sum.x / list.length, y: sum.y / list.length };
    },

    combat_getPotionVfxBudget(targetMode = 'cluster_center') {
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        const isAmmo = targetMode === 'ammo_socket';
        return {
            quality,
            isLow,
            isMid,
            trailCount: isAmmo ? (isLow ? 2 : (isMid ? 3 : 4)) : (isLow ? 3 : (isMid ? 5 : 7)),
            radialCount: isLow ? 5 : (isMid ? 8 : 12),
            accentCount: isLow ? 2 : (isMid ? 4 : 6),
            targetLimit: isLow ? 3 : (isMid ? 5 : 8),
            boltCount: isLow ? 0 : (isMid ? 1 : 2),
        };
    },

    combat_spawnPotionVfxParticle(x, y, color, mode = 'spark', opts = {}) {
        const p = this.spawn_createParticle?.(x, y, color, mode);
        if (!p) return null;

        if (p.vel) {
            if (Number.isFinite(opts.vx) || Number.isFinite(opts.vy)) {
                p.vel.x = Number.isFinite(opts.vx) ? opts.vx : 0;
                p.vel.y = Number.isFinite(opts.vy) ? opts.vy : 0;
            } else if (Number.isFinite(opts.angle) || Number.isFinite(opts.speed)) {
                const angle = Number.isFinite(opts.angle) ? opts.angle : Math.random() * Math.PI * 2;
                const speed = Number.isFinite(opts.speed) ? opts.speed : 1;
                p.vel.x = Math.cos(angle) * speed;
                p.vel.y = Math.sin(angle) * speed;
            }
        }

        if (Number.isFinite(opts.sizeMult)) p.size *= opts.sizeMult;
        if (Number.isFinite(opts.life)) p.life = opts.life;
        if (Number.isFinite(opts.decay)) p.decay = opts.decay;
        if (Number.isFinite(opts.gravity)) p.gravity = opts.gravity;
        if (Number.isFinite(opts.drag)) p.drag = opts.drag;
        if (opts.scale) p.scale = opts.scale;
        return p;
    },

    combat_emitPotionRadialParticles(point, color, mode, count, opts = {}) {
        const total = Math.max(0, Math.floor(count || 0));
        if (total <= 0) return;

        const spawnRadius = Math.max(0, Number(opts.spawnRadius) || 0);
        const speed = Math.max(0, Number(opts.speed) || 1.5);
        const jitter = Number.isFinite(opts.jitter) ? opts.jitter : 0.28;
        const startAngle = Number.isFinite(opts.startAngle) ? opts.startAngle : Math.random() * Math.PI * 2;

        for (let i = 0; i < total; i++) {
            const angle = startAngle + (i / total) * Math.PI * 2 + (Math.random() - 0.5) * jitter;
            const x = point.x + Math.cos(angle) * spawnRadius;
            const y = point.y + Math.sin(angle) * spawnRadius;
            const dir = opts.inward ? angle + Math.PI : angle;
            this.combat_spawnPotionVfxParticle(x, y, color, mode, {
                angle: dir,
                speed: speed * (0.75 + Math.random() * 0.5),
                sizeMult: opts.sizeMult ?? (0.8 + Math.random() * 0.45),
                life: opts.life,
                decay: opts.decay,
                gravity: opts.gravity,
                drag: opts.drag,
                scale: opts.scale,
            });
        }
    },

    combat_emitPotionArcingTrail(profile, origin, point, color, targetMode) {
        let bottleSample = null;
        const budget = this.combat_getPotionVfxBudget(targetMode);
        const styleLift = profile.spellType === 'construct' ? 0.24 : (profile.spellType === 'status' ? 0.42 : 0.34);
        const arcLift = Math.min(140, Math.max(34, Math.abs(origin.y - point.y) * styleLift));
        const sideDrift = profile.shatterStyle === 'collapse_ring' ? -18 : (profile.shatterStyle === 'mark' ? 12 : 0);

        for (let i = 0; i < budget.trailCount; i++) {
            const t = (i + 1) / (budget.trailCount + 1);
            const cx = (origin.x + point.x) / 2 + sideDrift * Math.sin(t * Math.PI);
            const cy = Math.min(origin.y, point.y) - arcLift;
            const x = (1 - t) * (1 - t) * origin.x + 2 * (1 - t) * t * cx + t * t * point.x;
            const y = (1 - t) * (1 - t) * origin.y + 2 * (1 - t) * t * cy + t * t * point.y;
            const dx = point.x - origin.x;
            const dy = point.y - origin.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const particle = this.combat_spawnPotionVfxParticle(x, y, color, profile.trailMode, {
                vx: (dx / len) * (0.55 + t * 0.65) + (Math.random() - 0.5) * 0.35,
                vy: (dy / len) * (0.55 + t * 0.65) - 0.45 + (Math.random() - 0.5) * 0.25,
                sizeMult: 0.7 + t * 0.55,
                drag: profile.spellType === 'status' ? 0.94 : undefined,
            });
            if (i === Math.floor(budget.trailCount / 2)) bottleSample = particle;
        }
        return bottleSample;
    },

    combat_emitPotionTargetAccents(profile, targets, color, targetMode) {
        if (targetMode === 'ammo_socket') return;
        const list = (Array.isArray(targets) ? targets : [targets]).filter(e => e && e.active && e.pos);
        if (list.length <= 0) return;

        const budget = this.combat_getPotionVfxBudget(targetMode);
        const seen = new Set();
        const limited = [];
        for (const target of list) {
            if (seen.has(target)) continue;
            seen.add(target);
            limited.push(target);
            if (limited.length >= budget.targetLimit) break;
        }

        const mode = profile.shatterStyle === 'mist_bloom' ? profile.burstMode : profile.trailMode;
        const perTarget = profile.spellType === 'status' && !budget.isLow ? 2 : 1;
        limited.forEach((target, index) => {
            for (let i = 0; i < perTarget; i++) {
                const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.8 + index * 0.08;
                this.combat_spawnPotionVfxParticle(
                    target.pos.x + (Math.random() - 0.5) * Math.max(10, target.width || 24) * 0.45,
                    target.pos.y + (Math.random() - 0.5) * Math.max(10, target.height || 24) * 0.38,
                    color,
                    mode,
                    {
                        angle,
                        speed: profile.spellType === 'status' ? 1.0 : 2.2,
                        sizeMult: profile.spellType === 'construct' ? 0.85 : 1.05,
                        gravity: profile.spellType === 'status' ? -0.02 : undefined,
                    }
                );
            }
        });
    },

    combat_emitPotionShortBolts(point, count, radius = 46) {
        if (!this.lightningBolts) this.lightningBolts = [];
        const budget = CONFIG.performance[this.perfQualityLevel || 'high'] || CONFIG.performance.high;
        const total = Math.max(0, Math.floor(count || 0));

        for (let i = 0; i < total; i++) {
            if (this.lightningBolts.length >= budget.lightningLimit) return;
            const angle = -Math.PI / 2 + (i - (total - 1) / 2) * 0.72 + (Math.random() - 0.5) * 0.25;
            const inner = Math.max(14, radius * 0.25);
            const outer = Math.max(28, radius);
            this.lightningBolts.push(new LightningBolt(
                point.x + Math.cos(angle) * inner,
                point.y + Math.sin(angle) * inner,
                point.x + Math.cos(angle) * outer,
                point.y + Math.sin(angle) * outer
            ));
        }
    },

    combat_playPotionShatterVFX(profile, targets, ctx) {
        const { point, origin, color, radius, intensity, targetMode } = ctx;
        const budget = this.combat_getPotionVfxBudget(targetMode);
        const dx = point.x - origin.x;
        const dy = point.y - origin.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const impactDirection = { x: dx / len, y: dy / len };
        const explosion = (extra = {}) => {
            if (typeof this.spawn_createProjectileExplosion !== 'function') return false;
            this.spawn_createProjectileExplosion(point.x, point.y, {
                waveColor: color,
                particleColor: color,
                particleMode: profile.burstMode,
            }, {
                radius,
                intensity,
                impactDirection,
                ...extra,
            });
            return true;
        };

        const emitChromaticTension = (ringScale = 0.86) => {
            this.spawn_createAssimilationWave?.(point.x, point.y, color, {
                maxRadius: Math.max(44, radius * ringScale),
                intensity: Math.min(1.15, intensity * 0.85),
                growthSpeed: 3.6,
                fadeSpeed: 0.055,
            });
            if (!budget.isLow) {
                this.combat_emitPotionRadialParticles(point, '#fef9c3', 'spark', Math.max(3, Math.ceil(budget.accentCount * 0.85)), {
                    spawnRadius: 10,
                    speed: 2.8,
                    sizeMult: 0.78,
                    gravity: 0.01,
                    drag: 0.92,
                });
                this.combat_emitPotionRadialParticles(point, color, 'line', budget.isMid ? 4 : 6, {
                    spawnRadius: Math.max(14, radius * 0.2),
                    speed: 1.9,
                    life: 0.34,
                    scale: { x: 16, y: 0.5 },
                });
            }
        };

        if (profile.shatterStyle === 'seal') {
            this.spawn_createAssimilationPulse?.(point.x, point.y, color, {
                isMutation: true,
                isMirror: false,
            });
            this.combat_emitPotionRadialParticles(point, color, 'spark', budget.radialCount, {
                spawnRadius: budget.isLow ? 10 : 16,
                speed: 1.2,
                sizeMult: 0.72,
                gravity: -0.04,
            });
            if (!budget.isLow) {
                this.combat_emitPotionRadialParticles(point, color, 'line', budget.isMid ? 3 : 5, {
                    spawnRadius: 20,
                    speed: 0.25,
                    sizeMult: 0.8,
                    life: 0.42,
                    scale: { x: budget.isMid ? 16 : 22, y: 0.55 },
                });
            }
            emitChromaticTension(0.75);
            return;
        }

        if (profile.shatterStyle === 'mist_bloom') {
            explosion({ intensity: intensity * 0.78 });
            const mistMode = profile.burstMode === 'venom' ? 'venom' : 'mist';
            this.combat_emitPotionRadialParticles(point, color, mistMode, budget.radialCount + (budget.isLow ? 0 : 3), {
                spawnRadius: Math.max(14, radius * 0.18),
                speed: profile.burstMode === 'venom' ? 0.9 : 1.2,
                sizeMult: profile.burstMode === 'venom' ? 0.9 : 1.25,
                gravity: profile.burstMode === 'venom' ? -0.05 : 0.0,
                drag: 0.96,
            });
            emitChromaticTension(0.92);
            return;
        }

        if (profile.shatterStyle === 'mark') {
            this.spawn_createAssimilationWave?.(point.x, point.y, color, {
                maxRadius: Math.max(46, radius * 0.72),
                intensity: 0.82,
                growthSpeed: 3.4,
                fadeSpeed: 0.052,
            });
            this.combat_emitPotionRadialParticles(point, color, 'spark', budget.radialCount, {
                spawnRadius: 8,
                speed: 2.2,
                sizeMult: 0.72,
                gravity: 0.02,
            });
            this.combat_emitPotionShortBolts(point, budget.boltCount, radius * 0.72);
            emitChromaticTension(0.7);
            return;
        }

        if (profile.shatterStyle === 'shard_sigil') {
            this.spawn_createAssimilationWave?.(point.x, point.y, color, {
                maxRadius: Math.max(48, radius),
                intensity: 0.78,
                growthSpeed: 3.2,
                fadeSpeed: 0.05,
            });
            this.combat_emitPotionRadialParticles(point, color, 'shard', budget.radialCount, {
                spawnRadius: Math.max(18, radius * 0.28),
                speed: 1.8,
                sizeMult: 0.72,
                gravity: 0.16,
                drag: 0.92,
            });
            if (!budget.isLow) {
                this.combat_emitPotionRadialParticles(point, color, 'line', budget.isMid ? 4 : 6, {
                    spawnRadius: Math.max(24, radius * 0.34),
                    speed: 0.18,
                    life: 0.38,
                    scale: { x: 18, y: 0.5 },
                });
            }
            emitChromaticTension(0.84);
            return;
        }

        if (profile.shatterStyle === 'collapse_ring') {
            if (typeof this.spawn_createImpactWave === 'function') {
                this.spawn_createImpactWave(point.x, point.y, color, {
                    radius,
                    maxRadius: Math.max(72, radius),
                    damageRadius: radius,
                    coverageRing: true,
                    intensity: intensity * 0.88,
                });
            } else {
                explosion({ intensity: intensity * 0.85 });
            }
            this.spawn_createAssimilationWave?.(point.x, point.y, color, {
                maxRadius: Math.max(54, radius * 0.72),
                intensity: 0.9,
                growthSpeed: 4.2,
                fadeSpeed: 0.06,
            });
            this.combat_emitPotionRadialParticles(point, color, 'mist', budget.radialCount, {
                spawnRadius: Math.max(28, radius * 0.42),
                speed: 2.1,
                inward: true,
                sizeMult: 1.05,
                drag: 0.9,
            });
            this.combat_emitPotionRadialParticles(point, color, 'spark', Math.ceil(budget.accentCount * 0.8), {
                spawnRadius: 10,
                speed: 2.6,
                gravity: 0.0,
            });
            emitChromaticTension(0.95);
            return;
        }

        if (profile.shatterStyle === 'overload_blast') {
            explosion({ intensity: intensity * 1.22, isOvercharge: true });
            this.combat_emitPotionRadialParticles(point, color, 'ember', budget.radialCount, {
                spawnRadius: 12,
                speed: 2.4,
                gravity: -0.08,
                sizeMult: 1.1,
            });
            this.combat_emitPotionShortBolts(point, budget.boltCount + (budget.isLow ? 0 : 1), radius * 0.62);
            emitChromaticTension(1.0);
            return;
        }

        if (!explosion()) {
            this.spawn_createShockwave?.(point.x, point.y, color);
        }
        emitChromaticTension(0.9);
        if (!budget.isLow) {
            this.combat_emitPotionRadialParticles(point, color, profile.burstMode, budget.accentCount, {
                spawnRadius: 12,
                speed: 1.8,
                sizeMult: 0.9,
            });
        }
    },

    // @perf-impact: 药瓶碎裂法术表现 - 单次释放的短生命周期粒子/冲击波，按画质截断残影、命中点法术图案与短电弧数量，并复用 CONFIG.performance 现有预算。
    combat_playPotionBottleVFX(potionDef, targets = [], opts = {}) {
        const profile = this.combat_getPotionVfxProfile(potionDef);
        const color = opts.color || potionDef?.color || '#f8fafc';
        const targetMode = opts.targetMode || profile.targetMode;
        const point = this.combat_resolvePotionVfxPoint(targets, { ...opts, targetMode });
        const origin = opts.origin || { x: this.width / 2, y: Math.max(80, this.height - 82) };
        const radius = Number.isFinite(opts.radius) ? opts.radius : profile.radius;
        const intensity = Math.max(0.45, Math.min(1.7, opts.intensity || (profile.spellType === 'burst' ? 1.15 : 0.9)));

        if (typeof this.spawn_createSkillIgnition === 'function') {
            this.spawn_createSkillIgnition(origin.x, origin.y, color, {
                skillTier: 'premium',
                intensity: targetMode === 'ammo_socket' ? 0.62 : 0.72,
                radius: targetMode === 'ammo_socket' ? 24 : 30,
                withShockwave: false,
            });
        }

        const bottleSample = this.combat_emitPotionArcingTrail(profile, origin, point, color, targetMode);
        if (this.pixelArtMode && bottleSample) bottleSample.potionBottle = true;
        this.combat_playPotionShatterVFX(profile, targets, { point, origin, color, radius, intensity, targetMode });
        this.combat_emitPotionTargetAccents(profile, targets, color, targetMode);

        if (typeof this.spawn_createFloatingText === 'function' && profile.label) {
            this.spawn_createFloatingText(point.x, point.y - 34, profile.label, color, 12);
        }
        if (opts.shakeMs && typeof this.ui_triggerScreenShake === 'function') {
            this.ui_triggerScreenShake(opts.shakeMs);
        }

        return point;
    },

    combat_buildSpellFormVfxContext(profile, spellDef, targets = [], opts = {}) {
        const color = opts.color || spellDef?.color || '#f8fafc';
        const targetMode = opts.targetMode || profile.targetMode || 'cluster_center';
        const point = this.combat_resolvePotionVfxPoint(targets, { ...opts, targetMode });
        const origin = opts.origin || { x: this.width / 2, y: Math.max(80, this.height - 82) };
        const radius = Number.isFinite(opts.radius) ? opts.radius : profile.radius;
        const intensity = Math.max(0.45, Math.min(1.7, opts.intensity || (profile.spellType === 'burst' ? 1.1 : 0.85)));
        return {
            point,
            origin,
            color,
            radius,
            intensity,
            targetMode,
            budget: this.combat_getPotionVfxBudget(targetMode),
        };
    },

    combat_emitSpellFormCastCue(profile, ctx) {
        if (typeof this.spawn_createSkillIgnition !== 'function') return;
        const isBeamLike = profile.formId === 'beam' || profile.formId === 'sweeping_laser';
        this.spawn_createSkillIgnition(ctx.origin.x, ctx.origin.y, ctx.color, {
            skillTier: 'premium',
            intensity: isBeamLike ? 0.54 : 0.64,
            radius: isBeamLike ? 22 : 28,
            withShockwave: false,
        });
    },

    combat_emitSpellFormLabel(profile, ctx, offset = 32) {
        if (typeof this.spawn_createFloatingText === 'function' && profile.label) {
            this.spawn_createFloatingText(ctx.point.x, ctx.point.y - offset, profile.label, ctx.color, 12);
        }
    },

    combat_resolveSpellReleaseProfile(profile, preferred = null) {
        const releaseProfile = { ...profile };
        if (preferred) releaseProfile.shatterStyle = preferred;
        if (!releaseProfile.shatterStyle || releaseProfile.shatterStyle === 'seal') {
            releaseProfile.shatterStyle = releaseProfile.spellType === 'status'
                ? 'mist_bloom'
                : (releaseProfile.spellType === 'construct' ? 'shard_sigil' : 'blast');
        }
        return releaseProfile;
    },

    combat_playSpellOrbVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        const targetMode = ctx.targetMode;
        this.combat_emitPotionArcingTrail(profile, ctx.origin, ctx.point, ctx.color, targetMode);

        const shellCount = ctx.budget.isLow ? 3 : (ctx.budget.isMid ? 5 : 7);
        this.combat_emitPotionRadialParticles(ctx.point, ctx.color, profile.trailMode, shellCount, {
            spawnRadius: Math.max(18, ctx.radius * 0.24),
            speed: 0.55,
            inward: true,
            sizeMult: 0.72,
            drag: 0.94,
        });
        if (!ctx.budget.isLow) {
            this.combat_emitPotionRadialParticles(ctx.point, ctx.color, 'line', ctx.budget.isMid ? 3 : 5, {
                spawnRadius: Math.max(22, ctx.radius * 0.3),
                speed: 0.16,
                life: 0.44,
                scale: { x: ctx.budget.isMid ? 14 : 20, y: 0.52 },
            });
        }

        this.spawn_createAssimilationWave?.(ctx.point.x, ctx.point.y, ctx.color, {
            maxRadius: Math.max(44, ctx.radius * 0.58),
            intensity: 0.62,
            growthSpeed: 2.8,
            fadeSpeed: 0.056,
        });
        const releaseProfile = this.combat_resolveSpellReleaseProfile(profile);
        this.combat_playPotionShatterVFX(releaseProfile, targets, ctx);
        this.combat_emitSpellFormLabel(profile, ctx, 34);
        return ctx.point;
    },

    combat_playSpellMineVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        this.spawn_createAssimilationWave?.(ctx.point.x, ctx.point.y, ctx.color, {
            maxRadius: Math.max(42, ctx.radius * 0.48),
            intensity: 0.5,
            growthSpeed: 2.1,
            fadeSpeed: 0.066,
        });

        const glyphCount = ctx.budget.isLow ? 3 : (ctx.budget.isMid ? 5 : 7);
        this.combat_emitPotionRadialParticles(ctx.point, ctx.color, 'line', glyphCount, {
            spawnRadius: Math.max(18, ctx.radius * 0.28),
            speed: 0.12,
            life: 0.46,
            scale: { x: 14, y: 0.5 },
        });
        this.combat_emitPotionRadialParticles(ctx.point, ctx.color, profile.burstMode, ctx.budget.accentCount, {
            spawnRadius: Math.max(10, ctx.radius * 0.18),
            speed: 1.1,
            inward: true,
            sizeMult: 0.78,
            drag: 0.9,
        });

        const releaseStyle = profile.spellType === 'status' ? 'mist_bloom' : (profile.spellType === 'construct' ? 'shard_sigil' : 'blast');
        const releaseProfile = this.combat_resolveSpellReleaseProfile(profile, releaseStyle);
        this.combat_playPotionShatterVFX(releaseProfile, targets, ctx);
        this.combat_emitSpellFormLabel(profile, ctx, 30);
        return ctx.point;
    },

    combat_playSpellOrbitVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        this.spawn_createAssimilationWave?.(ctx.point.x, ctx.point.y, ctx.color, {
            maxRadius: Math.max(56, ctx.radius * 0.86),
            intensity: 0.54,
            growthSpeed: 2.9,
            fadeSpeed: 0.054,
        });

        const slashCount = ctx.budget.isLow ? 1 : (ctx.budget.isMid ? 2 : 3);
        for (let i = 0; i < slashCount; i++) {
            const angle = (i / slashCount) * Math.PI * 2 + Math.random() * 0.24;
            const px = ctx.point.x + Math.cos(angle) * Math.max(18, ctx.radius * 0.34);
            const py = ctx.point.y + Math.sin(angle) * Math.max(18, ctx.radius * 0.34);
            this.spawn_pushParticleWithLimit?.(new SlashAnim(px, py, angle + Math.PI / 2, ctx.budget.isLow ? 0.32 : 0.44, ctx.color));
            this.combat_spawnPotionVfxParticle(px, py, ctx.color, profile.trailMode, {
                angle: angle + Math.PI / 2,
                speed: 1.2,
                sizeMult: 0.7,
                drag: 0.92,
            });
        }
        this.combat_emitPotionTargetAccents(profile, targets, ctx.color, ctx.targetMode);
        this.combat_emitSpellFormLabel(profile, ctx, 32);
        return ctx.point;
    },

    combat_playSpellSlashVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        const list = (Array.isArray(targets) ? targets : [targets]).filter(e => e && e.active && e.pos);
        const points = list.length > 0
            ? list.slice(0, ctx.budget.targetLimit).map(e => ({ x: e.pos.x, y: e.pos.y, width: e.width || 32 }))
            : [{ x: ctx.point.x, y: ctx.point.y, width: Math.max(32, ctx.radius * 0.4) }];
        const length = Math.max(44, Math.min(104, ctx.radius * 0.86));
        const quality = ctx.budget.quality;

        for (const [index, point] of points.entries()) {
            const baseAngle = Math.atan2(point.y - ctx.origin.y, point.x - ctx.origin.x);
            const angle = baseAngle + (index % 2 === 0 ? -0.18 : 0.18) + (Math.random() - 0.5) * 0.24;
            this.spawn_pushParticleWithLimit?.(new SlashEffect(point.x, point.y, angle, length, ctx.color));
            if (!ctx.budget.isLow) {
                this.spawn_pushParticleWithLimit?.(new PierceCutEffect(
                    point.x,
                    point.y,
                    angle,
                    Math.max(38, length * 0.78),
                    ctx.color,
                    quality,
                    { intensity: profile.spellType === 'burst' ? 0.7 : 0.48 }
                ));
            }
            this.combat_emitPotionRadialParticles(point, ctx.color, profile.burstMode, ctx.budget.isLow ? 1 : 2, {
                spawnRadius: Math.max(6, point.width * 0.18),
                speed: profile.spellType === 'status' ? 1.0 : 1.8,
                sizeMult: 0.75,
            });
        }

        if (typeof this.spawn_createFloatingText === 'function' && profile.label) {
            this.spawn_createFloatingText(ctx.point.x, ctx.point.y - 32, profile.label, ctx.color, 12);
        }
        return ctx.point;
    },

    combat_playSpellBeamVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        const width = (ctx.budget.isLow ? 5 : (ctx.budget.isMid ? 7 : 9)) * Math.max(0.75, ctx.intensity);
        const beam = new LaserBeam([
            new Vec2(ctx.origin.x, ctx.origin.y),
            new Vec2(ctx.point.x, ctx.point.y),
        ], width, ctx.color, false);
        this.spawn_pushParticleWithLimit?.(beam);

        this.spawn_createAssimilationWave?.(ctx.point.x, ctx.point.y, ctx.color, {
            maxRadius: Math.max(34, ctx.radius * 0.52),
            intensity: profile.spellType === 'delay' ? 0.64 : 0.48,
            growthSpeed: ctx.budget.isLow ? 2.5 : 3.2,
            fadeSpeed: 0.058,
        });
        if (!ctx.budget.isLow) {
            this.combat_emitPotionTargetAccents(profile, targets, ctx.color, ctx.targetMode);
        }
        if (typeof this.spawn_createFloatingText === 'function' && profile.label) {
            this.spawn_createFloatingText(ctx.point.x, ctx.point.y - 30, profile.label, ctx.color, 12);
        }
        return ctx.point;
    },

    combat_playSpellMeteorVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        const dropHeight = ctx.budget.isLow ? 110 : (ctx.budget.isMid ? 145 : 175);
        const start = new Vec2(ctx.point.x + (ctx.budget.isLow ? 0 : 18), Math.max(18, ctx.point.y - dropHeight));
        const width = ctx.budget.isLow ? 5 : (ctx.budget.isMid ? 7 : 10);

        this.spawn_createAssimilationWave?.(ctx.point.x, ctx.point.y, ctx.color, {
            maxRadius: Math.max(42, ctx.radius * 0.66),
            intensity: 0.58,
            growthSpeed: 2.8,
            fadeSpeed: 0.064,
        });
        this.spawn_pushParticleWithLimit?.(new LaserBeam([
            start,
            new Vec2(ctx.point.x, ctx.point.y),
        ], width, ctx.color, false));
        this.combat_emitPotionRadialParticles(start, ctx.color, profile.trailMode, ctx.budget.isLow ? 2 : 4, {
            spawnRadius: 8,
            speed: 1.45,
            gravity: 0.08,
            sizeMult: 0.72,
        });

        const releaseProfile = { ...profile };
        if (!releaseProfile.shatterStyle || releaseProfile.shatterStyle === 'seal') {
            releaseProfile.shatterStyle = releaseProfile.spellType === 'status' ? 'mist_bloom' : 'blast';
        }
        this.combat_playPotionShatterVFX(releaseProfile, targets, ctx);
        this.combat_emitPotionTargetAccents(releaseProfile, targets, ctx.color, ctx.targetMode);
        if (typeof this.spawn_createFloatingText === 'function' && profile.label) {
            this.spawn_createFloatingText(ctx.point.x, ctx.point.y - 36, profile.label, ctx.color, 12);
        }
        return ctx.point;
    },

    combat_playSpellSweepingLaserVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        const segmentCount = ctx.budget.isLow ? 2 : (ctx.budget.isMid ? 3 : 4);
        const sweepRadius = Math.max(42, ctx.radius * 0.62);
        const baseAngle = Math.atan2(ctx.point.y - ctx.origin.y, ctx.point.x - ctx.origin.x);
        const width = ctx.budget.isLow ? 4 : (ctx.budget.isMid ? 5.5 : 7);

        for (let i = 0; i < segmentCount; i++) {
            const t = segmentCount <= 1 ? 0.5 : i / (segmentCount - 1);
            const fan = (t - 0.5) * 0.95;
            const end = new Vec2(
                ctx.point.x + Math.cos(baseAngle + fan + Math.PI / 2) * sweepRadius * 0.5,
                ctx.point.y + Math.sin(baseAngle + fan + Math.PI / 2) * sweepRadius * 0.28
            );
            const mid = new Vec2(
                (ctx.origin.x + end.x) / 2 + Math.cos(baseAngle + fan) * 14,
                (ctx.origin.y + end.y) / 2 + Math.sin(baseAngle + fan) * 14
            );
            this.spawn_pushParticleWithLimit?.(new LaserBeam([
                new Vec2(ctx.origin.x, ctx.origin.y),
                mid,
                end,
            ], width, ctx.color, false));
        }

        this.spawn_createAssimilationWave?.(ctx.point.x, ctx.point.y, ctx.color, {
            maxRadius: Math.max(52, ctx.radius * 0.72),
            intensity: 0.5,
            growthSpeed: 3.3,
            fadeSpeed: 0.062,
        });
        this.combat_emitPotionTargetAccents(profile, targets, ctx.color, ctx.targetMode);
        this.combat_emitSpellFormLabel(profile, ctx, 34);
        return ctx.point;
    },

    combat_playSpellTowerVFX(profile, targets = [], ctx) {
        this.combat_emitSpellFormCastCue(profile, ctx);
        const height = ctx.budget.isLow ? 58 : (ctx.budget.isMid ? 74 : 92);
        const baseY = ctx.point.y + 14;
        const top = new Vec2(ctx.point.x, baseY - height);
        const base = new Vec2(ctx.point.x, baseY);

        this.spawn_createAssimilationPulse?.(ctx.point.x, baseY, ctx.color, {
            isMutation: true,
            isMirror: profile.nestingMode === 'tower_death' || profile.slotType === 'death',
        });
        this.spawn_pushParticleWithLimit?.(new LaserBeam([top, base], ctx.budget.isLow ? 5 : 7, ctx.color, false));
        this.combat_emitPotionRadialParticles({ x: ctx.point.x, y: baseY }, ctx.color, 'shard', ctx.budget.accentCount, {
            spawnRadius: Math.max(16, ctx.radius * 0.24),
            speed: 0.95,
            sizeMult: 0.72,
            gravity: 0.12,
            drag: 0.92,
        });
        if (!ctx.budget.isLow) {
            this.combat_emitPotionRadialParticles({ x: ctx.point.x, y: baseY - height * 0.48 }, ctx.color, 'line', 3, {
                spawnRadius: 12,
                speed: 0.12,
                life: 0.44,
                scale: { x: 18, y: 0.54 },
            });
        }
        this.combat_emitSpellFormLabel(profile, { ...ctx, point: { x: ctx.point.x, y: baseY - height * 0.55 } }, 28);
        return ctx.point;
    },

    // @perf-impact: Generic spell-form VFX dispatcher - all form branches create only short-lived particles/effects and reuse existing particle, shockwave, lightning, and CONFIG.performance budgets; unsupported forms fall back to the already budgeted bottle presentation.
    combat_playSpellFormVFX(spellDef, targets = [], opts = {}) {
        const profile = this.combat_getPotionVfxProfile(spellDef);
        if (opts.formId) profile.formId = opts.formId;
        if (opts.spellType) profile.spellType = opts.spellType;
        if (opts.nestingMode) profile.nestingMode = opts.nestingMode;
        if (opts.shatterStyle) profile.shatterStyle = opts.shatterStyle;
        if (opts.slotType) profile.slotType = opts.slotType;

        if (profile.formId === 'bottle') {
            return this.combat_playPotionBottleVFX(spellDef, targets, opts);
        }

        const ctx = this.combat_buildSpellFormVfxContext(profile, spellDef, targets, opts);
        if (profile.formId === 'orb') return this.combat_playSpellOrbVFX(profile, targets, ctx);
        if (profile.formId === 'mine') return this.combat_playSpellMineVFX(profile, targets, ctx);
        if (profile.formId === 'orbit') return this.combat_playSpellOrbitVFX(profile, targets, ctx);
        if (profile.formId === 'slash') return this.combat_playSpellSlashVFX(profile, targets, ctx);
        if (profile.formId === 'beam') return this.combat_playSpellBeamVFX(profile, targets, ctx);
        if (profile.formId === 'meteor') return this.combat_playSpellMeteorVFX(profile, targets, ctx);
        if (profile.formId === 'sweeping_laser') return this.combat_playSpellSweepingLaserVFX(profile, targets, ctx);
        if (profile.formId === 'tower') return this.combat_playSpellTowerVFX(profile, targets, ctx);

        return this.combat_playPotionBottleVFX(spellDef, targets, opts);
    },

    combat_getPotionSpellTreeRoot(potionDef, prepared = {}) {
        if (prepared.spellTree?.root) return normalizePotionNode(prepared.spellTree.root);
        return normalizePotionNode({
            nodeId: 'node_root',
            potionId: potionDef?.id,
            spellContentId: potionDef?.id,
            spellType: potionDef?.spellType || 'burst',
            formId: prepared.formId || potionDef?.formId || 'bottle',
            nestingMode: prepared.nestingMode || potionDef?.nestingMode || 'shatter',
            slotType: prepared.slotType || potionDef?.slotType || null,
            sourceRunes: prepared.sourceRunes || [],
            children: [],
        });
    },

    combat_buildPotionSpellDef(potionDef, node = null) {
        const normalized = node ? normalizePotionNode(node) : normalizePotionNode({
            potionId: potionDef?.id,
            spellType: potionDef?.spellType || 'burst',
            formId: potionDef?.formId || 'bottle',
            nestingMode: potionDef?.nestingMode || 'shatter',
            slotType: potionDef?.slotType || null,
        });
        return {
            ...potionDef,
            id: potionDef?.id || normalized.potionId,
            spellType: normalized.spellType || potionDef?.spellType || 'burst',
            formId: normalized.formId || potionDef?.formId || 'bottle',
            nestingMode: normalized.nestingMode || potionDef?.nestingMode || 'shatter',
            slotType: normalized.slotType || potionDef?.slotType || null,
            vfxProfile: {
                ...(potionDef?.vfxProfile || {}),
                slotType: normalized.slotType || potionDef?.slotType || null,
            },
        };
    },

    combat_applyPotionSpellTree(potionDef, prepared) {
        const validation = validatePotionSpellTree(prepared.spellTree);
        if (!validation.ok) {
            showToast(`法阵结构非法：${validation.reason || validation.code}`);
            return false;
        }

        const root = this.combat_getPotionSpellTreeRoot(potionDef, prepared);
        if (root.formId === 'orb') {
            const spellDef = this.combat_buildPotionSpellDef(potionDef, root);
            const activeTargets = (this.enemies || []).filter(e => e && e.active);
            const targetMode = spellDef.vfxProfile?.targetMode || 'cluster_center';
            const needsEnemies = targetMode !== 'ammo_socket';
            if (needsEnemies && activeTargets.length <= 0) {
                showToast('没有敌人可作用，药剂未消耗。');
                return false;
            }
            if (targetMode === 'ammo_socket' && (!this.ammoQueue || this.ammoQueue.length <= 0)) {
                showToast('没有弹药可强化，药剂未消耗。');
                return false;
            }
            const targets = targetMode === 'ammo_socket' ? [] : activeTargets;
            const point = this.combat_resolvePotionVfxPoint(targets, { targetMode });
            this.combat_spawnPotionOrbCarrier(spellDef, targets, {
                point,
                targetMode,
                root,
                prepared,
                potionDef,
            });
            return true;
        }

        if (root.formId === 'tower') {
            return this.combat_spawnPotionTower(potionDef, prepared, root);
        }

        return this.combat_applyPotionSpellContent(potionDef, prepared, { releaseNode: root });
    },

    // @perf-impact: Root Orb carrier - one short-lived canvas carrier per potion release, using flat arc/line drawing and existing shatter budgets on rupture.
    combat_spawnPotionOrbCarrier(spellDef, targets = [], opts = {}) {
        if (!Array.isArray(this._potionOrbCarriers)) this._potionOrbCarriers = [];
        const origin = opts.origin || { x: this.width / 2, y: Math.max(80, this.height - 82) };
        const target = opts.point || this.combat_resolvePotionVfxPoint(targets, opts);
        const profile = this.combat_getPotionVfxProfile(spellDef);
        const color = spellDef.color || '#f8fafc';
        const carrier = {
            kind: 'potion_orb_carrier',
            active: true,
            spellDef,
            potionDef: opts.potionDef || spellDef,
            prepared: opts.prepared || {},
            root: normalizePotionNode(opts.root || {}),
            targets: (Array.isArray(targets) ? targets : [targets]).filter(Boolean),
            children: Array.isArray(opts.root?.children) ? opts.root.children.slice() : [],
            pos: { x: origin.x, y: origin.y },
            origin: { x: origin.x, y: origin.y },
            target: { x: target.x, y: target.y },
            color,
            radius: Math.max(14, Math.min(28, profile.radius * 0.22)),
            age: 0,
            duration: 34,
            trail: [],
            arrived: false,
        };
        this.combat_emitSpellFormCastCue(profile, {
            origin,
            point: target,
            color,
            radius: profile.radius,
            intensity: 0.86,
            targetMode: opts.targetMode || profile.targetMode,
            budget: this.combat_getPotionVfxBudget(opts.targetMode || profile.targetMode),
        });
        this._potionOrbCarriers.push(carrier);
        return carrier;
    },

    combat_updatePotionOrbCarrier(carrier, timeScale = 1, ctx = null) {
        carrier.age += Math.max(0.25, timeScale || 1);
        const t = Math.min(1, carrier.age / Math.max(1, carrier.duration));
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const lift = Math.sin(t * Math.PI) * 72;
        carrier.pos.x = carrier.origin.x + (carrier.target.x - carrier.origin.x) * eased;
        carrier.pos.y = carrier.origin.y + (carrier.target.y - carrier.origin.y) * eased - lift;
        carrier.trail.push({ x: carrier.pos.x, y: carrier.pos.y, life: 12 });
        carrier.trail = carrier.trail
            .map(point => ({ ...point, life: point.life - timeScale }))
            .filter(point => point.life > 0)
            .slice(-8);

        if (ctx && this.pixelArtMode) {
            drawPotionOrb(ctx, carrier);
        } else if (ctx && typeof ctx.save === 'function') {
            ctx.save();
            ctx.globalAlpha = 0.78;
            ctx.strokeStyle = carrier.color;
            ctx.lineWidth = 2;
            if (carrier.trail.length > 1 && typeof ctx.beginPath === 'function') {
                ctx.beginPath();
                carrier.trail.forEach((point, index) => {
                    if (index === 0) ctx.moveTo(point.x, point.y);
                    else ctx.lineTo(point.x, point.y);
                });
                ctx.stroke();
            }
            ctx.globalAlpha = 0.92;
            ctx.fillStyle = carrier.color;
            ctx.beginPath?.();
            ctx.arc?.(carrier.pos.x, carrier.pos.y, carrier.radius, 0, Math.PI * 2);
            ctx.fill?.();
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 1;
            ctx.stroke?.();
            ctx.restore();
        }

        if (t >= 1 && !carrier.arrived) {
            carrier.arrived = true;
            carrier.active = false;
            this.combat_releasePotionOrbCarrier(carrier);
        }
    },

    combat_releasePotionOrbCarrier(carrier) {
        const point = carrier.target;
        const releaseProfile = this.combat_resolveSpellReleaseProfile(this.combat_getPotionVfxProfile(carrier.spellDef));
        this.combat_playPotionShatterVFX(releaseProfile, carrier.targets, {
            point,
            origin: carrier.origin,
            color: carrier.color,
            radius: releaseProfile.radius,
            intensity: 1.1,
            targetMode: releaseProfile.targetMode,
            budget: this.combat_getPotionVfxBudget(releaseProfile.targetMode),
        });
        this.combat_applyPotionSpellContent(carrier.potionDef, carrier.prepared, {
            skipFormVfx: true,
            releaseNode: carrier.root,
            releasePoint: point,
        });
        for (const child of carrier.root.children || []) {
            const childPotion = (POTION_SPELL_DB || []).find(p => p.id === (child.potionId || child.spellContentId));
            if (!childPotion) continue;
            this.combat_applyPotionSpellContent(childPotion, { ...carrier.prepared, _potionContentOnly: true }, {
                releaseNode: child,
                releasePoint: point,
            });
        }
    },

    combat_getPotionTowerStats(prepared = {}, root = {}) {
        const quality = Math.max(1, Math.min(3, Number(prepared.quality) || 1));
        const round = Math.max(1, Number(this.round) || 1);
        const slotType = root.slotType === 'death' ? 'death' : 'active';
        const maxHp = Math.max(24, Math.round(22 + quality * 14 + round * 3));
        return {
            slotType,
            quality,
            maxHp,
            width: 34 + quality * 2,
            height: 78,
            blockWidth: 44 + quality * 4,
            blockHeight: 84,
            contactDamageCooldown: 24,
            contactPushback: 10 + quality * 2,
            lifeFrames: (slotType === 'death' ? 300 : 240) + quality * 30,
            pulseInterval: slotType === 'death' ? 9999 : Math.max(54, 94 - quality * 10),
            pulseTimer: slotType === 'death' ? 9999 : 18,
            radius: 118 + quality * 14,
            activeTargetLimit: 1,
            deathTargetLimit: Math.min(6, 3 + quality),
        };
    },

    combat_getPotionTowerHitbox(tower) {
        const width = Math.max(1, tower.blockWidth || tower.width || 36);
        const height = Math.max(1, tower.blockHeight || tower.height || 78);
        const bottom = tower.pos.y + 6;
        const top = bottom - height;
        return {
            left: tower.pos.x - width / 2,
            right: tower.pos.x + width / 2,
            top,
            bottom,
        };
    },

    combat_isEnemyTouchingPotionTower(enemy, tower) {
        if (!enemy || !enemy.active || !enemy.pos || !tower || !tower.active || !tower.pos) return false;
        const box = this.combat_getPotionTowerHitbox(tower);
        const halfW = Math.max(1, (enemy.width || 36) / 2);
        const halfH = Math.max(1, (enemy.height || 42) / 2);
        return enemy.pos.x + halfW >= box.left
            && enemy.pos.x - halfW <= box.right
            && enemy.pos.y + halfH >= box.top
            && enemy.pos.y - halfH <= box.bottom;
    },

    combat_getPotionTowerContactDamage(tower, enemy) {
        if (enemy && typeof enemy._getDefenseBarrierDamage === 'function') {
            return Math.max(1, Math.ceil(enemy._getDefenseBarrierDamage(this)));
        }
        const cellW = Math.max(1, this.enemyWidth || enemy?.width || 36);
        const cellH = Math.max(1, this.enemyHeight || enemy?.height || 42);
        const footprint = Math.max(1, Math.round(((enemy?.width || cellW) / cellW) * ((enemy?.height || cellH) / cellH)));
        const siegeMult = (enemy?.affixes || []).includes('siegeBreaker')
            ? ((CONFIG.balance.affixes && CONFIG.balance.affixes.siegeBreakerDamageMult) || 2)
            : 1;
        return Math.max(1, Math.ceil(footprint * siegeMult));
    },

    combat_applyPotionTowerBlocker(tower, enemy, timeScale = 1) {
        if (!tower || !enemy || !enemy.pos) return 0;
        const dt = Math.max(0.25, timeScale || 1);
        const box = this.combat_getPotionTowerHitbox(tower);
        const enemyHalfH = Math.max(1, (enemy.height || 42) / 2);
        const blockLineY = box.top - enemyHalfH - 1;
        const currentDropY = Number.isFinite(enemy.dropTargetY) ? enemy.dropTargetY : enemy.pos.y;
        enemy.dropTargetY = Math.min(currentDropY, blockLineY);
        if (enemy.pos.y > blockLineY) enemy.pos.y = blockLineY;
        enemy.bumpOffsetY = Math.min(enemy.bumpOffsetY || 0, -Math.min(14, tower.contactPushback || 10));

        if (!tower._contactCooldowns) tower._contactCooldowns = new WeakMap();
        const cooldown = Math.max(0, (tower._contactCooldowns.get(enemy) || 0) - dt);
        if (cooldown > 0) {
            tower._contactCooldowns.set(enemy, cooldown);
            return 0;
        }

        const damage = this.combat_getPotionTowerContactDamage(tower, enemy);
        tower.hp = Math.max(0, tower.hp - damage);
        tower._contactCooldowns.set(enemy, tower.contactDamageCooldown || 24);
        this.spawn_createFloatingText?.(tower.pos.x, box.top - 8, `塔-${damage}`, tower.color, 11);
        return damage;
    },

    // @perf-impact: Potion tower runtime - capped by prepared potion charges, flat canvas body and low-frequency pulses; no new CONFIG.performance fields.
    combat_spawnPotionTower(potionDef, prepared, root) {
        const normalizedRoot = normalizePotionNode(root);
        const validation = validatePotionSpellTree({ root: normalizedRoot });
        if (!validation.ok) {
            showToast(`法阵结构非法：${validation.reason || validation.code}`);
            return false;
        }
        const activeTargets = (this.enemies || []).filter(e => e && e.active);
        if (activeTargets.length <= 0) {
            showToast('没有敌人可作用，药剂未消耗。');
            return false;
        }
        if (!Array.isArray(this._potionTowers)) this._potionTowers = [];
        const spellDef = this.combat_buildPotionSpellDef(potionDef, normalizedRoot);
        const point = this.combat_resolvePotionVfxPoint(activeTargets, { targetMode: 'cluster_center' });
        const stats = this.combat_getPotionTowerStats(prepared, normalizedRoot);
        const tower = {
            kind: 'potion_tower',
            active: true,
            slotType: stats.slotType,
            potionId: potionDef.id,
            potionDef,
            prepared,
            root: normalizedRoot,
            pos: { x: point.x, y: point.y + 18 },
            width: stats.width,
            height: stats.height,
            blockWidth: stats.blockWidth,
            blockHeight: stats.blockHeight,
            hp: stats.maxHp,
            maxHp: stats.maxHp,
            lifeFrames: stats.lifeFrames,
            age: 0,
            pulseInterval: stats.pulseInterval,
            pulseTimer: stats.pulseTimer,
            radius: stats.radius,
            activeTargetLimit: stats.activeTargetLimit,
            deathTargetLimit: stats.deathTargetLimit,
            contactDamageCooldown: stats.contactDamageCooldown,
            contactPushback: stats.contactPushback,
            color: potionDef.color || '#f8fafc',
            triggeredDeath: false,
        };
        this._potionTowers.push(tower);
        this.combat_playSpellTowerVFX(this.combat_getPotionVfxProfile(spellDef), activeTargets, this.combat_buildSpellFormVfxContext(
            this.combat_getPotionVfxProfile(spellDef),
            spellDef,
            activeTargets,
            { point: tower.pos, radius: tower.radius, slotType: tower.slotType }
        ));
        showToast(`释放药剂：${potionDef.name}`);
        return true;
    },

    combat_selectPotionTowerTargets(tower, limit = 1) {
        const count = Math.max(0, Math.floor(Number(limit) || 0));
        if (!tower || !tower.pos || count <= 0) return [];
        return (this.enemies || [])
            .filter(e => e && e.active && e.pos)
            .map(enemy => ({
                enemy,
                dist: Math.hypot(enemy.pos.x - tower.pos.x, enemy.pos.y - tower.pos.y),
            }))
            .filter(item => item.dist <= tower.radius)
            .sort((a, b) => a.dist - b.dist || a.enemy.pos.y - b.enemy.pos.y || a.enemy.pos.x - b.enemy.pos.x)
            .slice(0, count)
            .map(item => item.enemy);
    },

    combat_potionTowerPulse(tower, reason = 'active') {
        const targets = this.combat_selectPotionTowerTargets(tower, reason === 'death' ? (tower.deathTargetLimit || 4) : (tower.activeTargetLimit || 1));
        if (targets.length <= 0) return false;
        const round = Math.max(1, Number(this.round) || 1);
        const quality = Math.max(1, Math.min(3, Number(tower.prepared?.quality) || 1));
        const damage = Math.max(1, Math.round(round * quality * (reason === 'death' ? 3.2 : 1.45)));
        targets.forEach(target => {
            const result = target.takeDamage(damage * frozenHitMult(this, target));
            const hp = result.hpDamage ?? result.actualDamage ?? 0;
            this.combat_recordDamage?.(hp, tower.potionDef?.spellType || 'skill', 'main', this._currentDamageShotId);
            if (tower.potionDef?.id === 'potion_frost_seal' && typeof target.applyTemp === 'function') target.applyTemp(-18 * quality);
            if (tower.potionDef?.id === 'potion_venom_mist' && typeof target.applyVenom === 'function') target.applyVenom(venomLayers(this, quality + (reason === 'death' ? 2 : 0)));
            if (tower.potionDef?.id === 'potion_molten_flask' && typeof target.applyTemp === 'function') target.applyTemp(16 * quality);
            if (hp > 0) this.spawn_createFloatingText?.(target.pos.x, target.pos.y - 16, `-${Math.ceil(hp)}`, tower.color, 11);
            if (result.killed) this.spawn_addScore?.(target.maxHp, target);
        });
        this.spawn_createAssimilationWave?.(tower.pos.x, tower.pos.y - tower.height * 0.45, tower.color, {
            maxRadius: reason === 'death' ? tower.radius : Math.max(46, tower.radius * 0.38),
            intensity: reason === 'death' ? 0.82 : 0.48,
            growthSpeed: reason === 'death' ? 4.4 : 2.8,
            fadeSpeed: 0.06,
        });
        return true;
    },

    combat_destroyPotionTower(tower, reason = 'expired') {
        if (!tower || !tower.active) return;
        if (tower.slotType === 'death' && !tower.triggeredDeath) {
            tower.triggeredDeath = true;
            this.combat_potionTowerPulse(tower, 'death');
        }
        tower.active = false;
        if (reason !== 'expired') this.spawn_createShockwave?.(tower.pos.x, tower.pos.y, tower.color);
    },

    combat_updatePotionTower(tower, timeScale = 1, ctx = null) {
        const dt = Math.max(0.25, timeScale || 1);
        tower.age += dt;
        tower.pulseTimer -= dt;
        const blockers = (this.enemies || []).filter(e => this.combat_isEnemyTouchingPotionTower(e, tower));
        for (const enemy of blockers) {
            this.combat_applyPotionTowerBlocker(tower, enemy, dt);
        }
        if (tower.hp <= 0) {
            this.combat_destroyPotionTower(tower, 'death');
            return;
        }
        if (tower.age >= tower.lifeFrames) {
            this.combat_destroyPotionTower(tower, 'expired');
            return;
        }
        if (tower.slotType === 'active' && tower.pulseTimer <= 0) {
            this.combat_potionTowerPulse(tower, 'active');
            tower.pulseTimer = tower.pulseInterval;
        }

        if (ctx && this.pixelArtMode && tower.active) {
            drawPotionTower(ctx, tower);
        } else if (ctx && tower.active && typeof ctx.save === 'function') {
            const x = tower.pos.x;
            const baseY = tower.pos.y;
            const topY = baseY - tower.height;
            ctx.save();
            ctx.globalAlpha = 0.88;
            ctx.fillStyle = tower.color;
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1.5;
            ctx.beginPath?.();
            ctx.moveTo?.(x, topY);
            ctx.lineTo?.(x + tower.width * 0.5, baseY);
            ctx.lineTo?.(x - tower.width * 0.5, baseY);
            ctx.closePath?.();
            ctx.fill?.();
            ctx.stroke?.();
            ctx.globalAlpha = 0.7;
            ctx.fillStyle = '#111827';
            ctx.fillRect?.(x - tower.width * 0.55, baseY + 6, tower.width * 1.1, 4);
            ctx.fillStyle = tower.slotType === 'death' ? '#fb7185' : '#34d399';
            ctx.fillRect?.(x - tower.width * 0.55, baseY + 6, tower.width * 1.1 * Math.max(0, tower.hp / tower.maxHp), 4);
            ctx.restore();
        }
    },

    // M1.A 决定围城是否发生及盒外世界后果。这里只识别已经在城门战场出现的实际首领。
    combat_getBetaSiegeRepairTarget() {
        if (!isCampaign100fMode(this)) return null;
        const world = this.worldSession;
        const boss = this.enemies?.find(enemy => enemy.active && enemy.hp > 0
            && enemy.marchEnemyId && enemy.marchTemplateId === BETA_GOLEM_COMBAT.bossId && enemy.marchBossEncounterId);
        if (!boss) return null;
        // 行军可能仍在进城切片上，取现场首领的坐标标识，不用上一次停靠的地图坐标。
        const town = world?.settlements?.find(city => city.isActive && city.isUnderSiege && city.ringId === 'ring_beta'
            && boss.marchBossEncounterId === `${BETA_GOLEM_COMBAT.bossId}@${city.coord.gx},${city.coord.gy}`);
        return town ? { town, boss } : null;
    },

    combat_recordBetaSiegeVictory(enemy) {
        if (!isCampaign100fMode(this) || enemy.marchTemplateId !== BETA_GOLEM_COMBAT.bossId
            || !enemy.marchBossEncounterId || enemy.active !== false || !(enemy.hp <= 0)) return false;
        const world = this.worldSession;
        const town = world?.settlements?.find(city => city.isActive && city.isUnderSiege
            && city.betaDefenseCombat?.status === 'fighting'
            && city.betaDefenseCombat.era === world.eraIndex
            && city.betaDefenseCombat.bossEncounterId === enemy.marchBossEncounterId
            && city.betaDefenseCombat.bossEntityId === enemy.marchEnemyId);
        if (!town) return false;
        const siege = town.betaDefenseCombat;
        siege.status = 'awaiting_elder';
        siege.defeatedEnemyId = enemy.marchEnemyId;
        siege.victoryAtTick = world.microTick;
        town.isUnderSiege = false;
        return true;
    },

    // 仅供同一围城的夜间离城剧情交接调用，普通据点拾取和通用首领掉落不发匣。
    combat_receiveBetaGolemControlBox(settlementId, siegeId) {
        if (!isCampaign100fMode(this)) return null;
        const world = this.worldSession;
        const town = world?.settlements?.find(city => city.settlementId === settlementId && city.isActive);
        const siege = town?.betaDefenseCombat;
        if (siege?.id !== siegeId || siege?.status !== 'awaiting_elder'
            || siege.era !== world.eraIndex || !siege.defeatedEnemyId || !siege.retrofitGolemId) return null;
        const receiptId = `${siege.id}:control-box`;
        siege.status = 'control_box_received';
        siege.receiptId = receiptId;
        siege.controlBoxAtTick = world.microTick;
        world.unlockedBetaGolemSummon = true;
        world.metaUnlockedBlueprints.add(BETA_GOLEM_COMBAT.id);
        recordCausalEvent(world, {
            category: 'beta_golem_control_box', actors: [settlementId], coord: town.coord,
            dominantCause: 'elder_night_handoff',
            evidence: { siegeId, receiptId, defeatedEnemyId: siege.defeatedEnemyId, blueprint: BETA_GOLEM_COMBAT.id },
            title: '长老托付原型控制匣',
        });
        this.combat_recomputeActiveSkills?.({ allowEditorPopup: false });
        return receiptId;
    },

    combat_hasBetaGolemBlueprint() {
        const world = this.worldSession;
        return isCampaign100fMode(this) && world?.unlockedBetaGolemSummon === true
            && world.metaUnlockedBlueprints?.has(BETA_GOLEM_COMBAT.id);
    },

    combat_getActiveBetaGolem() {
        const golem = this._activeBetaGolem;
        return this.phase === 'combat' && !this.gameOver && golem?.active
            && golem.world === this.worldSession && golem.round === this.round
            && golem.runEpoch === this._runLifecycleEpoch ? golem : null;
    },

    combat_betaGolemRuneReady() {
        const used = this._betaGolemRuneCast;
        if (used?.world === this.worldSession && used?.round === this.round && used?.runEpoch === this._runLifecycleEpoch) return false;
        if (!Array.isArray(this.runeGrid) || this.runeGrid.length !== 9) return false;
        return parseRuneGrid(this.runeGrid, RUNEWORD_DB).activatedRunewords.some(word => word.id === BETA_GOLEM_COMBAT.runewordId);
    },

    combat_activateBetaGolemSkill(skillId) {
        if (this.phase !== 'combat' || this.isEnemyTurn || this.gameOver || this.combat_getActiveBetaGolem()) return false;
        const repairing = skillId === BETA_GOLEM_COMBAT.repairSkillId;
        const repair = repairing ? this.combat_getBetaSiegeRepairTarget() : null;
        const runeReady = !repairing && this.combat_betaGolemRuneReady();
        if (repairing ? !repair : (!this.combat_hasBetaGolemBlueprint()
            || (!runeReady && !(this.skillPoints >= BETA_GOLEM_COMBAT.spCost))
            || !this.enemies?.some(enemy => enemy.active && enemy.hp > 0)
            || this.combat_getBetaSiegeRepairTarget())) return false;
        const world = this.worldSession;
        if (repair?.town.betaDefenseCombat?.era === world.eraIndex) return false;
        const receipt = world.settlements?.find(city => city.betaDefenseCombat?.receiptId)?.betaDefenseCombat.receiptId;
        const siegeId = repair ? `beta-siege:${world.eraIndex}:${repair.boss.marchBossEncounterId}` : null;
        const golem = this.spawn_spawnBetaGolem(siegeId ?? receipt ?? BETA_GOLEM_COMBAT.id);
        if (!golem) {
            if (!this.suppressCombatEffects) showToast('防线前沿没有可放置巨人的空格。');
            return false;
        }
        const battle = { world: this.worldSession, round: this.round, runEpoch: this._runLifecycleEpoch };
        Object.assign(golem, battle, { summonedBy: repairing ? 'retrofit' : runeReady ? 'runeword' : 'sp' });
        this._activeBetaGolem = golem;
        if (repairing) {
            repair.town.betaDefenseCombat = {
                id: siegeId, era: world.eraIndex, status: 'fighting',
                bossEncounterId: repair.boss.marchBossEncounterId,
                bossEntityId: repair.boss.marchEnemyId, retrofitGolemId: golem.id,
            };
        } else if (runeReady) {
            this._betaGolemRuneCast = battle;
            this.combat_recomputeActiveSkills?.({ allowEditorPopup: false });
        } else {
            this.skillPoints -= BETA_GOLEM_COMBAT.spCost;
        }
        if (hasRelic(this, 'rune_resonance_core')) this._skillCastDamageBuffRound = this.round;
        this.ui?.updateSkillPoints?.(this.skillPoints);
        this.ui?.updateSkillBar?.(this.skillPoints, this.activeSkills || []);
        this.ui_renderMobileCombatDock?.();
        return golem;
    },

    combat_blockAdvanceWithBetaGolem(enemy, distance) {
        const golem = this.combat_getActiveBetaGolem();
        if (!golem || !(distance > 0)) return false;
        const golemFront = golem.pos.y - golem.height / 2;
        const enemyFront = enemy.dropTargetY + enemy.height / 2;
        if (enemyFront > golemFront + 1 || enemyFront + distance <= golemFront
            || Math.abs(enemy.pos.x - golem.pos.x) >= (golem.width + enemy.width) / 2 - 1) return false;
        if (enemy._blockedByBetaGolemId !== golem.id) {
            enemy._blockedByBetaGolemId = golem.id;
            golem.block(enemy._getDefenseBarrierDamage(this));
        }
        return true;
    },

    combat_updatePotionRuntime(timeScale = 1, ctx = null) {
        if (ctx) this.combat_getActiveBetaGolem?.()?.draw(ctx);
        if (Array.isArray(this._potionOrbCarriers) && this._potionOrbCarriers.length > 0) {
            for (const carrier of this._potionOrbCarriers) {
                if (carrier.active) this.combat_updatePotionOrbCarrier(carrier, timeScale, ctx);
            }
            this._potionOrbCarriers = this._potionOrbCarriers.filter(carrier => carrier.active);
        }
        if (Array.isArray(this._potionTowers) && this._potionTowers.length > 0) {
            for (const tower of this._potionTowers) {
                if (tower.active) this.combat_updatePotionTower(tower, timeScale, ctx);
            }
            this._potionTowers = this._potionTowers.filter(tower => tower.active);
        }
        if (typeof this.combat_refine_updateRuntime === 'function') {
            this.combat_refine_updateRuntime(timeScale, ctx);
        }
        // [v15.4] 敌方晶弹推进（telegraph → flight → 结算/格挡）
        if (typeof this.combat_updateEnemyProjectiles === 'function') {
            this.combat_updateEnemyProjectiles(timeScale, ctx);
        }
        // [v15.4] 敌方回合边沿：开始清催化层/关爆发，结束关反射窗
        const enemyTurn = this.isEnemyTurn === true;
        if (enemyTurn !== (this._v154PrevEnemyTurn === true)) {
            this._v154PrevEnemyTurn = enemyTurn;
            if (enemyTurn) this.combat_skillSynergy_onEnemyTurnStart?.();
            else this.combat_skillSynergy_onEnemyTurnEnd?.();
        }
    },

    combat_applyPotionSpell(potionDef, prepared) {
        if ((prepared?.spellTree || (prepared?.formId && prepared.formId !== 'bottle')) && !prepared._potionContentOnly) {
            const preparedWithTree = prepared.spellTree
                ? prepared
                : { ...prepared, spellTree: { root: this.combat_getPotionSpellTreeRoot(potionDef, prepared) } };
            return this.combat_applyPotionSpellTree(potionDef, preparedWithTree);
        }
        return this.combat_applyPotionSpellContent(potionDef, prepared, {});
    },

    combat_applyPotionSpellContent(potionDef, prepared, opts = {}) {
        const p = potionDef.params || {};
        const quality = Math.max(1, Math.min(3, Number(prepared.quality) || 1));
        const list = (this.enemies || []).filter(e => e.active);
        const round = Math.max(1, Number(this.round) || 1);
        const color = potionDef.color || '#f8fafc';
        const spellDef = this.combat_buildPotionSpellDef(potionDef, opts.releaseNode || null);
        const playReleaseVfx = (targets, releaseOpts = {}) => {
            if (opts.skipFormVfx) return opts.releasePoint || releaseOpts.point || null;
            const point = releaseOpts.point || opts.releasePoint;
            const origin = releaseOpts.origin || opts.releasePoint;
            return this.combat_playSpellFormVFX(spellDef, targets, {
                formId: spellDef.formId,
                nestingMode: spellDef.nestingMode,
                slotType: spellDef.slotType,
                point,
                origin,
                ...releaseOpts,
            });
        };
        const damage = (mult = 1) => Math.max(1, Math.round(round * mult * quality));
        const dealTo = (e, dmg, attr = 'skill') => {
            const result = e.takeDamage(dmg * frozenHitMult(this, e));
            const hp = result.hpDamage ?? result.actualDamage ?? 0;
            this.combat_recordDamage(hp, attr, 'main', this._currentDamageShotId);
            if (hp > 0) this.spawn_createFloatingText(e.pos.x, e.pos.y, `-${Math.ceil(hp)}`, color);
            if (result.killed) awardKillScore(this, e);
            return result;
        };
        const flash = (duration = 180) => {
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: `${color}33`, duration });
        };
        const impact = (targets, opts = {}) => {
            if (typeof this.combat_playSkillImpactVFX === 'function') {
                this.combat_playSkillImpactVFX(
                    { ...potionDef, source: 'potion', cost: 0 },
                    targets,
                    { color, limit: opts.limit || Math.min(6, targets.length || 1) }
                );
            }
        };
        const requireEnemies = () => {
            if (list.length > 0) return true;
            showToast('没有敌人可作用，药剂未消耗。');
            return false;
        };
        const requireAmmo = () => {
            if (this.ammoQueue && this.ammoQueue.length > 0) return true;
            showToast('没有弹药可强化，药剂未消耗。');
            return false;
        };

        if (potionDef.id === 'potion_frost_seal') {
            if (!requireEnemies()) return false;
            flash(220);
            playReleaseVfx(list, { radius: 124 + quality * 8, shakeMs: 120 });
            list.forEach(e => {
                e.applyTemp(-Math.round((p.tempDown || 40) * quality));
                e.frozenTurns = Math.max(e.frozenTurns || 0, Math.round((p.freezeFrames || 60) * quality));
                this.spawn_createParticle(e.pos.x, e.pos.y, color, 'mist');
                dealTo(e, damage(p.roundMult || 2), 'cryo');
            });
            impact(list);
            try { audio.playEffect('cryo'); } catch (e2) {}
        } else if (potionDef.id === 'potion_molten_flask') {
            if (!requireEnemies()) return false;
            flash(200);
            playReleaseVfx(list, { radius: 116 + quality * 8, shakeMs: 110 });
            list.forEach(e => {
                e.applyTemp(Math.round((p.tempUp || 45) * quality));
                this.spawn_createParticle(e.pos.x, e.pos.y, color, 'spark');
                dealTo(e, damage(p.roundMult || 2), 'pyro');
            });
            impact(list);
            try { audio.playEffect('pyro'); } catch (e2) {}
        } else if (potionDef.id === 'potion_storm_lure') {
            if (!requireEnemies()) return false;
            const source = list.slice().sort((a, b) => (b.displayHp || b.hp || 0) - (a.displayHp || a.hp || 0))[0];
            flash(180);
            playReleaseVfx([source], { radius: 82 + quality * 6 });
            if (this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                this.lightningBolts.push(new LightningBolt(source.pos.x, 0, source.pos.x, source.pos.y));
            }
            source.applyTemp(CONFIG.balance.lightningTempIncrease || 3);
            dealTo(source, damage(p.roundMult || 2), 'lightning');
            this.combat_lightning_triggerChain(source, damage(p.roundMult || 2), [source], (p.chainLevel || 8) + quality * 2);
            impact([source]);
            try { audio.playLightning(); } catch (e2) {}
        } else if (potionDef.id === 'potion_blade_shadow') {
            if (!requireEnemies()) return false;
            const swordCount = Math.max(1, (p.swordCount || 2) + quality - 1);
            const swordTargets = [];
            for (let i = 0; i < swordCount; i++) {
                swordTargets.push(list[Math.floor(Math.random() * list.length)]);
            }
            playReleaseVfx(swordTargets, { radius: 74 + quality * 6 });
            for (let i = 0; i < swordCount; i++) {
                const target = swordTargets[i];
                const spawnX = target.pos.x + (Math.random() - 0.5) * 60;
                const spawnY = Math.max(30, target.pos.y - 80);
                const swordConfig = { damage: damage(p.roundMult || 3), pyro: 0, cryo: 0, lightning: 0, overcharge: 0, wind: 0, multicast: 0, type: 'flying_sword' };
                const lvl = this.variantLevels ? (this.variantLevels.flying_sword || 1) : 1;
                this.combat_flyingSword_addSon(spawnX, spawnY, null, lvl, swordConfig, i * 5);
                this.combat_flyingSword_assignTarget(target);
            }
            impact(list, { limit: swordCount });
            try { audio.playEffect('split'); } catch (e2) {}
        } else if (potionDef.id === 'potion_collapse_vial') {
            if (!requireEnemies()) return false;
            const center = list.slice().sort((a, b) => b.pos.y - a.pos.y)[0];
            const radius = (p.radius || 95) + quality * 12;
            const targets = list.filter(e => Math.hypot(e.pos.x - center.pos.x, e.pos.y - center.pos.y) <= radius);
            flash(220);
            playReleaseVfx(targets, { point: center.pos, radius, shakeMs: 170 });
            targets.forEach(e => {
                e.bumpOffsetY = Math.min(e.bumpOffsetY || 0, -8);
                this.spawn_createParticle(e.pos.x, e.pos.y + e.height / 2, color, 'mist');
                dealTo(e, damage(p.roundMult || 3), 'skill');
            });
            impact(targets);
            try { audio.playEffect('split'); } catch (e2) {}
        } else if (potionDef.id === 'potion_echo_phial') {
            if (!requireAmmo()) return false;
            const ammo = this.ammoQueue[0];
            ammo.multicast = (ammo.multicast || 0) + (p.multicastBonus || 1);
            ammo._potionEchoCopyChance = Math.max(ammo._potionEchoCopyChance || 0, p.copyChance || 0.45);
            playReleaseVfx([], { targetMode: 'ammo_socket', point: { x: this.width / 2, y: this.height - 80 }, radius: 56 });
            this.ui_updateAmmoUI();
            this.spawn_createFloatingText(this.width / 2, this.height - 120, '回响药剂', color);
            try { audio.playPowerup(3); } catch (e2) {}
        } else if (potionDef.id === 'potion_venom_mist') {
            if (!requireEnemies()) return false;
            flash(180);
            playReleaseVfx(list, { radius: 128 + quality * 8 });
            list.forEach(e => {
                if (typeof e.applyVenom === 'function') e.applyVenom(venomLayers(this, (p.venomStacks || 3) * quality));
                this.spawn_createParticle(e.pos.x, e.pos.y, color, 'venom');
                dealTo(e, damage(p.roundMult || 1), 'venom');
            });
            impact(list);
            try { audio.playEffect('venom'); } catch (e2) {}
        } else if (potionDef.id === 'potion_prism_focus') {
            if (!requireAmmo()) return false;
            const ammo = this.ammoQueue[0];
            ammo.laser = (ammo.laser || 0) + (p.laserBonus || 2) + quality - 1;
            ammo.pierce = (ammo.pierce || 0) + (p.pierceBonus || 2) + quality - 1;
            ammo.damage = (ammo.damage || 0) + (p.damageBonus || 6) * quality;
            ammo.isLaser = true;
            ammo._potionPrismFocus = true;
            playReleaseVfx([], { targetMode: 'ammo_socket', point: { x: this.width / 2, y: this.height - 80 }, radius: 62 });
            this.ui_updateAmmoUI();
            this.spawn_createFloatingText(this.width / 2, this.height - 120, '棱镜药剂', color);
            try { audio.playPowerup(4); } catch (e2) {}
        } else if (potionDef.id === 'potion_overload_vial') {
            if (!requireEnemies()) return false;
            const center = list.slice().sort((a, b) => (b.displayHp || b.hp || 0) - (a.displayHp || a.hp || 0))[0];
            const radius = (p.radius || 90) + quality * 10;
            const targets = list.filter(e => Math.hypot(e.pos.x - center.pos.x, e.pos.y - center.pos.y) <= radius);
            flash(260);
            playReleaseVfx(targets, { point: center.pos, radius, shakeMs: 200 });
            targets.forEach(e => {
                e.applyTemp((p.tempUp || 25) * quality);
                this.spawn_createParticle(e.pos.x, e.pos.y, color, 'spark');
                dealTo(e, damage(p.roundMult || 5), 'overcharge');
            });
            impact(targets);
            try { audio.playEffect('explosion'); } catch (e2) {}
        } else {
            showToast('药剂效果尚未接入，药剂未消耗。');
            return false;
        }

        showToast(`释放药剂：${potionDef.name}`);
        return true;
    },

// --- [新增] 更新连射倍率 UI ---
    /**
     * @param {any} bonusAmount - TODO: Describe this parameter.
     */
    combat_updateMulticastDisplay(bonusAmount = 0) {
        // 基础是 1，加上当前累积的 multicast
        const total = 1 + (this.currentSession ? this.currentSession.multicast : 0);
        // [Task 3.2] 改为 EventBus 事件，由 hud.js 监听并更新 DOM
        eventBus.emit(EVENT_TYPES.UI_MULTICAST_UPDATE, { total, bonusAmount });
    },

// --- [新增] 播放倍率转移飞行特效 ---
    /**
     * @param {any} multicastValue - TODO: Describe this parameter.
     */
    combat_playMulticastTransferEffect(multicastValue) {
        // [Task 3.2] 改为 EventBus 事件，由 hud.js 监听并执行飞行特效 DOM 操作
        eventBus.emit(EVENT_TYPES.UI_MULTICAST_TRANSFER, {
            multicastValue,
            activeMarbleIndex: this.activeMarbleIndex
        });
    },

    combat_getSkillVisualTier(skill) {
        if (skill && skill.visualTier) return skill.visualTier;
        return skill && skill.source === 'base' ? 'default' : 'premium';
    },

    combat_getSkillVisualColor(skill) {
        return (skill && (skill.color || skill.params?.particleColor || skill.params?.explosionColor)) || '#c4b5fd';
    },

    // @perf-impact: [v13.0] 过载填装炮膛金环蓄能波 + 螺旋充能粒子 + 镀色弹光效（严格遵守画质档位预算）
    combat_playOverloadChamberVFX(attrColor = '#fbbf24', level = 1) {
        const quality = this.perfQualityLevel || 'high';
        const isLow = quality === 'low';
        const isMid = quality === 'medium';
        const cx = this.width / 2;
        const cy = Math.max(90, this.height - 92);
        const lv = Math.max(1, Math.min(3, Number(level) || 1));

        // 1. 炮膛金环蓄能波 + 外圈属性镀色环
        this.spawn_createSkillIgnition?.(cx, cy, '#fbbf24', {
            skillTier: 'premium',
            intensity: 0.92 + lv * 0.14,
            radius: 34 + lv * 6,
            withShockwave: true,
        });
        this.spawn_createAssimilationWave?.(cx, cy, '#fbbf24', {
            maxRadius: 46 + lv * 10,
            intensity: 0.95,
            growthSpeed: 3.4,
            fadeSpeed: 0.055,
        });
        if (!isLow) {
            this.spawn_createAssimilationWave?.(cx, cy, attrColor || '#fbbf24', {
                maxRadius: 34 + lv * 8,
                intensity: 0.85,
                growthSpeed: 2.6,
                fadeSpeed: 0.05,
            });
        }

        // 2. 螺旋向心充能粒子（金环 + 镀色双螺旋）
        const spiralCount = isLow ? 6 : (isMid ? 12 : 18);
        const orbitR = 32 + lv * 5;
        for (let i = 0; i < spiralCount; i++) {
            const angle = (i / spiralCount) * Math.PI * 2;
            const px = cx + Math.cos(angle) * orbitR;
            const py = cy + Math.sin(angle) * orbitR;
            const col = i % 2 === 0 ? '#fbbf24' : (attrColor || '#fde047');
            const p = this.spawn_createParticle?.(px, py, col, 'spark');
            if (p && p.vel) {
                // 向心收缩 + 切向旋转，呈现炮膛螺旋蓄能感
                const tangent = angle + Math.PI * 0.55;
                p.vel.x = Math.cos(tangent) * 1.45 - Math.cos(angle) * 2.1;
                p.vel.y = Math.sin(tangent) * 1.45 - Math.sin(angle) * 2.1;
                p.size = (p.size || 3) * (1.0 + lv * 0.12);
                p.life = 0.55;
                p.drag = 0.94;
            }
        }

        // 3. 镀色弹放射光丝（打击张力高光）
        const glintCount = isLow ? 3 : (isMid ? 6 : 8);
        for (let i = 0; i < glintCount; i++) {
            const angle = (i / glintCount) * Math.PI * 2 + 0.25;
            const p = this.spawn_createParticle?.(
                cx + Math.cos(angle) * 10,
                cy + Math.sin(angle) * 10,
                i % 2 === 0 ? '#fef9c3' : (attrColor || '#fbbf24'),
                'line'
            );
            if (p && p.vel) {
                p.vel.x = Math.cos(angle) * (2.6 + lv * 0.4);
                p.vel.y = Math.sin(angle) * (2.6 + lv * 0.4);
                p.life = 0.36;
                p.scale = { x: 14 + lv * 3, y: 0.55 };
            }
        }

        eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(251, 191, 36, 0.14)', duration: 160 });
    },

    // @perf-impact: 玩家主动技能释放反馈 - 复用 skill ignition 的粒子/冲击波三档预算，不新增常驻对象或 CONFIG.performance 字段
    combat_playSkillCastVFX(skill, opts = {}) {
        if (!skill || typeof this.spawn_createSkillIgnition !== 'function') return;
        const tier = this.combat_getSkillVisualTier(skill);
        const isPremium = tier === 'premium';
        const quality = this.perfQualityLevel || 'high';
        const color = opts.color || this.combat_getSkillVisualColor(skill);
        const x = Number.isFinite(opts.x) ? opts.x : this.width / 2;
        const y = Number.isFinite(opts.y) ? opts.y : Math.max(90, this.height - 88);

        this.spawn_createSkillIgnition(x, y, color, {
            skillTier: tier,
            intensity: opts.intensity ?? (isPremium ? 1.32 : 0.85),
            radius: opts.radius ?? (isPremium ? 48 : 32),
            withShockwave: opts.withShockwave ?? true,
        });

        // [v13.0] 释放蓄能震荡环 + 色散火花
        this.spawn_createAssimilationWave?.(x, y, color, {
            maxRadius: isPremium ? 62 : 42,
            intensity: isPremium ? 0.92 : 0.72,
            growthSpeed: isPremium ? 3.8 : 3.0,
            fadeSpeed: 0.055,
        });

        if (quality !== 'low') {
            const sparkCount = isPremium ? (quality === 'medium' ? 8 : 12) : 6;
            for (let i = 0; i < sparkCount; i++) {
                const a = (i / sparkCount) * Math.PI * 2;
                const p = this.spawn_createParticle?.(x, y, i % 3 === 0 ? '#f8fafc' : color, 'spark');
                if (p && p.vel) {
                    p.vel.x = Math.cos(a) * (isPremium ? 3.1 : 2.2);
                    p.vel.y = Math.sin(a) * (isPremium ? 3.1 : 2.2);
                    p.life = 0.42;
                }
            }
        }

        if (isPremium && quality !== 'low') {
            this.spawn_createSkillIgnition(x, Math.max(72, this.height * 0.22), color, {
                skillTier: tier,
                intensity: 0.65,
                radius: 30,
                withShockwave: false,
            });
        }
    },

    // @perf-impact: 玩家主动技能命中特效 - 目标数按画质截断，增强受击震荡环、色散火花与打击张力
    combat_playSkillImpactVFX(skill, targets, opts = {}) {
        if (!skill || typeof this.spawn_createSkillIgnition !== 'function') return;
        const list = (Array.isArray(targets) ? targets : [targets]).filter(e => e && e.active && e.pos);
        if (list.length === 0) return;

        const tier = this.combat_getSkillVisualTier(skill);
        const isPremium = tier === 'premium';
        const quality = this.perfQualityLevel || 'high';
        const defaultLimit = isPremium
            ? (quality === 'low' ? 3 : (quality === 'medium' ? 6 : 8))
            : (quality === 'low' ? 1 : 3);
        const limit = Math.max(0, Math.min(list.length, Number.isFinite(opts.limit) ? opts.limit : defaultLimit));
        const color = opts.color || this.combat_getSkillVisualColor(skill);

        for (let i = 0; i < limit; i++) {
            const e = list[i];
            const x = e.pos.x;
            const y = e.pos.y + (Number.isFinite(opts.offsetY) ? opts.offsetY : 0);
            this.spawn_createSkillIgnition(x, y, color, {
                skillTier: tier,
                intensity: isPremium ? 0.68 : 0.42,
                radius: isPremium ? 26 : 18,
                withShockwave: false,
            });
            // 受击震荡环
            if (typeof this.spawn_createAssimilationWave === 'function' && (quality !== 'low' || i === 0)) {
                this.spawn_createAssimilationWave(x, y, color, {
                    maxRadius: isPremium ? 42 : 30,
                    intensity: isPremium ? 0.62 : 0.45,
                    growthSpeed: 3.1,
                    fadeSpeed: 0.06,
                });
            }
            // 色散冲击火花（主色 + 高光白芯）
            if (quality !== 'low') {
                const bursts = isPremium ? (quality === 'medium' ? 4 : 6) : 3;
                for (let b = 0; b < bursts; b++) {
                    const ang = (b / bursts) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
                    const p = this.spawn_createParticle?.(x, y, b % 2 === 0 ? color : '#f8fafc', b % 2 === 0 ? 'spark' : 'line');
                    if (p && p.vel) {
                        const spd = 2.0 + Math.random() * 1.8;
                        p.vel.x = Math.cos(ang) * spd;
                        p.vel.y = Math.sin(ang) * spd;
                        p.life = 0.34;
                        if (p.mode === 'line') p.scale = { x: 14, y: 0.5 };
                    }
                }
            }
        }
    },
// 在 Game 类中
    /**
     * @param {any} skill - TODO: Describe this parameter.
     */
    // @section:skill_type_dispatch - 技能类型分发：主动/被动/触发分支
    combat_activateSkill(skill) {
        if (skill?.id === BETA_GOLEM_COMBAT.id || skill?.id === BETA_GOLEM_COMBAT.repairSkillId) {
            return this.combat_activateBetaGolemSkill(skill.id);
        }
        if (this.phase !== 'combat' || this.isEnemyTurn || this.skillPoints < skill.cost) return;

        // 1. 扣除消耗
        this.skillPoints -= skill.cost;
        this.ui.updateSkillPoints(this.skillPoints);
        this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
        if (typeof this.ui_renderMobileCombatDock === 'function') this.ui_renderMobileCombatDock();
        if (typeof this.combat_skillCharge_tryAward === 'function') {
            this.combat_skillCharge_tryAward();
            this.combat_skillCharge_updateUI();
        }

        try {
            audio.playPowerup?.(5);
            audio.triggerMicroDuck?.('fx:skill', { targetGain: 0.66, durationMs: 260 });
        } catch (_) {}
        try { showToast(`释放: ${skill.name}!`); } catch (_) {}
        this.combat_playSkillCastVFX(skill);

        // [v15.4 · 05 §A.5 / 02 §10] 唯一技能管线入口。
        // T0（R1–R5）惰性：无变异 / ocMult≡1 / 无催化 ⇒ 与 V15.3 逐位一致（I10）。
        const pipeline = runSkillPipeline(this, skill, {
            dispatch: (ctx, castSkill) => {
                // I1：技能来源伤害不得产生充能 / SP / 超频（onHit / onBreak 入口早退）
                this._skillOriginDamageActive = true;
                try { this.combat_skillDispatch(ctx, castSkill); }
                finally { this._skillOriginDamageActive = false; }
            },
            skillLevel: this.combat_getSkillLevel(skill.id),
        });
        this._skillPipelineCtx = pipeline && pipeline.ok ? pipeline : null;
        if (pipeline?.ok && hasRelic(this, 'rune_resonance_core')) this._skillCastDamageBuffRound = this.round;
        if (Number.isFinite(pipeline?.catalystMult)) {
            // 出膛快照读 `game.skillCatalystMult`（cat 层上游值；已按 Upc_cat / 阶位硬钳）
            this.skillCatalystMult = pipeline.catalystMult;
        }
        return pipeline;
    },

    /** 段③ 宿主分发：读 `ctx.params`（段② 词条变异已改写），伤害型输出乘 `ctx.ocMult` */
    combat_skillDispatch(ctx, skill) {
        const ocMult = Number(ctx?.ocMult) > 0 ? Number(ctx.ocMult) : 1;
        const p = (ctx && ctx.params) || skill.params;

        // [核心修改] 使用 methodId 进行逻辑分发
        const method = skill.methodId;

        if (method === 'repulsion') {
            let pushedCount = 0;
            this.enemies.forEach(e => {
                if (e.active) {
                    e.bumpOffsetY = Math.min(e.bumpOffsetY || 0, -Math.abs(p.visualShake || 8));
                    pushedCount++;
                    this.spawn_createParticle(e.pos.x, e.pos.y + e.height/2, p.particleColor, 'mist');
                }
            });
            this.spawn_createShockwave(this.width/2, this.height/2, p.shockwaveColor);
            if(pushedCount > 0) audio.playEffect('split');
            // [重构] 将直接 DOM 操作提取到 ui_system.js 的 ui_triggerScreenShake 方法
            this.ui_triggerScreenShake(200);
        }
        else if (method === 'chain_lightning_all') {
            // === [新增] 全屏闪电链逻辑 ===
            const dmg = (p.baseDmg + (this.round * p.roundMult)) * ocMult;

            // [Task 3.2] 视觉：全屏微闪 - 改为 EventBus 事件，由 ui_system.js 监听
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 200 });
            // [重构] 将直接 DOM 操作提取到 ui_system.js 的 ui_triggerScreenShake 方法
            this.ui_triggerScreenShake(200);
            // 倒序遍历（防止数组变动影响）
            // 策略：对每个敌人从天降下一道闪电，并以此为起点尝试触发连锁
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const e = this.enemies[i];
                if (e.active) {
                    // 1. 视觉：天雷 (从屏幕顶端打到敌人头顶)
                    const startX = e.pos.x + (Math.random() - 0.5) * 50;
                    // [自适应性能] 闪电特效数量上限
                    if (this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                        this.lightningBolts.push(new LightningBolt(startX, 0, e.pos.x, e.pos.y));
                    }

                    // 2. 造成主伤害
                    // @section:skill_cooldown_and_cost - 冷却时间检查与能量消耗
                    const damageResult = e.takeDamage(dmg * frozenHitMult(this, e));
                    const hpDamage = damageResult.hpDamage ?? damageResult.actualDamage ?? 0;
                    this.combat_recordDamage(hpDamage, 'lightning', 'main', this._currentDamageShotId);
                    if (hpDamage > 0) this.spawn_createFloatingText(e.pos.x, e.pos.y, `-${Math.ceil(hpDamage)}`, '#c084fc');

                    // 3. 施加感电效果 (温度)
                    e.applyTemp(CONFIG.balance.lightningTempIncrease || 3);

                    // 4. [关键] 触发连锁
                    // 我们调用已有的 triggerLightningChain，把当前敌人 e 作为源头
                    // 传递 [e] 作为历史记录，防止闪电瞬间弹回给自己
                    // 使用 p.chainLevel (如果配置了) 或者默认 15 级
                    const skillChainLevel = p.chainLevel || 15;
                    this.combat_lightning_triggerChain(e, dmg, [e], skillChainLevel);

                    if (damageResult.killed) awardKillScore(this, e);
                }
            }
            audio.playLightning();

        }
        else if (method === 'enhance_ammo') {
            // === [修改] 强化弹药逻辑（支持光属性和散射） ===
            if (this.ammoQueue.length > 0) {
                const nextAmmo = this.ammoQueue[0];

                // 1. 遍历并应用 buffs (包含 scatter)
                for (const [key, val] of Object.entries(p.buffs)) {
                    // 如果是 damage, scatter, bounce 等数局属性，直接累加
                    if (typeof nextAmmo[key] === 'number' || nextAmmo[key] === undefined) {
                        nextAmmo[key] = (nextAmmo[key] || 0) + val;
                    }
                }

                // 2. 处理 [光属性] 开关
                if (p.forceLaser) {
                    // 激活激光逻辑标志
                    nextAmmo.isLaser = true;
                    // 确保激光层数至少为 1 (如果 buffs 里没配 laser)
                    if (!nextAmmo.laser || nextAmmo.laser <= 0) {
                        nextAmmo.laser = 1;
                    }
                }

                // 3. 处理 [爆破属性] 开关
                if (p.forceExplosive) nextAmmo.explosive = true;

                // 4. 视觉反馈：技能点燃
                this.spawn_createSkillIgnition(this.width/2, this.height - 80, p.explosionColor);
                this.ui_updateAmmoUI();
                this.spawn_createFloatingText(this.width/2, this.height - 120, p.floatText, p.explosionColor);
            // @section:skill_effect_apply - 技能效果应用（伤害/增益/召唤）
            } else {
                // 返还 SP
                this.skillPoints += skill.cost;
                this.ui.updateSkillPoints(this.skillPoints);
                this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
                showToast("无弹药可强化");
            }
        }

        // ==================== [技能系统迭代] 新技能方法分发 ====================

        else if (method === 'skill_frost_prison') {
            // 冰牢封印：冻结所有敢人 + 冻结期伤害加成
            const freezeFrames = Math.round(p.freezeDuration * 60); // 秒 -> 帧
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 300 });
            this.ui_triggerScreenShake(150);
            let frozenCount = 0;
            this.enemies.forEach(e => {
                if (e.active) {
                    // 利用现有温度机制：将温度拉满至冰结阈值 -100
                    e.temp = -100;
                    // 设置冻结计时（复用 frozenTurns 字段，单位为帧）
                    e.frozenTurns = Math.max(e.frozenTurns || 0, freezeFrames);
                    // 标记冻结期伤害加成
                    e._frostPrisonAmp = p.damageAmpBonus;
                    frozenCount++;
                    this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'mist');
                    this.spawn_createFloatingText(e.pos.x, e.pos.y - 20, '❄️冻结!', '#67e8f9');
                }
            });
            if (frozenCount > 0) {
                this.combat_playSkillImpactVFX(skill, this.enemies, { color: p.particleColor });
                try { audio.playEffect('cryo'); } catch(e2) {}
            }
        }

        else if (method === 'skill_thunder_call') {
            // 雷神降临：对所有敢人各落一道天雷 + 感电
            const dmg = (p.baseDmg + (this.round * p.roundMult)) * ocMult;
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 200 });
            this.ui_triggerScreenShake(200);
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const e = this.enemies[i];
                if (e.active) {
                    const startX = e.pos.x + (Math.random() - 0.5) * 50;
                    // [自适应性能] 闪电特效数量上限
                    if (this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                        this.lightningBolts.push(new LightningBolt(startX, 0, e.pos.x, e.pos.y));
                    }
                    const damageResult = e.takeDamage(dmg * frozenHitMult(this, e));
                    const hpDamage = damageResult.hpDamage ?? damageResult.actualDamage ?? 0;
                    this.combat_recordDamage(hpDamage, 'lightning', 'main', this._currentDamageShotId);
                    if (hpDamage > 0) this.spawn_createFloatingText(e.pos.x, e.pos.y, `-${Math.ceil(hpDamage)}`, p.boltColor);
                    e.applyTemp(CONFIG.balance.lightningTempIncrease || 3);
                    const skillChainLevel = p.chainLevel || 10;
                    this.combat_lightning_triggerChain(e, dmg, [e], skillChainLevel);
                    if (damageResult.killed) awardKillScore(this, e);
                }
            }
            this.combat_playSkillImpactVFX(skill, this.enemies, { color: p.boltColor || p.particleColor });
            try { audio.playLightning(); } catch(e2) {}
        }

        else if (method === 'skill_kinetic_burst') {
            // 动能爆发：下一发弹珠弹跳次数上限 + 每次弹跳额外伤害
            if (this.ammoQueue.length > 0) {
                const nextAmmo = this.ammoQueue[0];
                nextAmmo.bounce = (nextAmmo.bounce || 0) + p.bounceBonus;
                // 将每次弹跳额外伤害存入弹珠定义，供 projectile.js 读取
                nextAmmo._kineticBurstDmg = (nextAmmo._kineticBurstDmg || 0) + p.flatDamagePerBounce;
                this.spawn_createSkillIgnition(this.width/2, this.height - 80, p.particleColor);
                this.ui_updateAmmoUI();
                this.spawn_createFloatingText(this.width/2, this.height - 120, p.floatText, p.particleColor);
                try { audio.playPowerup(3); } catch(e2) {}
            } else {
                this.skillPoints += skill.cost;
                this.ui.updateSkillPoints(this.skillPoints);
                this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
                showToast('无弹药可强化');
            }
        }

        else if (method === 'skill_meltdown_nova') {
            // 熔毁新星：对所有敢人施加过热状态
            const overheatThreshold = 100; // 爆炸阈值
            const targetTemp = Math.round(overheatThreshold * p.tempRatio);
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 250 });
            this.ui_triggerScreenShake(180);
            let heatedCount = 0;
            this.enemies.forEach(e => {
                if (e.active) {
                    // 只向上拉温度，不降温
                    if (e.temp < targetTemp) {
                        // @section:skill_visual_feedback - 技能视觉反馈与音效触发
                        e.temp = targetTemp;
                    }
                    heatedCount++;
                    this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                    this.spawn_createFloatingText(e.pos.x, e.pos.y - 20, '🔥过热!', '#fb923c');
                }
            });
            if (heatedCount > 0) {
                this.combat_playSkillImpactVFX(skill, this.enemies, { color: p.particleColor });
                try { audio.playEffect('pyro'); } catch(e2) {}
            }
        }

        else if (method === 'skill_blade_rain') {
            // 剑刃雨：召唤多道飞剑斩击随机敢人
            const swordDmg = Math.round(this.round * p.roundMult * ocMult);
            const activeEnemies = this.enemies.filter(e => e.active);
            if (activeEnemies.length === 0) {
                this.skillPoints += skill.cost;
                this.ui.updateSkillPoints(this.skillPoints);
                this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
                showToast('没有敢人可攻击');
                return;
            }
            for (let i = 0; i < p.swordCount; i++) {
                // 随机选择目标敢人
                const target = activeEnemies[Math.floor(Math.random() * activeEnemies.length)];
                const spawnX = target.pos.x + (Math.random() - 0.5) * 60;
                const spawnY = Math.max(30, target.pos.y - 80);
                const swordConfig = {
                    damage: swordDmg,
                    pyro: 0, cryo: 0, lightning: 0, overcharge: 0, wind: 0,
                    multicast: 0,
                    type: 'flying_sword'
                };
                const lvl = this.variantLevels ? (this.variantLevels.flying_sword || 1) : 1;
                this.combat_flyingSword_addSon(spawnX, spawnY, null, lvl, swordConfig, i * 5);
                this.combat_flyingSword_assignTarget(target);
            }
            this.combat_playSkillImpactVFX(skill, activeEnemies, { color: p.particleColor, limit: p.swordCount });
            this.spawn_createFloatingText(this.width/2, this.height/2, '剑刃雨!', p.particleColor);
            try { audio.playEffect('split'); } catch(e2) {}
        }

        else if (method === 'skill_prismatic_shot') {
            // 棱光炮：下一发弹珠同时携带火/冰/雷三种属性
            if (this.ammoQueue.length > 0) {
                const nextAmmo = this.ammoQueue[0];
                nextAmmo.pyro = (nextAmmo.pyro || 0) + p.pyroStacks;
                nextAmmo.cryo = (nextAmmo.cryo || 0) + p.cryoStacks;
                nextAmmo.lightning = (nextAmmo.lightning || 0) + p.lightningStacks;
                // 标记强制触发元素聚变判定
                nextAmmo._forceFusion = p.forceFusion;
                this.spawn_createSkillIgnition(this.width/2, this.height - 80, p.explosionColor);
                this.ui_updateAmmoUI();
                this.spawn_createFloatingText(this.width/2, this.height - 120, p.floatText, p.explosionColor);
                try { audio.playPowerup(4); } catch(e2) {}
            } else {
                this.skillPoints += skill.cost;
                this.ui.updateSkillPoints(this.skillPoints);
                this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
                showToast('无弹药可强化');
            }
        }

        // ==================== [技能来源扩展] 新增技能（基础/词条/遗物/商店）统一分发 ====================
        else if (typeof this.combat_activateSkillExtended === 'function') {
            this.combat_activateSkillExtended(skill, p, method, ctx);
        }
    },

    /**
     * combat_recomputeActiveSkills - 重算技能池并维护装配（loadout）
     *
     * [技能装配系统] 区分两层：
     *   - this.unlockedSkills：四类来源（基础/词条/遗物/商店）的并集 = 玩家已解锁的「技能池」，可超过 4 个。
     *   - this.equippedSkillIds：玩家选择装备到战斗技能栏的子集（≤ maxEquippedSkills，默认 4）。
     *   - this.activeSkills：池中 id ∈ equippedSkillIds 的技能（按装备顺序），即技能栏实际渲染/可释放的列表。
     *
     * 装配规则：
     *   - 新解锁的技能若有空位 → 自动装备；若已满 4 个 → 进入池但不装备，并触发技能编辑器强制弹出。
     *   - 玩家在编辑器里「卸下」的技能仍留在池中（不丢失），可随时重新装备。
     *   - 词条技能随符文重排动态增减；离开池的技能会自动从装配中剔除。
     *   - 通过 this._seenSkillIds 记录上次池快照，避免把玩家手动卸下的技能反复自动装回。
     *
     * 任何来源变化（放符文 / 拾遗物 / 商店购买 / 局开始）都应调用本方法。
     *
     * @param {object} [opts]
     * @param {boolean} [opts.allowEditorPopup=true] 是否允许在装备已满又有新解锁时自动弹出编辑器
     * @returns {boolean} 装配后的 activeSkills 是否发生变化
     */
    /**
     * [v13.0] 查询技能当前等级（默认 Lv.1，封顶 CONFIG.skillProgression.maxLevel = 3）
     */
    combat_getSkillLevel(skillId) {
        const maxLv = CONFIG?.skillProgression?.maxLevel || 3;
        const raw = Number(this.skillLevels?.[skillId]);
        if (!Number.isFinite(raw) || raw < 1) return 1;
        return Math.max(1, Math.min(maxLv, Math.floor(raw)));
    },

    /**
     * [v13.0] 获取技能当前等级倍率（Lv.1=1.0, Lv.2=1.30, Lv.3=1.65）
     */
    combat_getSkillLevelMultiplier(skillId) {
        const lv = this.combat_getSkillLevel(skillId);
        const map = CONFIG?.skillProgression?.levelMultipliers || { 1: 1.0, 2: 1.3, 3: 1.65 };
        return Number(map[lv]) || 1.0;
    },

    /**
     * [v13.0] 获取技能升级元数据（用于技能抽屉按钮与校验）
     */
    combat_getSkillUpgradeInfo(skillId) {
        const prog = CONFIG?.skillProgression || {};
        const maxLevel = prog.maxLevel || 3;
        const level = this.combat_getSkillLevel(skillId);
        const nextLevel = level < maxLevel ? level + 1 : null;
        const cost = nextLevel ? (prog.upgradeCosts?.[nextLevel] ?? (nextLevel === 2 ? 18 : 36)) : 0;
        const mults = prog.levelMultipliers || { 1: 1.0, 2: 1.3, 3: 1.65 };
        const pool = Array.isArray(this.unlockedSkills) ? this.unlockedSkills : [];
        const active = Array.isArray(this.activeSkills) ? this.activeSkills : [];
        const isUnlocked = pool.some(s => s && s.id === skillId) || active.some(s => s && s.id === skillId);
        const fragments = Math.max(0, Number(this.runFragments) || 0);
        let reason = '';
        if (!isUnlocked) reason = 'not_unlocked';
        else if (!nextLevel) reason = 'max_level';
        else if (fragments < cost) reason = 'insufficient_fragments';
        return {
            skillId,
            level,
            maxLevel,
            nextLevel,
            cost,
            fragments,
            isUnlocked,
            canUpgrade: reason === '',
            reason,
            multiplier: Number(mults[level]) || 1.0,
            nextMultiplier: nextLevel ? (Number(mults[nextLevel]) || 1.0) : null,
        };
    },

    /**
     * [v13.0] 消耗局内碎片（runFragments）将已解锁技能从 Lv.1 升至 Lv.3
     */
    combat_upgradeSkill(skillId) {
        const info = this.combat_getSkillUpgradeInfo(skillId);
        const skill = (SKILL_DB || []).find(s => s && s.id === skillId) || null;
        if (!skill || !info.isUnlocked) {
            try { showToast('请先解锁该技能后再升级'); } catch (_) {}
            return { ok: false, reason: 'not_unlocked', skillId };
        }
        if (!info.nextLevel) {
            try { showToast(`【${skill.name}】已达最高等级 Lv.${info.maxLevel}`); } catch (_) {}
            return { ok: false, reason: 'max_level', skillId, level: info.level };
        }
        if (info.fragments < info.cost) {
            try { showToast(`局内碎片不足（需要 ${info.cost}，当前 ${info.fragments}）`); } catch (_) {}
            return { ok: false, reason: 'insufficient_fragments', skillId, cost: info.cost, fragments: info.fragments };
        }
        this.runFragments = Math.max(0, info.fragments - info.cost);
        if (!this.skillLevels || typeof this.skillLevels !== 'object') this.skillLevels = {};
        this.skillLevels[skillId] = info.nextLevel;

        if (this.phase === 'combat') {
            this.combat_playOverloadChamberVFX?.(skill.color || '#fbbf24', info.nextLevel);
        }
        try { audio.playPowerup?.(4); } catch (e2) {}
        try { showToast(`⚡ 【${skill.name}】升至 Lv.${info.nextLevel}！`); } catch (_) {}

        this.ui?.updateSkillBar?.(this.skillPoints || 0, this.activeSkills || []);
        this.ui_renderMobileCombatDock?.();
        if (typeof this.ui_updateRunFragmentDisplay === 'function') this.ui_updateRunFragmentDisplay();
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        return {
            ok: true,
            skillId,
            level: info.nextLevel,
            cost: info.cost,
            remainingFragments: this.runFragments,
        };
    },

    /**
     * [v13.0] 汇总 3 个技能槽的渐进解锁里程碑状态（供 combat_recomputeActiveSkills 与技能指南抽屉共用）
     */
    combat_getSkillSlotStatus() {
        const prog = CONFIG?.skillProgression || {};
        const s2Cfg = prog.slots?.slot2 || {};
        const unlockRound = Number(s2Cfg.unlockRound ?? 4);
        const unlockElementLayers = Number(s2Cfg.unlockElementLayers ?? 6);
        const unlockOnBoss = s2Cfg.unlockOnBoss !== false;

        const counts = { pyro: 0, cryo: 0, lightning: 0, venom: 0, bounce: 0, pierce: 0, scatter: 0, laser: 0 };
        const mag = Array.isArray(this.ammoQueue) && this.ammoQueue.length > 0
            ? this.ammoQueue
            : (Array.isArray(this.workshopRun?.baseMagazine) ? this.workshopRun.baseMagazine : []);
        for (const r of mag) {
            if (!r) continue;
            for (const k of Object.keys(counts)) {
                const v = Number(r[k]) || 0;
                if (v > 0) counts[k] += v;
            }
            if (r.isLaser) counts.laser += 1;
        }
        for (const slot of (this.runeGrid || [])) {
            if (!slot) continue;
            const def = (typeof RUNE_DB !== 'undefined' ? RUNE_DB : []).find(d => d && d.id === (slot.id || slot));
            if (def && counts[def.element] !== undefined) {
                counts[def.element] += (Number(slot.level) || 1) * (Number(def.baseStatPerLevel) || 1);
            }
        }
        let dominantKey = 'damage';
        let dominantLayers = 0;
        for (const [k, v] of Object.entries(counts)) {
            if (v > dominantLayers) {
                dominantLayers = v;
                dominantKey = k;
            }
        }
        const roundNow = Number(this.round) || 1;
        const isBossActive = Array.isArray(this.enemies) && this.enemies.some(e => e && e.active && (e.isBoss || e.type === 'boss'));
        const hasBossHistory = (Array.isArray(this.bossDefeatedLog) && this.bossDefeatedLog.length > 0) || (Number(this._bossSpawnCount) || 0) > 0;
        const bossCondition = unlockOnBoss && (isBossActive || hasBossHistory);

        const awakened = !!this.firstSkillChargeUnlocked;
        const slot2Unlocked = awakened && (roundNow >= unlockRound || dominantLayers >= unlockElementLayers || bossCondition);

        const rwIds = this._activeRunewordIds instanceof Set ? this._activeRunewordIds : new Set();
        const owned = Array.isArray(this.ownedRelics) ? this.ownedRelics : [];
        const purchased = Array.isArray(this.purchasedSkillIds) ? this.purchasedSkillIds : [];
        const extraTrumpPool = [];
        for (const sk of (SKILL_DB || [])) {
            if (!sk || !sk.id || sk.source === 'legacy' || sk.slotRole === 'tactical' || sk.slotRole === 'resonance') continue;
            if (sk.id === BETA_GOLEM_COMBAT.repairSkillId) {
                if (this.combat_getBetaSiegeRepairTarget?.()) extraTrumpPool.unshift(sk);
                continue;
            }
            if (sk.id === BETA_GOLEM_COMBAT.id) {
                if (this.combat_hasBetaGolemBlueprint?.()) {
                    extraTrumpPool.push(this.combat_betaGolemRuneReady?.() ? { ...sk, cost: 0 } : sk);
                }
                continue;
            }
            let unlocked = false;
            if (sk.unlockRuneword && rwIds.has(sk.unlockRuneword)) unlocked = true;
            else if (sk.unlockRelic && owned.includes(sk.unlockRelic)) unlocked = true;
            if (!unlocked && purchased.includes(sk.id)) unlocked = true;
            if (unlocked) extraTrumpPool.push(sk);
        }

        const chargePct = Math.round(Math.max(0, Math.min(1, Number(this.skillChargeActualValue) || 0)) * 100);
        return {
            awakened,
            dominantKey,
            dominantLayers,
            round: roundNow,
            extraTrumpPool,
            slot1: {
                unlocked: awakened,
                ruleText: prog.slots?.slot1?.label || '首次技能充能满条（100%）觉醒解锁',
                progressText: awakened ? '已觉醒' : `蓄能进度 ${chargePct}%`,
            },
            slot2: {
                unlocked: slot2Unlocked,
                unlockRound,
                unlockElementLayers,
                ruleText: s2Cfg.label || `第 ${unlockRound} 回合 / 主属性累计 ≥${unlockElementLayers} 层 / 首领战解锁`,
                progressText: slot2Unlocked
                    ? '已解锁'
                    : (awakened
                        ? `当前 R${roundNow}/${unlockRound} · 主属性 ${dominantLayers}/${unlockElementLayers} 层`
                        : '需先完成首技充能觉醒'),
            },
            slot3: {
                unlocked: awakened && extraTrumpPool.length > 0,
                ruleText: prog.slots?.slot3?.label || '激活符文词条 / 拾取技能遗物 / 局内商店购买解锁',
                progressText: (awakened && extraTrumpPool.length > 0)
                    ? `已解锁 ${extraTrumpPool.length} 项王牌技`
                    : '未获得词条/遗物/商店王牌技能',
            },
        };
    },

    combat_recomputeActiveSkills(opts = {}) {
        const allowEditorPopup = opts.allowEditorPopup !== false;
        const findSkill = (id) => (SKILL_DB || []).find(s => s && s.id === id) || null;
        const cap = (CONFIG.gameplay && CONFIG.gameplay.maxEquippedSkills) || 3;

        // —— 0. 确保默认常驻连射槽与技能槽存在于特殊槽池中 ——
        if (!Array.isArray(this.unlockedSlots)) this.unlockedSlots = [];
        for (const baseSlot of ['multicast', 'skill_point']) {
            if (!this.unlockedSlots.includes(baseSlot)) this.unlockedSlots.push(baseSlot);
        }
        this.slotCount = Math.max(2, Number(this.slotCount) || 2);

        // —— 1. [v13.0] 初始零技能门控：首次技能充能满条觉醒前，activeSkills 为空数组 ——
        if (!this.firstSkillChargeUnlocked) {
            const prev = Array.isArray(this.activeSkills) ? this.activeSkills : [];
            const changed = prev.length !== 0;
            this.unlockedSkills = [];
            this.equippedSkillIds = [];
            this.activeSkills = [];
            this._seenSkillIds = new Set();

            if (this.ui && typeof this.ui.updateSkillBar === 'function') {
                this.ui.updateSkillBar(this.skillPoints || 0, this.activeSkills);
            }
            if (typeof this.ui_renderMobileCombatDock === 'function') {
                this.ui_renderMobileCombatDock();
            }
            if (typeof document !== 'undefined') {
                const skillBar = document.getElementById('skill-bar');
                if (skillBar) {
                    const potionUnlocked = this.potionAlchemyUnlocked !== false && !!this.preparedPotionSpell;
                    skillBar.style.display = (this.phase === 'combat' && potionUnlocked) ? 'flex' : 'none';
                }
                const spPanel = document.getElementById('sp-panel');
                if (spPanel) {
                    spPanel.style.opacity = '0';
                    spPanel.style.pointerEvents = 'none';
                }
                const editBtn = document.getElementById('skill-editor-open-btn');
                if (editBtn) editBtn.style.display = 'none';
            }
            return changed;
        }

        // —— 2. [v13.0] 渐进 3 槽装配 ——
        // 槽 1（首满充能觉醒 · 1 SP）：过载填装
        // 槽 2（流派奥义 · 2 SP）：仅在达成回合/主属性/首领里程碑后解锁
        // 槽 3（战术王牌）：仅通过符文词条/遗物/商店解锁（不再白送炼金屏障）
        const status = this.combat_getSkillSlotStatus();
        const detectDominantResonanceId = () => {
            const bestKey = status.dominantKey;
            if (bestKey === 'pyro') return 'skill_res_pyro';
            if (bestKey === 'cryo') return 'skill_res_cryo';
            if (bestKey === 'lightning') return 'skill_res_lightning';
            if (bestKey === 'venom') return 'skill_res_venom';
            if (bestKey === 'bounce' || bestKey === 'laser') return 'skill_res_echo';
            return 'skill_res_volley';
        };

        const resonancePool = status.slot2.unlocked
            ? (SKILL_DB || []).filter(s => s && s.slotRole === 'resonance')
            : [];
        const extraTrumpPool = status.extraTrumpPool;

        const slot1 = findSkill('skill_overload_chamber');
        const autoResId = detectDominantResonanceId();
        const slot2 = status.slot2.unlocked
            ? ((this._v10SelectedResonanceId && findSkill(this._v10SelectedResonanceId))
                || findSkill(autoResId)
                || findSkill('skill_res_volley'))
            : null;
        const slot3 = extraTrumpPool.length > 0
            ? (extraTrumpPool.find(s => s.id === BETA_GOLEM_COMBAT.repairSkillId)
                || (this._v10SelectedTrumpId && extraTrumpPool.find(s => s.id === this._v10SelectedTrumpId))
                || extraTrumpPool[0])
            : null;

        const pool = [
            ...(slot1 ? [slot1] : []),
            ...resonancePool,
            ...extraTrumpPool,
        ];
        this.unlockedSkills = pool;
        const hasPool = pool.length > 0;

        const result = [slot1, slot2, slot3].filter(Boolean).slice(0, cap);
        this.equippedSkillIds = result.map(s => s.id);
        this._seenSkillIds = new Set(pool.map(s => s.id));
        const overflowNewCount = 0;

        const prev = Array.isArray(this.activeSkills) ? this.activeSkills : [];
        const changed = prev.length !== result.length || result.some((s, i) => (prev[i] && prev[i].id) !== s.id);
        this.activeSkills = result;

        // —— 5. 刷新技能栏 / SP 面板 / 编辑器入口（DOM 不可用时安全跳过） ——
        if (this.ui && typeof this.ui.updateSkillBar === 'function') {
            this.ui.updateSkillBar(this.skillPoints || 0, this.activeSkills);
        }
        if (typeof this.ui_renderMobileCombatDock === 'function') {
            this.ui_renderMobileCombatDock();
        }
        if (typeof document !== 'undefined') {
            const skillBar = document.getElementById('skill-bar');
            if (skillBar) {
                skillBar.style.display = (this.phase === 'combat' && this.activeSkills.length > 0) ? 'flex' : 'none';
            }
            const spPanel = document.getElementById('sp-panel');
            if (spPanel) {
                if ((this.phase === 'gathering' || this.phase === 'combat') && hasPool) {
                    spPanel.style.opacity = '1';
                    spPanel.style.pointerEvents = 'auto';
                } else {
                    spPanel.style.opacity = '0';
                    spPanel.style.pointerEvents = 'none';
                }
            }
            // 编辑器入口按钮：技能池非空且处于 gathering/combat 阶段时显示
            const editBtn = document.getElementById('skill-editor-open-btn');
            if (editBtn) {
                const show = hasPool && (this.phase === 'gathering' || this.phase === 'combat');
                editBtn.style.display = show ? 'inline-flex' : 'none';
                editBtn.textContent = `✎ 技能 ${this.equippedSkillIds.length}/${cap}`;
                if (editBtn.dataset.bound !== 'true') {
                    editBtn.dataset.bound = 'true';
                    editBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (typeof this.ui_openSkillEditor === 'function') this.ui_openSkillEditor();
                    });
                }
            }
            // 编辑器若正开着，同步刷新内容
            if (typeof this.ui_renderSkillEditor === 'function') {
                const ov = document.getElementById('skill-editor-overlay');
                if (ov && ov.classList.contains('is-open')) this.ui_renderSkillEditor();
            }
        }

        // —— 6. 新解锁但装备已满 → 强制弹出技能编辑器让玩家取舍 ——
        if (overflowNewCount > 0 && allowEditorPopup && typeof this.ui_openSkillEditor === 'function') {
            this.ui_openSkillEditor({ forced: true });
        }

        return changed;
    },

    /**
     * combat_activateSkillExtended - 新增技能的效果分发器
     *
     * [技能来源扩展] 与既有 combat_activateSkill 的 if/else 链分离，集中实现新技能，
     * 避免单个方法过长。调用前 combat_activateSkill 已扣除 SP 并播放通用反馈。
     * 若技能因「无弹药 / 无敌人」无法生效，本方法负责返还 SP。
     *
     * @param {object} skill - SKILL_DB 条目
     * @param {object} p     - skill.params 快捷引用
     * @param {string} method - skill.methodId
     */
    combat_activateSkillExtended(skill, p, method, ctx = null) {
        // [v15.4] 超频倍率：管线段① 自动消耗 1 枚超频（T1+），伤害型输出乘 ocMult
        const ocMult = Number(ctx?.ocMult) > 0 ? Number(ctx.ocMult) : 1;
        const refund = (msg) => {
            this.skillPoints += skill.cost;
            this.ui.updateSkillPoints(this.skillPoints);
            this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
            if (msg) showToast(msg);
        };
        const activeEnemies = () => this.enemies.filter(e => e.active);
        const dealTo = (e, dmg, color) => {
            const r = e.takeDamage(dmg * ocMult * frozenHitMult(this, e));
            const hp = r.hpDamage ?? r.actualDamage ?? 0;
            this.combat_recordDamage(hp, 'skill', 'main', this._currentDamageShotId);
            if (hp > 0) this.spawn_createFloatingText(e.pos.x, e.pos.y, `-${Math.ceil(hp)}`, color || '#fff');
            if (r.killed) awardKillScore(this, e);
            return r;
        };
        const playImpact = (targets, options = {}) => {
            if (typeof this.combat_playSkillImpactVFX === 'function') {
                this.combat_playSkillImpactVFX(skill, targets, options);
            }
        };

        const skillLv = this.combat_getSkillLevel(skill?.id);
        const lvMult = this.combat_getSkillLevelMultiplier(skill?.id);

        // ---------- [v13.0] 渐进 3 槽弹道/流派联动新技能 ----------
        if (method === 'skill_overload_chamber') {
            if (!Array.isArray(this.ammoQueue) || this.ammoQueue.length === 0) { refund('炮膛无弹药可强化'); return; }
            const a = this.ammoQueue[0];
            const dmgBonus = (p.damageFlat ?? 1) + (skillLv - 1) * (p.damagePerLv ?? 1);
            const bounceBonus = skillLv >= 3 ? (p.bounceBonusLv3 ?? 3) : (p.bounceBonus ?? 2);
            const attrBonus = p.attrBonus ?? 1;

            // 克制重调：取消免费连射 +1 与 ×1.5 乘算，改为 +1/+2/+3 伤害、+1 层颜色/元素属性、+2/+3 弹射
            a.damage = Math.max(1, Number(a.damage) || 1) + dmgBonus;
            a.bounce = (Number(a.bounce) || 0) + bounceBonus;

            const colorAttrKeys = ['pyro', 'cryo', 'lightning', 'venom', 'pierce', 'scatter', 'laser'];
            let topAttr = null;
            let topVal = 0;
            for (const k of colorAttrKeys) {
                const v = Number(a[k]) || 0;
                if (v > topVal) { topVal = v; topAttr = k; }
            }
            if (!topAttr) {
                const elemKeys = ['pyro', 'cryo', 'lightning', 'venom'];
                let gridBest = null;
                let gridBestVal = 0;
                for (const slot of (this.runeGrid || [])) {
                    if (!slot) continue;
                    const def = (typeof RUNE_DB !== 'undefined' ? RUNE_DB : []).find(d => d && d.id === (slot.id || slot));
                    if (def && elemKeys.includes(def.element)) {
                        const val = Number(slot.level) || 1;
                        if (val > gridBestVal) { gridBestVal = val; gridBest = def.element; }
                    }
                }
                topAttr = gridBest || elemKeys[((this.round || 1) + (this.shotIdCounter || 0)) % elemKeys.length];
            }
            a[topAttr] = (Number(a[topAttr]) || 0) + attrBonus;
            if (topAttr === 'laser') a.isLaser = true;

            const attrColor = CONFIG?.ui?.damageStats?.[topAttr] || p.particleColor || '#fbbf24';
            this.combat_playOverloadChamberVFX?.(attrColor, skillLv);
            this.ui_updateAmmoUI?.();
            this.ui_renderMobileCombatDock?.();
            const attrName = CONFIG?.ui?.attributeDisplay?.[topAttr]?.name || topAttr;
            this.spawn_createFloatingText?.(
                this.width / 2,
                this.height - 135,
                `⚡ 过载Lv.${skillLv} 伤+${dmgBonus} ${attrName}+${attrBonus} 弹+${bounceBonus}`,
                attrColor,
                14
            );
            try { audio.playPowerup(2 + skillLv); } catch (e2) {}
            return;
        }

        else if (method === 'skill_res_volley') {
            const list = activeEnemies();
            if (list.length === 0) { refund('场上没有敌人'); return; }
            const tpl = (Array.isArray(this.ammoQueue) && this.ammoQueue[0])
                || (Array.isArray(this.workshopRun?.baseMagazine) && this.workshopRun.baseMagazine[0])
                || { damage: 3, pierce: 2 };
            const phantom = { ...tpl };
            phantom.damage = Math.max(2, Math.ceil((Number(tpl.damage) || 2) * (p.damageScale || 0.75) * lvMult));
            phantom.multicast = Math.min(2, Number(tpl.multicast) || 0);
            const front = [...list].sort((a, b) => b.pos.y - a.pos.y)[0];
            const ampBonus = (p.ampBonus || 0.20) + (skillLv - 1) * 0.08;
            list.forEach(e => { e._frostPrisonAmp = Math.max(e._frostPrisonAmp || 0, ampBonus); });
            const dmg = Math.max(4, Math.ceil(phantom.damage * (1 + (phantom.multicast || 0)) * 1.4));
            const targets = [...list].sort((a, b) => b.pos.y - a.pos.y).slice(0, 4 + (skillLv - 1));
            targets.forEach(e => {
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(targets, { color: p.particleColor, limit: targets.length });
            this.ui_triggerScreenShake?.(130);
            this.spawn_createFloatingText(front ? front.pos.x : this.width / 2, this.height * 0.45, `🏹 幻影齐射 Lv.${skillLv}！`, p.particleColor, 15);
            try { audio.playPowerup(3); } catch (e2) {}
            return;
        }

        else if (method === 'skill_res_pyro') {
            const list = activeEnemies();
            if (list.length === 0) { refund('场上没有敌人'); return; }
            const chamber = this.ammoQueue?.[0] || {};
            const dmg = Math.max(6, Math.ceil(((Number(chamber.damage) || 2) * (p.dmgMult || 2) + (Number(chamber.pyro) || 1) * (p.pyroScale || 4)) * lvMult));
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(251,146,60,0.22)', duration: 250 });
            this.ui_triggerScreenShake?.(170);
            list.forEach(e => {
                if (e.shieldCharges > 0) e.shieldCharges = Math.max(0, e.shieldCharges - ((p.shieldStrip || 2) + (skillLv >= 3 ? 1 : 0)));
                e.applyTemp?.(Math.round((p.tempUp || 45) * lvMult));
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createShockwave?.(this.width / 2, this.height * 0.44, p.particleColor);
            this.spawn_createFloatingText(this.width / 2, this.height * 0.44, `🔥 焦土引爆 Lv.${skillLv}！`, p.particleColor, 15);
            try { audio.playEffect('pyro'); } catch (e2) {}
            return;
        }

        else if (method === 'skill_res_cryo') {
            const list = activeEnemies();
            if (list.length === 0) { refund('场上没有敌人'); return; }
            const ampBonus = (p.ampBonus || 0.35) + (skillLv - 1) * 0.10;
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(103,232,249,0.22)', duration: 260 });
            this.ui_triggerScreenShake?.(130);
            list.forEach(e => {
                e.applyTemp?.(-Math.round((p.tempDown || 80) * lvMult));
                e._frostPrisonAmp = Math.max(e._frostPrisonAmp || 0, ampBonus);
                e._bossVulnerabilityExposedTurns = Math.max(e._bossVulnerabilityExposedTurns || 0, 1);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'mist');
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createShockwave?.(this.width / 2, this.height * 0.44, p.particleColor);
            this.spawn_createFloatingText(this.width / 2, this.height * 0.44, `❄️ 绝对零度 Lv.${skillLv}！易伤+${Math.round(ampBonus * 100)}%`, p.particleColor, 15);
            try { audio.playEffect('cryo'); } catch (e2) {}
            return;
        }

        else if (method === 'skill_res_lightning') {
            const list = activeEnemies();
            if (list.length === 0) { refund('场上没有敌人'); return; }
            const chamber = this.ammoQueue?.[0] || {};
            const dmg = Math.max(5, Math.ceil(((Number(chamber.damage) || 2) * (p.dmgMult || 1.6) + (Number(chamber.lightning) || 1) * (p.lightningScale || 3)) * lvMult));
            const strikes = (p.strikes || 5) + (skillLv - 1);
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(250,204,21,0.20)', duration: 220 });
            this.ui_triggerScreenShake?.(160);
            const sorted = [...list].sort((a, b) => b.hp - a.hp);
            const hits = [];
            for (let i = 0; i < strikes; i++) {
                const target = sorted[i % sorted.length];
                if (!target || !target.active) continue;
                hits.push(target);
                if (this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                    this.lightningBolts.push(new LightningBolt(target.pos.x + (Math.random() - 0.5) * 32, 0, target.pos.x, target.pos.y));
                }
                this.spawn_createParticle(target.pos.x, target.pos.y, p.particleColor, 'spark');
                dealTo(target, dmg, p.particleColor);
            }
            playImpact(hits, { color: p.particleColor });
            this.spawn_createFloatingText(this.width / 2, this.height * 0.44, `🌩️ 超导链雷 Lv.${skillLv}！`, p.particleColor, 15);
            try { audio.playEffect('lightning'); } catch (e2) {}
            return;
        }

        else if (method === 'skill_res_echo') {
            if (!Array.isArray(this.ammoQueue) || this.ammoQueue.length === 0) { refund('炮膛无弹药可增幅'); return; }
            const a = this.ammoQueue[0];
            const bounceAdd = (p.bounceBonus || 10) + (skillLv - 1) * 3;
            const pierceAdd = (p.pierceBonus || 2) + (skillLv >= 3 ? 1 : 0);
            a.bounce = (Number(a.bounce) || 0) + bounceAdd;
            a.pierce = (Number(a.pierce) || 0) + pierceAdd;
            a.damage = Math.max((Number(a.damage) || 1) + 2, Math.ceil((Number(a.damage) || 1) * ((p.damageMult || 1.4) + (skillLv - 1) * 0.15)));
            this.combat_playOverloadChamberVFX?.(p.particleColor || '#34d399', skillLv);
            this.ui_updateAmmoUI?.();
            this.ui_renderMobileCombatDock?.();
            this.spawn_createFloatingText(this.width / 2, this.height - 135, `💎 回声增幅 Lv.${skillLv}！弹射+${bounceAdd}`, p.particleColor, 15);
            try { audio.playPowerup(3); } catch (e2) {}
            return;
        }

        else if (method === 'skill_res_venom') {
            const list = activeEnemies();
            if (list.length === 0) { refund('场上没有敌人'); return; }
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(134,239,172,0.20)', duration: 220 });
            list.forEach(e => {
                // [Ver 17.2] 技能按「总层数」给毒：先算层数，再折算成毒伤本金（stacks 仅为镜像）
                const prevLayers = Math.max(0, Math.round(Number(e.venomStacks) || 0));
                const next = Math.max(Math.round((p.basePoison || 4) * lvMult), Math.ceil((prevLayers + 2) * ((p.poisonMult || 1.5) + (skillLv - 1) * 0.2)));
                e.poisonStacks = next;
                const nextDamage = typeof EnemyGridTools.venomLayersToDamage === 'function'
                    ? EnemyGridTools.venomLayersToDamage(next)
                    : next;
                if (typeof e.applyVenomDamage === 'function') {
                    e.venomDamage = Math.max(Number(e.venomDamage) || 0, nextDamage);
                    e.venomStacks = Math.round(e.venomDamage);
                } else {
                    e.venomStacks = next;
                }
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'mist');
                dealTo(e, Math.max(4, Math.ceil(next * 2 * lvMult)), p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createShockwave?.(this.width / 2, this.height * 0.44, p.particleColor);
            this.spawn_createFloatingText(this.width / 2, this.height * 0.44, `☠️ 瘟疫爆裂 Lv.${skillLv}！`, p.particleColor, 15);
            try { audio.playPowerup(2); } catch (e2) {}
            return;
        }

        else if (method === 'skill_alchemy_aegis') {
            const shieldGain = (p.shieldGain || 2) + (skillLv - 1);
            this.playerShield = (this.playerShield || 0) + shieldGain;
            if (typeof this.ui_updateShieldPill === 'function') this.ui_updateShieldPill();
            const list = activeEnemies().sort((a, b) => b.pos.y - a.pos.y).slice(0, (p.pushCount || 3) + (skillLv >= 3 ? 2 : 0));
            list.forEach(e => {
                if (e.shieldCharges > 0) e.shieldCharges = Math.max(0, e.shieldCharges - (p.shieldStrip || 2));
                e.bumpOffsetY = Math.min(e.bumpOffsetY || 0, -8);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
            });
            playImpact(list, { color: p.particleColor });
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(56,189,248,0.20)', duration: 220 });
            this.spawn_createFloatingText(this.width / 2, this.height - 135, `🛡️ 屏障 +${shieldGain}`, p.particleColor, 15);
            try { audio.playPowerup(3); } catch (e2) {}
            return;
        }

        // ---------- 基础技能（兼容旧存档） ----------
        if (method === 'skill_arcane_missiles') {
            const targets = activeEnemies().sort((a, b) => b.pos.y - a.pos.y).slice(0, p.targetCount);
            if (targets.length === 0) { refund('没有敌人可攻击'); return; }
            const dmg = (p.flatDamage || 0) + this.round * p.roundMult;
            targets.forEach((e, i) => {
                const startX = e.pos.x + (Math.random() - 0.5) * 40;
                this.spawn_createParticle(startX, Math.max(20, e.pos.y - 60), p.particleColor, 'spark');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(targets, { color: p.particleColor, limit: p.targetCount });
            this.spawn_createFloatingText(this.width / 2, this.height / 2, '奥术飞弹!', p.particleColor);
            try { audio.playPowerup(2); } catch (e2) {}
        }

        else if (method === 'skill_kinetic_charge') {
            if (this.ammoQueue.length === 0) { refund('无弹药可强化'); return; }
            const a = this.ammoQueue[0];
            a.damage = (a.damage || 0) + p.flatDamage;
            a.bounce = (a.bounce || 0) + p.bounceBonus;
            a.multicast = (a.multicast || 0) + p.multicastBonus;
            this.spawn_createSkillIgnition(this.width / 2, this.height - 80, p.particleColor);
            this.ui_updateAmmoUI();
            this.spawn_createFloatingText(this.width / 2, this.height - 120, p.floatText, p.particleColor);
            try { audio.playPowerup(3); } catch (e2) {}
        }

        // ---------- 词条解锁技能 ----------
        else if (method === 'skill_frost_nova_burst') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 250 });
            this.ui_triggerScreenShake(140);
            const dmg = this.round * p.roundMult;
            list.forEach(e => {
                e.applyTemp(-p.tempDown);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'mist');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createShockwave(this.width / 2, this.height / 2, p.particleColor);
            try { audio.playEffect('cryo'); } catch (e2) {}
        }

        else if (method === 'skill_irradiate_field') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 250 });
            const dmg = this.round * p.roundMult;
            list.forEach(e => {
                e._frostPrisonAmp = Math.max(e._frostPrisonAmp || 0, p.damageAmpBonus);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                this.spawn_createFloatingText(e.pos.x, e.pos.y - 20, '☢️辐照', p.particleColor);
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            try { audio.playPowerup(3); } catch (e2) {}
        }

        else if (method === 'skill_flame_sword_dance') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            const swordDmg = Math.round(this.round * p.roundMult);
            for (let i = 0; i < p.swordCount; i++) {
                const target = list[Math.floor(Math.random() * list.length)];
                const spawnX = target.pos.x + (Math.random() - 0.5) * 60;
                const spawnY = Math.max(30, target.pos.y - 80);
                const swordConfig = { damage: swordDmg, pyro: 2, cryo: 0, lightning: 0, overcharge: 0, wind: 0, multicast: 0, type: 'flying_sword' };
                const lvl = this.variantLevels ? (this.variantLevels.flying_sword || 1) : 1;
                this.combat_flyingSword_addSon(spawnX, spawnY, null, lvl, swordConfig, i * 5);
                this.combat_flyingSword_assignTarget(target);
                target.applyTemp(p.tempUp);
            }
            playImpact(list, { color: p.particleColor, limit: p.swordCount });
            this.spawn_createFloatingText(this.width / 2, this.height / 2, '炎光剑舞!', p.particleColor);
            try { audio.playEffect('split'); } catch (e2) {}
        }

        else if (method === 'skill_static_field') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 200 });
            this.ui_triggerScreenShake(120);
            list.forEach(e => {
                e.applyTemp(p.shockStacks);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
            });
            playImpact(list, { color: p.particleColor });
            // 从血量最高的敌人引发一次闪电链
            const source = list.slice().sort((a, b) => b.displayHp - a.displayHp)[0];
            if (source) {
                const dmg = p.chainDmgBase + this.round;
                if (this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                    this.lightningBolts.push(new LightningBolt(source.pos.x, 0, source.pos.x, source.pos.y));
                }
                this.combat_lightning_triggerChain(source, dmg, [source], p.chainLevel);
            }
            try { audio.playLightning(); } catch (e2) {}
        }

        else if (method === 'skill_precision_volley') {
            if (this.ammoQueue.length === 0) { refund('无弹药可强化'); return; }
            const a = this.ammoQueue[0];
            a.damage = (a.damage || 0) + p.flatDamage;
            a._critChance = Math.max(a._critChance || 0, p.critChance);
            a._critDamage = Math.max(a._critDamage || 0, p.critDamage);
            this.spawn_createSkillIgnition(this.width / 2, this.height - 80, p.particleColor);
            this.ui_updateAmmoUI();
            this.spawn_createFloatingText(this.width / 2, this.height - 120, p.floatText, p.particleColor);
            try { audio.playPowerup(4); } catch (e2) {}
        }

        // ---------- 遗物解锁技能 ----------
        else if (method === 'skill_gravity_well') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            const dmg = this.round * p.roundMult;
            list.forEach(e => {
                e.bumpOffsetY = Math.min(e.bumpOffsetY || 0, -8);
                this.spawn_createParticle(e.pos.x, e.pos.y + e.height / 2, p.particleColor, 'mist');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createShockwave(this.width / 2, this.height / 2, p.shockwaveColor);
            this.ui_triggerScreenShake(180);
            try { audio.playEffect('split'); } catch (e2) {}
        }

        else if (method === 'skill_chrono_freeze') {
            const list = activeEnemies();
            const freezeFrames = Math.round(p.freezeDuration * 60);
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 300 });
            this.ui_triggerScreenShake(150);
            list.forEach(e => {
                e.temp = -100;
                e.frozenTurns = Math.max(e.frozenTurns || 0, freezeFrames);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'mist');
                this.spawn_createFloatingText(e.pos.x, e.pos.y - 20, '⏳冻结!', p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            // 返还 SP（受上限约束）
            const maxSP = relicSkillCap(this, (CONFIG.gameplay.maxSkillPoints || 0) + getCampaignModifier(this, 'sp_capacity'));
            this.skillPoints = Math.min(maxSP, (this.skillPoints || 0) + (p.spRefund || 0));
            this.ui.updateSkillPoints(this.skillPoints);
            this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
            try { audio.playEffect('cryo'); } catch (e2) {}
        }

        else if (method === 'skill_phoenix_blessing') {
            const list = activeEnemies();
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 250 });
            this.playerShield = (this.playerShield || 0) + p.shieldGain;
            const dmg = this.round * p.roundMult;
            list.forEach(e => {
                e.applyTemp(15);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createFloatingText(this.width / 2, this.height / 2, `🔥 屏障 +${p.shieldGain}`, p.particleColor);
            if (typeof this.ui_updateShieldUI === 'function') this.ui_updateShieldUI();
            try { audio.playPowerup(4); } catch (e2) {}
        }

        // ---------- 局内商店购买技能 ----------
        else if (method === 'skill_meteor_strike') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: p.flashColor, duration: 300 });
            this.ui_triggerScreenShake(220);
            const dmg = this.round * p.roundMult;
            const overTemp = Math.round(100 * (p.tempUp / 100) + p.tempUp);
            list.forEach(e => {
                if (e.temp < overTemp) e.temp = Math.min(e.temp + p.tempUp, overTemp);
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                dealTo(e, dmg, p.particleColor);
            });
            playImpact(list, { color: p.particleColor });
            this.spawn_createShockwave(this.width / 2, this.height / 2, p.particleColor);
            this.spawn_createFloatingText(this.width / 2, this.height / 2, '陨石轰击!', p.particleColor);
            try { audio.playEffect('explosion'); } catch (e2) {}
        }

        else if (method === 'skill_prism_overload') {
            if (this.ammoQueue.length === 0) { refund('无弹药可强化'); return; }
            const a = this.ammoQueue[0];
            a.pyro = (a.pyro || 0) + p.elemStacks;
            a.cryo = (a.cryo || 0) + p.elemStacks;
            a.lightning = (a.lightning || 0) + p.elemStacks;
            a.explosive = true;
            a._forceFusion = true;
            a.multicast = (a.multicast || 0) + p.multicastBonus;
            this.spawn_createSkillIgnition(this.width / 2, this.height - 80, p.explosionColor);
            this.ui_updateAmmoUI();
            this.spawn_createFloatingText(this.width / 2, this.height - 120, p.floatText, p.explosionColor);
            try { audio.playPowerup(5); } catch (e2) {}
        }

        else if (method === 'skill_fortune_strike') {
            const list = activeEnemies();
            if (list.length === 0) { refund('没有敌人可攻击'); return; }
            const dmg = this.round * p.roundMult;
            let kills = 0;
            list.forEach(e => {
                this.spawn_createParticle(e.pos.x, e.pos.y, p.particleColor, 'spark');
                const r = dealTo(e, dmg, p.particleColor);
                if (r.killed) kills++;
            });
            playImpact(list, { color: p.particleColor });
            if (kills > 0) {
                const gain = kills * p.fragmentsPerKill;
                this.runFragments = (this.runFragments || 0) + gain;
                this.spawn_createFloatingText(this.width / 2, this.height / 2, `💰 +${gain}`, p.particleColor);
            }
            try { audio.playEffect('collect'); } catch (e2) {}
        }
    },

/**
     * @param {any} enemy - TODO: Describe this parameter.
     */
    combat_flyingSword_assignTarget(enemy) {
        if (!enemy || !Array.isArray(this.sonSwords)) return;
        // 遍历所有存活的子剑 (不包括充当标记的母剑)
        this.sonSwords.forEach(sword => {
            if (sword && sword.active && !sword.isMotherBlade && typeof sword.addTarget === 'function') {
                sword.addTarget(enemy);
            }
        });
        // [修复] 剑刃风暴词条逻辑已移至 combat_bladeStorm_update，因为该效果应绑定在首个子弹存活期间周期性触发，而不是在飞剑索敌时触发。
    },

// --- 新增方法：添加子剑 ---
    /**
     * @param {any} x - TODO: Describe this parameter.
     * @param {any} y - TODO: Describe this parameter.
     * @param {any} mother - TODO: Describe this parameter.
     * @param {any} level - TODO: Describe this parameter.
     * @param {any} config - TODO: Describe this parameter.
     * @param {any} delay - TODO: Describe this parameter.
     */
    combat_flyingSword_addSon(x, y, mother, level, config, delay = 0) {
        if (!Array.isArray(this.sonSwords)) this.sonSwords = [];
        if (this.sonSwords.length >= 80) return null;
        if (isNaN(x) || isNaN(y)) return null;
        const combatHost = this.suppressCombatEffects ? this : null;
        const random = this.combatRandom || Math.random;
        const sword = new SonSword(x, y, mother, level, config, delay, combatHost);

        // [修复] 子剑继承母剑的飞行方向，并加上小随机偏移
        if (mother && mother.vel) {
            // 获取母剑的单位方向向量
            const motherDir = mother.vel.norm();
            // 加上小随机偏移，避免子剑完全重叠
            const randomOffset = new Vec2(random()-0.5, random()-0.5).mult(2);
            sword.vel = motherDir.mult(8).add(randomOffset);
            // 设置初始角度
            sword.angle = Math.atan2(sword.vel.y, sword.vel.x);
        } else {
            // 如果没有母剑，使用随机方向
            sword.vel = new Vec2(random()-0.5, random()-0.5).mult(5);
            sword.angle = Math.atan2(sword.vel.y, sword.vel.x);
        }

        this.sonSwords.push(sword);
        return sword;
    },

/**
     * @method combat_wind_addAnchor
     * @description 添加风属性锚点
     */
    combat_wind_addAnchor(x, y, bulletDamage = 2, bulletConfig = { wind: 1 }, opts = {}) {
        if (!Array.isArray(this.windAnchors)) this.windAnchors = [];
        const options = opts && typeof opts === 'object' ? opts : {};
        const refineRank = Math.max(
            0,
            Math.floor(Number(options.refineRank ?? bulletConfig?._refine?.forms?.wind?.rank ?? 0) || 0)
        );
        const explicitCap = Number(options.anchorCap);
        const anchorCap = Number.isFinite(explicitCap) && explicitCap >= 4
            ? Math.floor(explicitCap)
            : (refineRank >= 3 ? 6 : 4);

        if (this.windAnchors.length >= anchorCap) {
            const old = this.windAnchors.shift();
            // 触发小旋风特效和伤害
            this.spawn_smallWhirlwind?.(old.x, old.y);
            this.combat_wind_triggerSmallWhirlwindDamage(
                old.x,
                old.y,
                old.bulletDamage ?? bulletDamage,
                old.bulletConfig || bulletConfig,
                { refineRank: old.refineRank ?? refineRank, shotId: options.shotId }
            );
        }
        // [修复] 将 bulletConfig 与 refineRank/anchorCap 存入锚点，确保等级与上限信息不丢失
        this.windAnchors.push({
            x,
            y,
            life: 1.0,
            bulletDamage,
            bulletConfig,
            refineRank,
            anchorCap,
            shotId: options.shotId ?? this._currentDamageShotId ?? null,
        });
        this.spawn_createParticle?.(x, y, '#34d399', 'spark');

        // [Ver 13.1 + Ver 14.1] 仅当显式传入 instantPop 时立即爆小旋风（常规落锚保留风锚稳定凑满 4/6 锚织法阵）
        if (options.instantPop) {
            this.spawn_smallWhirlwind?.(x, y);
            this.combat_wind_triggerSmallWhirlwindDamage(x, y, bulletDamage, bulletConfig, {
                refineRank: Math.max(1, refineRank),
                instantPop: true,
                shotId: options.shotId,
            });
        }

        // [Ver 13.1] 修复旧 `=== 4` Bug：改为基于 anchorCap 的 `>= anchorCap`（Ⅲ 阶上限 6）
        if (this.windAnchors.length >= anchorCap) {
            this.combat_wind_triggerMagicCircle({ refineRank, anchorCap, shotId: options.shotId });
        }
    },

/**
     * [COMBAT] 触发锚点消失或落地即爆时的范围伤害
     */
    combat_wind_triggerSmallWhirlwindDamage(centerX, centerY, bulletDamage = 2, bulletConfig = { wind: true }, opts = {}) {
        const cfg = CONFIG.wind_system.base;
        const options = opts && typeof opts === 'object' ? opts : {};
        const refineRank = Math.max(
            0,
            Math.floor(Number(options.refineRank ?? bulletConfig?._refine?.forms?.wind?.rank ?? 0) || 0)
        );
        const radius = options.instantPop ? 72 : 60; // 伤害半径
        const safeBase = Math.max(1, Number(bulletDamage) || 1);
        const conservedBase = Math.min(safeBase, 12);
        const dmg = options.instantPop
            ? Math.max(1, Math.round(1.0 * conservedBase))
            : Math.max(1, Math.floor((refineRank > 0 ? conservedBase : safeBase) * (cfg.anchorExplosionMult || 0.8)));
        const shotId = options.shotId ?? this._currentDamageShotId ?? null;
        let hitCount = 0;

        // 遍历敌人检测碰撞
        (this.enemies || []).forEach(e => {
            if (!e || !e.active || !e.pos) return;

            // 计算距离
            const dist = Math.hypot(e.pos.x - centerX, e.pos.y - centerY);

            // 判定命中 (考虑敌人体积)
            if (dist < radius + (e.width || 40) / 2) {
                hitCount++;
                // 1. 造成伤害 - 统一走 damageEnemy，严格归因至 wind
                this.combat_damageEnemy(e, {
                    config: {
                        ...(bulletConfig || {}),
                        damage: dmg,
                        wind: Math.max(1, Number(bulletConfig?.wind) || 0),
                        _damageTypeOverride: 'wind',
                        _sourceTypeOverride: 'wind',
                        _isRefineSecondary: true,
                    },
                    pos: e.pos,
                    isCopy: false,
                    shotId,
                }, dmg);

                // 3. 受击反馈
                e.hitTimer = 10;
            }
        });
        if (options.instantPop && hitCount > 0 && typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(centerX, centerY - 22, '🌪️旋风爆', '#5eead4', 12);
        }
        return { hitCount, damage: dmg };
    },

    combat_wind_triggerMagicCircle(opts = {}) {
        // 1. 数量检查
        if (!Array.isArray(this.windAnchors) || this.windAnchors.length < 4) return;

        const options = opts && typeof opts === 'object' ? opts : {};
        // [修复] 直接从锚点中获取触发时的风属性等级，不再从全局子弹列表中查找
        const lastAnchor = this.windAnchors[this.windAnchors.length - 1];
        const currentRecipe = lastAnchor.bulletConfig || { wind: 1, level: 1 };
        const refineRank = Math.max(
            0,
            Math.floor(Number(options.refineRank ?? lastAnchor.refineRank ?? _getRefineFormRank(currentRecipe, 'wind')) || 0)
        );
        // [Ver 13.1] 优先整合精炼阶位与原有等级
        const windLevel = Math.max(refineRank, currentRecipe.level || currentRecipe.wind || 1);

        // 2. [Ver 14.1] 几何拓扑检查：4 锚蝴蝶双三角构型自 1 阶起即可触发独立蝴蝶法阵；6 锚 Ⅲ 阶直入六芒飓风终阵
        const isBowtie = this.windAnchors.length === 4 && (
            (typeof this.isBowtieShape === 'function' && this.isBowtieShape(this.windAnchors))
            || _windIsBowtie(this.windAnchors)
        );
        if (isBowtie) {
            this.combat_wind_triggerButterflyCircle({ refineRank, shotId: options.shotId ?? lastAnchor.shotId });
            return;
        }
        // --- 判定通过，开始锁定流程 ---
        // 3. 计算形状属性
        const anchors = [...this.windAnchors]; // 复制当前锚点，固化下来
        const xs = anchors.map(a => a.x);
        const ys = anchors.map(a => a.y);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        const rect = { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
        const area = rect.w * rect.h;
        const ratio = Math.max(rect.w / rect.h, rect.h / rect.w);
        const centerX = minX + rect.w / 2;
        const centerY = minY + rect.h / 2;

        // [优化]：计算平均子弹伤害作为法阵基础伤害
        const rawAvgDamage = anchors.reduce((sum, a) => sum + (a.bulletDamage || 2), 0) / anchors.length;
        const avgBulletDamage = refineRank > 0 ? Math.min(rawAvgDamage, 12) : rawAvgDamage;
        const windMechCfg = CONFIG.mechanics.wind || {};
        const tunnelAspectRatio = Number(windMechCfg.tunnelAspectRatio) || 2.5;
        const stormCoreAreaThreshold = Number(windMechCfg.stormCoreAreaThreshold) || 6500;
        let type = 'cyclone'; // 宽幅四边形 / 六锚大飓风法阵（同步点亮旋风切割法阵视觉）
        // [Ver 14.1] 全阶解锁四大风法阵：蝴蝶双三角(上方已判) > 狭长定向风道 > 紧凑坍缩风暴核 > 宽幅大飓风
        if (ratio >= tunnelAspectRatio && (refineRank < 3 || anchors.length <= 4)) {
            type = 'tunnel';
        } else if (area < stormCoreAreaThreshold && refineRank < 3) {
            // 紧凑团簇触发坍缩风暴核 (Ⅲ 阶六锚保持完整大阵聚怪与收口)
            type = 'storm_core';
        }

        // 获取当前元素类型和完整子弹配置 (已在方法开头获取)
        // [新增] 保存完整的子弹配置，用于法阵伤害套用属性效果
        const bulletConfig = { ...currentRecipe };
        let element = 'wind';
        if (currentRecipe.laser > 0) element = 'wind_light';

        // [优化]：为风道计算长轴中线矢量
        let tunnelVector = null;
        if (type === 'tunnel') {
            const isHorizontal = rect.w > rect.h;
            if (isHorizontal) {
                // 水平风道：从中线左侧指向右侧
                tunnelVector = { start: new Vec2(minX, minY + rect.h/2), end: new Vec2(maxX, minY + rect.h/2), dir: new Vec2(1, 0) };
            } else {
                // 垂直风道：从中线顶部指向底部
                tunnelVector = { start: new Vec2(minX + rect.w/2, minY), end: new Vec2(minX + rect.w/2, maxY), dir: new Vec2(0, 1) };
            }
        }

        // [Ver 13.1] Ⅱ 阶及以上：格位安全聚怪（Grid-Safe Vortex Pull）
        // 范围内敌军统一挂 _windSlowTurns = 1（30% 减速，Boss/多格怪仅吃减速不位移）；
        // 仅 1×1 合法敌军预订唯一空网格并在法阵结束瞬间精准归位，0 叠格 / 0 越界 / 0 下拉！
        let vortex = null;
        if (refineRank >= 2) {
            const m = _getCombatGridMetrics(this);
            const vortexRadius = Math.max(125, Math.hypot(rect.w, rect.h) * 0.68, m.cellW * 2.5);
            const inRange = (this.enemies || []).filter(e =>
                e && e.active && e.pos && Math.hypot(e.pos.x - centerX, e.pos.y - centerY) <= vortexRadius + (e.width || m.cellW) * 0.5
            );
            const eligible = [];
            for (const e of inRange) {
                e._windSlowTurns = Math.max(Number(e._windSlowTurns) || 0, 1);
                if (_isGridPullEligibleSafe(e)) {
                    eligible.push(e);
                }
            }
            const slots = _allocateVortexGridSlotsSafe(this, eligible, centerX, centerY);
            for (const [enemy] of slots.entries()) {
                _applyVortexPullVisualSafe(enemy, centerX, centerY, 0.22);
            }
            vortex = {
                cx: centerX,
                cy: centerY,
                radius: vortexRadius,
                enemies: eligible,
                slots,
                committed: false,
                refineRank,
            };
        }

        // [Ver 13.1] 首次成阵或 Ⅲ 阶终阵独立高光慢动作（refineFormationBypass: true，不占普通冷却）
        const isFirstFormation = !this._refineFirstWindFormationTriggered;
        if (refineRank >= 1 && (isFirstFormation || refineRank >= 3)) {
            this._refineFirstWindFormationTriggered = true;
            if (typeof this.combat_triggerBigDamageSlowMo === 'function') {
                this.combat_triggerBigDamageSlowMo(
                    Math.max(12, Math.round(avgBulletDamage * 2)),
                    'wind',
                    refineRank >= 3 ? '🌪️ 六锚飓风终阵！' : '🌪️ 疾风成阵！',
                    {
                        refineFormationBypass: true,
                        bypassCooldown: true,
                        singleHitDamage: Math.max(12, Math.round(avgBulletDamage * 2)),
                    }
                );
            }
        }

        const matrixShotId = options.shotId ?? lastAnchor.shotId ?? this._currentDamageShotId ?? null;
        const duration = Math.max(1, Number(this.windMatrixDuration) || 40);

        // 4. 创建独立的法阵实例对象
        const newMatrix = {
            id: Date.now() + Math.random(),
            active: true,
            timer: duration,
            maxTimer: duration,
            type: type,
            rect: rect,
            anchors: anchors,
            element: element,
            tunnelVector: tunnelVector, // 存储矢量信息
            bulletDamage: avgBulletDamage, // 存储伤害系数
            bulletConfig: bulletConfig, // [新增] 存储完整子弹配置
            refineRank,
            vortex,
            shotId: matrixShotId,
            // 5. 伤害回调
            onComplete: () => {
                // 法阵结束瞬间先将所有被吸附怪精准归位至预订的唯一合法空网格
                if (newMatrix.vortex && !newMatrix.vortex.committed) {
                    newMatrix.vortex.committed = true;
                    for (const [enemy, slot] of newMatrix.vortex.slots.entries()) {
                        _commitVortexGridSnapSafe(enemy, slot);
                    }
                }
                const windCfg = CONFIG.mechanics.wind;
                let sizeType = (area < windCfg.stormAreaThreshold && refineRank < 3) ? 'small' : 'large';
                let shapeType = ratio < 1.5 ? 'square' : 'rect';
                this.combat_wind_executeCircleEffect(
                    minX, minY, rect.w, rect.h, sizeType, shapeType, element, tunnelVector, avgBulletDamage, bulletConfig, type,
                    { refineRank, anchorCount: anchors.length, shotId: matrixShotId }
                );
                // Ⅲ 阶收口独立慢动作高光 + 额外六锚收口飓风斩
                if (refineRank >= 3) {
                    if (typeof this.combat_triggerBigDamageSlowMo === 'function') {
                        this.combat_triggerBigDamageSlowMo(
                            Math.max(14, Math.round(avgBulletDamage * 2.5)),
                            'wind',
                            '🌪️ 飓风收口爆发！',
                            {
                                refineFormationBypass: true,
                                bypassCooldown: true,
                                singleHitDamage: Math.max(14, Math.round(avgBulletDamage * 2.5)),
                            }
                        );
                    }
                    const finaleRadius = Math.max(130, Math.hypot(rect.w, rect.h) * 0.72);
                    const finaleDmg = Math.max(1, Math.round(0.85 * Math.min(Math.max(1, avgBulletDamage), 12)));
                    (this.enemies || []).forEach(e => {
                        if (!e || !e.active || !e.pos) return;
                        if (Math.hypot(e.pos.x - centerX, e.pos.y - centerY) <= finaleRadius + (e.width || 40) * 0.5) {
                            this.combat_damageEnemy(e, {
                                config: {
                                    ...bulletConfig,
                                    damage: finaleDmg,
                                    wind: Math.max(1, Number(bulletConfig.wind) || 0),
                                    _damageTypeOverride: 'wind',
                                    _sourceTypeOverride: 'wind',
                                    _isRefineSecondary: true,
                                },
                                pos: e.pos,
                                isCopy: false,
                                shotId: matrixShotId,
                            }, finaleDmg);
                        }
                    });
                    if (typeof this.spawn_createFloatingText === 'function') {
                        this.spawn_createFloatingText(centerX, centerY - 26, '🌪️六锚收口!', '#5eead4', 15);
                    }
                }
            }
        };

        // 6. 推入活跃列表
        if (!Array.isArray(this.activeWindMatrices)) this.activeWindMatrices = [];
        this.activeWindMatrices.push(newMatrix);

        // 7. [关键] 消耗掉当前的锚点，并触发它们的消失特效
        this.windAnchors.forEach(a => {
            this.spawn_smallWhirlwind?.(a.x, a.y);
            this.combat_wind_triggerSmallWhirlwindDamage(a.x, a.y, a.bulletDamage ?? avgBulletDamage, a.bulletConfig || bulletConfig, {
                refineRank: a.refineRank ?? refineRank,
                shotId: matrixShotId,
            });
        });
        this.windAnchors = [];

        // 播放锁定音效 (如果已实现)
        // if (this.soundManager) this.soundManager.playEffect('lock');
    },

    // @section:wind_circle_geometry - 风圈几何计算与碰撞范围确定
    combat_wind_executeCircleEffect(x, y, w, h, size, shape, element, tunnelVector = null, bulletDamage = 2, bulletConfig = null, type = 'burst', opts = {}) {
        const centerX = x + w/2;
        const centerY = y + h/2;
        const options = opts && typeof opts === 'object' ? opts : {};
        const refineRank = Math.max(0, Math.floor(Number(options.refineRank ?? _getRefineFormRank(bulletConfig, 'wind')) || 0));
        const shotId = options.shotId ?? this._currentDamageShotId ?? null;

        // [修改 1] 如果没有传入bulletConfig，则使用默认配置
        if (!bulletConfig) {
            bulletConfig = { wind: 1, damage: bulletDamage };
        }
        const safeBulletDamage = refineRank > 0 ? Math.min(Math.max(1, bulletDamage), 12) : bulletDamage;
        const windDamageCfg = (dmg) => ({
            ...bulletConfig,
            damage: dmg,
            wind: Math.max(1, Number(bulletConfig.wind) || 0),
            _damageTypeOverride: 'wind',
            _sourceTypeOverride: 'wind',
            _isRefineSecondary: true,
        });

        // 1. 强烈的屏幕震动
        this.triggerScreenShake?.(size === 'large' ? 15 : 8);

        // [优化]：旋风范围比法阵稍大 (1.2倍，保底 120px 避免中幅四边形漏怪)
        const expandedW = Math.max(120, w * 1.2);
        const expandedH = Math.max(120, h * 1.2);
        const expandedX = centerX - expandedW / 2;
        const expandedY = centerY - expandedH / 2;

        // [Ver 14.1] 优先按四大几何构型 type 分发：风暴核 / 高速定向风道 / 黑洞 / 大飓风（不再因面积 < 15000 吞掉风道与大飓风）
        if (type === 'storm_core') {
            const coreRadius = Math.max(36, Math.max(w, h) * 1.5);
            if (typeof this.spawn_stormCore === 'function') {
                this.spawn_stormCore(centerX, centerY, coreRadius, safeBulletDamage, bulletConfig);
            } else {
                const scCfg = CONFIG.wind_system.storm_core || {};
                if (!Array.isArray(this.stormCores)) this.stormCores = [];
                this.stormCores.push({
                    pos: new Vec2(centerX, centerY),
                    radius: Math.min(scCfg.radiusMax || 80, coreRadius),
                    bulletDamage: safeBulletDamage,
                    bulletConfig,
                    energy: 0,
                    energyRequired: Math.max(1, Math.floor(coreRadius / 10)),
                    chargeTimer: 0,
                    active: true,
                    alpha: 0.8,
                    pulsePhase: 0,
                });
                this.spawn_createFloatingText?.(centerX, centerY, '🌀风暴核心', '#34d399');
                this.spawn_createShockwave?.(centerX, centerY, '#34d399');
            }
            // 紧凑坍缩瞬发脉冲，保证 1 阶紧凑落锚即刻有聚爆伤害反馈
            const collapseDmg = Math.max(1, Math.round(safeBulletDamage * 1.2));
            const collapseRadius = Math.max(85, Math.hypot(w, h) * 0.85);
            (this.enemies || []).forEach(e => {
                if (e && e.active && e.pos && Math.hypot(e.pos.x - centerX, e.pos.y - centerY) <= collapseRadius + (e.width || 40) * 0.5) {
                    this.combat_damageEnemy(e, { config: windDamageCfg(collapseDmg), pos: e.pos, isCopy: false, shotId }, collapseDmg);
                }
            });
            return;
        }

        if (size === 'small' && element === 'wind_light' && type !== 'tunnel') {
            this.spawn_createFloatingText?.(centerX, centerY, "🕳️黑洞", "#0ea5e9");
            (this.enemies || []).forEach(e => {
                if (e.active && e.pos.x > expandedX && e.pos.x < expandedX + expandedW && e.pos.y > expandedY && e.pos.y < expandedY + expandedH) {
                    const dmg = 9999;
                    this.combat_damageEnemy(e, {
                        config: windDamageCfg(dmg),
                        pos: e.pos,
                        isCopy: false,
                        shotId,
                    });
                }
            });
            return;
        }

        if (type !== 'tunnel' && (shape === 'square' || type === 'cyclone' || type === 'storm' || type === 'burst')) {
            if (element === 'wind') {
                this.spawn_createFloatingText?.(centerX, centerY, "🌪️暴风绞杀", "#34d399");

                // [重构] 暴风绞杀：多段切割伤害逻辑
                const scatter = bulletConfig.scatter || 0;
                const multicast = refineRank > 0 ? Math.min(2, bulletConfig.multicast || 0) : (bulletConfig.multicast || 0);
                const tickCount = Math.min(6, 1 + scatter);
                const stormDamageMult = CONFIG.wind_system.base.stormDamageMult || 5.0;
                const totalDmg = (refineRank > 0 ? Math.min(stormDamageMult, 3.2) : stormDamageMult) * safeBulletDamage * (1 + multicast * (refineRank > 0 ? 0.35 : 1));
                const tickDmg = Math.max(1, Math.floor(totalDmg / tickCount));
                const tickInterval = 240; // 每100ms切割一次

                // 1. 制造“暴风眼”视觉：大量风刃向中心旋转坍塌
                for(let i=0; i<60; i++) {
                    const angle = Math.random() * Math.PI * 2;
                    const dist = 50 + Math.random() * 150;
                    const px = centerX + Math.cos(angle) * dist;
                    const py = centerY + Math.sin(angle) * dist;

                    // 混合属性粒子
                    let pMode = 'wind_slash';
                    // @section:wind_circle_hit_detection - 风圈范围内敌人命中检测
                    let color = '#34d399';
                    const rand = Math.random();
                    if (bulletConfig) {
                        if (bulletConfig.cryo > 0 && rand < 0.25) { pMode = 'shard'; color = '#cffafe'; }
                        else if (bulletConfig.pyro > 0 && rand < 0.25) { pMode = 'ember'; color = '#fdba74'; }
                    }

                    const p = this.spawn_createParticle?.(px, py, color, pMode);
                    if (p) {
                        const tangent = new Vec2(-Math.sin(angle), Math.cos(angle));
                        const inward = new Vec2(-Math.cos(angle), -Math.sin(angle));
                        p.vel = tangent.mult(12 + Math.random()*8).add(inward.mult(4 + Math.random()*4));
                        p.size = (pMode === 'wind_slash' ? 8 : 4) + Math.random() * 10;
                        p.life = 0.6 + Math.random() * 0.4;
                        p.turbulence = 1 + Math.random() * 2;
                    }

                    // [新增] 弥散微风粒子
                    if (i % 2 === 0) {
                        const pWind = this.spawn_createParticle?.(px, py, '#f0fdf4', 'spark');
                        if (pWind) {
                            const tangent = new Vec2(-Math.sin(angle), Math.cos(angle));
                            pWind.vel = tangent.mult(5 + Math.random()*5);
                            pWind.turbulence = 4 + Math.random() * 4; // 强湍流
                            pWind.size = 1 + Math.random() * 2;
                            pWind.life = 0.5 + Math.random() * 0.5;
                            pWind.drag = 0.95;
                        }
                    }
                }

                // [重构] 将 setTimeout 改为基于 Tick 的同步伤害实体
                if (!this.activeStrangles) this.activeStrangles = [];
                this.activeStrangles.push({
                    centerX, centerY,
                    expandedX, expandedY, expandedW, expandedH,
                    bulletConfig: windDamageCfg(tickDmg),
                    tickDmg,
                    totalTicks: tickCount,
                    currentTick: 0,
                    tickInterval: Math.round(tickInterval / (1000 / 60)), // 转换为帧数
                    tickTimer: 0,
                    baseShotId: shotId || `strangle_${Date.now()}`
                });
            } else if (element === 'wind_explosive') {
                this.spawn_createFloatingText?.(centerX, centerY, "💥内爆", "#fca5a5");
                (this.enemies || []).forEach(e => {
                    if (e.active && e.pos.x > x && e.pos.x < x+w && e.pos.y > y && e.pos.y < y+h) {
                        const cfg = CONFIG.wind_system.base;
                        const dmg = Math.max(1, Math.floor(safeBulletDamage * cfg.shockwaveMult));
                        this.combat_damageEnemy(e, {
                            config: windDamageCfg(dmg),
                            pos: e.pos,
                            isCopy: false,
                            shotId,
                        });
                    }
                });
            } else if (element === 'wind_light') {
                this.spawn_createFloatingText?.(centerX, centerY, "🛡️屏障", "#0ea5e9");
                (this.enemies || []).forEach(e => {
                    if (e.active && e.pos.x > x && e.pos.x < x+w && e.pos.y > y && e.pos.y < y+h) {
                        const cfg = CONFIG.wind_system.base;
                        const dmg = Math.max(1, Math.floor(safeBulletDamage * cfg.shockwaveMult * 2));
                        this.combat_damageEnemy(e, {
                            config: windDamageCfg(dmg),
                            pos: e.pos,
                            isCopy: false,
                            shotId,
                        });
                    }
                });
            }
        } else {
            const isHorizontal = w > h;
            const dir = tunnelVector ? tunnelVector.dir : (isHorizontal ? new Vec2(1, 0) : new Vec2(0, 1));

            if (element === 'wind') {
                this.spawn_createFloatingText?.(centerX, centerY, "🌪️风道", "#34d399");

                // 1. 绘制底色流光
                this.drawWindTunnelFlow?.({x, y, w, h}, isHorizontal);

                // 2. [重构] 风道：多段切割伤害逻辑
                const cfg = CONFIG.wind_system.base;
                const scatter = bulletConfig.scatter || 0;
                const multicast = refineRank > 0 ? Math.min(2, bulletConfig.multicast || 0) : (bulletConfig.multicast || 0);
                const tickCount = Math.min(6, 1 + scatter);
                const totalDmg = safeBulletDamage * (refineRank > 0 ? Math.min(cfg.tunnelDamageMult || 3, 3.0) : cfg.tunnelDamageMult) * (1 + multicast * (refineRank > 0 ? 0.35 : 1));
                const tickDmg = Math.max(1, Math.floor(totalDmg / tickCount));
                const tickInterval = 210; // 每100ms切割一次

                // [重构] 将 setTimeout 改为基于 Tick 的同步伤害实体
                if (!this.activeTunnels) this.activeTunnels = [];
                this.activeTunnels.push({
                    x, y, w, h,
                    isHorizontal,
                    bulletConfig: windDamageCfg(tickDmg),
                    tickDmg,
                    totalTicks: tickCount,
                    currentTick: 0,
                    tickInterval: Math.round(tickInterval / (1000 / 60)), // 转换为帧数
                    tickTimer: 0,
                    baseShotId: shotId || `tunnel_${Date.now()}`
                });

                // 4. 生成贯穿全屏的【暴风粒子流】
                const particleCount = 80;
                for(let i=0; i<particleCount; i++) {
                    let px, py;
                    if (isHorizontal) {
                        px = Math.random() * -100;
                        py = y + Math.random() * h;
                    } else {
                        px = x + Math.random() * w;
                        py = Math.random() * -100;
                    }

                    let pMode = 'wind_slash';
                    let color = '#d1fae5';
                    const rand = Math.random();

                    if (bulletConfig) {
                        if (bulletConfig.cryo > 0 && rand < 0.3) { pMode = 'shard'; color = '#cffafe'; }
                        else if (bulletConfig.pyro > 0 && rand < 0.3) { pMode = 'ember'; color = '#fdba74'; }
                        else if (bulletConfig.lightning > 0 && rand < 0.3) { pMode = 'spark'; color = '#d8b4fe'; }
                    }

                    const p = this.spawn_createParticle?.(px, py, color, pMode);
                    if (p && p.vel) {
                        const speed = 40 + Math.random() * 30;
                        p.vel = dir.mult(speed);
                        p.drag = 1.0;

                        if (pMode === 'wind_slash') {
                            if (Math.random() < 0.3) {
                                p.size = 20 + Math.random() * 20;
                                p.color = '#ffffff';
                            } else {
                                p.size = 5 + Math.random() * 10;
                            }
                        } else {
                            p.size = 4 + Math.random() * 6;
                        }

                        p.life = 1.0;
                        const distance = isHorizontal ? this.width : this.height;
                        const framesNeeded = (distance + 100) / speed;
                        p.decay = 1.0 / (framesNeeded * 1.2);
                    }

                    if (Math.random() < 0.4) {
                        const pWind = this.spawn_createParticle?.(px, py, '#f0fdf4', 'spark');
                        if (pWind) {
                            const wSpeed = 15 + Math.random() * 15;
                            pWind.vel = dir.mult(wSpeed).add(new Vec2((Math.random()-0.5)*5, (Math.random()-0.5)*5));
                            pWind.turbulence = 2 + Math.random() * 3;
                            pWind.size = 1 + Math.random() * 2;
                            pWind.life = 0.8 + Math.random() * 0.4;
                            pWind.decay = 0.02;
                            pWind.drag = 0.98;
                        }
                    }
                }
            } else if (element === 'wind_explosive') {
                this.spawn_createFloatingText?.(centerX, centerY, "🌊冲击波", "#fca5a5");
                (this.enemies || []).forEach(e => {
                    const inPath = isHorizontal ? (e.pos.y > y && e.pos.y < y+h) : (e.pos.x > x && e.pos.x < x+w);
                    if (e.active && inPath) {
                        const dmg = Math.max(1, Math.floor(safeBulletDamage * 10));
                        this.combat_damageEnemy(e, {
                            config: windDamageCfg(dmg),
                            pos: e.pos,
                            isCopy: false,
                            shotId,
                        });
                    }
                });
            } else if (element === 'wind_light') {
                this.spawn_createFloatingText?.(centerX, centerY, "⚡离子风暴", "#0ea5e9");
                (this.enemies || []).forEach(e => {
                    const inPath = isHorizontal ? (e.pos.y > y && e.pos.y < y+h) : (e.pos.x > x && e.pos.x < x+w);
                    if (e.active && inPath) {
                        const dmg = Math.max(1, Math.floor(safeBulletDamage * 12));
                        this.combat_damageEnemy(e, {
                            config: windDamageCfg(dmg),
                            pos: e.pos,
                            isCopy: false,
                            shotId,
                        });
                        this.spawn_createParticle?.(e.pos.x, e.pos.y, '#c084fc', 'spark');
                    }
                });
            }
        }
    },

/**
     * [COMBAT] 尝试移动敌人，确保其不超出边界且不与其他敌人重叠
     * @param {Enemy} enemy - 要移动的敌人
     * @param {Vec2} delta - 移动向量
     * @returns {boolean} 是否成功移动
     */
    // === 🦋 蝴蝶法阵系统 ===
    combat_wind_triggerButterflyCircle(opts = {}) {
        // 1. 获取锁点和配置
        const anchors = [...(this.windAnchors || [])];
        if (anchors.length < 4) return;
        const options = opts && typeof opts === 'object' ? opts : {};

        // 2. 计算交叉线的真实交点（修复旧版对对称蝴蝶结取平行外边返回 null 吞阵的缺陷）
        const p = anchors;
        const intersection = _windResolveBowtieCenter(p, this);
        if (!intersection) return;

        // 3. 获取子弹配置（优先读取锚点自带配置，兼容 _refine.forms.wind）
        const lastAnchor = anchors[anchors.length - 1];
        const currentRecipe = lastAnchor?.bulletConfig
            || this.projectiles?.find(proj => proj.config?.wind || _getRefineFormRank(proj.config, 'wind') > 0)?.config
            || { wind: true };
        const refineRank = Math.max(0, Math.floor(Number(options.refineRank ?? lastAnchor?.refineRank ?? _getRefineFormRank(currentRecipe, 'wind')) || 0));
        const bulletConfig = { ...currentRecipe, _damageTypeOverride: 'wind', _sourceTypeOverride: 'wind', _isRefineSecondary: true };
        const rawAvgDamage = anchors.reduce((sum, a) => sum + (a.bulletDamage || 2), 0) / anchors.length;
        const avgBulletDamage = refineRank > 0 ? Math.min(rawAvgDamage, 12) : rawAvgDamage;

        // Ⅱ 阶蝴蝶法阵同样执行格位安全聚怪 + 减速，且结束归位
        let vortex = null;
        if (refineRank >= 2) {
            const m = _getCombatGridMetrics(this);
            const vortexRadius = Math.max(125, m.cellW * 2.5);
            const inRange = (this.enemies || []).filter(e =>
                e && e.active && e.pos && Math.hypot(e.pos.x - intersection.x, e.pos.y - intersection.y) <= vortexRadius + (e.width || m.cellW) * 0.5
            );
            const eligible = [];
            for (const e of inRange) {
                e._windSlowTurns = Math.max(Number(e._windSlowTurns) || 0, 1);
                if (_isGridPullEligibleSafe(e)) eligible.push(e);
            }
            const slots = _allocateVortexGridSlotsSafe(this, eligible, intersection.x, intersection.y);
            for (const [enemy] of slots.entries()) {
                _applyVortexPullVisualSafe(enemy, intersection.x, intersection.y, 0.25);
            }
            vortex = { cx: intersection.x, cy: intersection.y, radius: vortexRadius, enemies: eligible, slots, committed: false, refineRank };
        }

        if (refineRank >= 1 && !this._refineFirstWindFormationTriggered) {
            this._refineFirstWindFormationTriggered = true;
            if (typeof this.combat_triggerBigDamageSlowMo === 'function') {
                this.combat_triggerBigDamageSlowMo(
                    Math.max(12, Math.round(avgBulletDamage * 2)),
                    'wind',
                    '🦋 蝴蝶风阵！',
                    { refineFormationBypass: true, bypassCooldown: true, singleHitDamage: Math.max(12, Math.round(avgBulletDamage * 2)) }
                );
            }
        }

        // 4. [v12.0] 计算额外连射次数（单发 = 0，总风刃 = 1 + multicast）
        const multicast = Math.max(0, Math.floor(Number(bulletConfig.multicast) || 0));

        // 5. 计算伤害冷却（使用配置参数，根据multicast减少冷却）
        const cfg = CONFIG.wind_system.butterfly;
        const cooldown = Math.max(cfg.minCooldown, Math.floor(cfg.baseCooldown - (bulletConfig.scatter || 0)));

        // 6. 计算风刃轮次（至少 2 轮横扫风刃，连射继续叠加）
        const bladeCount = Math.max(2, 1 + multicast);

        const butterflyCircle = {
            center: intersection,
            anchors: anchors,
            bulletConfig: bulletConfig,
            bulletDamage: avgBulletDamage,
            duration: cfg.duration,
            timer: 0,
            cooldown: cooldown,
            bladeCount: bladeCount,
            firedCount: 0,
            maxFires: bladeCount,
            active: true,
            startAnim: 60,
            refineRank,
            vortex,
        };

        if (!this.butterflyCircles) this.butterflyCircles = [];
        this.butterflyCircles.push(butterflyCircle);
        this.windAnchors = [];
        this.spawn_createFloatingText?.(intersection.x, intersection.y, "🦋蝴蝶法阵", "#34d399");

        for (let i = 0; i < 30; i++) {
            const pPart = this.spawn_createParticle?.(intersection.x, intersection.y, '#34d399', 'wind_slash');
            if (pPart) {
                const angle = Math.random() * Math.PI * 2;
                const speed = 5 + Math.random() * 10;
                pPart.vel = new Vec2(Math.cos(angle) * speed, Math.sin(angle) * speed);
                pPart.life = 0.5 + Math.random() * 0.5;
            }
        }
    },

    combat_wind_updateButterflyCircles(timeScale) {
        if (!this.butterflyCircles) return;

        for (let i = this.butterflyCircles.length - 1; i >= 0; i--) {
            const bc = this.butterflyCircles[i];

            bc.timer += timeScale;
            bc.duration -= timeScale;
            if (bc.startAnim > 0) bc.startAnim -= timeScale;

            if (bc.vortex && !bc.vortex.committed) {
                for (const [enemy] of bc.vortex.slots.entries()) {
                    _applyVortexPullVisualSafe(enemy, bc.vortex.cx, bc.vortex.cy, 0.35);
                }
            }

            if (bc.timer >= bc.cooldown) {
                bc.timer = 0;
                this.combat_wind_fireButterflyBlades(bc);
                bc.firedCount++;
                // 如果发射次数达到上限，标记为结束
                if (bc.firedCount >= bc.maxFires) {
                    bc.duration = 0;
                }
            }

            if (bc.duration <= 0) {
                if (bc.vortex && !bc.vortex.committed) {
                    bc.vortex.committed = true;
                    for (const [enemy, slot] of bc.vortex.slots.entries()) {
                        _commitVortexGridSnapSafe(enemy, slot);
                    }
                }
                bc.active = false;
                this.butterflyCircles.splice(i, 1);
            }
        }
    },

    combat_wind_fireButterflyBlades(bc) {
        const center = new Vec2(bc.center.x, bc.center.y);
        const directions = [
            new Vec2(bc.anchors[0].x, bc.anchors[0].y).sub(center).norm(),
            new Vec2(bc.anchors[1].x, bc.anchors[1].y).sub(center).norm(),
            new Vec2(bc.anchors[2].x, bc.anchors[2].y).sub(center).norm(),
            new Vec2(bc.anchors[3].x, bc.anchors[3].y).sub(center).norm()
        ];

        directions.forEach((dir, idx) => {
            for (let i = 0; i < Math.ceil(bc.bladeCount / 4); i++) {
                // [优化] 发射起点：从中心向外延伸至屏幕边缘，作为起点向内发射
                // 计算射线与屏幕边界的交点
                let startPos = new Vec2(center.x, center.y);
                const rayDir = dir;
                // [优化] 发射起点（使用配置参数）
                const cfg = CONFIG.wind_system.butterfly;
                const tX = rayDir.x > 0 ? (this.width + cfg.launchOffset - center.x) / rayDir.x : (-cfg.launchOffset - center.x) / rayDir.x;
                const tY = rayDir.y > 0 ? (this.height + cfg.launchOffset - center.y) / rayDir.y : (-cfg.launchOffset - center.y) / rayDir.y;
                const t = Math.min(tX, tY);
                startPos = center.add(rayDir.mult(t));

                const rotationPhase = (bc.timer / bc.cooldown) * Math.PI * 2;
                const bladeAngle = rotationPhase + (i / (bc.bladeCount / 4)) * Math.PI * 2;

                const blade = {
                    pos: startPos,
                    // 向内发射：速度方向取反
                    vel: dir.mult(-(cfg.bladeSpeedBase + Math.random() * cfg.bladeSpeedVar)),
                    bulletConfig: bc.bulletConfig,
                    bulletDamage: bc.bulletDamage,
                    size: cfg.bladeSizeBase + Math.random() * cfg.bladeSizeVar,
                    life: 1.0,
                    angle: bladeAngle,
                    rotationAxis: dir,
                    active: true,
                    cooldown: bc.cooldown, // [新增] 传递法阵计算出的伤害冷却
                    // [优化] 初始冷却设为足够大，确保第一次命中立即触发
                    damageTimer: 100
                };

                if (!this.butterflyBlades) this.butterflyBlades = [];
                this.butterflyBlades.push(blade);
            }
        });
    },

    combat_wind_updateButterflyBlades(timeScale) {
        if (!this.butterflyBlades) return;

        for (let i = this.butterflyBlades.length - 1; i >= 0; i--) {
            const blade = this.butterflyBlades[i];

            // 更新位置
            blade.pos = blade.pos.add(blade.vel.mult(timeScale));
            blade.angle += 0.2 * timeScale; // 3D旋转
            blade.damageTimer += timeScale;

            // [优化] 检查是否飞出屏幕（使用配置参数）
            const cfg = CONFIG.wind_system.butterfly;
            if (blade.pos.x < -cfg.deleteOffset || blade.pos.x > this.width + cfg.deleteOffset ||
                blade.pos.y < -cfg.deleteOffset || blade.pos.y > this.height + cfg.deleteOffset) {
                this.butterflyBlades.splice(i, 1);
                continue;
            }

            // 伤害判定（使用法阵计算出的 cooldown）
            if (blade.damageTimer >= (blade.cooldown || cfg.baseCooldown)) {
                let hasHit = false;
                this.enemies.forEach(e => {
                    if (!e.active) return;
                    const dist = blade.pos.sub(e.pos).mag();
                    if (dist < 40) { // 判定范围稍微增大
                        hasHit = true;
                        // [优化] 伤害挂钩子弹伤害倍率
                        const dmg = Math.max(1, Math.floor(blade.bulletDamage * cfg.damageMult));
                        const windConfig = { ...blade.bulletConfig, damage: dmg };
                        this.combat_damageEnemy(e, {
                            config: windConfig,
                            pos: blade.pos,
                            isCopy: false,
                            shotId: this._currentDamageShotId
                        });

                        // 受击特效
                        for(let k=0; k<3; k++) {
                            const p = this.spawn_createParticle(e.pos.x, e.pos.y, '#34d399', 'wind_slash');
                            if (p) {
                                p.vel = new Vec2((Math.random()-0.5)*8, (Math.random()-0.5)*8);
                                p.size = 8 + Math.random() * 8;
                                p.life = 0.3;
                            }
                        }
                    }
                });
                if (hasHit) {
                    blade.damageTimer = 0; // 命中后重置计时器
                }
            }
        }
    },

    combat_wind_drawButterflyCircles(ctx) {
        if (!this.butterflyCircles) return;

        this.butterflyCircles.forEach(bc => {
            if (bc.startAnim > 0) {
                if (this.pixelArtMode) return drawWindCircle(ctx, bc);
                const progress = 1 - bc.startAnim / 60;
                const alpha = Math.sin(progress * Math.PI) * 0.6;

                ctx.save();
                ctx.translate(bc.center.x, bc.center.y);
                ctx.globalAlpha = alpha;

                // 1. 绘制核心光阵
                ctx.strokeStyle = '#34d399';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(0, 0, 40 + progress * 20, 0, Math.PI * 2);
                ctx.stroke();

                // 2. 绘制蝴蝶翅膀动效 (四个扇形)
                for (let i = 0; i < 4; i++) {
                    const angle = i * Math.PI / 2 + progress * Math.PI;
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.arc(0, 0, 60 + progress * 40, angle - 0.4, angle + 0.4);
                    ctx.closePath();
                    ctx.fillStyle = 'rgba(52, 211, 153, 0.3)';
                    ctx.fill();
                    ctx.stroke();
                }

                // 3. 绘制交叉线
                ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(-100, -100); ctx.lineTo(100, 100);
                ctx.moveTo(100, -100); ctx.lineTo(-100, 100);
                ctx.stroke();

                ctx.restore();
            }
        });
    },

    combat_wind_drawButterflyBlades(ctx) {
        if (!this.butterflyBlades) return;

        this.butterflyBlades.forEach(blade => {
            if (this.pixelArtMode) return drawWindBlade(ctx, blade);
            // 1. 绘制辅助风粒子流（龙卷风气流感）
            const particleCount = 6;
            for (let i = 0; i < particleCount; i++) {
                const pOffset = (i / particleCount) * Math.PI * 2 + blade.angle * 1.5;
                const pScale = Math.cos(pOffset);
                const pY = pScale * blade.size * 1.2;
                const pAlpha = (0.2 + Math.abs(pScale) * 0.4) * (1 - blade.pos.dist(new Vec2(this.width/2, this.height/2)) / 1000);

                ctx.save();
                ctx.translate(blade.pos.x, blade.pos.y);
                const moveAngle = Math.atan2(blade.vel.y, blade.vel.x);
                ctx.rotate(moveAngle);

                ctx.globalAlpha = Math.max(0, pAlpha);
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                // 气流粒子随旋转在垂直方向偏移
                ctx.arc((Math.random()-0.5) * blade.size, pY, 1 + Math.random() * 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // 2. 绘制主风刃
            ctx.save();
            ctx.translate(blade.pos.x, blade.pos.y);

            const scale = Math.abs(Math.cos(blade.angle));
            const alpha = 0.4 + scale * 0.6;
            ctx.globalAlpha = alpha;

            let color = '#d1fae5';
            if (blade.bulletConfig) {
                if (blade.bulletConfig.cryo > 0) color = '#cffafe';
                else if (blade.bulletConfig.pyro > 0) color = '#fdba74';
                else if (blade.bulletConfig.lightning > 0) color = '#d8b4fe';
            }

            const angle = Math.atan2(blade.vel.y, blade.vel.x);
            ctx.rotate(angle);

            // [优化] 风刃变粗：增加垂直方向的缩放基础值
            ctx.scale(1.2, 0.3 + scale * 1.2);

            const grad = ctx.createLinearGradient(-blade.size, 0, blade.size, 0);
            grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
            grad.addColorStop(0.3, color);
            grad.addColorStop(0.5, '#ffffff');
            grad.addColorStop(0.7, color);
            grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

            ctx.fillStyle = grad;
            ctx.shadowBlur = _sb(15);
            ctx.shadowColor = color;

            ctx.beginPath();
            // [优化] 形状更厚实
            ctx.moveTo(-blade.size * 1.8, 0);
            ctx.quadraticCurveTo(0, blade.size * 0.8, blade.size * 1.8, 0);
            ctx.quadraticCurveTo(0, -blade.size * 0.8, -blade.size * 1.8, 0);
            ctx.fill();

            ctx.restore();
        });
    },

/**
     * 更新风暴核心
     */
    combat_wind_updateStormCores(timeScale) {
        if (!this.stormCores) return;

        for (let i = this.stormCores.length - 1; i >= 0; i--) {
            const core = this.stormCores[i];
            core.pulsePhase += 0.05 * timeScale;

            let hasBulletInside = false;
            this.projectiles.forEach(proj => {
                const dist = proj.pos.dist(core.pos);
                if (dist < core.radius) hasBulletInside = true;
            });

            if (hasBulletInside) {
                const cfg = CONFIG.wind_system.storm_core;
                core.chargeTimer += timeScale;
                if (core.chargeTimer >= 60) {
                    core.chargeTimer = 0;
                    core.energy += cfg.energyPerSecond;
                    this.spawn_createParticle(core.pos.x, core.pos.y, '#34d399', 'spark');
                }
            }

            if (core.energy >= core.energyRequired) {
                this.combat_wind_releaseStormCoreCyclone(core);
                this.stormCores.splice(i, 1);
            }
        }
    },

/**
     * 释放风暴核心的大旋风
     * [重构] 将 setTimeout 改为基于 Tick 的同步机制，确保特效与伤害生命周期完全一致。
     * 读取 bonusTicks 属性，动态增加总 Tick 数和持续时间。
     */
    combat_wind_releaseStormCoreCyclone(core) {
        const cfg = CONFIG.wind_system.storm_core;
        const centerX = core.pos.x;
        const centerY = core.pos.y;
        const radius = core.radius * cfg.cycloneRadiusMult;

        this.spawn_createFloatingText(centerX, centerY, "🌀大旋风", "#10b981");
        this.spawn_createShockwave(centerX, centerY, '#10b981');

        // 读取 bonusTicks，动态增加总打击次数
        const baseTickCount = 12;
        const bonusTicks = core.bonusTicks || 0;
        const totalTickCount = baseTickCount + bonusTicks;

        // [重构] 基于 Tick 的同步伤害：将旋风作为持续性特效实体存入 activeCyclones 列表
        if (!this.activeCyclones) this.activeCyclones = [];
        this.activeCyclones.push({
            pos: { x: centerX, y: centerY },
            radius,
            bulletDamage: core.bulletDamage,
            bulletConfig: core.bulletConfig,
            totalTicks: totalTickCount,
            currentTick: 0,
            tickInterval: 6, // 每 6 帧触发一次（约60fps 下为 100ms）
            tickTimer: 0,
            damageMult: cfg.damageMult || 2.0
        });
    },

/**
     * 更新活跃大旋风列表（每帧调用）
     * 基于 Tick 计数同步伤害与粒子特效，确保两者生命周期一致。
     */
    combat_wind_updateActiveCyclones(timeScale) {
        if (!this.activeCyclones || this.activeCyclones.length === 0) return;
        for (let i = this.activeCyclones.length - 1; i >= 0; i--) {
            const cyclone = this.activeCyclones[i];
            cyclone.tickTimer += timeScale;
            if (cyclone.tickTimer < cyclone.tickInterval) continue;
            cyclone.tickTimer = 0;

            const { pos, radius, bulletDamage, bulletConfig, damageMult, currentTick, totalTicks } = cyclone;
            const intensity = 1.0 - (currentTick / totalTicks);

            // 1. 造成伤害
            const tickShotId = this._currentDamageShotId ? `${this._currentDamageShotId}_cyclone_${currentTick}` : `cyclone_${Date.now()}_${currentTick}`;
            let maxTickDamage = 0;
            let maxTickTarget = null;
            this.enemies.forEach(e => {
                if (!e.active) return;
                const dist = Math.hypot(e.pos.x - pos.x, e.pos.y - pos.y);
                if (dist < radius) {
                    const dmg = Math.max(1, Math.floor(bulletDamage * damageMult * 0.25));
                    const windConfig = { ...bulletConfig, damage: dmg };
                    const res = this.combat_damageEnemy(e, { config: windConfig, pos: e.pos, isCopy: false, shotId: tickShotId });
                    const dealt = res?.hpDamage ?? res?.actualDamage ?? 0;
                    if (dealt > maxTickDamage) {
                        maxTickDamage = dealt;
                        maxTickTarget = e;
                    }
                    e.hitTimer = 10;
                }
            });

            // 2. 旋转粒子视觉（随时间减弱）
            const particleCount = Math.floor(20 * intensity) + 5;
            for (let j = 0; j < particleCount; j++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = Math.random() * radius;
                const px = pos.x + Math.cos(angle) * dist;
                const py = pos.y + Math.sin(angle) * dist;
                const p = this.spawn_createParticle(px, py, '#10b981', 'wind_slash');
                if (p) {
                    const tangent = new Vec2(-Math.sin(angle), Math.cos(angle));
                    p.vel = tangent.mult(15 + Math.random() * 10);
                    p.size = 8 + Math.random() * 8;
                    p.life = 0.6;
                    p.turbulence = 2 + Math.random() * 3;
                }
            }

            if (currentTick % 3 === 0 && maxTickDamage > 0) {
                if (typeof this.combat_triggerBigDamageSlowMo === 'function') {
                    this.combat_triggerBigDamageSlowMo(maxTickDamage, 'wind', null, {
                        target: maxTickTarget,
                        singleHitDamage: maxTickDamage,
                    });
                }
                if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(5);
            }

            cyclone.currentTick++;
            if (cyclone.currentTick >= cyclone.totalTicks) {
                this.activeCyclones.splice(i, 1);
            }
        }
    },

/**
     * 更新活跃暴风绞杀列表（每帧调用）
     * 基于 Tick 计数同步切割伤害与视觉特效。
     */
    combat_wind_updateActiveStrangles(timeScale) {
        if (!this.activeStrangles || this.activeStrangles.length === 0) return;
        const cfg = CONFIG.wind_system.base;
        for (let i = this.activeStrangles.length - 1; i >= 0; i--) {
            const s = this.activeStrangles[i];
            s.tickTimer += timeScale;
            if (s.tickTimer < s.tickInterval) continue;
            s.tickTimer = 0;

            const { centerX, centerY, expandedX, expandedY, expandedW, expandedH, bulletConfig, tickDmg, currentTick, baseShotId } = s;
            const currentTickShotId = `${baseShotId}_strangle_${currentTick}`;

            this.enemies.forEach(e => {
                if (!e.active) return;
                if (e.pos.x > expandedX && e.pos.x < expandedX + expandedW && e.pos.y > expandedY && e.pos.y < expandedY + expandedH) {
                    let dmg = tickDmg;
                    if (e.temp >= 100) {
                        dmg *= 2; e.applyTemp(-50);
                        this.spawn_createFloatingText(e.pos.x, e.pos.y, "🔥火旋风", "#f97316");
                        for (let k = 0; k < 30; k++) {
                            const angle = Math.random() * Math.PI * 2;
                            this.spawn_createParticle(centerX + Math.cos(angle) * Math.random() * 100, centerY + Math.sin(angle) * Math.random() * 100, '#f97316', 'spark');
                        }
                    } else if (e.temp <= -100) {
                        dmg *= 2; e.applyTemp(50);
                        this.spawn_createFloatingText(e.pos.x, e.pos.y, "❄️冰旋风", "#06b6d4");
                        for (let k = 0; k < 30; k++) {
                            const angle = Math.random() * Math.PI * 2;
                            this.spawn_createParticle(centerX + Math.cos(angle) * Math.random() * 100, centerY + Math.sin(angle) * Math.random() * 100, '#06b6d4', 'shard');
                        }
                    }
                    for (let k = 0; k < 3; k++) {
                        const p = this.spawn_createParticle(e.pos.x, e.pos.y, '#fff', 'wind_slash');
                        if (p) { p.vel = new Vec2((Math.random()-0.5)*20, (Math.random()-0.5)*20); p.size = 15; p.life = 0.2; }
                    }
                    const windConfig = { ...bulletConfig, damage: dmg };
                    this.combat_damageEnemy(e, { config: windConfig, pos: e.pos, isCopy: false, shotId: currentTickShotId });
                }
            });

            s.currentTick++;
            if (s.currentTick >= s.totalTicks) {
                this.activeStrangles.splice(i, 1);
            }
        }
    },

/**
     * 更新活跃风道列表（每帧调用）
     * 基于 Tick 计数同步切割伤害与视觉特效。
     */
    combat_wind_updateActiveTunnels(timeScale) {
        if (!this.activeTunnels || this.activeTunnels.length === 0) return;
        const cfg = CONFIG.wind_system.base;
        for (let i = this.activeTunnels.length - 1; i >= 0; i--) {
            const t = this.activeTunnels[i];
            t.tickTimer += timeScale;
            if (t.tickTimer < t.tickInterval) continue;
            t.tickTimer = 0;

            const { x, y, w, h, isHorizontal, bulletConfig, tickDmg, currentTick, baseShotId } = t;
            const currentTickShotId = `${baseShotId}_tunnel_${currentTick}`;
            let hitCount = 0;
            let maxTunnelDamage = 0;
            let maxTunnelTarget = null;

            this.enemies.forEach(e => {
                const inPath = isHorizontal ? (e.pos.y > y && e.pos.y < y + h) : (e.pos.x > x && e.pos.x < x + w);
                if (e.active && inPath) {
                    hitCount++;
                    const windConfig = { ...bulletConfig, damage: tickDmg, wind: 1 };
                    const res = this.combat_damageEnemy(e, { config: windConfig, pos: e.pos, isCopy: false, shotId: currentTickShotId });
                    const dealt = res?.hpDamage ?? res?.actualDamage ?? 0;
                    if (dealt > maxTunnelDamage) {
                        maxTunnelDamage = dealt;
                        maxTunnelTarget = e;
                    }
                    for (let k = 0; k < 3; k++) {
                        const p = this.spawn_createParticle(e.pos.x, e.pos.y, '#34d399', 'wind_slash');
                        if (p) { p.vel = new Vec2((Math.random()-0.5)*15, (Math.random()-0.5)*15); p.size = 8 + Math.random() * 8; p.life = 0.3; }
                    }
                }
            });
            if (hitCount > 0) {
                if (maxTunnelDamage > 0 && typeof this.combat_triggerBigDamageSlowMo === 'function') {
                    this.combat_triggerBigDamageSlowMo(maxTunnelDamage, 'wind', null, {
                        target: maxTunnelTarget,
                        singleHitDamage: maxTunnelDamage,
                    });
                }
                if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(6);
            }

            t.currentTick++;
            if (t.currentTick >= t.totalTicks) {
                this.activeTunnels.splice(i, 1);
            }
        }
    },

/**
     * 绘制风暴核心
     */
    combat_wind_drawStormCores(ctx) {
        if (!this.stormCores) return;
        this.stormCores.forEach(core => {
            if (this.pixelArtMode) return drawStormCore(ctx, core);
            ctx.save();
            ctx.translate(core.pos.x, core.pos.y);

            // 1. 背景脉冲区域
            const pulse = Math.sin(core.pulsePhase) * 0.15 + 1.0;
            ctx.globalAlpha = 0.15 * core.alpha;
            ctx.fillStyle = '#34d399';
            ctx.beginPath();
            ctx.arc(0, 0, core.radius * pulse, 0, Math.PI * 2);
            ctx.fill();

            // 2. 平滑能量环反馈
            // [优化] 过程值反馈：当前能量 + 当前秒内的充能进度
            const smoothEnergy = core.energy + (core.chargeTimer / 60);
            const energyRatio = Math.min(1.0, smoothEnergy / core.energyRequired);

            // 底环
            ctx.globalAlpha = 0.2 * core.alpha;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(0, 0, core.radius * 0.85, 0, Math.PI * 2);
            ctx.stroke();

            // 进度环
            ctx.globalAlpha = 0.8 * core.alpha;
            ctx.strokeStyle = '#10b981';
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, core.radius * 0.85, -Math.PI/2, -Math.PI/2 + Math.PI * 2 * energyRatio);
            ctx.stroke();

            // 3. 中心图标与数值
            ctx.globalAlpha = 0.9 * core.alpha;
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 24px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            // 图标随充能速度旋转
            ctx.rotate(core.pulsePhase * 2);
            ctx.fillText('🌀', 0, 0);
            ctx.rotate(-core.pulsePhase * 2);

            ctx.font = 'bold 16px monospace';
            ctx.fillStyle = '#10b981';
            ctx.shadowBlur = _sb(5);
            ctx.shadowColor = '#000000';
            ctx.fillText(`${core.energy}/${core.energyRequired}`, 0, core.radius + 25);

            ctx.restore();
        });
    },

/**
     * 回合结束时合并相交的风暴核心
     * 两两检测距离，若 dist < (r1+r2)*mergeDistanceMult 则合并：
     * - 位置取加权中点（按能量加权）
     * - 半径和能量累加，受 radiusMax / energyMax 上限约束
     * - 达到上限时记录 bonusTicks，用于大旋风额外打击
     */
    combat_wind_mergeStormCores() {
        if (!this.stormCores || this.stormCores.length < 2) return;
        const cfg = CONFIG.wind_system.storm_core;
        let merged = true;
        // 迭代合并，直到没有可合并的对为止
        while (merged) {
            merged = false;
            for (let i = 0; i < this.stormCores.length; i++) {
                for (let j = i + 1; j < this.stormCores.length; j++) {
                    const a = this.stormCores[i];
                    const b = this.stormCores[j];
                    const dist = a.pos.dist(b.pos);
                    const mergeThreshold = (a.radius + b.radius) * (cfg.mergeDistanceMult || 1.0);
                    if (dist < mergeThreshold) {
                        // 按能量加权取中点
                        const totalEnergy = a.energy + b.energy || 1;
                        const wx = (a.pos.x * a.energy + b.pos.x * b.energy) / totalEnergy;
                        const wy = (a.pos.y * a.energy + b.pos.y * b.energy) / totalEnergy;

                        // 累加属性，受上限约束
                        const newRadius = Math.min(cfg.radiusMax || 80, a.radius + b.radius * 0.5 + (cfg.mergeRadiusGrowth || 10));
                        const newEnergy = a.energy + b.energy;
                        const newEnergyRequired = Math.max(a.energyRequired, b.energyRequired);
                        const cappedEnergy = Math.min(cfg.energyMax || 20, newEnergy);

                        // 溢出处理：超出上限时记录 bonusTicks
                        let bonusTicks = (a.bonusTicks || 0) + (b.bonusTicks || 0);
                        if (newEnergy >= (cfg.bonusTickThreshold || 15)) {
                            bonusTicks += cfg.bonusTicksOnMax || 4;
                        }

                        // 合并为 a，删除 b
                        a.pos.x = wx;
                        a.pos.y = wy;
                        a.radius = newRadius;
                        a.energy = cappedEnergy;
                        a.energyRequired = newEnergyRequired;
                        a.bonusTicks = bonusTicks;
                        // 取较大的 bulletDamage
                        a.bulletDamage = Math.max(a.bulletDamage || 1, b.bulletDamage || 1);

                        // 合并特效
                        this.spawn_createShockwave(wx, wy, '#10b981');
                        this.spawn_createFloatingText(wx, wy, '⚡ 风暴核合并!', '#34d399');

                        this.stormCores.splice(j, 1);
                        merged = true;
                        break;
                    }
                }
                if (merged) break;
            }
        }
    },

/**
     * 每回合衰减风暴核心能量
     */
    combat_wind_decayStormCoresEnergy() {
        if (!this.stormCores) return;
        for (let i = this.stormCores.length - 1; i >= 0; i--) {
            const core = this.stormCores[i];
            core.energy = Math.max(0, core.energy - 1);
            if (core.energy > 0) this.spawn_createFloatingText(core.pos.x, core.pos.y, `-1能量`, "#fca5a5");
            if (core.energy === 0) {
                core.alpha -= 0.05;
                if (core.alpha <= 0) this.stormCores.splice(i, 1);
            }
        }
    },

    // =========================================================================
    // [Ver 13.1] 八大超凡精炼战斗结算核心（飞剑 / 集束星雨 / 四象升华 / 棱镜核）
    // =========================================================================

    /**
     * [Ver 13.1] 飞剑 Ⅰ/Ⅱ/Ⅲ 穿透命中触发：
     *   - 叠加 enemy._swordScars 并触发剑痕斩击 0.6 × min(dmg, 12)（归因 flying_sword）；
     *   - Ⅲ 阶当 _swordScars >= 3 时清零剑痕并触发「⚔️ 万剑归宗」齐射爆发（refineFormationBypass: true）。
     */
    combat_refine_onSwordPierce(enemy, projectile = null, rank = 0) {
        if (!enemy || !enemy.active) return null;
        const config = projectile?.config || {};
        const swordRank = Math.max(
            1,
            Math.min(3, Math.floor(Number(rank || _getRefineFormRank(config, 'sword') || 1)))
        );
        const shotId = projectile?.shotId ?? this._currentDamageShotId ?? null;
        const showEffects = !this.suppressCombatEffects;
        const rawDmg = Math.max(1, Number(config.damage) || 2);
        const cappedBase = Math.min(rawDmg, 12);

        // 1. 叠加剑痕 + 剑痕斩击（严格守恒：0.6 × min(dmg, 12)）
        enemy._swordScars = (Number(enemy._swordScars) || 0) + 1;
        const scarDmg = Math.max(1, Number((0.6 * cappedBase).toFixed(2)));
        const scarRes = enemy.takeDamage(scarDmg * frozenHitMult(this, enemy));
        const scarHp = scarRes?.hpDamage ?? scarRes?.actualDamage ?? 0;
        if (scarHp > 0 && typeof this.combat_recordDamage === 'function') {
            this.combat_recordDamage(scarHp, 'flying_sword', 'flying_sword', shotId);
        }
        if (showEffects) {
            if (typeof this.spawn_pushParticleWithLimit === 'function') {
                this.spawn_pushParticleWithLimit(new SwordScar(enemy.pos.x, enemy.pos.y, '#38bdf8'));
            }
            if (typeof this.spawn_createParticle === 'function') {
                for (let i = 0; i < 3; i++) this.spawn_createParticle(enemy.pos.x, enemy.pos.y, '#7dd3fc', 'spark');
            }
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 24, `⚔️剑痕×${enemy._swordScars}`, '#38bdf8', 12);
            }
        }
        if (scarRes?.killed) {
            this.combat_finalizeEnemyKill(enemy, scarHp, shotId);
        }

        // 2. Ⅲ 阶：3 层剑痕触发「⚔️ 万剑归宗」齐射爆发
        let wanJianGuiZong = false;
        let burstTotal = 0;
        if (swordRank >= 3 && (enemy._swordScars || 0) >= 3) {
            wanJianGuiZong = true;
            enemy._swordScars = 0;
            const highlightDmg = Math.max(12, Math.round(cappedBase * 2.4));
            if (typeof this.combat_triggerBigDamageSlowMo === 'function') {
                this.combat_triggerBigDamageSlowMo(highlightDmg, 'flying_sword', '⚔️ 万剑归宗！', {
                    refineFormationBypass: true,
                    bypassCooldown: true,
                    target: enemy,
                    singleHitDamage: highlightDmg,
                });
            }

            // 汇聚主爆 + 至多 3 名邻近目标齐射
            const primaryBurst = Math.max(1, Math.round(1.8 * cappedBase));
            const splashBurst = Math.max(1, Math.round(1.0 * cappedBase));
            const targets = [];
            if (enemy.active) targets.push({ target: enemy, dmg: primaryBurst });
            const nearby = _findNearbyNeighbors(this, enemy, 3.0).slice(0, 3);
            for (const other of nearby) {
                targets.push({ target: other, dmg: splashBurst });
            }
            for (const item of targets) {
                if (!item.target || !item.target.active) continue;
                const bRes = item.target.takeDamage(item.dmg * frozenHitMult(this, item.target));
                const bHp = bRes?.hpDamage ?? bRes?.actualDamage ?? 0;
                burstTotal += bHp;
                if (bHp > 0 && typeof this.combat_recordDamage === 'function') {
                    this.combat_recordDamage(bHp, 'flying_sword', 'flying_sword', shotId);
                }
                if (showEffects && typeof this.spawn_pushParticleWithLimit === 'function') {
                    this.spawn_pushParticleWithLimit(new SlashAnim(item.target.pos.x, item.target.pos.y, Math.random() * Math.PI * 2, 0.75, '#38bdf8'));
                }
                if (bRes?.killed) {
                    this.combat_finalizeEnemyKill(item.target, bHp, shotId);
                }
            }

            // 同步召唤 3 柄汇聚子剑追击余敌（受全局 sonSwords 上限保护）
            const sonCfg = {
                ...config,
                damage: Math.max(1, Math.round(0.75 * cappedBase)),
                type: 'flying_sword',
                _isRefineSonSword: true,
                _damageTypeOverride: 'flying_sword',
                _sourceTypeOverride: 'flying_sword',
                _isRefineSecondary: true,
            };
            const cx = enemy.pos?.x ?? (this.width || 360) / 2;
            const cy = enemy.pos?.y ?? 180;
            for (let k = 0; k < 3; k++) {
                if (!Array.isArray(this.sonSwords)) this.sonSwords = [];
                if (this.sonSwords.length >= 78) break;
                const ang = (k / 3) * Math.PI * 2;
                this.combat_flyingSword_addSon?.(cx + Math.cos(ang) * 28, cy + Math.sin(ang) * 28, null, 3, sonCfg, 0);
            }
            if (showEffects && typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(cx, cy - 38, '⚔️ 万剑归宗!', '#7dd3fc', 15);
            }
        }

        return {
            triggered: true,
            rank: swordRank,
            scars: enemy._swordScars || 0,
            scarDamage: scarHp,
            wanJianGuiZong,
            burstDamage: burstTotal,
        };
    },

    /**
     * [Ver 13.1] 飞剑 Ⅱ 阶：在穿透轨迹生成 1.2s 驻留剑墙，持续切割穿线敌军
     */
    combat_refine_spawnSwordWall(x1, y1, x2, y2, dmg = 2, shotId = null) {
        if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return null;
        if (!Array.isArray(this.swordWalls)) this.swordWalls = [];
        let ax1 = x1, ay1 = y1, ax2 = x2, ay2 = y2;
        if (Math.hypot(ax2 - ax1, ay2 - ay1) < 12) {
            ax1 -= 34;
            ax2 += 34;
        }
        if (this.swordWalls.length >= 12) this.swordWalls.shift();
        const cappedBase = Math.min(Math.max(1, Number(dmg) || 2), 12);
        const sliceDmg = Math.max(1, Number((0.45 * cappedBase).toFixed(2)));
        const wall = {
            id: `sw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            x1: ax1,
            y1: ay1,
            x2: ax2,
            y2: ay2,
            dmg: sliceDmg,
            rawDmg: Number(dmg) || 2,
            shotId: shotId ?? this._currentDamageShotId ?? null,
            duration: 1.2,
            remaining: 1.2,
            life: 1.2,
            maxLife: 1.2,
            tickInterval: 0.25,
            tickTimer: 0.25, // 首帧即触发首次剑气切割
            active: true,
        };
        this.swordWalls.push(wall);
        return wall;
    },

    combat_refine_updateSwordWalls(timeScale = 1) {
        if (!Array.isArray(this.swordWalls) || this.swordWalls.length === 0) return;
        const dtSec = Math.max(0, (Number(timeScale) || 1) / 60);
        const showEffects = !this.suppressCombatEffects;

        for (let i = this.swordWalls.length - 1; i >= 0; i--) {
            const wall = this.swordWalls[i];
            if (!wall || !wall.active) {
                this.swordWalls.splice(i, 1);
                continue;
            }
            wall.remaining = Math.max(0, (Number(wall.remaining) || 0) - dtSec);
            wall.life = wall.remaining;
            wall.tickTimer = (Number(wall.tickTimer) || 0) + dtSec;

            if (wall.tickTimer >= (wall.tickInterval || 0.25)) {
                wall.tickTimer = 0;
                for (const e of (this.enemies || [])) {
                    if (!e || !e.active || !e.pos) continue;
                    const dist = _pointToSegmentDist(e.pos.x, e.pos.y, wall.x1, wall.y1, wall.x2, wall.y2);
                    const hitRadius = Math.max(16, Math.min(e.width || 40, e.height || 40) * 0.55) + 8;
                    if (dist <= hitRadius) {
                        const res = e.takeDamage(wall.dmg * frozenHitMult(this, e));
                        const hpDmg = res?.hpDamage ?? res?.actualDamage ?? 0;
                        if (hpDmg > 0 && typeof this.combat_recordDamage === 'function') {
                            this.combat_recordDamage(hpDmg, 'flying_sword', 'flying_sword', wall.shotId);
                        }
                        if (showEffects && hpDmg > 0) {
                            this.spawn_createParticle?.(e.pos.x, e.pos.y, '#7dd3fc', 'spark');
                            if (this.showDamageNumbers && typeof this.spawn_createFloatingText === 'function') {
                                this.spawn_createFloatingText(e.pos.x, e.pos.y - 16, `-${Math.ceil(hpDmg)}`, '#38bdf8', 11);
                            }
                        }
                        if (res?.killed) {
                            this.combat_finalizeEnemyKill(e, hpDmg, wall.shotId);
                        }
                    }
                }
            }

            if (wall.remaining <= 0) {
                wall.active = false;
                this.swordWalls.splice(i, 1);
            }
        }
    },

    /**
     * [Ver 13.1] 集束星雨 Ⅲ 阶：延迟 0.35s 选出敌军最密集的列，降下 3 道垂直「☄️ 陨星雨」
     */
    combat_refine_scheduleClusterMeteor(recipe = null, shotId = null) {
        const clusterRank = _getRefineFormRank(recipe, 'cluster');
        if (clusterRank < 3) return { scheduled: false, reason: 'rank_below_3' };

        if (!(this._scheduledClusterMeteorShotIds instanceof Set)) {
            this._scheduledClusterMeteorShotIds = new Set();
        }
        if (this._scheduledClusterMeteorShotIds.size > 64) {
            this._scheduledClusterMeteorShotIds.clear();
        }
        if (shotId != null && this._scheduledClusterMeteorShotIds.has(shotId)) {
            return { scheduled: false, reason: 'already_scheduled' };
        }
        if (shotId != null) this._scheduledClusterMeteorShotIds.add(shotId);

        if (!Array.isArray(this._pendingClusterMeteors)) this._pendingClusterMeteors = [];
        const entry = {
            shotId: shotId ?? this._currentDamageShotId ?? null,
            recipe: recipe ? { ...recipe } : {},
            clusterRank,
            delay: 0.35,
            remaining: 0.35,
            meteorCount: 3,
            active: true,
            executed: false,
        };
        this._pendingClusterMeteors.push(entry);
        return { scheduled: true, entry };
    },

    combat_refine_executeClusterMeteor(entry) {
        if (!entry || entry.executed) return null;
        entry.executed = true;
        entry.active = false;

        const m = _getCombatGridMetrics(this);
        const activeEnemies = (this.enemies || []).filter(e => e && e.active && e.hp > 0 && e.pos);
        const colCounts = new Array(m.cols).fill(0);
        const colMaxY = new Array(m.cols).fill(-Infinity);

        for (const e of activeEnemies) {
            const cCols = Math.max(1, Math.round(e.gridCols || ((e.width || m.cellW) / m.cellW) || 1));
            const baseCell = _posToGridCell(this, e.pos.x, e.pos.y);
            const startC = Math.max(0, baseCell.col - Math.floor((cCols - 1) / 2));
            for (let c = startC; c < Math.min(m.cols, startC + cCols); c++) {
                colCounts[c] += 1;
                if (e.pos.y > colMaxY[c]) colMaxY[c] = e.pos.y;
            }
        }

        let bestCol = Math.floor(m.cols / 2);
        let bestCount = -1;
        for (let c = 0; c < m.cols; c++) {
            if (colCounts[c] > bestCount || (colCounts[c] === bestCount && colMaxY[c] > colMaxY[bestCol])) {
                bestCount = colCounts[c];
                bestCol = c;
            }
        }

        const colCenterX = typeof this.sys_getCombatColumnCenterX === 'function'
            ? this.sys_getCombatColumnCenterX(bestCol)
            : (m.left + (bestCol + 0.5) * m.cellW);
        const colHalfW = m.cellW * 0.62;
        const colTargets = activeEnemies.filter(e => {
            const eHalfW = (e.width || m.cellW) * 0.45;
            return Math.abs(e.pos.x - colCenterX) <= (colHalfW + eHalfW);
        });

        const rawDmg = Math.max(1, Number(entry.recipe?.damage) || 2);
        const softBase = calcEffectiveBaseDamage(Math.min(rawDmg, 12));
        const scatterBonus = 1 + Math.min(0.45, Math.max(0, Number(entry.recipe?.scatter) || 0) * 0.05);
        const meteorDmg = Math.max(1, Number((softBase * 0.65 * scatterBonus).toFixed(2)));
        const meteorCount = Math.max(1, Math.floor(Number(entry.meteorCount) || 3));
        const showEffects = !this.suppressCombatEffects;
        let totalDamage = 0;
        let hitEvents = 0;

        for (let strike = 0; strike < meteorCount; strike++) {
            const offsetX = (strike - (meteorCount - 1) / 2) * Math.min(14, m.cellW * 0.24);
            const impactX = colCenterX + offsetX;
            const impactY = colTargets.length > 0
                ? colTargets[Math.min(strike, colTargets.length - 1)].pos.y
                : (m.topY + m.cellH * 2);

            if (showEffects) {
                if (typeof this.spawn_pushParticleWithLimit === 'function') {
                    this.spawn_pushParticleWithLimit(new LaserBeam([
                        new Vec2(impactX, Math.max(8, m.topY - m.cellH)),
                        new Vec2(impactX, impactY),
                    ], 7, '#f59e0b', false));
                }
                this.spawn_createShockwave?.(impactX, impactY, '#f59e0b');
                for (let k = 0; k < 4; k++) {
                    this.spawn_createParticle?.(impactX, impactY, k % 2 === 0 ? '#fbbf24' : '#f97316', 'ember');
                }
            }

            for (const e of colTargets) {
                if (!e || !e.active) continue;
                const res = e.takeDamage(meteorDmg * frozenHitMult(this, e));
                const hpDmg = res?.hpDamage ?? res?.actualDamage ?? 0;
                totalDamage += hpDmg;
                hitEvents++;
                if (hpDmg > 0 && typeof this.combat_recordDamage === 'function') {
                    this.combat_recordDamage(hpDmg, 'scatter', 'scatter', entry.shotId);
                }
                if (res?.killed) {
                    this.combat_finalizeEnemyKill(e, hpDmg, entry.shotId);
                }
            }
        }

        if (showEffects && typeof this.spawn_createFloatingText === 'function') {
            const bannerY = colTargets.length > 0 ? colTargets[0].pos.y - 34 : (m.topY + m.cellH);
            this.spawn_createFloatingText(colCenterX, bannerY, '☄️ 陨星雨!', '#fbbf24', 15);
        }
        return {
            column: bestCol,
            centerX: colCenterX,
            meteorCount,
            meteorDmg,
            targetsHit: colTargets.length,
            hitEvents,
            totalDamage,
        };
    },

    combat_refine_updateClusterMeteors(timeScale = 1) {
        if (!Array.isArray(this._pendingClusterMeteors) || this._pendingClusterMeteors.length === 0) return;
        const dtSec = Math.max(0, (Number(timeScale) || 1) / 60);
        for (let i = this._pendingClusterMeteors.length - 1; i >= 0; i--) {
            const entry = this._pendingClusterMeteors[i];
            if (!entry || !entry.active || entry.executed) {
                this._pendingClusterMeteors.splice(i, 1);
                continue;
            }
            entry.remaining -= dtSec;
            if (entry.remaining <= 0) {
                this.combat_refine_executeClusterMeteor(entry);
                this._pendingClusterMeteors.splice(i, 1);
            }
        }
    },

    /**
     * [Ver 13.1] 同步战场引雷针列表与双针高压电网连线（磁暴 Ⅰ/Ⅱ）
     */
    combat_refine_syncLightningRods() {
        const activeRods = (this.enemies || []).filter(e => e && e.active && (e._lightningRodTurns || 0) > 0);
        this.lightningRods = activeRods.map(e => ({
            enemy: e,
            x: e.pos?.x || 0,
            y: e.pos?.y || 0,
            turnsLeft: e._lightningRodTurns || 0,
            rank: e._lightningRodRank || 1,
        }));
        const pairs = [];
        if (activeRods.length >= 2 && activeRods.some(e => (e._lightningRodRank || 0) >= 2)) {
            for (let i = 0; i < activeRods.length; i++) {
                for (let j = i + 1; j < activeRods.length; j++) {
                    pairs.push({
                        a: activeRods[i],
                        b: activeRods[j],
                        rank: Math.max(activeRods[i]._lightningRodRank || 1, activeRods[j]._lightningRodRank || 1),
                    });
                }
            }
        }
        this._lightningFencePairs = pairs;
        return this.lightningRods;
    },

    /**
     * [Ver 13.1] 磁暴 Ⅱ 阶：结算所有双引雷针之间的高压电网线伤害（穿线敌军受击，Ⅲ 阶同步剥盾）
     */
    combat_refine_triggerLightningFence(shotId = null) {
        this.combat_refine_syncLightningRods();
        const pairs = this._lightningFencePairs || [];
        if (pairs.length === 0) return { hits: 0, totalDamage: 0 };
        const showEffects = !this.suppressCombatEffects;
        let hits = 0;
        let totalDamage = 0;
        const struckSet = new Set();

        for (const pair of pairs) {
            const { a, b, rank } = pair;
            if (!a?.active || !b?.active || !a.pos || !b.pos) continue;
            const baseRef = Math.min(Math.max(2, Number(a._lightningRodBaseDmg) || Number(b._lightningRodBaseDmg) || 4), 12);
            const fenceDmg = Math.max(1, Math.round(0.6 * baseRef));
            for (const other of (this.enemies || [])) {
                if (!other || !other.active || other === a || other === b || !other.pos || struckSet.has(other)) continue;
                const dist = _pointToSegmentDist(other.pos.x, other.pos.y, a.pos.x, a.pos.y, b.pos.x, b.pos.y);
                const hitRadius = Math.max(18, Math.min(other.width || 40, other.height || 40) * 0.55);
                if (dist <= hitRadius) {
                    struckSet.add(other);
                    if (rank >= 3) _stripEnemyShieldLayer(other);
                    const res = other.takeDamage(fenceDmg * frozenHitMult(this, other));
                    const hpDmg = res?.hpDamage ?? res?.actualDamage ?? 0;
                    hits++;
                    totalDamage += hpDmg;
                    if (hpDmg > 0 && typeof this.combat_recordDamage === 'function') {
                        this.combat_recordDamage(hpDmg, 'lightning', 'main', shotId);
                    }
                    if (showEffects) {
                        if (typeof this.spawn_createFloatingText === 'function' && hpDmg > 0) {
                            this.spawn_createFloatingText(other.pos.x, other.pos.y - 22, `⚡电网 -${Math.ceil(hpDmg)}`, '#c084fc', 12);
                        }
                        this.spawn_createParticle?.(other.pos.x, other.pos.y, '#c084fc', 'spark');
                    }
                    if (res?.killed) {
                        this.combat_finalizeEnemyKill(other, hpDmg, shotId);
                    }
                }
            }
        }
        return { hits, totalDamage };
    },

    combat_refine_updateLightningFences(timeScale = 1) {
        this.combat_refine_syncLightningRods();
        if (!Array.isArray(this._lightningFencePairs) || this._lightningFencePairs.length === 0) {
            this._lightningFenceTickTimer = 0;
            return;
        }
        const dtSec = Math.max(0, (Number(timeScale) || 1) / 60);
        this._lightningFenceTickTimer = (Number(this._lightningFenceTickTimer) || 0) + dtSec;
        if (this._lightningFenceTickTimer >= 0.45) {
            this._lightningFenceTickTimer = 0;
            this.combat_refine_triggerLightningFence(this._currentDamageShotId ?? null);
        }
    },

    /**
     * [Ver 13.1] 瘟疫 Ⅰ 阶：击杀中毒目标将 100% 剩余毒层传染给上下左右相邻格敌军
     */
    combat_refine_spreadPlagueContagion(enemy, sourceRank = 1) {
        if (!enemy || enemy._plagueSpreadTriggered) return 0;
        const stacks = Math.max(0, Math.floor(Number(enemy.venomStacks) || 0));
        if (stacks <= 0) return 0;
        const neighbors = _findOrthogonalNeighbors(this, enemy);
        if (neighbors.length === 0) return 0;
        enemy._plagueSpreadTriggered = true;
        const rank = Math.max(1, Number(sourceRank) || Number(enemy._plagueRank) || 1);
        const applied = typeof this.combat_spreadVenomStacks === 'function'
            ? this.combat_spreadVenomStacks(enemy, neighbors, stacks)
            : 0;
        for (const other of neighbors) {
            if (!other || !other.active) continue;
            other._plagueRank = Math.max(Number(other._plagueRank) || 0, rank);
        }
        if (!this.suppressCombatEffects && applied > 0 && typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 26, `☣️瘟疫传染×${applied}`, '#4ade80', 12);
        }
        return applied;
    },

    /**
     * [Ver 13.1] 敌军回合行动前钩子（由 Enemy.startTurnAction(game) 及无头测试直接调用）：
     *   - 瘟疫 Ⅱ：敌军行动时提前结算 1 次毒伤并蚀穿 1 层护盾/护甲；
     *   - 熔核 Ⅰ：敌军停留于焦土格（scorchedCells）时受到焦土火伤。
     */
    combat_refine_onEnemyTurnAction(enemy) {
        if (!enemy || !enemy.active) return { alive: false };
        const roundKey = this.round || 1;
        const showEffects = !this.suppressCombatEffects;
        let plagueTicked = false;
        let shieldStripped = false;
        let scorched = false;

        // 1. 瘟疫 Ⅱ：提前结算一次毒伤 + 蚀穿 1 层盾/护甲（每回合每敌限 1 次幂等）
        if ((enemy._plagueRank || 0) >= 2 && (enemy.venomStacks || 0) > 0 && enemy._plagueEarlyTickRound !== roundKey) {
            enemy._plagueEarlyTickRound = roundKey;
            plagueTicked = true;
            shieldStripped = _stripEnemyShieldLayer(enemy);
            // [Ver 17.2] 提前结算改读毒伤本金（旧版按层数线性/开方换算，在伤害语义下会二次折算）
            const earlyPrincipal = Math.max(0, Number(enemy.venomDamage)
                || (typeof EnemyGridTools.venomLayersToDamage === 'function'
                    ? EnemyGridTools.venomLayersToDamage(enemy.venomStacks || 0)
                    : Number(enemy.venomStacks) || 0));
            const earlyDotMult = Math.max(1, Number(enemy._venomDotMultiplier) || 1);
            let earlyRaw = earlyPrincipal * earlyDotMult * venomTickMult(this) * (Number(enemy.temp) >= 100 ? 2 : 1);
            if (enemy._venomIgnoreShield === true && enemy.affixes?.includes('shield')) earlyRaw *= 2;
            const earlyDmg = Math.max(1, Math.ceil(earlyRaw));
            const res = enemy.takeDamage(earlyDmg * frozenHitMult(this, enemy), null, true);
            const hpDmg = res?.hpDamage ?? res?.actualDamage ?? 0;
            if (hpDmg > 0 && typeof this.combat_recordDamage === 'function') {
                this.combat_recordDamage(hpDmg, 'venom', 'main', null);
            }
            if (showEffects) {
                if (typeof this.spawn_createFloatingText === 'function') {
                    const tag = shieldStripped ? `☣️蚀盾毒发 -${Math.ceil(hpDmg)}` : `☣️毒发 -${Math.ceil(hpDmg)}`;
                    this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 28, tag, '#4ade80', 12);
                }
                this.spawn_createParticle?.(enemy.pos.x, enemy.pos.y, '#84cc16', 'mist');
            }
            if (res?.killed || !enemy.active) {
                this.combat_finalizeEnemyKill(enemy, hpDmg, null);
                return { alive: false, killed: true, plagueTicked, shieldStripped };
            }
        }

        // 2. 熔核 Ⅰ：停留于焦土格吃火伤
        if (enemy.active && Array.isArray(this.scorchedCells) && this.scorchedCells.length > 0 && enemy.pos) {
            const cell = _posToGridCell(this, enemy.pos.x, enemy.pos.y);
            const match = this.scorchedCells.find(sc =>
                sc && (sc.turnsLeft || 0) > 0 && (
                    (sc.col === cell.col && sc.row === cell.row) ||
                    (Math.abs(enemy.pos.x - sc.x) <= (sc.width || cell.width) * 0.52 && Math.abs(enemy.pos.y - sc.y) <= (sc.height || cell.height) * 0.52)
                )
            );
            const cellKey = `${roundKey}:${cell.col},${cell.row}`;
            if (match && enemy._scorchedTickKey !== cellKey) {
                enemy._scorchedTickKey = cellKey;
                scorched = true;
                const burnDmg = Math.max(1, Number(match.dmg) || 2) * burnMult(this);
                enemy.applyTemp?.(12);
                const res = enemy.takeDamage(burnDmg * frozenHitMult(this, enemy));
                const hpDmg = res?.hpDamage ?? res?.actualDamage ?? 0;
                if (hpDmg > 0 && typeof this.combat_recordDamage === 'function') {
                    this.combat_recordDamage(hpDmg, 'pyro', 'main', match.shotId || null);
                }
                if (showEffects && hpDmg > 0) {
                    this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 24, `🌋焦土 -${Math.ceil(hpDmg)}`, '#fb923c', 12);
                    this.spawn_createParticle?.(enemy.pos.x, enemy.pos.y, '#f97316', 'ember');
                }
                if (res?.killed || !enemy.active) {
                    this.combat_finalizeEnemyKill(enemy, hpDmg, match.shotId || null);
                    return { alive: false, killed: true, plagueTicked, shieldStripped, scorched };
                }
            }
        }

        return { alive: !!enemy.active, killed: false, plagueTicked, shieldStripped, scorched };
    },

    /**
     * [Ver 13.1] 敌军踏入焦土格即时检测（移动进入新格触发一次焦土火伤）
     */
    combat_refine_checkScorchedCells() {
        if (!Array.isArray(this.scorchedCells) || this.scorchedCells.length === 0) return;
        const roundKey = this.round || 1;
        const showEffects = !this.suppressCombatEffects;
        for (const e of (this.enemies || [])) {
            if (!e || !e.active || !e.pos) continue;
            const cell = _posToGridCell(this, e.pos.x, e.pos.y);
            const cellKey = `${roundKey}:${cell.col},${cell.row}`;
            if (e._scorchedTickKey === cellKey) continue;
            const match = this.scorchedCells.find(sc =>
                sc && (sc.turnsLeft || 0) > 0 && sc.col === cell.col && sc.row === cell.row
            );
            if (!match) continue;
            // 仅在刚步入（或回合扫描期间）触发，避免命中当帧在创建焦土格的瞬间重复扣血
            if (match.createdRound === roundKey && !this.isEnemyTurn && e._scorchedOriginEnemy === match) continue;
            if (match.createdRound === roundKey && !this.isEnemyTurn) continue;
            e._scorchedTickKey = cellKey;
            const burnDmg = Math.max(1, Number(match.dmg) || 2) * burnMult(this);
            e.applyTemp?.(12);
            const res = e.takeDamage(burnDmg * frozenHitMult(this, e));
            const hpDmg = res?.hpDamage ?? res?.actualDamage ?? 0;
            if (hpDmg > 0 && typeof this.combat_recordDamage === 'function') {
                this.combat_recordDamage(hpDmg, 'pyro', 'main', match.shotId || null);
            }
            if (showEffects && hpDmg > 0) {
                this.spawn_createFloatingText?.(e.pos.x, e.pos.y - 24, `🌋焦土 -${Math.ceil(hpDmg)}`, '#fb923c', 12);
                this.spawn_createParticle?.(e.pos.x, e.pos.y, '#f97316', 'ember');
            }
            if (res?.killed || !e.active) {
                this.combat_finalizeEnemyKill(e, hpDmg, match.shotId || null);
            }
        }
    },

    /**
     * [Ver 13.1] 敌方回合结束时衰减战场超凡状态（焦土格、冰棱柱路障、引雷针回合）
     */
    combat_refine_decayFieldTurns() {
        if (Array.isArray(this.scorchedCells)) {
            this.scorchedCells = this.scorchedCells
                .map(c => ({ ...c, turnsLeft: Math.max(0, (Number(c.turnsLeft) || 0) - 1) }))
                .filter(c => c.turnsLeft > 0);
        }
        if (Array.isArray(this.icePillars)) {
            this.icePillars = this.icePillars
                .filter(p => p && p.active !== false && (Number(p.turnsLeft) || 0) > 0)
                .map(p => ({ ...p, turnsLeft: Math.max(0, (Number(p.turnsLeft) || 0) - 1) }))
                .filter(p => p.turnsLeft > 0);
        }
        for (const e of (this.enemies || [])) {
            if (!e) continue;
            if ((e._lightningRodTurns || 0) > 0) {
                e._lightningRodTurns = Math.max(0, e._lightningRodTurns - 1);
            }
        }
        this.combat_refine_syncLightningRods();
    },

    /**
     * [Ver 13.1] 每战斗帧驱动超凡战场运行时（风阵聚怪视觉、剑墙切割、星雨延迟陨星、电网脉冲、焦土步入、回合衰减与渲染）
     */
    combat_refine_updateRuntime(timeScale = 1, ctx = null) {
        // 1. 活跃风阵 Ⅱ/Ⅲ 阶视觉聚怪更新
        if (Array.isArray(this.activeWindMatrices) && this.activeWindMatrices.length > 0) {
            for (const matrix of this.activeWindMatrices) {
                if (!matrix || !matrix.active || !matrix.vortex || matrix.vortex.committed) continue;
                const progress = Math.max(0, Math.min(1, 1 - (matrix.timer || 0) / Math.max(1, matrix.maxTimer || 40)));
                const pullRatio = Math.sin(progress * Math.PI * 0.85) * 0.55;
                for (const [enemy] of matrix.vortex.slots.entries()) {
                    _applyVortexPullVisualSafe(enemy, matrix.vortex.cx, matrix.vortex.cy, pullRatio);
                }
            }
        }

        // 2. 飞剑 Ⅱ 剑墙持续切割
        this.combat_refine_updateSwordWalls(timeScale);

        // 3. 集束星雨 Ⅲ 延迟 0.35s 陨星雨
        this.combat_refine_updateClusterMeteors(timeScale);

        // 4. 磁暴 Ⅱ 高压电网定时脉冲
        this.combat_refine_updateLightningFences(timeScale);

        // 5. 敌方回合步入焦土格检测 & 回合切换时自动衰减战场持续物
        if (this.isEnemyTurn) {
            this.combat_refine_checkScorchedCells();
        }
        if (this._refinePrevIsEnemyTurn === true && !this.isEnemyTurn) {
            this.combat_refine_decayFieldTurns();
        }
        this._refinePrevIsEnemyTurn = !!this.isEnemyTurn;

        // 6. 渲染超凡战场叠加层（冰棱柱 / 剑墙 / 引雷针与高压电网 / 气旋拉扯线）
        if (ctx && typeof this.render_refineOverlayEffects === 'function') {
            this.render_refineOverlayEffects(ctx);
        }
    },

    /**
     * [Ver 13.1] 命中结算统一超凡钩子（熔核 / 冰棺 / 磁暴 / 瘟疫 / 多元素棱镜反应核）
     */
    combat_refine_onDamageResolved(enemy, projectile, config = {}, ctx = {}) {
        if (!enemy || !config || config._isRefineSecondary) {
            return { killed: !!ctx.killed };
        }
        const shotId = ctx.shotId ?? projectile?.shotId ?? null;
        const showEffects = !this.suppressCombatEffects;
        const rawDmg = Math.max(1, Number(config.damage) || 2);
        const cappedBase = Math.min(rawDmg, 12);
        let killed = !!ctx.killed || !enemy.active || (enemy.hp <= 0);

        const solarRank = _getRefineFormRank(config, 'solar');
        const permafrostRank = _getRefineFormRank(config, 'permafrost');
        const teslaRank = _getRefineFormRank(config, 'tesla');
        const plagueRank = Math.max(_getRefineFormRank(config, 'plague'), Number(ctx.preHitPlagueRank) || 0, Number(enemy._plagueRank) || 0);
        const prismRank = _getRefineFormRank(config, 'prism');

        // ─── A. 🌋 熔核 solar (Ⅰ/Ⅱ/Ⅲ) ─────────────────────────────────────
        if (solarRank >= 1 && enemy.pos) {
            // Ⅰ 阶：在敌人所在网格留 2 回合「焦土格」
            if (!Array.isArray(this.scorchedCells)) this.scorchedCells = [];
            const cell = _posToGridCell(this, enemy.pos.x, enemy.pos.y);
            const scorchDmg = Math.max(1, Math.round(0.55 * cappedBase));
            const existing = this.scorchedCells.find(sc => sc && sc.col === cell.col && sc.row === cell.row);
            if (existing) {
                existing.turnsLeft = Math.max(existing.turnsLeft || 0, 2);
                existing.maxTurns = 2;
                existing.dmg = Math.max(existing.dmg || 1, scorchDmg);
                existing.rank = Math.max(existing.rank || 1, solarRank);
                existing.shotId = shotId;
            } else {
                if (this.scorchedCells.length >= 18) this.scorchedCells.shift();
                this.scorchedCells.push({
                    col: cell.col,
                    row: cell.row,
                    x: cell.x,
                    y: cell.y,
                    width: cell.width,
                    height: cell.height,
                    turnsLeft: 2,
                    maxTurns: 2,
                    dmg: scorchDmg,
                    rank: solarRank,
                    createdRound: this.round || 1,
                    shotId,
                });
            }

            // Ⅲ 阶：火伤剥离 1 层护盾 + 触发全场热浪波（每发限 1 次）
            if (solarRank >= 3) {
                const stripped = _stripEnemyShieldLayer(enemy);
                if (stripped && showEffects) {
                    this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 32, '🌋熔盾 -1', '#fb923c', 12);
                }
                if (!(this._solarHeatwaveShotIds instanceof Set)) this._solarHeatwaveShotIds = new Set();
                if (this._solarHeatwaveShotIds.size > 64) this._solarHeatwaveShotIds.clear();
                const canFireWave = shotId == null || !this._solarHeatwaveShotIds.has(shotId);
                if (canFireWave) {
                    if (shotId != null) this._solarHeatwaveShotIds.add(shotId);
                    const waveDmg = Math.max(1, Math.round(0.45 * cappedBase));
                    for (const other of (this.enemies || [])) {
                        if (!other || !other.active) continue;
                        other.applyTemp?.(18);
                        const wRes = other.takeDamage(waveDmg * frozenHitMult(this, other));
                        const wHp = wRes?.hpDamage ?? wRes?.actualDamage ?? 0;
                        if (wHp > 0 && typeof this.combat_recordDamage === 'function') {
                            this.combat_recordDamage(wHp, 'pyro', 'main', shotId);
                        }
                        if (wRes?.killed) {
                            if (other === enemy) killed = true;
                            else this.combat_finalizeEnemyKill(other, wHp, shotId);
                        }
                    }
                    if (showEffects) {
                        if (Array.isArray(this.fireWaves)) this.fireWaves.push(new FireWave(enemy.pos.x, enemy.pos.y));
                        this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 42, '🌋全场热浪!', '#f97316', 14);
                    }
                    if (this._refineRank3WaveRound !== (this.round || 1)) {
                        this._refineRank3WaveRound = this.round || 1;
                        this.combat_triggerBigDamageSlowMo?.(Math.max(12, waveDmg * 3), 'pyro', '🌋 熔核热浪！', {
                            refineFormationBypass: true,
                            bypassCooldown: true,
                            singleHitDamage: Math.max(12, waveDmg * 3),
                        });
                    }
                }
            }
        }

        // ─── B. 🧊 冰棺 permafrost (Ⅰ/Ⅱ/Ⅲ) ─────────────────────────────────
        const isChilledOrFrozenNow = _isEnemyChilledOrFrozenState(enemy) || !!ctx.preHitFrozen;
        const isFrozenNow = _isEnemyFrozenState(enemy) || !!ctx.preHitFrozen;
        if (permafrostRank >= 1 && enemy.pos) {
            // Ⅰ 阶：命中冰冷/冻结目标向邻格溅射低温霜寒
            if (isChilledOrFrozenNow) {
                const chillNeighbors = _findNearbyNeighbors(this, enemy, 1.55).slice(0, 4);
                const chillTemp = -Math.max(14, Math.round(14 + Math.min(6, Number(config.cryo) || 1) * 3));
                const splashDmg = Math.max(1, Math.round(0.35 * cappedBase));
                for (const other of chillNeighbors) {
                    if (!other || !other.active) continue;
                    other.applyTemp?.(chillTemp);
                    const sRes = other.takeDamage(splashDmg * frozenHitMult(this, other));
                    const sHp = sRes?.hpDamage ?? sRes?.actualDamage ?? 0;
                    if (sHp > 0 && typeof this.combat_recordDamage === 'function') {
                        this.combat_recordDamage(sHp, 'cryo', 'main', shotId);
                    }
                    if (showEffects) {
                        this.spawn_createParticle?.(other.pos.x, other.pos.y, '#a5f3fc', 'shard');
                    }
                    if (sRes?.killed) {
                        this.combat_finalizeEnemyKill(other, sHp, shotId);
                    }
                }
            }

            // Ⅲ 阶：极寒斩杀血量 < 15% 的冻结非 Boss 敌军（对 Boss 造成 5% 额外碎冰爆伤）
            if (permafrostRank >= 3 && !killed && enemy.active && isFrozenNow) {
                if (enemy.type !== 'boss') {
                    if ((enemy.maxHp || 0) > 0 && (enemy.hp / enemy.maxHp) < 0.15) {
                        const execDmg = Math.max(1, Math.ceil(enemy.hp + 1));
                        const exRes = enemy.takeDamage(execDmg * frozenHitMult(this, enemy), null, true);
                        const exHp = exRes?.hpDamage ?? exRes?.actualDamage ?? 0;
                        if (exHp > 0 && typeof this.combat_recordDamage === 'function') {
                            this.combat_recordDamage(exHp, 'cryo', 'main', shotId);
                        }
                        if (showEffects) {
                            if (Array.isArray(this.iceWaves)) this.iceWaves.push(new IceWave(enemy.pos.x, enemy.pos.y));
                            this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 36, '🧊极寒斩杀!', '#a5f3fc', 15);
                        }
                        if (exRes?.killed || !enemy.active || enemy.hp <= 0) {
                            killed = true;
                        }
                    }
                } else {
                    const canShatterBoss = shotId == null || enemy._permafrostBossShatterShotId !== shotId;
                    if (canShatterBoss) {
                        if (shotId != null) enemy._permafrostBossShatterShotId = shotId;
                        const shatterDmg = Math.max(1, Math.round((enemy.maxHp || 20) * 0.05));
                        const shRes = enemy.takeDamage(shatterDmg * frozenHitMult(this, enemy), null, true);
                        const shHp = shRes?.hpDamage ?? shRes?.actualDamage ?? 0;
                        if (shHp > 0 && typeof this.combat_recordDamage === 'function') {
                            this.combat_recordDamage(shHp, 'cryo', 'main', shotId);
                        }
                        if (showEffects) {
                            if (Array.isArray(this.iceWaves)) this.iceWaves.push(new IceWave(enemy.pos.x, enemy.pos.y));
                            this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 36, `🧊碎冰爆 -${Math.ceil(shHp)}`, '#67e8f9', 14);
                        }
                        if (shRes?.killed || !enemy.active || enemy.hp <= 0) {
                            killed = true;
                        }
                    }
                }
            }
        }

        // ─── C. 🌩️ 磁暴 tesla (Ⅰ/Ⅱ/Ⅲ) ─────────────────────────────────────
        // Part C1: 任意子弹打到其他敌军时，导引 1 道电弧劈向引雷针目标（每发限 3 次防死循环）
        const activeOtherRods = (this.enemies || []).filter(e =>
            e && e.active && e !== enemy && (e._lightningRodTurns || 0) > 0
        );
        if (activeOtherRods.length > 0) {
            if (!(this._teslaRodArcCountByShot instanceof Map)) this._teslaRodArcCountByShot = new Map();
            if (this._teslaRodArcCountByShot.size > 64) this._teslaRodArcCountByShot.clear();
            const currentCount = shotId != null
                ? (this._teslaRodArcCountByShot.get(shotId) || 0)
                : (projectile?._teslaRodArcCount || 0);
            if (currentCount < 3) {
                if (shotId != null) this._teslaRodArcCountByShot.set(shotId, currentCount + 1);
                else if (projectile) projectile._teslaRodArcCount = currentCount + 1;

                activeOtherRods.sort((a, b) => (b.hp || 0) - (a.hp || 0));
                const rodTarget = activeOtherRods[0];
                const arcBase = Math.min(Math.max(1, Number(config.damage) || Number(rodTarget._lightningRodBaseDmg) || 2), 12);
                const arcDmg = Math.max(1, Math.round(0.65 * arcBase));
                if ((rodTarget._lightningRodRank || 0) >= 3 || teslaRank >= 3) {
                    const stripped = _stripEnemyShieldLayer(rodTarget);
                    if (stripped && showEffects) {
                        this.spawn_createFloatingText?.(rodTarget.pos.x, rodTarget.pos.y - 34, '🌩️破盾 -1', '#c084fc', 12);
                    }
                }
                const arcRes = rodTarget.takeDamage(arcDmg * frozenHitMult(this, rodTarget));
                const arcHp = arcRes?.hpDamage ?? arcRes?.actualDamage ?? 0;
                if (arcHp > 0 && typeof this.combat_recordDamage === 'function') {
                    this.combat_recordDamage(arcHp, 'lightning', 'main', shotId);
                }
                if (showEffects) {
                    const perfCfg = CONFIG.performance?.[this.perfQualityLevel || 'high'] || { lightningLimit: 12 };
                    if (Array.isArray(this.lightningBolts) && this.lightningBolts.length < (perfCfg.lightningLimit || 12)) {
                        this.lightningBolts.push(new LightningBolt(enemy.pos.x, enemy.pos.y, rodTarget.pos.x, rodTarget.pos.y));
                    }
                    if (arcHp > 0) {
                        this.spawn_createFloatingText?.(rodTarget.pos.x, rodTarget.pos.y - 24, `🌩️引雷 -${Math.ceil(arcHp)}`, '#c084fc', 12);
                    }
                }
                if (arcRes?.killed) {
                    this.combat_finalizeEnemyKill(rodTarget, arcHp, shotId);
                }
            }
        }

        // Part C2: 磁暴子弹挂引雷针（Ⅰ：最高血 2 回合；Ⅱ：支持双引雷针形成高压电网；Ⅲ：剥离 1 层护盾）
        if (teslaRank >= 1) {
            if (teslaRank >= 3 && enemy.active) {
                const stripped = _stripEnemyShieldLayer(enemy);
                if (stripped && showEffects) {
                    this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 34, '🌩️磁暴破盾 -1', '#c084fc', 12);
                }
            }
            const aliveEnemies = (this.enemies || []).filter(e => e && e.active && e.hp > 0);
            if (aliveEnemies.length > 0) {
                const maxRods = teslaRank >= 3 ? 3 : (teslaRank >= 2 ? 2 : 1);
                const existingRods = aliveEnemies.filter(e => (e._lightningRodTurns || 0) > 0);
                const highestAlive = aliveEnemies.reduce((best, cur) => ((cur.hp || 0) > (best.hp || 0) ? cur : best), aliveEnemies[0]);
                const unmarked = aliveEnemies.filter(e => !(e._lightningRodTurns > 0));
                let rodCandidate = null;
                if (enemy.active && !(enemy._lightningRodTurns > 0) && (enemy === highestAlive || (existingRods.length >= 1 && existingRods.length < maxRods))) {
                    rodCandidate = enemy;
                } else if (existingRods.length === 0) {
                    rodCandidate = highestAlive;
                } else if (existingRods.length < maxRods && unmarked.length > 0) {
                    rodCandidate = unmarked.reduce((best, cur) => ((cur.hp || 0) > (best.hp || 0) ? cur : best), unmarked[0]);
                } else {
                    rodCandidate = (enemy.active && (enemy._lightningRodTurns || 0) > 0) ? enemy : highestAlive;
                }
                if (rodCandidate && rodCandidate.active) {
                    rodCandidate._lightningRodTurns = Math.max(Number(rodCandidate._lightningRodTurns) || 0, 2);
                    rodCandidate._lightningRodRank = Math.max(Number(rodCandidate._lightningRodRank) || 0, teslaRank);
                    rodCandidate._lightningRodBaseDmg = Math.max(Number(rodCandidate._lightningRodBaseDmg) || 0, cappedBase);
                    if (showEffects) {
                        this.spawn_createFloatingText?.(rodCandidate.pos.x, rodCandidate.pos.y - 30, '🌩️引雷针', '#fde047', 12);
                    }
                }
            }
            this.combat_refine_syncLightningRods();
            if (teslaRank >= 2 && (this._lightningFencePairs?.length || 0) > 0) {
                this.combat_refine_triggerLightningFence(shotId);
            }
        }

        // ─── D. ☣️ 瘟疫 plague (Ⅲ 阶全场毒囊引爆；Ⅰ 阶见下方击杀结算；Ⅱ 阶见回合行动钩子) ──
        if (_getRefineFormRank(config, 'plague') >= 3) {
            if (!(this._plagueDetonateShotIds instanceof Set)) this._plagueDetonateShotIds = new Set();
            if (this._plagueDetonateShotIds.size > 64) this._plagueDetonateShotIds.clear();
            const canDetonate = shotId == null || !this._plagueDetonateShotIds.has(shotId);
            if (canDetonate) {
                if (shotId != null) this._plagueDetonateShotIds.add(shotId);
                let detonatedAny = false;
                for (const other of (this.enemies || [])) {
                    if (!other || !other.active || (other.venomStacks || 0) <= 0) continue;
                    detonatedAny = true;
                    // [Ver 17.2] 毒囊引爆 = 145% 毒伤本金（旧版对层数做软上限换算，在伤害语义下失真）
                    const burstPrincipal = Math.max(0, Number(other.venomDamage)
                        || (typeof EnemyGridTools.venomLayersToDamage === 'function'
                            ? EnemyGridTools.venomLayersToDamage(other.venomStacks || 0)
                            : Number(other.venomStacks) || 0));
                    const burstDmg = Math.max(1, Math.round(burstPrincipal * 1.45 * (1 + Math.min(0.5, cappedBase * 0.04))));
                    const bRes = other.takeDamage(burstDmg * frozenHitMult(this, other), null, true);
                    const bHp = bRes?.hpDamage ?? bRes?.actualDamage ?? 0;
                    if (bHp > 0 && typeof this.combat_recordDamage === 'function') {
                        this.combat_recordDamage(bHp, 'venom', 'main', shotId);
                    }
                    if (showEffects && bHp > 0) {
                        this.spawn_createFloatingText?.(other.pos.x, other.pos.y - 30, `☣️毒爆 -${Math.ceil(bHp)}`, '#84cc16', 13);
                        this.spawn_createParticle?.(other.pos.x, other.pos.y, '#4ade80', 'venom');
                    }
                    if (bRes?.killed) {
                        if (other === enemy) killed = true;
                        else this.combat_finalizeEnemyKill(other, bHp, shotId);
                    }
                }
                if (detonatedAny && this._refineRank3PlagueRound !== (this.round || 1)) {
                    this._refineRank3PlagueRound = this.round || 1;
                    this.combat_triggerBigDamageSlowMo?.(Math.max(12, cappedBase * 2), 'venom', '☣️ 全场毒囊引爆！', {
                        refineFormationBypass: true,
                        bypassCooldown: true,
                        singleHitDamage: Math.max(12, cappedBase * 2),
                    });
                }
            }
        }

        // ─── E. 🌈 多元素棱镜反应核 prism（绝不耦合散射：严格要求弹内 ≥ 2 种实际元素） ──
        const activeElements = _getBulletActiveElements(config);
        if (prismRank >= 1 && activeElements.length >= 2 && !config._isPrismRefract) {
            const hasPyro = activeElements.includes('pyro');
            const hasCryo = activeElements.includes('cryo');
            const hasLightning = activeElements.includes('lightning');
            const hasVenom = activeElements.includes('venom');

            // Ⅰ 阶：同帧强制触发对应元素反应加成
            const reactions = [];
            let reactionDmg = 0;
            if (hasPyro && hasCryo) {
                reactions.push({ id: 'thermal_shock', label: '🌈热震' });
                reactionDmg += 0.75 * cappedBase;
            }
            if (hasCryo && hasLightning) {
                reactions.push({ id: 'superconduct', label: '🌈超导' });
                reactionDmg += 0.70 * cappedBase;
                if (enemy.active) {
                    enemy.applyTemp?.(-18);
                    _stripEnemyShieldLayer(enemy);
                }
            }
            if (hasPyro && hasVenom) {
                reactions.push({ id: 'combustion', label: '🌈燃爆' });
                reactionDmg += 0.80 * cappedBase;
                if (enemy.active) {
                    enemy.applyTemp?.(15);
                    enemy.applyVenom?.(1);
                }
            }
            if (hasLightning && hasVenom) {
                reactions.push({ id: 'electro_corrosion', label: '🌈电蚀' });
                reactionDmg += 0.70 * cappedBase + Math.max(1, Math.ceil(Math.min(10, enemy.venomStacks || 2) * 0.4));
            }
            if (reactions.length === 0) {
                // 兼容 火+雷 / 冰+毒 混修双元素组合
                if (hasPyro && hasLightning) {
                    reactions.push({ id: 'overload_arc', label: '🌈过载弧' });
                    reactionDmg += 0.70 * cappedBase;
                } else if (hasCryo && hasVenom) {
                    reactions.push({ id: 'frost_blight', label: '🌈冻蚀' });
                    reactionDmg += 0.70 * cappedBase;
                }
            }

            if (reactions.length > 0) {
                const finalReactionDmg = Math.max(1, Math.round(Math.min(reactionDmg, cappedBase * 1.8)));
                enemy._lastPrismReactions = reactions.map(r => r.id);
                if (enemy.active) {
                    const rRes = enemy.takeDamage(finalReactionDmg * frozenHitMult(this, enemy));
                    const rHp = rRes?.hpDamage ?? rRes?.actualDamage ?? 0;
                    if (rHp > 0 && typeof this.combat_recordDamage === 'function') {
                        this.combat_recordDamage(rHp, 'prism', 'main', shotId);
                    }
                    if (showEffects) {
                        this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 34, `${reactions[0].label}!`, '#f0abfc', 13);
                    }
                    if (rRes?.killed || !enemy.active || enemy.hp <= 0) {
                        killed = true;
                    }
                } else if (typeof this.combat_recordDamage === 'function') {
                    // 目标刚被主击杀时仍计入反应统计以便清晰展示
                    this.combat_recordDamage(finalReactionDmg, 'prism', 'main', shotId);
                }
            }

            // Ⅲ 阶：向至多 2 名邻近敌军折射全光谱光束扩散元素状态（受折射上限 depth < 1 保护）
            if (prismRank >= 3 && (projectile?._prismRefractDepth || 0) < 1 && enemy.pos) {
                const refractTargets = _findNearbyNeighbors(this, enemy, 2.8).slice(0, 2);
                const refractDmg = Math.max(1, Math.round(0.65 * cappedBase));
                enemy._prismRefractCount = refractTargets.length;
                for (const other of refractTargets) {
                    if (!other || !other.active) continue;
                    if (hasPyro) other.applyTemp?.(Math.max(10, ((CONFIG.balance?.pyroAmount || 1) + getCampaignModifier(this, 'pyro_efficiency')) * Math.min(config.pyro, 6)));
                    if (hasCryo) other.applyTemp?.(-Math.max(10, ((CONFIG.balance?.cryoAmount || 1) + getCampaignModifier(this, 'cryo_efficiency')) * Math.min(config.cryo, 6)));
                    if (hasLightning) {
                        other.applyTemp?.(Math.max(6, Math.min(config.lightning, 6) * 2));
                        other._lightningHitThisRound = true;
                    }
                    if (hasVenom && typeof other.applyVenom === 'function') {
                        other.applyVenom(Math.max(1, Math.floor(calcElementalSoftLayer('venom', config.venom) * 0.6)));
                    }
                    const refRes = other.takeDamage(refractDmg * frozenHitMult(this, other));
                    const refHp = refRes?.hpDamage ?? refRes?.actualDamage ?? 0;
                    if (refHp > 0 && typeof this.combat_recordDamage === 'function') {
                        this.combat_recordDamage(refHp, 'prism', 'main', shotId);
                    }
                    if (showEffects) {
                        if (typeof this.spawn_pushParticleWithLimit === 'function') {
                            this.spawn_pushParticleWithLimit(new LaserBeam([
                                new Vec2(enemy.pos.x, enemy.pos.y),
                                new Vec2(other.pos.x, other.pos.y),
                            ], 4, '#f0abfc', false));
                        }
                        if (refHp > 0) {
                            this.spawn_createFloatingText?.(other.pos.x, other.pos.y - 22, `🌈折射 -${Math.ceil(refHp)}`, '#f0abfc', 12);
                        }
                    }
                    if (refRes?.killed) {
                        this.combat_finalizeEnemyKill(other, refHp, shotId);
                    }
                }
            }
        }

        // ─── F. 击杀派生超凡结算（熔核 Ⅱ 十字火环 / 冰棺 Ⅱ 冰棱柱路障 / 瘟疫 Ⅰ 邻格传染） ──
        if (killed) {
            // 熔核 Ⅱ：击杀过热（temp >= 50）目标引爆十字邻格（上下左右）火环
            const effectiveTemp = Math.max(Number(ctx.preHitTemp) || 0, Number(enemy.temp) || 0);
            if (solarRank >= 2 && effectiveTemp >= 50 && !enemy._solarCrossTriggered && enemy.pos) {
                enemy._solarCrossTriggered = true;
                const crossNeighbors = _findOrthogonalNeighbors(this, enemy);
                const crossDmg = Math.max(1, Math.round(1.1 * cappedBase));
                for (const other of crossNeighbors) {
                    if (!other || !other.active) continue;
                    other.applyTemp?.(20);
                    const cRes = other.takeDamage(crossDmg * frozenHitMult(this, other));
                    const cHp = cRes?.hpDamage ?? cRes?.actualDamage ?? 0;
                    if (cHp > 0 && typeof this.combat_recordDamage === 'function') {
                        this.combat_recordDamage(cHp, 'pyro', 'main', shotId);
                    }
                    if (showEffects) {
                        this.spawn_createParticle?.(other.pos.x, other.pos.y, '#f97316', 'ember');
                    }
                    if (cRes?.killed) {
                        this.combat_finalizeEnemyKill(other, cHp, shotId);
                    }
                }
                if (showEffects) {
                    if (Array.isArray(this.fireWaves)) this.fireWaves.push(new FireWave(enemy.pos.x, enemy.pos.y));
                    this.spawn_createFloatingText?.(enemy.pos.x, enemy.pos.y - 30, '🌋十字火环!', '#f97316', 14);
                }
            }

            // 冰棺 Ⅱ：击杀冻结目标在该网格生成 1 回合「冰棱柱路障」（阻挡同列后排下移 1 回合，Boss 碾碎）
            if (permafrostRank >= 2 && isFrozenNow && !enemy._icePillarSpawned && enemy.pos) {
                enemy._icePillarSpawned = true;
                if (!Array.isArray(this.icePillars)) this.icePillars = [];
                const cell = _posToGridCell(this, enemy.pos.x, enemy.pos.y);
                const existingPillar = this.icePillars.find(p => p && p.active !== false && p.col === cell.col && p.row === cell.row);
                if (existingPillar) {
                    existingPillar.turnsLeft = Math.max(existingPillar.turnsLeft || 0, 1);
                    existingPillar.maxTurns = 1;
                    existingPillar.active = true;
                } else {
                    this.icePillars.push({
                        col: cell.col,
                        row: cell.row,
                        x: cell.x,
                        y: cell.y,
                        width: cell.width,
                        height: cell.height,
                        turnsLeft: 1,
                        maxTurns: 1,
                        createdRound: this.round || 1,
                        active: true,
                    });
                }
                if (showEffects) {
                    if (Array.isArray(this.iceWaves)) this.iceWaves.push(new IceWave(cell.x, cell.y));
                    this.spawn_createFloatingText?.(cell.x, cell.y - 26, '🧊冰棱柱路障!', '#67e8f9', 13);
                }
            }

            // 瘟疫 Ⅰ：击杀中毒目标将 100% 剩余毒层传染给上下左右相邻格敌军
            if (plagueRank >= 1 && (enemy.venomStacks || 0) > 0 && !enemy._plagueSpreadTriggered) {
                this.combat_refine_spreadPlagueContagion(enemy, plagueRank);
            }
        }

        return { killed };
    },

    // [已迁移至 src/combat/collision.js] combat_tryMoveEnemy
    // 敌人移动碰撞检测 (AABB + 边界) —— 通过文件底部的 Object.assign(combat_system, CollisionSystem) 注入

    combat_getProjectileVulnerabilityAttrs(config = {}, projectile = null) {
        const attrs = new Set();
        const add = (attr, value = 0) => {
            if ((Number(value) || 0) > 0) attrs.add(attr);
        };

        add('pyro', config.pyro);
        add('cryo', config.cryo);
        add('lightning', config.lightning);
        add('venom', config.venom);
        add('overcharge', config.overcharge);
        add('echo', config.echo);
        add('scatter', (config.scatter || 0) + (config.isScatterChild ? 1 : 0));
        add('laser', (config.laser || 0) + (config.isLaser || config.type === 'laser' ? 1 : 0));
        add('bounce', config.bounce);
        add('pierce', config.pierce);
        return attrs;
    },

    combat_getBossVulnerabilityProfile(boss) {
        if (!boss || boss.type !== 'boss' || !boss.bossType) return null;

        const bossCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs[boss.bossType];
        const vulnCfg = bossCfg && bossCfg.vulnerability;
        if (!vulnCfg) return null;

        const mech = CONFIG.balance.bossVulnerability || {};
        const stepSize = Math.max(1, mech.roundScalingStep || 10);
        const round = Math.max(1, this.round || 1);
        const rawSteps = Math.max(0, Math.floor((round - (mech.roundScalingStart || 5)) / stepSize));
        const scaleSteps = Math.min(mech.maxRoundScaleSteps || 6, rawSteps);
        const makeProfile = (attrs, label, mode, hitThreshold, damageRatio) => {
            const resolvedMode = mode || 'hits';
            const baseHitThreshold = Math.max(1, hitThreshold || mech.breakThreshold || 3);
            const baseDamageRatio = Math.max(0.01, damageRatio || mech.baseDamageRatio || 0.10);
            const baseBreakThreshold = resolvedMode === 'damage'
                ? Math.max(1, Math.ceil((boss.maxHp || 1) * (baseDamageRatio + scaleSteps * (mech.damageRatioRoundBonus || 0))))
                : Math.max(1, Math.ceil(baseHitThreshold + scaleSteps * (mech.hitThresholdRoundBonus || 0)));
            // 每次累积满破绽并从暴露中恢复后，破绽槽上限按 _bossVulnerabilityThresholdMult 永久放大（+25%/次）。
            const growthMult = Math.max(1, boss._bossVulnerabilityThresholdMult || 1);
            const breakThreshold = Math.max(1, Math.ceil(baseBreakThreshold * growthMult));
            return {
                attrs,
                label,
                mode: resolvedMode,
                breakThreshold,
                exposedTurns: vulnCfg.exposedTurns || mech.exposedTurns || 1,
                exposedDamageMult: vulnCfg.exposedDamageMult || mech.exposedDamageMult || 1.35
            };
        };

        if (vulnCfg.dynamic) {
            const sets = vulnCfg.rotationAttrs || [];
            if (sets.length === 0) return null;
            const idx = Math.max(0, boss.rotationIndex || 0) % sets.length;
            return makeProfile(
                sets[idx],
                (vulnCfg.labels && vulnCfg.labels[idx]) || '动态破绽',
                vulnCfg.rotationModes && vulnCfg.rotationModes[idx],
                vulnCfg.rotationHitThresholds && vulnCfg.rotationHitThresholds[idx],
                vulnCfg.rotationDamageRatios && vulnCfg.rotationDamageRatios[idx]
            );
        }

        return makeProfile(
            vulnCfg.attrs || [],
            vulnCfg.label || '首领破绽',
            vulnCfg.mode,
            vulnCfg.hitThreshold,
            vulnCfg.damageRatio
        );
    },

    combat_applyBossVulnerability(enemy, config = {}, projectile = null, dmg = 0) {
        const result = {
            damage: dmg,
            matchedAttr: null,
            progressGain: 0,
            progressMode: null,
            breakTriggered: false,
            exposedApplied: false,
            profile: null,
            progressBefore: enemy?._bossVulnerabilityProgress || 0,
            ouroborosDamageGateSeqBefore: enemy?.bossType === 'ouroboros' ? (enemy._ouroborosDamageGateSeq || 0) : null,
            damageGateAlreadyShifted: false
        };
        const profile = this.combat_getBossVulnerabilityProfile(enemy);
        if (!profile || !profile.attrs || profile.attrs.length === 0) return result;

        result.profile = profile;
        result.progressMode = profile.mode;
        enemy._bossVulnerabilityMode = profile.mode;
        enemy._bossVulnerabilityThreshold = profile.breakThreshold;
        const mech = CONFIG.balance.bossVulnerability || {};
        if ((enemy._bossVulnerabilityExposedTurns || 0) > 0) {
            result.damage = result.damage * profile.exposedDamageMult;
            result.exposedApplied = true;
        }

        const hitAttrs = this.combat_getProjectileVulnerabilityAttrs(config, projectile);
        let matchedAttr = profile.attrs.find(attr => hitAttrs.has(attr));

        // [Ver 13.1] 多元素棱镜 Ⅱ 阶：命中 Boss 时自动按当前 bossVulnerabilityProfile 补齐 +1 层破绽属性（绝不耦合散射）
        const prismRank = _getRefineFormRank(config, 'prism');
        const prismActiveElems = prismRank >= 2 ? _getBulletActiveElements(config) : [];
        if (prismRank >= 2 && prismActiveElems.length >= 2 && !config._isRefineSecondary && enemy.type === 'boss') {
            if (!matchedAttr) {
                matchedAttr = profile.attrs[0];
                result.prismAutoMatched = true;
                result.prismBonusLayer = 0;
            } else {
                result.prismAutoMatched = true;
                result.prismBonusLayer = 1;
            }
            enemy._prismLastVulnAttr = matchedAttr;
            if (!this.suppressCombatEffects && typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 44, '🌈棱镜破绽 +1', '#f0abfc', 12);
            }
        }

        if (!matchedAttr) {
            const offPatternGain = mech.offPatternGain || 0;
            if (offPatternGain > 0) {
                enemy._bossVulnerabilityProgress = Math.max(0, (enemy._bossVulnerabilityProgress || 0) - offPatternGain);
            }
            return result;
        }

        result.matchedAttr = matchedAttr;
        return result;
    },

    combat_updateBossVulnerabilityProgress(enemy, bossVulnerability, actualDamage = 0) {
        if (!enemy || !bossVulnerability || !bossVulnerability.matchedAttr || !bossVulnerability.profile) return bossVulnerability;
        if ((actualDamage || 0) <= 0 && !bossVulnerability.prismAutoMatched) return bossVulnerability;

        const mech = CONFIG.balance.bossVulnerability || {};
        const profile = bossVulnerability.profile;
        const baseGain = profile.mode === 'damage'
            ? Math.max(bossVulnerability.prismAutoMatched ? 1 : 0, actualDamage || 0)
            : (mech.counterHitGain || 1);
        const prismExtra = bossVulnerability.prismBonusLayer
            ? (profile.mode === 'damage' ? Math.max(1, Math.ceil((profile.breakThreshold || 10) * 0.2)) : bossVulnerability.prismBonusLayer)
            : 0;
        const gain = baseGain + prismExtra;

        bossVulnerability.progressGain = gain;
        bossVulnerability.damageGateAlreadyShifted = enemy.bossType === 'ouroboros'
            && bossVulnerability.ouroborosDamageGateSeqBefore != null
            && (enemy._ouroborosDamageGateSeq || 0) !== bossVulnerability.ouroborosDamageGateSeqBefore;
        const visualAttrs = Array.isArray(enemy._bossVulnerabilityVisualAttrs)
            ? enemy._bossVulnerabilityVisualAttrs.filter(Boolean)
            : [];
        enemy._bossVulnerabilityVisualAttrs = [
            bossVulnerability.matchedAttr,
            ...visualAttrs.filter(attr => attr !== bossVulnerability.matchedAttr)
        ].slice(0, 2);
        const progressBase = bossVulnerability.damageGateAlreadyShifted
            ? Math.max(0, bossVulnerability.progressBefore || 0)
            : (enemy._bossVulnerabilityProgress || 0);
        enemy._bossVulnerabilityProgress = progressBase + bossVulnerability.progressGain;
        enemy._bossVulnerabilityVisualRatio = Math.max(
            0,
            Math.min(0.99, enemy._bossVulnerabilityProgress / Math.max(1, profile.breakThreshold || 1))
        );

        if (enemy._bossVulnerabilityProgress >= profile.breakThreshold) {
            enemy._bossVulnerabilityProgress = 0;
            enemy._bossVulnerabilityVisualRatio = 1;
            enemy._bossVulnerabilityExposedTurns = Math.max(enemy._bossVulnerabilityExposedTurns || 0, profile.exposedTurns);
            enemy._bossVulnerabilityExposedHits = 0; // legacy save field; exposed state is now turn-based
            enemy._bossVulnerabilityExposedPart = ({
                ignis: 'furnace_gate',
                glacies: 'frozen_joint',
                mikro: 'fission_core',
                devourer: 'maw_throat',
                viridis: 'symbiote_heart',
                tesla: 'phase_core',
                chimera: 'chaos_reactor',
                ouroboros: 'rotation_node'
            })[enemy.bossType] || 'core';
            enemy._bossVulnerabilityBreakTimer = Math.max(enemy._bossVulnerabilityBreakTimer || 0, 34);
            // 标记本次破绽待恢复增长：Boss 从暴露中恢复时把破绽槽上限再 +25%。
            enemy._bossVulnerabilityPendingThresholdGrowth = true;
            if (mech.enrageDelayOnBreak && !enemy.berserked) {
                enemy._bossVulnerabilitySuppressedEnrage = true;
            }
            // [v9.1] 首领破绽击破实质反制：清盾 + 禁疗 + 5 帧顿帧 + 清晰提示
            enemy.shieldCharges = 0;
            if (enemy.livingArmorHp > 0) enemy.livingArmorHp = 0;
            if (enemy.radiantAegis > 0) enemy.radiantAegis = 0;
            enemy._bossAntiHealTurns = Math.max(enemy._bossAntiHealTurns || 0, 2);
            if (typeof this.combat_triggerBigDamageSlowMo === 'function') {
                this.combat_triggerBigDamageSlowMo(Math.max(0, Number(actualDamage) || 0), 'break', '💥 破绽击破！破甲+禁疗', {
                    isBossBreak: true,
                    isBreakOrSpecial: true,
                    target: enemy,
                    targetMaxHp: enemy.maxHp,
                    singleHitDamage: Math.max(0, Number(actualDamage) || 0),
                });
            } else {
                this.slowMotionTimer = Math.max(this.slowMotionTimer || 0, 10);
                this.timeScale = Math.min(this.timeScale || 1, 0.22);
            }
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 42, '破绽击破！破甲+禁疗', '#fde047', 14);
            }
            this.combat_skillCharge_onBreak?.();
            bossVulnerability.breakTriggered = true;
            try { audio.playBossBreak?.(); } catch { /* ignore */ }
            playBossBreakCeremony(this, enemy);
            if (enemy.bossType === 'ouroboros' && typeof enemy._interruptOuroborosAttachment === 'function') {
                if (!bossVulnerability.damageGateAlreadyShifted) {
                    enemy._interruptOuroborosAttachment(this, bossVulnerability.matchedAttr);
                }
            }
        }

        return bossVulnerability;
    },

    combat_getHitFeedbackLabel(enemy, config = {}, projectile = null, damageResult = null, context = {}) {
        if (!enemy || !config || !damageResult) return null;

        if (context.bossVulnerability) {
            // Boss 破绽反馈由敌人身体 Overlay 表达，不再用命中飘字打断阅读。
            if (context.bossVulnerability.breakTriggered || context.bossVulnerability.exposedApplied || context.bossVulnerability.progressGain > 0) return null;
        }
        const hpDamage = damageResult.hpDamage ?? damageResult.actualDamage ?? 0;
        const safeUiBitmap = (key) => (typeof Image !== 'undefined' ? getUiBitmap(key) : null);
        const blockLabels = {
            ward: { text: '屏障', color: '#67e8f9', size: 14, iconKey: DEFENSE_ICON_MAP.ward },
            shield: { text: '护盾', color: '#93c5fd', size: 14, iconKey: DEFENSE_ICON_MAP.shield },
            phaseShield: { text: '相盾', color: '#a5b4fc', size: 14, iconKey: DEFENSE_ICON_MAP.phaseShield },
            radiantAegis: { text: '流彩', color: '#f0abfc', size: 14, iconKey: DEFENSE_ICON_MAP.radiantAegis },
            energyArmor: { text: '蓄盾', color: '#fbbf24', size: 14, iconKey: DEFENSE_ICON_MAP.energyArmor },
            livingArmor: { text: '活甲', color: '#bef264', size: 14, iconKey: DEFENSE_ICON_MAP.livingArmor },
            lowDamageImmune: { text: '免疫', color: '#cbd5e1', size: 14 },
        };
        if (damageResult.defenseBlocked || (damageResult.blockedDamage || 0) > 0) {
            const label = blockLabels[damageResult.blockedBy];
            if (label) return { ...label, iconImg: label.iconKey ? safeUiBitmap(label.iconKey) : null };
        }
        if (context.wardSpent || damageResult.deflected) {
            return { text: '屏障', color: '#67e8f9', size: 14, iconImg: safeUiBitmap(DEFENSE_ICON_MAP.ward) };
        }
        if (context.shieldSpent && hpDamage > 0) {
            return { text: '护盾', color: '#93c5fd', size: 14, iconImg: safeUiBitmap(DEFENSE_ICON_MAP.shield) };
        }
        if (context.isCrit) {
            return { text: '暴击', color: '#ff4444', size: 16 };
        }

        return null;
    },

    // @section:damage_pre_calc - 伤害前置计算：基础值、暴击、穿透
    combat_damageEnemy(enemy, projectile, damageOverride = null) {
        if (!enemy || !enemy.active) return null;
        const random = this.combatRandom || Math.random;
        const showEffects = !this.suppressCombatEffects;
        const isSandbox = !!this.isShowcaseSandbox;
        const emitGlobalEvents = showEffects && !isSandbox;
        const playGlobalAudio = showEffects && !isSandbox;
        // --- [修复]：如果是光球/伪造子弹，补齐 chainHistory 防止报措 ---
        if (!projectile.chainHistory) projectile.chainHistory = [];

		const shotId = projectile.shotId != null
            ? projectile.shotId
            : (projectile.chargeShotId != null
                ? projectile.chargeShotId
                : (this._activeLaserShotId != null ? this._activeLaserShotId : null));
        const config = projectile.config;
        const column = config._runeColumnBonuses ?? shotColumnBonuses(this, config);
        const scatterPairShare = config._scatterPairMainDamageScale == null ? 1 : config._scatterInheritRatio;
        // 两层副弹与主弹使用同一伤害档位，其他属性仍按各自实际继承的层数计。
        const v172Perks = v172_perksOf(scatterPairShare === 1
            ? config : { ...config, damage: config.damage / scatterPairShare });
        const v172Affixes = v172_affixesOf(config);
        // [Ver 17.1] 五阶 VFX 剖面（单一事实源）：命中特效强度随阶位升级
        const attrVfxFor = (key) => {
            const stacks = Number(config?.[key]) || 0;
            if (stacks <= 0) return null;
            const condensedRank = Math.floor(Number(config?._condensed?.[key]?.rank) || 0);
            return getAttrVfxProfile(key, stacks, condensedRank);
        };
        // [Ver 17.1] 物理上限口径：穿透/反弹层数已被百层上限封顶（10 / 14），
        // 旧代码用 config.pierce - piercesLeft 推算已用次数会在封顶后失真（配置 30 层实测首击即算 20 次），
        // 一律改用弹体实际持有的 maxPierces / maxBounces 作为分母。
        const pierceCap = Number.isFinite(projectile.maxPierces)
            ? projectile.maxPierces
            : (Number(config?.pierce) || 0);
        const bounceCap = Number.isFinite(projectile.maxBounces)
            ? projectile.maxBounces
            : (Number(config?.bounce) || 0);
        let dmg = damageOverride !== null ? damageOverride : projectileImpactBaseDamage(projectile);
        // [v12.0] 实战单次基础伤害接入防爆软上限（dmg<=12 恒等 1.0×）与多维连乘收敛（激光剔除 multicast 防与 perPulseDamageScale 重复压缩）
        if (damageOverride === null && dmg > 0) {
            const synergyRecipe = (config.isLaser || (config.laser || 0) > 0)
                ? { ...config, multicast: 0 }
                : config;
            // 两层副弹按同一发主弹的防爆压缩结算，再按份额计损。最低伤也不能分别抬高副弹。
            const unsplit = dmg / scatterPairShare;
            const scale = config._scatterPairMainDamageScale ?? calcShotSynergyDampener(synergyRecipe).shotDamageScale;
            dmg = Math.max(unsplit >= 1 ? 1 : unsplit, calcEffectiveBaseDamage(unsplit) * scale) * scatterPairShare;
        }
        if (column) dmg *= (column.damageMult ?? 1) * (column.affinityBonusMult ?? 1);

        // [技能系统迭代] 动能爆发技能：弹跳命中时额外加伤
        if (config._kineticBurstDmg && config._kineticBurstDmg > 0) {
            const isBounce = bounceCap > 0 && projectile.bouncesLeft !== undefined && projectile.bouncesLeft < bounceCap;
            if (isBounce) {
                dmg += config._kineticBurstDmg;
            }
        }

        // --- [穿透衰减] 每次穿透命中后，伤害衰减 35%（保底 15%），穿透分阶强化/【裂甲穿心】可减小衰减率 ---
        // 实现：以已发生的穿透次数 piercesUsed 为指数衰减；_pierceDecayReduction 由 projectile_recipe.js
        // 按 perks.pierce.pierceDecayReduction 写入，本函数再按词条等级抬升（符文共鸣已取消）。
        if (pierceCap > 0 && projectile.piercesLeft !== undefined && config.type !== 'flying_sword') {
            // [Ver 17.1] 分母改用物理上限后的 pierceCap，避免百层配置下首击即算满衰减
            const piercesUsed = Math.max(0, pierceCap - projectile.piercesLeft);
            if (piercesUsed > 0) {
                const baseDecayRate = 0.35;
                const decayReduction = Math.min(0.95, Math.max(0, config._pierceDecayReduction || 0));
                const effectiveDecayRate = baseDecayRate * (1 - decayReduction);
                const retentionBonus = hasRelic(this, 'tactical_kit_pierce') ? 0.12 : 0;
                const retentionPerHit = Math.min(1, 1 - effectiveDecayRate + retentionBonus);
                const decayMult = Math.max(0.15, Math.pow(retentionPerHit, piercesUsed));
                dmg = dmg * decayMult;
            }
        }

        // --- [v12.0 弹射防爆衰减] 前 2 次弹跳 100%，之后平滑递减（分阶强化/【谐振跃迁】可减免或豁免）---
        if (bounceCap > 0 && !config._noBounceDecay && projectile.bouncesLeft !== undefined && config.type !== 'flying_sword') {
            // [Ver 17.1] 分母改用物理上限后的 bounceCap
            const bouncesUsed = Math.max(0, bounceCap - projectile.bouncesLeft);
            if (bouncesUsed > 0) {
                dmg = dmg * calcBounceDamageMultiplier(bouncesUsed, config._bounceDecayReduction || 0);
            }
        }

        // --- [新增] 确定伤害来源类型 (用于统计图表颜色，Ver 13.1 接入八大超凡归因) ---
        if (bounceCap > 0) dmg *= bounceHitMult(this, bounceCap - projectile.bouncesLeft);
        if ((config.isScatterChild || config._scatterRole === 'full' || config._scatterRole === 'partial')
            && hasRelic(this, 'tactical_kit_scatter')) dmg *= 1.20;

        let sourceType = 'main';
        if (config._sourceTypeOverride) sourceType = config._sourceTypeOverride;
        else if (config.isScatterChild || config._isClusterChild || _getRefineFormRank(config, 'cluster') > 0) sourceType = 'scatter';
        else if (config.type === 'flying_sword' || _getRefineFormRank(config, 'sword') > 0) sourceType = 'flying_sword'; // 飞剑
        else if (config.wind || _getRefineFormRank(config, 'wind') > 0) sourceType = 'wind'; // 风

        // --- 1. 视觉特效生成逻辑 ---
        const hitX = projectile.pos.x;
        const hitY = projectile.pos.y;
        const afx = CONFIG.balance.affixes;
        const isPierceHitNow = pierceCap > 0 &&
            projectile.piercesLeft !== undefined &&
            projectile.piercesLeft < pierceCap;
        const spawnPrimaryHitImpact = () => {
            if (!showEffects) return;
        // 根据子弹属性决定打击特效
        // 根据子弹属性决定打击特效
        if (config.cryo > 0) {
            // === ❄️ 冰霜打击 (Frost Impact) ===

            // 2. 冰刺爆发 (Ice Spikes)
            // 数量随层数增加
            const shardCount = 1 + Math.floor(config.cryo /3) + (attrVfxFor('cryo')?.tier || 0);
            for(let i=0; i<shardCount; i++) {
                // 颜色：随机在 青色 和 白色 之间跳动
                const color = random() > 0.5 ? '#cffafe' : '#ffffff';
                const shard = new Particle(hitX, hitY, color, 'shard');
                // [限制] 冰刺受风属性压制
                this.spawn_pushParticleWithLimit(shard);
            }
            // 3. 滞留寒雾 (Lingering Mist)
            // 在击中点生成一团慢慢扩散的雾气
            const mistCount = 3 + Math.floor(config.cryo / 2) + (attrVfxFor('cryo')?.tier || 0) * 2;
            for(let i=0; i<mistCount; i++) {
                // 随机分布在击中点周围
                const mx = hitX + (random()-0.5) * 20;
                const my = hitY + (random()-0.5) * 20;
                // 颜色传 null 即可，Mist 模式内部处理了颜色
                const mist = new Particle(mx, my, null, 'mist');
                // 初始给一个向外的扩散速度
                mist.vel = new Vec2((mx - hitX)*0.05, (my - hitY)*0.05);
                // [限制] 寒雾受风属性压制
                this.spawn_pushParticleWithLimit(mist);
            }

        } else if (config.pyro > 0) {
            // 火焰：生成橙色火星与余烬（移除受击黑烟）；五阶进阶追加火环
            const pyroVfx = attrVfxFor('pyro');
            const pyroTier = pyroVfx ? pyroVfx.tier : 0;
            const pyroSparks = 2 + pyroTier;
            for(let i=0; i<pyroSparks; i++) this.spawn_createParticle(hitX, hitY, '#fdba74', 'spark');
            this.spawn_createParticle(hitX, hitY, '#fb923c', 'ember');
            if (pyroTier >= 4) {
                for (let i = 0; i < Math.min(6, pyroTier); i++) this.spawn_createParticle(hitX, hitY, '#fef08a', 'ember');
                if (typeof this.spawn_createShockwave === 'function') this.spawn_createShockwave(hitX, hitY, '#f97316');
            }
        } else if (config.lightning > 0) {
            // 闪电：紫色快速火花；五阶进阶追加环形电弧
            const lightningVfx = attrVfxFor('lightning');
            const lightningTier = lightningVfx ? lightningVfx.tier : 0;
            const arcSparks = 8 + lightningTier * 2;
            for(let i=0; i<arcSparks; i++) this.spawn_createParticle(hitX, hitY, '#d8b4fe', 'spark');
            if (lightningTier >= 4 && typeof this.spawn_createShockwave === 'function') {
                this.spawn_createShockwave(hitX, hitY, '#d8b4fe');
            }
        } else if ((config.wind || 0) > 0 || _getRefineFormRank(config, 'wind') > 0) {
            // 风：生成青绿色气流粒子
            for(let i=0; i<6; i++) {
                const p = this.spawn_createParticle(hitX, hitY, '#34d399', 'spark');
                if (p && p.vel) p.vel = p.vel.mult(1.5);
            }
        } else if (!(config.pierce > 0 || isPierceHitNow)) {
            // 普通：生成基础粒子
            const color = config.damage > 5 ? '#d8b4fe' : '#e2e8f0';
            for(let i=0; i<4; i++) this.spawn_createParticle(hitX, hitY, color, 'normal');
        }

        // 穿透与弹射受击特效独立触发：即使带冰/火/雷元素，也清晰呈现贯通斩线与弹射火花（不再用文字标注）
        if (config.pierce > 0 || isPierceHitNow) {
            enemy._pierceHitFlashTimer = 10;
            const pv = projectile.vel || projectile.velocity || new Vec2(1, 0);
            const pierceAngle = (Math.abs(pv.x || 0) + Math.abs(pv.y || 0)) > 0.001
                ? Math.atan2(pv.y || 0, pv.x || 0)
                : 0;
            const pierceDamage = Math.max(0, actualDmg || 0);
            const basePierceDamage = Math.max(1, Math.abs(config.damage || pierceDamage || 1));
            const pierceDamageScale = Math.max(0.35, Math.min(1, Math.sqrt(pierceDamage / Math.max(6, basePierceDamage * 1.8))));
            const pierceLengthBase = isPierceHitNow ? 82 : 66;
            const pierceLength = Math.round(pierceLengthBase * (0.78 + pierceDamageScale * 0.28));
            const pierceQuality = this.perfQualityLevel || 'high';
            // @perf-impact: 穿透命中切割反馈 - 复用 maxParticles/sparkLimit，并按 actualDmg 压缩长度、亮度与碎屑。
            this.spawn_pushParticleWithLimit(new PierceCutEffect(
                hitX,
                hitY,
                pierceAngle,
                pierceLength,
                (isPierceHitNow && pierceDamageScale > 0.72) ? '#fecaca' : '#fca5a5',
                pierceQuality,
                { intensity: pierceDamageScale, actualDamage: pierceDamage }
            ));
            const chipBase = pierceQuality === 'low' ? 0 : (pierceQuality === 'medium' ? 1 : (isPierceHitNow ? 2 : 1));
            const chipCount = Math.min(chipBase, Math.round(chipBase * (0.35 + pierceDamageScale * 0.65)));
            const normalX = -Math.sin(pierceAngle);
            const normalY = Math.cos(pierceAngle);
            for (let i = 0; i < chipCount; i++) {
                const p = this.spawn_createParticle(hitX, hitY, i % 2 ? '#fecaca' : '#fca5a5', 'spark');
                if (p && p.vel) {
                    const side = i % 2 === 0 ? 1 : -1;
                    const forward = (0.7 + random() * 1.0) * (0.75 + pierceDamageScale * 0.4);
                    const lift = (1.3 + random() * 1.1) * side * (0.8 + pierceDamageScale * 0.35);
                    p.vel.x = Math.cos(pierceAngle) * forward + normalX * lift;
                    p.vel.y = Math.sin(pierceAngle) * forward + normalY * lift;
                    p.size *= 0.45 + pierceDamageScale * 0.25;
                }
            }
        }
        const isBounceImpact = bounceCap > 0 && projectile.bouncesLeft !== undefined && projectile.bouncesLeft < bounceCap;
        if (isBounceImpact) {
            for (let i = 0; i < 2; i++) {
                const sp = this.spawn_createParticle(hitX, hitY, '#fde047', 'spark');
                if (sp && sp.vel) {
                    sp.vel.x *= 1.3;
                    sp.vel.y *= 1.3;
                }
            }
        }
        };
        // --- ：判断伤害类型 ---
        let hitType = 'normal';
        if (config.cryo > 0) hitType = 'cryo';
        else if (config.pyro > 0) hitType = 'pyro';
        else if (config.lightning > 0) hitType = 'lightning';
        else if (config.pierce > 0) hitType = 'pierce';
        else if ((config.wind || 0) > 0 || _getRefineFormRank(config, 'wind') > 0) hitType = 'wind';
        // --- 2. 伤害与状态逻辑 (保持原有逻辑) ---
        // --- [Ver 17.2] 冰霜分阶强化 + 【脆冰裂斩】词条（不再读符文属性共鸣）---
        const cryoPerk = v172Perks.cryo || {};
        const cryoAffixLv = v172_affixLevel(v172Affixes, 'cryo');
        // 冰冻触发温度：分阶强化把必冻门槛抬到 -80/-60/-40/-20（tier < 2 时维持旧 -34 口径）
        const freezeTempThreshold = (Number(cryoPerk.tier) >= 2 && Number.isFinite(Number(cryoPerk.freezeTempThreshold)))
            ? Number(cryoPerk.freezeTempThreshold)
            : -34;
        const frozenAtImpact = frozenHitMult(this, enemy, enemy._cryoFreezeThreshold ?? freezeTempThreshold);
        const effectiveCryo = config.cryo || 0;
        // @section:damage_element_bonus - 分阶倍率：1.0/1.0/1.2/1.5
        const cryoResMult = Math.max(1, Number(cryoPerk.cryoMultiplier) || 1) * (1 + 0.06 * cryoAffixLv);
        // 分阶 frozenDmgAmp（tier4 0.30）+ 词条每级 +8%：冻结目标物理伤害加深
        const frozenPhysDmgBonus = Math.max(0, Number(cryoPerk.frozenDmgAmp) || 0) + 0.08 * cryoAffixLv;
        if (config.cryo > 0) {
            // [Ver 17.2] 把冰分阶参数记在敌人身上，供回合结算（冰冻门槛/解冻加深）使用
            if (Number(cryoPerk.tier) >= 2 && Number.isFinite(Number(cryoPerk.freezeTempThreshold))) {
                enemy._cryoFreezeThreshold = Number(cryoPerk.freezeTempThreshold);
            }
            if (frozenPhysDmgBonus > 0) enemy._cryoFrozenDmgAmp = frozenPhysDmgBonus;
        }
        if (config.cryo > 0) {
            // 使用 effectiveCryo（含共鸣加成）计算降温量，并应用共鸣倍率；
            // [Ver 17.1] 百层上温平滑：calcElementalSoftLayer + 浓缩倍率（低层数恒等，高叠层不报温度）
            const cryoSoftLayer = calcElementalSoftLayer('cryo', effectiveCryo);
            const cryoCondensedMult = getCondensedMultiplier(config, 'cryo');
            const cryoAmount = CONFIG.balance.cryoAmount + getCampaignModifier(this, 'cryo_efficiency');
            enemy.applyTemp(-cryoAmount * cryoSoftLayer * cryoResMult * cryoCondensedMult);
            if (enemy.type === 'boss' && enemy.bossType === 'ignis' && (enemy.furnacePressure || 0) > 0) {
                const ignisCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.ignis;
                const ventRatio = ignisCfg ? (ignisCfg.furnacePressureCryoVentRatio || 0.6) : 0.6;
                const vent = Math.max(1, Math.ceil(cryoAmount * effectiveCryo * cryoResMult * ventRatio));
                const before = enemy.furnacePressure || 0;
                enemy.furnacePressure = Math.max(0, before - vent);
                enemy.furnacePressureThreshold = ignisCfg ? (ignisCfg.furnacePressureThreshold || 45) : 45;
                if (before > enemy.furnacePressure) {
                    enemy._ignisVentTimer = 24;
                    if (this.spawn_createFloatingText) {
                        this.spawn_createFloatingText(hitX, hitY - 22, `泄压-${Math.ceil(before - enemy.furnacePressure)}`, '#67e8f9');
                    }
                }
            }
            const teslaCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.tesla;
            if (enemy.type === 'boss' && enemy.bossType === 'tesla' && (enemy.teslaFieldPower || 0) > 0) {
                const drain = Math.max(1, Math.ceil(effectiveCryo * (teslaCfg?.teslaCryoFieldDrain || 6) * cryoResMult));
                if (typeof enemy._addTeslaFieldPower === 'function') {
                    enemy._addTeslaFieldPower(-drain, this, 'FREEZE');
                } else {
                    enemy.teslaFieldPower = Math.max(0, (enemy.teslaFieldPower || 0) - drain);
                }
            }
            if (typeof enemy._isTeslaConductor === 'function' && enemy._isTeslaConductor()) {
                enemy._teslaChargedTurns = 0;
                if (enemy._teslaGrantedHaste) {
                    enemy.affixes = enemy.affixes.filter(affix => affix !== 'haste');
                    enemy._teslaGrantedHaste = false;
                    if (typeof enemy._syncAffixOverlayImages === 'function') enemy._syncAffixOverlayImages();
                }
                if (this.spawn_createFloatingText) this.spawn_createFloatingText(hitX, hitY - 22, '放电', '#67e8f9', 12);
            }
            // 标记本回合被冰属性命中（供元素聚变使用）
            enemy._cryoHitThisRound = true;
            // 三阶共鸣：冻结状态下物理伤害加深（在 takeDamage 前修改 dmg）
            if (frozenPhysDmgBonus > 0 && enemy.temp <= freezeTempThreshold) {
                dmg = dmg * (1 + frozenPhysDmgBonus);
            }
        }
        if (config.pyro > 0) {
            // [Ver 17.1] 百层上温平滑：calcElementalSoftLayer + 浓缩倍率
            const pyroSoftLayer = calcElementalSoftLayer('pyro', config.pyro);
            const pyroCondensedMult = getCondensedMultiplier(config, 'pyro');
            enemy.applyTemp((CONFIG.balance.pyroAmount + getCampaignModifier(this, 'pyro_efficiency')) * pyroSoftLayer * pyroCondensedMult);
            // 标记本回合被火属性命中（供元素聚变使用）
            enemy._pyroHitThisRound = true;
        }
        const guaranteedLightningChains = Math.max(0, Math.floor(config._guaranteedLightningChains || 0));
        if (config.lightning > 0 || guaranteedLightningChains > 0) {
            // --- [Ver 17.2] 雷霖分阶强化 + 【过压导弧】词条（不再读符文属性共鸣）---
            const lightningPerk = v172Perks.lightning || {};
            const lightningAffixLv = v172_affixLevel(v172Affixes, 'lightning');
            const effectiveLightning = Math.max(guaranteedLightningChains > 0 ? 1 : 0, (config.lightning || 0));
            // 分阶 chainChanceBonus（0/0.15/0.30/0.50）+ 词条每级 +6%
            const chainChanceBonus = Math.max(0, Number(lightningPerk.chainChanceBonus) || 0) + 0.06 * lightningAffixLv;
            // 分阶 lightningMultiplier（1/1/1.2/1.5）+ 词条每级 +8%
            const lightningResMult = Math.max(1, Number(lightningPerk.lightningMultiplier) || 1) * (1 + 0.08 * lightningAffixLv);
            // [Ver 16.0] 移除闪电钉子，强化多层闪电强度（冰火融合等高阶闪电收益显著提升）
            const multiLightningBonus = effectiveLightning > 1 ? (1 + (effectiveLightning - 1) * 0.22) : 1.0;
            // 四阶/词条 Lv.3+：闪电链可对同一目标二次触发（apexSingleEchoArc）
            const allowDoubleChain = lightningPerk.apexSingleEchoArc === true || lightningAffixLv >= 3;
            // 将共鸣参数写入配方，供 combat_lightning_triggerChain 使用
            const lightningDmgWithMult = dmg * lightningResMult * multiLightningBonus;
            // 1. 尝试触发闪电链，并获取结果
            // [修改] 传入当前闪电等级 (effectiveLightning)，传入共鸣加成的概率加成
            const isChainTriggered = this.combat_lightning_triggerChain(enemy, lightningDmgWithMult, projectile.chainHistory, effectiveLightning, shotId, chainChanceBonus, false, config);
            // 2. 只有在成功触发闪电链时，才提升当前敌人的温度 (公式：闪电层数 + 连锁次数/3)
            if (isChainTriggered) {
                const chainCount = projectile.chainHistory.length;
                enemy.applyTemp(effectiveLightning + chainCount / 3);
                // 三阶共鸣：闪电链可对同一目标二次触发
                if (allowDoubleChain && random() < 0.5) {
                    this.combat_lightning_triggerChain(enemy, lightningDmgWithMult, [...projectile.chainHistory], effectiveLightning, shotId, chainChanceBonus, false, config);
                }
            }
            // 标记本回合被闪电命中（供元素聚变使用）
            enemy._lightningHitThisRound = true;
            // [ElectrocuteEffect] 闪电命中时附加/刷新持续电弧视觉特效
            if (showEffects && enemy._electrocuteEffect) {
                enemy._electrocuteEffect.refresh();
            } else if (showEffects) {
                enemy._electrocuteEffect = new ElectrocuteEffect(enemy);
            }
            if (typeof enemy._isTeslaConductor === 'function' && enemy._isTeslaConductor() && typeof enemy._applyTeslaConductorCharge === 'function') {
                const teslaCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.tesla;
                enemy._applyTeslaConductorCharge(
                    this,
                    teslaCfg?.teslaLightningHasteTurns || 2,
                    Math.max(1, Math.ceil((teslaCfg?.teslaLightningFieldGain || 5) * effectiveLightning))
                );
            }
            projectile.chainHistory.push(enemy);
        }
        // --- [Ver 17.2] 弹跳分阶强化 + 【谐振跃迁】词条（不再读符文属性共鸣）---
        if (config.bounce > 0) {
            const bouncePerk = v172Perks.bounce || {};
            const bounceAffixLv = v172_affixLevel(v172Affixes, 'bounce');
            // 分阶 bounceDmgBonus：0/0.15/0.30/0.50；词条每级 +8%
            const bounceDmgBonus = Math.max(0, Number(bouncePerk.bounceDmgBonus) || 0) + 0.08 * bounceAffixLv;
            // 分阶 noBounceDecay（>= 35 层）或词条 Lv.3+：弹跳伤害不衰减
            const noBounceDecay = bouncePerk.noBounceDecay === true || bounceAffixLv >= 3;
            const bounceDecayReduction = Math.max(0, Number(bouncePerk.bounceDecayReduction) || 0);
            if (bounceDmgBonus > 0) {
                const isBounceHitNow = (projectile.bouncesLeft !== undefined && projectile.bouncesLeft < bounceCap);
                if (isBounceHitNow) {
                    dmg = dmg * (1 + bounceDmgBonus);
                }
            }
            if (noBounceDecay) {
                config._noBounceDecay = true;
            } else if (bounceDecayReduction > 0) {
                // [Ver 17.2] 谐振跃迁：弹跳衰减减免（词条/分阶）
                config._bounceDecayReduction = Math.max(Number(config._bounceDecayReduction) || 0, bounceDecayReduction);
            }
        }
        // --- [Ver 17.2] 穿透分阶强化 + 【裂甲穿心】词条（不再读符文属性共鸣）---
        if (config.pierce > 0) {
            const piercePerk = v172Perks.pierce || {};
            const pierceAffixLv = v172_affixLevel(v172Affixes, 'pierce');
            // 分阶 pierceDmgBonus：0/0.15/0.30/0.50；词条每级 +8%
            const pierceDmgBonus = Math.max(0, Number(piercePerk.pierceDmgBonus) || 0) + 0.08 * pierceAffixLv;
            // 【裂甲穿心】Lv.2+：穿透命中额外削甲/升温，Lv.4 直无视护盾一定比例
            const pierceApplyTemp = (pierceAffixLv >= 2 ? 4 : 0) + Math.max(0, Number(piercePerk.apexEscalationPerHit) || 0) * 20;
            const pierceDecayReduction = Math.max(0, Number(piercePerk.pierceDecayReduction) || 0);
            if (pierceDmgBonus > 0) {
                const isPierceHitNow = (projectile.piercesLeft !== undefined && projectile.piercesLeft < pierceCap);
                if (isPierceHitNow) {
                    dmg = dmg * (1 + pierceDmgBonus);
                }
            }
            if (pierceDecayReduction > 0) {
                config._pierceDecayReduction = Math.max(Number(config._pierceDecayReduction) || 0, pierceDecayReduction);
            }
            if (pierceAffixLv >= 4) {
                // 【裂甲穿心】Lv.4：无视护盾 20%（分阶 shieldIgnoreRatio 未定义时以此为默认）
                config._pierceShieldIgnore = true;
            }
            if (pierceApplyTemp > 0) {
                const isPierceHitNow = (projectile.piercesLeft !== undefined && projectile.piercesLeft < pierceCap);
                if (isPierceHitNow) {
                    enemy.applyTemp(pierceApplyTemp);
                    if (pierceApplyTemp >= 10 && showEffects) {
                        for (let i = 0; i < 3; i++) this.spawn_createParticle(hitX, hitY, '#f97316', 'ember');
                    }
                }
            }
        }
        // --- [元素视觉特效] 风元素命中 → WindMarkEffect（兼容原生 wind 与精炼疾风） ---
        const effectiveWindLevel = Math.max(Number(config.wind) || 0, _getRefineFormRank(config, 'wind'));
        if (showEffects && effectiveWindLevel > 0) {
            const windLevel = effectiveWindLevel;
            if (enemy._windMarkEffect) {
                enemy._windMarkEffect.refresh(windLevel);
            } else {
                enemy._windMarkEffect = new WindMarkEffect(enemy, windLevel);
            }
        }
        // --- [符文词条 Hook] 专注射击 (focused_fire) - 暴击判定 ---
        // [Ver 17.2] 叠加「伤害分阶强化 + 【重锤压制】词条」（不再读符文属性共鸣）
        let isCrit = false;
        const damagePerk = v172Perks.damage || {};
        const damageAffixLv = v172_affixLevel(v172Affixes, 'damage');
        const critChance = Math.min(1, (config._critChance || 0)
            + (column?.critChanceBonus || 0)
            + Math.max(0, Number(damagePerk.critChanceBonus) || 0)
            + 0.05 * damageAffixLv);
        const critDamage = Math.max(config._critDamage || 1, column?.critChanceBonus > 0 ? 1.5 : 1)
            + Math.max(0, Number(damagePerk.critDmgBonus) || 0)
            + 0.05 * damageAffixLv;
        if (critChance > 0 && random() < critChance) {
            isCrit = true;
            dmg = dmg * critDamage;
        }
        // 【重锤压制】/ 分阶：高血量目标额外伤害（tier4 +20%）
        const damageHighHpBonus = Math.max(0, Number(damagePerk.highHpBonus) || 0);
        if (damageHighHpBonus > 0 && enemy.maxHp > 0 && enemy.hp > enemy.maxHp * 0.7) {
            dmg = dmg * (1 + damageHighHpBonus);
        }
        // 【重锤压制】/ 分阶：按当前血量百分比附加（apex 0.02）
        // [Ver 17.2] 防秒 Boss 封顶：附加量 = min(max(10, 本次伤害 × 0.5), hp × 2%)。
        // 纯 `hp × 2%` 在千万级血量目标（Boss / 沙盒木桩）上会单发附加数千万，绕过全部伤害收敛。
        const apexCurrentHpPct = Math.max(0, Number(damagePerk.apexCurrentHpPct) || 0)
            * (enemy.type === 'boss' || enemy.isBoss ? 0.5 : 1);
        if (apexCurrentHpPct > 0 && enemy.hp > 0) {
            const apexHpExtra = Math.min(Math.max(10 * scatterPairShare, dmg * 0.5), enemy.hp * apexCurrentHpPct * scatterPairShare);
            if (Number.isFinite(apexHpExtra) && apexHpExtra > 0) dmg = dmg + apexHpExtra;
        }
        // 裂甲/穿甲：对持盾目标的穿透折算为额外伤害（shieldIgnoreRatio 0..0.20）
        const shieldIgnoreRatio = Math.max(0, Number(damagePerk.shieldIgnoreRatio) || 0)
            + (column?.shieldIgnore || 0)
            + (config._pierceShieldIgnore ? 0.20 : 0);
        if (shieldIgnoreRatio > 0) {
            const hasShield = (enemy.shieldCharges || 0) > 0 || (Array.isArray(enemy.affixes) && enemy.affixes.includes('shield'));
            if (hasShield) dmg = dmg * (1 + Math.min(0.6, shieldIgnoreRatio));
        }
        // [Ver 17.2] 【星簇合击】散射词条：Lv.1 集火刻印 / Lv.3 微破片
        const scatterAffixLv = v172_affixLevel(v172Affixes, 'scatter');
        const isScatterSource = (config.scatter || 0) > 0 || config.isScatterChild
            || config._scatterRole === 'full' || config._scatterRole === 'partial';
        if (isScatterSource) {
            // 分阶 scatterMultiplier（1/1/1.2/1.5）
            const scatterPerkMult = Math.max(1, Number(v172Perks.scatter?.scatterMultiplier) || 1);
            if (scatterPerkMult > 1) dmg = dmg * scatterPerkMult;
            if (scatterAffixLv > 0) {
                // Lv.1 集火刻印：扇区内后续命中 +10%/级（同回合有效）
                const sameRound = enemy._scatterFocusRound === this.round;
                if (enemy._scatterFocusStamp && sameRound) dmg = dmg * (1 + 0.10 * scatterAffixLv);
                enemy._scatterFocusStamp = true;
                enemy._scatterFocusRound = this.round;
                // Lv.3 微破片：35% 概率对邻近敌人造成 30% 破片伤害
                if (scatterAffixLv >= 3 && random() < 0.35 && Array.isArray(this.enemies)) {
                    const fragRatio = Math.max(0.1, Math.min(0.6, Number(v172Affixes.scatter?.params?.fragmentRatio) || 0.30));
                    const fragDmg = Math.max(1, Math.ceil(dmg * fragRatio));
                    for (const other of this.enemies) {
                        if (!other || other === enemy || !other.active || !other.pos) continue;
                        if (other.pos.dist(enemy.pos) > 80) continue;
                        const fr = other.takeDamage(fragDmg * frozenHitMult(this, other));
                        const fragHp = fr?.hpDamage ?? fr?.actualDamage ?? 0;
                        if (fragHp > 0 && this.combat_recordDamage) this.combat_recordDamage(fragHp, 'scatter', 'main', shotId);
                        if (showEffects && this.spawn_createParticle) {
                            for (let i = 0; i < 3; i++) this.spawn_createParticle(other.pos.x, other.pos.y, '#fbbf24', 'spark');
                        }
                        break;
                    }
                }
            }
        }
        // [Ver 17.2] 毒素：命中时按斐波那契把「毒层」折算为毒伤本金（契约 D），
        // 散射副弹按 `_scatterInheritRatio` 继承；分阶 dotMultiplier 与【蚀脉瘟种】词条全额生效。
        if ((config.venom || 0) > 0) {
            const venomPerk = v172Perks.venom || {};
            const venomAffix = v172Affixes.venom || {};
            const venomAffixParams = (venomAffix.params && typeof venomAffix.params === 'object') ? venomAffix.params : {};
            const venomAffixLv = v172_affixLevel(v172Affixes, 'venom');
            const inheritRatio = (projectile && typeof projectile._scatterInheritRatio === 'number') ? projectile._scatterInheritRatio : 1.0;
            const rawVenomLayers = venomLayers(this, Math.max(0, Number(config.venom) || 0) * Math.max(0, inheritRatio));
            // 分阶 dotMultiplier（1/1.2/1.4/1.7）×【蚀脉瘟种】词条倍率（1/1.1/1.2/1.35/1.5，契约 C 参数）
            // 分阶倍率优先读引擎写入的 config._venomDotMultiplier（projectile_recipe 已从 perks 落盘）
            const perkDotMult = Math.max(1, Number(config._venomDotMultiplier) || Number(venomPerk.dotMultiplier) || 1);
            const affixDotMult = Math.max(1, Number(venomAffixParams.dotMultiplier) || 1);
            const venomDotMult = Math.max(1, perkDotMult * affixDotMult);
            const venomDamageGain = Math.max(0, Math.floor(v172_venomLayersToDamage(rawVenomLayers) * venomDotMult));
            // 把毒/冰分阶与词条参数记在敌人身上，供回合结算（game_phase）消费税
            enemy._venomDotMultiplier = Math.max(Number(enemy._venomDotMultiplier) || 1, venomDotMult);
            // 穿盾：毒分阶 apex（≥35 层）或词条 Lv.3+（≥50% 穿盾）→ DoT 对护盾敌人双倍
            const affixIgnoreShieldRatio = Math.max(0, Number(venomAffixParams.ignoreShieldRatio) || 0);
            enemy._venomIgnoreShield = venomPerk.ignoreShield === true || affixIgnoreShieldRatio >= 0.5;
            // 衰减减免：词条 Lv.3 -25% / Lv.4 -50%（calcVenomTurnDecay 内部 clamp 到 0..0.8）
            enemy._venomDecayReduction = Math.max(
                Number(enemy._venomDecayReduction) || 0,
                Math.max(0, Number(venomAffixParams.decayReduction) || 0)
            );
            enemy._venomApexContagion = Math.max(
                Number(enemy._venomApexContagion) || 0,
                Math.max(0, Number(venomPerk.apexContagionRatio) || 0),
                Math.max(0, Number(venomAffixParams.contagionRatio) || 0)
            );
            const displayStacks = Math.max(1, Math.floor(rawVenomLayers));
            if (venomDamageGain > 0) {
                if (typeof enemy.applyVenomDamage === 'function') enemy.applyVenomDamage(venomDamageGain);
                else if (typeof enemy.applyVenom === 'function') enemy.applyVenom(displayStacks);
                // [元素视觉特效] 毒液命中 → VenomEffect 持续滴液
                if (showEffects && enemy._venomEffect) {
                    enemy._venomEffect.addStacks(displayStacks);
                } else if (showEffects) {
                    enemy._venomEffect = new VenomEffect(enemy, displayStacks);
                }
                if (this.spawn_createFloatingText) {
                    this.spawn_createFloatingText(hitX, hitY - 14, `☠️+${venomDamageGain}`, '#84cc16');
                }
                // @perf-impact: 命中毒素粒子爆发 - 已通过 venomLimit 预算门控
                if (showEffects && typeof this.spawn_createParticle === 'function') {
                    const _vBurst = Math.min(10, 2 + Math.floor(displayStacks / 3) + (attrVfxFor('venom')?.tier || 0) * 2);
                    for (let _vi = 0; _vi < _vBurst; _vi++) {
                        this.spawn_createParticle(
                            hitX + (random() - 0.5) * 8,
                            hitY + (random() - 0.5) * 8,
                            '#4ade80', 'venom'
                        );
                    }
                }
                const toxicBloom = config._toxicBloom;
                if (toxicBloom && (toxicBloom.spreadStacks || 0) > 0) {
                    const radius = toxicBloom.radius || 90;
                    const spreadStacks = Math.max(1, Math.floor(toxicBloom.spreadStacks || 1));
                    const bonusStacks = Math.max(0, Math.floor(toxicBloom.bonusStacks || 0));
                    if (bonusStacks > 0 && typeof enemy.applyVenom === 'function') enemy.applyVenom(bonusStacks);
                    const r2 = radius * radius;
                    for (const other of (this.enemies || [])) {
                        if (!other || other === enemy || !other.active) continue;
                        if (typeof other.applyVenom !== 'function' && typeof other.applyVenomDamage !== 'function') continue;
                        const dx = other.pos.x - enemy.pos.x;
                        const dy = other.pos.y - enemy.pos.y;
                        if (dx * dx + dy * dy <= r2) {
                            // 毒爆扩散按本次毒伤的 spreadStacks 比例均摊
                            const share = Math.max(1, Math.floor(venomDamageGain * (spreadStacks / Math.max(1, displayStacks))));
                            if (typeof other.applyVenomDamage === 'function') other.applyVenomDamage(share);
                            else other.applyVenom(spreadStacks);
                        }
                    }
                    if (this.spawn_createFloatingText) {
                        this.spawn_createFloatingText(hitX, hitY - 28, '毒爆', '#86efac', 13);
                    }
                }
            }
        }

        // --- [遗物 Hook] 猎人本能 (hunter_instinct)：场上血量最低的敌人受伤害 +25% ---
        if (this.ownedRelics && this.ownedRelics.includes('hunter_instinct')) {
            let lowestHpEnemy = null;
            let lowestHp = Infinity;
            for (const e of this.enemies) {
                if (!e || !e.active) continue;
                if (e.hp < lowestHp) { lowestHp = e.hp; lowestHpEnemy = e; }
            }
            if (lowestHpEnemy === enemy) {
                dmg = dmg * 1.25;
            }
        }
        const isBounceHit = (bounceCap > 0 && projectile.bouncesLeft < bounceCap);
        const isPierceHit = (pierceCap > 0 && projectile.piercesLeft < pierceCap);
        const damageType = projectileDamageType(config, isBounceHit, isPierceHit);
        const channel = damageType === 'flying_sword' ? 'sword' : (damageType === 'damage' && config.scatter > 0 ? 'scatter' : damageType);
        const bossVulnerability = this.combat_applyBossVulnerability(enemy, config, projectile, dmg);
        dmg = bossVulnerability.damage;
        // [Ver 13.1] 命中前捕获温度/冻结/瘟疫阶位，供击杀派生超凡准确判定
        const preHitTemp = Number(enemy.temp) || 0;
        const preHitFrozen = _isEnemyFrozenState(enemy);
        const preHitPlagueRank = _getRefineFormRank(config, 'plague');
        if (preHitPlagueRank > 0) {
            enemy._plagueRank = Math.max(Number(enemy._plagueRank) || 0, preHitPlagueRank);
        }
        // [修改] 调用 takeDamage 时传入 projectile 作为源，用于方向判定
        const shieldChargesBefore = enemy.shieldCharges || 0;
        const wardBarrierBefore = enemy.wardBarrier || 0;
        const frozenBonus = Math.max(frozenAtImpact, frozenHitMult(this, enemy, freezeTempThreshold));
        if (column?.executePct > 0 && enemy.hp <= enemy.maxHp * column.executePct) {
            dmg = Math.max(dmg, enemy.hp);
        }
        const damageResult = enemy.takeDamage(dmg * frozenBonus, projectile, false, { elementChannel: channel });

        // [v15.4 · 03 §A.8] 弹射洞灌注：命中时解成元素状态 + `infusion_<element>` 反应 id
        if (projectile && projectile.infusion && typeof this.combat_applyProjectileInfusion === 'function') {
            try { this.combat_applyProjectileInfusion(enemy, projectile); } catch (_) { /* 灌注失败不影响主伤 */ }
        }

        // [词条 Hook] 元素聚变（elemental_fusion）
        // 在实际造成伤害后，检查三元素状态，触发聚变爆炸
        if (typeof this.combat_runeword_elementalFusion_check === 'function') {
            this.combat_runeword_elementalFusion_check(enemy, dmg, shotId);
        }
        let killed = damageResult.killed;
        const actualDmg = damageResult.hpDamage ?? damageResult.actualDamage ?? 0;
        const blockedByDefense = !!(damageResult.defenseBlocked || (damageResult.blockedDamage || 0) > 0 || damageResult.blockedBy);
        if (actualDmg > 0 && !blockedByDefense) {
            spawnPrimaryHitImpact();
        }
        if (actualDmg > 0 && this._shopChargeShots?.round === this.round) {
            const playerShotId = projectile instanceof Projectile ? shotId : projectile.chargeShotId;
            if (this._shopChargeShots.ids.has(playerShotId)) this.combat_skillCharge_awardFirstShotBonus();
        }
        if (!killed && actualDmg > 0 && (config.lightning || 0) > 0 && typeof this.combat_lightningVenom_trigger === 'function') {
            const venomProc = this.combat_lightningVenom_trigger(enemy, shotId, 0);
            if (venomProc && venomProc.killed) killed = true;
        }
        if (!killed) {
            this.combat_updateBossVulnerabilityProgress(enemy, bossVulnerability, actualDmg);
        }
        if (isBounceHit && actualDmg > 0 && enemy.type === 'boss' && enemy.bossType === 'tesla') {
            const teslaCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.tesla;
            const drain = Math.max(1, Math.ceil(teslaCfg?.teslaBounceFieldDrain || 8));
            if (typeof enemy._addTeslaFieldPower === 'function') {
                enemy._addTeslaFieldPower(-drain, this, 'GROUND');
            } else {
                enemy.teslaFieldPower = Math.max(0, (enemy.teslaFieldPower || 0) - drain);
            }
            enemy._teslaGroundedTurns = Math.max(
                enemy._teslaGroundedTurns || 0,
                Math.max(1, Math.floor(teslaCfg?.teslaGroundedTurns || 1))
            );
            if (this.spawn_createFloatingText) this.spawn_createFloatingText(hitX, hitY - 30, '接地', '#fbbf24', 12);
        }

        const colorMap = {
            'pyro': '#fb923c', 'cryo': '#67e8f9', 'lightning': '#facc15',
            'bounce': '#f472b6', 'pierce': '#a855f7', 'damage': '#ef4444',
            'wind': '#5eead4', 'flying_sword': '#bae6fd', 'scatter': '#f59e0b',
            'laser': '#38bdf8', 'venom': '#4ade80', 'prism': '#f0abfc', 'cluster': '#fbbf24'
        };
        const damageColor = colorMap[damageType] || '#ffffff';
        const hitFeedback = this.combat_getHitFeedbackLabel(enemy, config, projectile, damageResult, {
            isCrit,
            isBounceHit,
            isPierceHit,
            shieldSpent: shieldChargesBefore > (enemy.shieldCharges || 0),
            wardSpent: wardBarrierBefore > (enemy.wardBarrier || 0),
            damageType,
            bossVulnerability
        });

        // [元素视觉重做 · Phase 2.7/2.9/2.11] 弹跳 / 散射 / 回响 命中视觉反馈
        // 三者均为敌附瞬态特效（enemy._bounceArcEffect / _scatterBurstEffect / _echoRippleEffect），
        // 沿用 Phase 1 ElectrocuteEffect 模式：命中追加，update/draw/清理由 enemy.js 生命周期统一管理。
        // @perf-impact: PixiJS 优先单 Graphics 批绘 / Canvas 2D 回退；各自上限 3-4 并发实例、0.6-0.8s 自动消散；
        //               三阶增强（双螺旋/星闪/回声定位）经共鸣参数门控，未达三阶不触发额外绘制。
        if (showEffects && enemy && enemy.active && !enemy.dead) {
            // — 弹跳动能弧线（Phase 2.7）：弹射命中追加粉红/翠绿弧线（严禁飘绿色 +1 造成给靶子/敌人回血的错觉） —
            if (isBounceHit) {
                // [Ver 17.2] 三阶增强改由弹跳分阶/【谐振跃迁】词条驱动
                const _bTier3 = (v172Perks.bounce?.noBounceDecay === true)
                    || v172_affixLevel(v172Affixes, 'bounce') >= 3;
                const _bDir = (projectile && projectile.vel && typeof projectile.vel.x === 'number')
                    ? Math.atan2(projectile.vel.y, projectile.vel.x)
                    : Math.atan2(hitY - enemy.pos.y, hitX - enemy.pos.x);
                if (!enemy._bounceArcEffect) enemy._bounceArcEffect = new BounceArcEffect(enemy);
                enemy._bounceArcEffect.addArc(hitX, hitY, _bDir, _bTier3);
            }
            // — 散射星爆（Phase 2.9）：散射子弹（含子母散射）命中追加金色星爆，共鸣增强 —
            if ((config.scatter || 0) > 0 || config.isScatterChild) {
                // [Ver 17.2] 高阶散射（>= 2 阶或【星簇合击】）绘制星闪增强
                const _sReson = (Number(v172Perks.scatter?.tier) || 0) >= 2
                    || v172_affixLevel(v172Affixes, 'scatter') > 0;
                if (!enemy._scatterBurstEffect) enemy._scatterBurstEffect = new ScatterBurstEffect(enemy);
                enemy._scatterBurstEffect.addBurst(hitX, hitY, _sReson);
            }
            // — 回响波纹（Phase 2.11）：echo 属性命中追加蓝色同心波纹，三阶回声定位 —
            if ((config.echo || 0) > 0) {
                // [Ver 17.2] 回响三阶（回声定位）不再依赖符文共鸣：单层 echo 即基础波纹
                const _eTier3 = (Number(config.echo) || 0) >= 1
                    && Number(config?._condensed?.echo?.rank || 0) >= 1;
                if (!enemy._echoRippleEffect) enemy._echoRippleEffect = new EchoRippleEffect(enemy);
                enemy._echoRippleEffect.addRipple(hitX, hitY, _eTier3);
            }
        }

        // [词条 Hook] 炎光剑影：子母飞剑或普通子弹穿透命中时，命中点生成剑光 AOE 伤害（非爆炸）
        // [穿甲流星联动] 当穿甲流星激活时，散射子弹（isScatterChild=true）继承了穿透层数，
        // 因此也应该能触发炎光剑影效果，故此处放开 isCopy 限制（仅针对散射子弹）
        const armorPiercingActive = this.activeRunewordEffects && this.activeRunewordEffects['armor_piercing_meteor'];
        if (isPierceHit && (!projectile.isCopy || (config.isScatterChild && armorPiercingActive))) {
            const flameSwordFx = this.activeRunewordEffects && this.activeRunewordEffects['flame_sword'];
            if (flameSwordFx) {
                const triggerChance = (flameSwordFx.params && flameSwordFx.params.triggerChance) || 0;
                const damageRatio = (flameSwordFx.params && flameSwordFx.params.damageRatio) || 0.5;
                // @section:damage_runeword_hooks - 符文词条 Hook 注入点
                // tempDamageRatio：剑光范围内的敌人额外升温（baseDamage * tempDamageRatio）
                const tempDamageRatio = (flameSwordFx.params && flameSwordFx.params.tempDamageRatio) || 0;
                const slashRadius = (flameSwordFx.params && flameSwordFx.params.radius) || 110;
                if (random() < triggerChance) {
                    // 复用穿透剑光的 AOE 形态：在命中位置生成一道剑光，对范围内所有敌人造成火属性伤害
                    const slashDmg = Math.max(1, Math.ceil(config.damage * damageRatio));
                    const tempAmount = config.damage * tempDamageRatio;
                    const novaCenter = new Vec2(hitX, hitY);
                    this.enemies.forEach(other => {
                        if (other.active && other.pos.dist(novaCenter) < slashRadius) {
                            const slashResult = other.takeDamage(slashDmg * frozenHitMult(this, other));
                            const slashHpDamage = slashResult.hpDamage ?? slashResult.actualDamage ?? 0;
                            this.combat_recordDamage(slashHpDamage, 'pyro', 'main', shotId);
                            if (slashResult.killed) awardKillScore(this, other);
                            if (tempAmount > 0) other.applyTemp(tempAmount);
                            other._pyroHitThisRound = true;
                        }
                    });
                    // 视觉表现：剑光 + 火星 + 浮动文字
                    const slashAngle = random() * Math.PI * 2;
                    if (showEffects) this.spawn_pushParticleWithLimit(new SlashAnim(hitX, hitY, slashAngle, 0.9, '#f97316'));
                    for (let i = 0; i < 6; i++) {
                        this.spawn_createParticle(hitX, hitY, '#f97316', 'spark');
                    }
                    this.spawn_createFloatingText(hitX, hitY - 20, '🔥剑光!', '#f97316');
                }
            }
        }

        // [Agent D] 雷电护盾词条 Hook：弹跳命中时有概率在命中位置生成静电场
        // 检查点：1) 弹射时触发（isBounceHit）；2) 按 damageRatio 对周围敌人造成 AOE 伤害；
        //         3) 施加 shockStacks 层感电状态（applyTemp）；4) LightningBolt 视觉特效
        if (isBounceHit && !projectile.isCopy) {
            const lightningShieldFx = this.activeRunewordEffects && this.activeRunewordEffects['lightning_shield'];
            if (lightningShieldFx) {
                const triggerChance = (lightningShieldFx.params && lightningShieldFx.params.triggerChance) || 0;
                const damageRatio = (lightningShieldFx.params && lightningShieldFx.params.damageRatio) || 0.20;
                const shockStacks = (lightningShieldFx.params && lightningShieldFx.params.shockStacks) || 1;
                if (random() < triggerChance) {
                    // 静电场 AOE 伤害：直接对范围内所有敌人造成伤害，不依赖风系锚点机制
                    const staticDmg = Math.ceil(config.damage * damageRatio);
                    const STATIC_FIELD_RADIUS = 100; // 静电场 AOE 范围（像素）
                    // 视觉特效：紫色冲击波 + 闪电粒子
                    this.spawn_createShockwave(hitX, hitY, '#c084fc');
                    for (let i = 0; i < 6; i++) {
                        this.spawn_createParticle(hitX, hitY, '#c084fc', 'spark');
                    }
                    // 对范围内所有敌人造成 AOE 伤害并施加感电状态
                    this.enemies.forEach(ne => {
                        if (ne.active && ne.pos.dist(new Vec2(hitX, hitY)) < STATIC_FIELD_RADIUS) {
                            // 造成静电场伤害
                            if (staticDmg > 0) {
                                const staticResult = ne.takeDamage(staticDmg * frozenHitMult(this, ne));
                                const staticHpDamage = staticResult.hpDamage ?? staticResult.actualDamage ?? 0;
                                this.combat_recordDamage(staticHpDamage, 'lightning', 'main', shotId);
                                if (staticResult.killed) awardKillScore(this, ne);
                            }
                            // 施加 shockStacks 层感电状态（升温）
                            ne.applyTemp(CONFIG.balance.lightningTempIncrease * shockStacks);
                            ne._lightningHitThisRound = true; // 标记雷属性命中（供元素聚变使用）
                            if (typeof ne._isTeslaConductor === 'function' && ne._isTeslaConductor() && typeof ne._applyTeslaConductorCharge === 'function') {
                                const teslaCfg = CONFIG.balance.bossConfigs && CONFIG.balance.bossConfigs.tesla;
                                ne._applyTeslaConductorCharge(
                                    this,
                                    teslaCfg?.teslaLightningHasteTurns || 2,
                                    Math.max(1, Math.ceil((teslaCfg?.teslaLightningFieldGain || 5) * shockStacks))
                                );
                            }
                            // LightningBolt 视觉特效：从命中点到每个受影响敌人
                            // [自适应性能] 闪电特效数量上限
                            if (showEffects && this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                                this.lightningBolts.push(new LightningBolt(hitX, hitY, ne.pos.x, ne.pos.y));
                            }
                            // [加强] 静电场击中后 100% 触发闪电链（chainChanceBonus = 1 强制 p>=1）
                            if (ne.active) {
                                const chainLevel = Math.max(1, (config.lightning || 0) || 1);
                                this.combat_lightning_triggerChain(ne, staticDmg, [], chainLevel, shotId, 1.0);
                            }
                        }
                    });
                    this.spawn_createFloatingText(hitX, hitY - 20, '⚡静电场!', '#c084fc');
                    try { if (playGlobalAudio) audio.playLightning({ x: hitX, width: this.width }); } catch(e2) {}
                }
            }
        }

        // [词条 Hook] 召剑之语（son_sword_summon）：弹珠命中时有概率召唤三级子飞剑
        // 触发条件：非子飞剑伤害（避免无限递归）、非 isCopy（避免散射子弹重复触发）
        if (!projectile.isCopy && config.type !== 'flying_sword' && !config.wind) {
            const sonSwordSummonFx = this.activeRunewordEffects && this.activeRunewordEffects['son_sword_summon'];
            if (sonSwordSummonFx) {
                const triggerChance = (sonSwordSummonFx.params && sonSwordSummonFx.params.triggerChance) || 0.07;
                const swordLevel = (sonSwordSummonFx.params && sonSwordSummonFx.params.swordLevel) || 3;
                const damageMultiplier = (sonSwordSummonFx.params && sonSwordSummonFx.params.damageMultiplier) || 1.0;
                if (random() < triggerChance) {
                    // 子飞剑继承弹珠属性（火/冰/雷），遵循原有规则；伤害按词条等级倍率缩放
                    const swordConfig = {
                        damage: Math.max(1, Math.ceil(config.damage * damageMultiplier)),
                        pyro: config.pyro || 0,
                        cryo: config.cryo || 0,
                        lightning: config.lightning || 0,
                        overcharge: config.overcharge || 0,
                        wind: 0,
                        multicast: 0,
                        type: 'flying_sword'
                    };
                    // [修复] 从炮台位置生成子飞剑并朝命中点飞出，避免在敌人身上瞬间生成即扎入、看不出飞行效果。
                    const cannonX = this.width / 2;
                    const cannonY = this.height - 100;
                    const beforeCount = this.sonSwords.length;
                    this.combat_flyingSword_addSon(cannonX, cannonY, null, swordLevel, swordConfig, 0);
                    if (this.sonSwords.length > beforeCount) {
                        const newSword = this.sonSwords[this.sonSwords.length - 1];
                        if (newSword) {
                            // 初速指向命中点，使飞剑从炮台射出
                            const dir = new Vec2(hitX - cannonX, hitY - cannonY).norm();
                            const launchSpeed = (CONFIG.flyingSword && CONFIG.flyingSword.sonSpeed) || 12;
                            newSword.vel = dir.mult(launchSpeed);
                            newSword.angle = Math.atan2(newSword.vel.y, newSword.vel.x);
                        }
                    }
                    this.combat_flyingSword_assignTarget(enemy);
                    // 视觉特效：在炮台口生成蓝色剑光 + 在命中点保留浮动文字提示
                    const launchAngle = Math.atan2(hitY - cannonY, hitX - cannonX);
                    if (showEffects) this.spawn_pushParticleWithLimit(new SlashAnim(cannonX, cannonY, launchAngle, 0.5, '#0ea5e9'));
                    this.spawn_createParticle(cannonX, cannonY, '#0ea5e9', 'spark');
                    this.spawn_createFloatingText(hitX, hitY - 20, '⚔召剑!', '#0ea5e9');
                }
            }
        }

        // [v12.0] 记录本次单次实际命中上下文（目标有效血量 + 单次实伤），供慢动作严格门禁复核
        const _hitNow = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        this._lastDamageContext = {
            target: enemy,
            targetMaxHp: Number(enemy?.maxHp) || 0,
            targetType: enemy?.type || 'normal',
            singleHitDamage: actualDmg,
            isCrit: !!isCrit,
            at: _hitNow,
        };
        this.combat_recordDamage(actualDmg, damageType, sourceType, shotId);
        // [v12.0] 单次重击 / 暴击 / 精英首领爆发直连慢动作严格门禁（内部强制校验绝对下限/目标血量下限/2.2s冷却）
        if (emitGlobalEvents && actualDmg > 0
            && (isCrit || enemy.type === 'boss' || enemy.type === 'elite' || actualDmg >= 12)
            && typeof this.combat_triggerBigDamageSlowMo === 'function') {
            this.combat_triggerBigDamageSlowMo(
                actualDmg,
                damageType,
                isCrit ? `💥 致命重击 · ${Math.ceil(actualDmg)}` : null,
                {
                    target: enemy,
                    targetMaxHp: Number(enemy?.maxHp) || 0,
                    singleHitDamage: actualDmg,
                    isCrit: !!isCrit,
                    isEliteBurst: enemy.type === 'boss' || enemy.type === 'elite',
                }
            );
        }
        const bossEnrageRatio = CONFIG.balance.bossEnrageHpRatio ?? 0.2;

        // [新增] Boss 狂暴阶段即时掉落：HP 首次降至 bossEnrageHpRatio 时生成 1 个 Lv1 符文并立即自动拾取
        // 使用 enemy._bossEnrageDropped 标志确保每个 Boss 仅触发一次
        if (
            !killed &&
            enemy.type === 'boss' &&
            !enemy._bossEnrageDropped &&
            enemy.hp > 0 &&
            enemy.hp / enemy.maxHp < bossEnrageRatio
        ) {
            enemy._bossEnrageDropped = true; // 标记已触发，防止重复掉落

            // 生成 1 个标准 Lv1 符文（无 overrideOptions）
            const enrageDropResult = loot_calcRuneDrop(this);
            if (enrageDropResult.runeId) {
                // 立即自动拾取：直接将符文推入库存，复用现有拾取逻辑
                const enrageRuneDef = RUNE_DB.find(r => r.id === enrageDropResult.runeId);
                if (enrageRuneDef) {
                    this.runeInventory.push({ id: enrageDropResult.runeId, level: enrageDropResult.level });
                    const runeName = enrageRuneDef.icon
                        ? `${enrageRuneDef.icon} ${enrageRuneDef.name}`
                        : enrageRuneDef.name;
                    // 视觉反馈：显示狂暴掉落提示
                    this.spawn_createFloatingText(
                        enemy.pos.x,
                        enemy.pos.y - 40,
                        `狂暴! +${runeName}`,
                        '#f59e0b'
                    );
                    showToast(`首领狂暴！获得符文：${runeName}`);
                }
            }
        }

        // 事件总线广播伤害事件
        if (emitGlobalEvents) eventBus.emit(EVENT_TYPES.COMBAT_DAMAGE_DEALT, {
            enemy: enemy,
            amount: actualDmg,
            type: damageType,
            sourceType: sourceType,
            shotId: shotId,
            hitX: hitX,
            hitY: hitY,
            killed: killed
        });

        // Boss 阶段变化检测：伤害结算后检测是否触发狂暴
        if (!killed && enemy.type === 'boss' && !enemy.berserked) {
            if (enemy._bossVulnerabilitySuppressedEnrage && enemy.hp <= enemy.maxHp * bossEnrageRatio) {
                enemy._bossVulnerabilitySuppressedEnrage = false;
                this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 64, '狂暴延迟', '#facc15', 14);
            } else {
                this.combat_checkBossPhaseChange();
            }
        }

// @section:damage_apply_to_enemy - 伤害写入敌人并触发属性反应

        // --- 2. [火属性核心逻辑] 燃烧与过热爆炸 ---
        // [Ver 17.2] 火焰分阶强化 + 【余烬熔痕】词条（不再读符文属性共鸣）
        const pyroPerk = v172Perks.pyro || {};
        const pyroAffixLv = v172_affixLevel(v172Affixes, 'pyro');
        // 分阶 burnTempThreshold：34 → 30 → 0 → 0
        const burnTempThreshold = Number.isFinite(Number(pyroPerk.burnTempThreshold))
            ? Number(pyroPerk.burnTempThreshold)
            : 34;
        const effectivePyro = config.pyro || 0;
        // 分阶 pyroMultiplier（1/1/1.2/1.5）× 词条每级 +10%（余烬熔痕）
        const pyroResMult = Math.max(1, Number(pyroPerk.pyroMultiplier) || 1) * (1 + 0.10 * pyroAffixLv);
        const apexSplashRatio = Math.max(0, Number(pyroPerk.apexSplashRatio) || 0);
        const isIgnisFurnaceTarget = enemy.type === 'boss' && enemy.bossType === 'ignis';

        if (config.pyro > 0 && enemy.temp >= burnTempThreshold && !isIgnisFurnaceTarget) {
            // [Agent D] 热毁词条 Hook：计算火焰伤害倍率
            let meltdownMult = 1.0;
            const meltdownFx = this.activeRunewordEffects && this.activeRunewordEffects['meltdown'];
            if (meltdownFx) {
                const bonus = (meltdownFx.params && meltdownFx.params.damageBonus) || 0;
                meltdownMult = 1.0 + bonus;
            }
            // Step 1: 计算当前的基础额外火伤（[v12.0] 应用对数软上限，低温/低层数 100% 保持原值）
            const baseFireDmg = calcEffectivePyroBurnDamage(effectivePyro, enemy.temp);
            // Step 2: 造成基础燃烧伤害（应用热毁倍率 × 分阶/词条倍率）
            const burnDamage = baseFireDmg * burnMult(this);
            if (burnDamage >= 1) {
                const fireResult = enemy.takeDamage(burnDamage * meltdownMult * pyroResMult * frozenHitMult(this, enemy));
                const fireHpDamage = fireResult.hpDamage ?? fireResult.actualDamage ?? 0;
                this.combat_recordDamage(fireHpDamage, 'pyro', sourceType, shotId);
                // 显示橙色燃烧字样（高阶/词条激活时展示火焰标记）
                if (fireHpDamage > 0) {
                    const burnLabel = (Number(pyroPerk.tier) >= 2 || pyroAffixLv > 0)
                        ? `🔥Burn ${Math.ceil(fireHpDamage)}`
                        : `Burn ${Math.ceil(fireHpDamage)}`;
                    this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 25, burnLabel, '#fb923c');
                }
            }
            // Step 2.5: [Ver 17.2] 火焰四阶（apexSplashRatio 0.35）：焰爆余波溅射邻近敌人
            if (apexSplashRatio > 0 && baseFireDmg >= 1 && Array.isArray(this.enemies)) {
                const splashDmg = burnDamage * apexSplashRatio * pyroResMult;
                if (splashDmg >= 1) {
                    for (const other of this.enemies) {
                        if (!other || other === enemy || !other.active || !other.pos) continue;
                        if (other.pos.dist(enemy.pos) > 110) continue;
                        const sr = other.takeDamage(splashDmg * frozenHitMult(this, other));
                        const sHp = sr?.hpDamage ?? sr?.actualDamage ?? 0;
                        if (sHp > 0 && this.combat_recordDamage) this.combat_recordDamage(sHp, 'pyro', sourceType, shotId);
                        other._pyroHitThisRound = true;
                        if (showEffects && this.spawn_createParticle) {
                            for (let i = 0; i < 3; i++) this.spawn_createParticle(other.pos.x, other.pos.y, '#fdba74', 'ember');
                        }
                    }
                }
            }
            // Step 3: [遗物 Hook] 余烬保险丝 (ember_fuse) - 过热爆炸机制 (Small Explosion)
            // [Ver 17.2] 分阶 explodeThreshold（200 → 200 → 200 → 100）
            const pyroCfg = CONFIG.mechanics.pyro;
            let EXPLODE_THRESHOLD = Number.isFinite(Number(pyroPerk.explodeThreshold))
                ? Number(pyroPerk.explodeThreshold)
                : pyroCfg.explodeThreshold;
            const emberFuse = hasRelic(this, 'ember_fuse');
            if (emberFuse) EXPLODE_THRESHOLD = Math.max(60, EXPLODE_THRESHOLD - 35);
            let explodeChance = 0;
            if (enemy.temp > EXPLODE_THRESHOLD) {
                // 线性插值计算概率
                const range = pyroCfg.tempForMaxChance - EXPLODE_THRESHOLD;
                const chanceRange = pyroCfg.maxExplodeChance - pyroCfg.baseExplodeChance;
                explodeChance = pyroCfg.baseExplodeChance + (enemy.temp - EXPLODE_THRESHOLD) * (chanceRange / range);
                explodeChance = Math.min(pyroCfg.maxExplodeChance, explodeChance); // 最高限制
            }

            if (explodeChance > 0 && emberFuse && random() < explodeChance) {

                const explosive = explosionMult(this);
                const explodeDmg = baseFireDmg * pyroCfg.damageMult * meltdownMult * pyroResMult * 1.20 * explosive;
                const EXPLODE_RADIUS = pyroCfg.radius * explosive;

                // Fractional hits are valid. A low-layer proc must deal damage when it consumes heat.
                if (explodeDmg > 0) {
                    const consumedHeat = enemy.temp * pyroCfg.heatConsumptionRate;
                    enemy.temp -= consumedHeat;
                    // @perf-impact: reuse the tier-limited explosion effects for fractional procs.
                    // --- 1. 视觉特效 (冲击爆破) ---
                    this.spawn_createShockwave(enemy.pos.x, enemy.pos.y, '#f97316'); // 橙色冲击波
                    this.spawn_createImpactBlast(enemy.pos.x, enemy.pos.y, '#fdba74');
                    if (playGlobalAudio) audio.playExplosion({ x: enemy.pos.x, width: this.width });
                    this.combat_applyExplosionKnockback(enemy.pos.x, enemy.pos.y, EXPLODE_RADIUS, 10);

                    // --- 2. 核心伤害 (对当前敌人) ---
                    const expResult = enemy.takeDamage(explodeDmg * frozenHitMult(this, enemy));
                    const expHpDamage = expResult.hpDamage ?? expResult.actualDamage ?? 0;
                    this.combat_recordDamage(expHpDamage, 'pyro', sourceType, shotId);
                    if (expHpDamage > 0 && typeof this.spawn_createExplosionHitGust === 'function') {
                        this.spawn_createExplosionHitGust(enemy, enemy.pos.x, enemy.pos.y, {
                            color: '#dc2626',
                            emberColor: '#fb923c',
                            intensity: 1.15,
                        });
                    }
                    if (expHpDamage > 0) this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 50, `爆炸 ${Math.ceil(expHpDamage)}`, '#dc2626');

                    // --- 3. 范围伤害 (AOE) ---
                    const explodeTargets = [];
                    this.enemies.forEach(other => {
                        if (other !== enemy && other.active && enemy.pos.dist(other.pos) < EXPLODE_RADIUS) {
                            const aoeDmg = explodeDmg * pyroCfg.aoeDamageMult; // 范围伤害
                            const aoeResult = other.takeDamage(aoeDmg * frozenHitMult(this, other));
                            const aoeHpDamage = aoeResult.hpDamage ?? aoeResult.actualDamage ?? 0;
                            this.combat_recordDamage(aoeHpDamage, 'pyro', sourceType, shotId);
                            if (aoeHpDamage > 0 && typeof this.spawn_createExplosionHitGust === 'function') {
                                this.spawn_createExplosionHitGust(other, enemy.pos.x, enemy.pos.y, {
                                    color: '#dc2626',
                                    emberColor: '#fb923c',
                                    intensity: 1,
                                });
                            }

                            // 范围内的敌人也受到热量波及 (增加少量温度)
                            other.applyTemp(consumedHeat*0.25);
                            if (other.active) explodeTargets.push(other);
                        }
                    });
                    if ((enemy.venomStacks || 0) > 0 && explodeTargets.length > 0 && typeof this.combat_spreadVenomStacks === 'function') {
                        const venomCfg = (CONFIG.mechanics && CONFIG.mechanics.venom) || {};
                        const spreadRatio = venomCfg.pyroExplosionSpreadRatio ?? pyroCfg.heatConsumptionRate ?? 0;
                        const spreadStacks = Math.floor((enemy.venomStacks || 0) * spreadRatio);
                        this.combat_spreadVenomStacks(enemy, explodeTargets, spreadStacks);
                    }
                }
            }    // D. 移除热量回填机制 (根据需求取消回填)
        } else if (config.pyro > 0 && isIgnisFurnaceTarget && enemy.temp >= burnTempThreshold) {
            if (this.spawn_createFloatingText) {
                this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 25, '炉心升温', '#fb923c');
            }
        }

        // --- [CRT效果] 根据伤害大小触发色差效果 ---
        this.combat_triggerChromaticAberration(actualDmg);

        if ((isCrit || actualDmg >= 6) && typeof this.combat_triggerHitstop === 'function') {
            this.combat_triggerHitstop(isCrit ? 3 : 2);
        }

        // [打击感] 震屏按命中权重单通道重排：暴击 > 弹射 > 穿透 / 普通重击
        if (!killed && typeof this.triggerScreenShake === 'function') {
            const dmgRatio = Math.min(1, actualDmg / Math.max(1, enemy.maxHp));
            if (isCrit) {
                this.triggerScreenShake(4 + dmgRatio * 2); // 4.0~6.0px
                this._critFlashFrames = Math.max(this._critFlashFrames || 0, 1);
            } else if (isBounceHit) {
                this.triggerScreenShake(1.2 + dmgRatio * 2.8); // 1.2~4.0px
            } else if (isPierceHit && typeof this.triggerScreenShakeAdvanced === 'function') {
                const pierceAmp = 0.8 + dmgRatio * 1.2; // 0.8~2.0px
                const pierceDur = Math.round(8 + dmgRatio * 4); // 8~12 帧
                this.triggerScreenShakeAdvanced(pierceAmp, pierceDur);
            } else if (dmgRatio >= 0.04 || actualDmg >= 2) {
                this.triggerScreenShake(1.2 + dmgRatio * 1.3); // 1.2~2.5px
            }
        }

        // [新增] 保存当前shotId，供后续额外伤害使用
        // this._currentDamageShotId = shotId; // 移除：不再需要全局缓存 shotId

        // [新增] 统一显示伤害数字 (使用实际造成的伤害)
        const damageTextOpts = { kind: 'damage', owner: enemy };
        if (this.showDamageNumbers) {
            if (actualDmg > 0) {
                const damageY = isCrit ? hitY - 10 : hitY;
                const damageSize = isCrit ? 18 : 13;
                const textColor = isCrit ? '#FF3333' : damageColor;
                this.spawn_createFloatingText(hitX, damageY, `-${Math.ceil(actualDmg)}`, textColor, damageSize, null, damageTextOpts);
            }
            if (hitFeedback) {
                const labelY = hitY - (actualDmg > 0 ? (isCrit ? 36 : 24) : 10);
                this.spawn_createFloatingText(hitX, labelY, hitFeedback.text, hitFeedback.color, hitFeedback.size || 14, hitFeedback.iconImg || null);
            }
        }
        // --- [符文词条 Hook] 专注射击 (focused_fire) - 暴击视觉特效 ---
        if (isCrit) {
            // 1. 红金相间的 spark 粒子爆发（暴击走预算豁免，省电档至少保留 4 枚）
            const critSparkCount = this.perfQualityLevel === 'low' ? 4 : 12;
            for (let i = 0; i < critSparkCount; i++) {
                const sparkColor = i % 2 === 0 ? '#FFD700' : '#FF4444';
                this.spawn_createParticle(hitX, hitY, sparkColor, 'spark', { bypassBudget: true });
            }
            // 2. [修复] 移除黄色光圈冲击波，改为对敌人施加更大幅度的震动
            enemy.hitTimer = Math.max(enemy.hitTimer, 28); // 暴击震动：hitTimer=28，震动幅度最大 14px（普通为 5px）
        }
        if (playGlobalAudio) audio.playEnemyHit(hitType, { x: hitX, width: this.width, isCrit, delay: 0.012 });

        // --- [新增] 剑痕共鸣机制 (Stuck Sword Resonance) ---
        if (!killed && enemy.stuckSwords && enemy.stuckSwords.length > 0) {
            enemy.stuckSwords.forEach(sword => {
                if (sword.active) {
                    const level = sword.level || 1;
                    let extraDmg = 0;
                    let resonanceColor = '#0ea5e9';

                    // 1. 计算共鸣伤害 and 属性
                    const fsCfg = CONFIG.mechanics.flying_sword;
                    if (level === 1) {
                        extraDmg = sword.config.damage * fsCfg.resonanceDamageMult;
                    } else if (level === 2) {
                        extraDmg = sword.config.damage * fsCfg.resonanceDamageMult;
                        // 应用 50% 属性效果 (简化处理：直接应用 50% 的温度变化)
                        if (sword.config.cryo > 0) enemy.applyTemp(-(CONFIG.balance.cryoAmount + getCampaignModifier(this, 'cryo_efficiency')) * sword.config.cryo * 0.5);
                        if (sword.config.pyro > 0) enemy.applyTemp((CONFIG.balance.pyroAmount + getCampaignModifier(this, 'pyro_efficiency')) * sword.config.pyro * 0.5);
                        resonanceColor = '#6366f1';
                    } else if (level >= 3) {
                        extraDmg = sword.config.damage;
                        // 应用 100% 属性效果
                        if (sword.config.cryo > 0) enemy.applyTemp(-(CONFIG.balance.cryoAmount + getCampaignModifier(this, 'cryo_efficiency')) * sword.config.cryo);
                        if (sword.config.pyro > 0) enemy.applyTemp((CONFIG.balance.pyroAmount + getCampaignModifier(this, 'pyro_efficiency')) * sword.config.pyro);
                        resonanceColor = '#f43f5e';
                    }

	                    // 2. 造成额外伤害
	                    if (extraDmg > 0) {
	                        const swordResult = enemy.takeDamage(extraDmg * frozenHitMult(this, enemy));
	                        const swordHpDamage = swordResult.hpDamage ?? swordResult.actualDamage ?? 0;
	                        this.combat_recordDamage(swordHpDamage, 'flying_sword', 'flying_sword', shotId);
	                        if (swordHpDamage > 0) {
	                            this.spawn_createFloatingText(sword.pos.x, sword.pos.y, `-${Math.ceil(swordHpDamage)}`, resonanceColor);
	                        }

                            // [新增] 电属性飞剑联动：触发连锁闪电
                            if (sword.config.lightning > 0) {
                                // 按照正常概率触发闪电链
                                this.combat_lightning_triggerChain(enemy, extraDmg, [], sword.config.lightning, shotId);
                            }
	                    }

// @section:damage_kill_check - 击杀判断与掉落物/经验触发

                    // 3. [修复] 视觉特效：斩击动画，使用元素属性颜色
                    const angle = random() * Math.PI * 2;
                    // 根据元素属性决定斩击颜色，优先级：雷 > 火/冰
                    let slashColor = '#0ea5e9'; // 默认飞剑颜色
                    if (sword.config.lightning > 0) slashColor = '#c084fc'; // 雷属性
                    else if (sword.config.pyro > 0) slashColor = '#f97316'; // 火属性
                    else if (sword.config.cryo > 0) slashColor = '#06b6d4'; // 冰属性

                    // [限制] SlashAnim 受全局粒子上限约束
                    if (showEffects) this.spawn_pushParticleWithLimit(new SlashAnim(sword.pos.x, sword.pos.y, angle, 0.35, slashColor));
                    this.spawn_createParticle(sword.pos.x, sword.pos.y, slashColor, 'spark');
                }
            });
            // 清理已失效的子剑
            enemy.stuckSwords = enemy.stuckSwords.filter(s => s.active);
        }

        // 克隆词缀逻辑: 如果敌人被伤害且有 'clone' 词缀，有概率生成克隆

        if (!killed && enemy.affixes.includes('clone') && random() < afx.cloneChanceHit) {
             // ... (复制你原来的 clone 生成代码) ...
             const cloneHp = Math.max(1, Math.floor(enemy.maxHp * 0.2));
             const w = this.enemyWidth;
             // ... 寻找位置 ...
             // 简写：实际请保留原来的完整逻辑
             const validCols = [];
             for(let r = 0; r < 3; r++) { for(let c = 0; c < CONFIG.enemyCols; c++) { validCols.push({x: c*w+w/2, y: 80+r*50}); }} // 简单示意
             if (validCols.length > 0) {
                 const pos = validCols[Math.floor(random() * validCols.length)];
                 this.spores.push(new CloneSpore(enemy.pos.x, enemy.pos.y, pos.x, pos.y, () => {
                    const clone = new Enemy(pos.x, pos.y, w, this.enemyHeight, cloneHp, cloneHp);
                    clone.affixes = [];
                    clone.isClone = true; // [Mikro联动] 标记为分身，用于母体减伤计算
                    this.enemies.push(clone);
                }));
             }
        }

        // [Ver 13.1] 结算四象升华（熔核/冰棺/磁暴/瘟疫）与多元素棱镜反应核
        if (typeof this.combat_refine_onDamageResolved === 'function') {
            const refineRes = this.combat_refine_onDamageResolved(enemy, projectile, config, {
                shotId,
                actualDmg,
                killed,
                preHitTemp,
                preHitFrozen,
                preHitPlagueRank,
            });
            if (refineRes && refineRes.killed) {
                killed = true;
            }
        }

        if (killed) {
            this.combat_finalizeEnemyKill(enemy, actualDmg, shotId, false, column?.fragOnKill);
        }

        // 爆炸逻辑 (保留并增强视觉)
        if (config.explosive) {
            // --- 1. 解析爆炸主题 (Visual Theme Resolver) ---
            // 默认主题 (物理爆炸)
            let theme = {
                waveColor: '#ef4444',       // 冲击波颜色 (红)
                particleColor: '#f87171',   // 粒子颜色 (浅红)
                particleMode: 'spark',      // 粒子模式
                sound: 'explosion'          // (预留)
            };

            // 元素覆盖逻辑 (优先级：火 > 冰 > 电 > 毒/其他)
            if (config.pyro > 0) {
                theme.waveColor = '#f97316';      // 橙色冲击波
                theme.particleColor = '#fdba74';  // 橙黄火星
                theme.particleMode = 'spark';     // 火星四溅
            } else if (config.cryo > 0) {
                theme.waveColor = '#06b6d4';      // 青色冲击波 (寒气)
                theme.particleColor = '#a5f3fc';  // 冰蓝碎片
                theme.particleMode = 'shard';     // 冰渣飞溅
            } else if (config.lightning > 0) {
                // @section:damage_visual_and_audio - 伤害视觉反馈与音效播放
                theme.waveColor = '#c084fc';      // 紫色冲击波 (电磁脉冲)
                theme.particleColor = '#d8b4fe';  // 紫色电弧
                theme.particleMode = 'spark';
            } else if (config.isMatryoshka) {
                theme.waveColor = '#d946ef';      // 粉色冲击波 (魔力)
                theme.particleColor = '#f5d0fe';
                theme.particleMode = 'normal';
            }

            // @perf-impact: share the adjusted hit radius with the existing budgeted blast.
            const explosive = explosionMult(this);
            const explosionRadius = 100 * (config._explosionRadiusMult || 1.0) * explosive;
            // --- 2. 播放视觉特效 ---
            // 子弹爆炸使用专用前向冲击/弹片表现，不再复用通用 Shockwave 扩散圈。
            this.spawn_createProjectileExplosion(projectile.pos.x, projectile.pos.y, theme, {
                impactDirection: projectile.vel,
                radius: explosionRadius,
                isOvercharge: config.pyro > 0 || config.explosive > 1,
            });

            // 播放音效
            if (playGlobalAudio) audio.playExplosion({ x: projectile.pos.x, width: this.width });
            this.combat_applyExplosionKnockback(projectile.pos.x, projectile.pos.y, explosionRadius, 12);

            // --- 3. 造成范围伤害与效果 ---
            this.enemies.forEach(other => {
                // 排除自身 & 距离检测 (爆炸半径 100)
                if (other !== enemy && other.active && projectile.pos.dist(other.pos) < explosionRadius) {

                    // 造成 AOE 伤害 (减半)
                    const aoeDmg = dmg * 0.5 * explosive;
                    const aoeResult = other.takeDamage(aoeDmg * frozenHitMult(this, other));
                    const aoeHpDamage = aoeResult.hpDamage ?? aoeResult.actualDamage ?? 0;
                    this.combat_recordDamage(aoeHpDamage, 'explosive', 'main', shotId);
                    if (aoeHpDamage > 0 && typeof this.spawn_createExplosionHitGust === 'function') {
                        this.spawn_createExplosionHitGust(other, projectile.pos.x, projectile.pos.y, {
                            color: '#ef4444',
                            emberColor: '#fb7185',
                            intensity: Math.min(1.5, 0.85 + explosionRadius / 180),
                        });
                    }
                    if (aoeResult.killed) {
                        awardKillScore(this, other);
                        // One resolved kill, same statistics/charge/reward route as a direct hit.
                        if (emitGlobalEvents) eventBus.emit(EVENT_TYPES.COMBAT_ENEMY_KILLED, {
                            enemy: other, maxHp: other.maxHp, shotId,
                            damageSource: 'explosive',
                        });
                    }

                    // --- 4. 关键：AOE 也要施加元素效果 ---
                    // 这样爆炸范围内的敌人也会被冰冻/点燃，符合直觉
                    if (config.cryo > 0) {
                        // 范围冰冻效果稍弱 (0.5倍)
                        other.applyTemp(-(CONFIG.balance.cryoAmount + getCampaignModifier(this, 'cryo_efficiency')) * config.cryo * 0.5);
                        // 视觉反馈：给被波及的敌人也冒一点冷气
                        if (random() < 0.3) this.spawn_createParticle(other.pos.x, other.pos.y, '#a5f3fc', 'smoke');
                    }
                    if (config.pyro > 0) {
                        other.applyTemp((CONFIG.balance.pyroAmount + getCampaignModifier(this, 'pyro_efficiency')) * config.pyro * 0.5);
                    }
                    if (config.lightning > 0) {
                        other.applyTemp(10 * config.lightning * 0.5);
                        // 闪电链通常只由直接击中触发，这里不触发链式，只加温度/易伤
                    }
                }
            });
        }
        return damageResult;
    },

    // @perf-impact: 冰霜新星击杀复用现有死亡特效与遗物粒子预算，仅在击杀时触发。
    combat_finalizeEnemyKill(enemy, hpDamage, shotId = null, isRelicChainKill = false, fragOnKill = 0) {
        // 调用者持有本次伤害的致命结果。此处只处理死亡后的结算。
        if (enemy._combatKillFinalized) return;
        enemy._combatKillFinalized = true;
        if (fragOnKill > 0 && !this.isShowcaseSandbox && !this.trainingGround?.active && this.phase !== 'training') {
            this.runFragments = (this.runFragments || 0) + fragOnKill;
        }
        this.combat_recordBetaSiegeVictory?.(enemy);
        // [Ver 13.1] 瘟疫 Ⅰ 阶击杀兜底：即使经 DoT/瘟疫Ⅱ等路径致死，也确保 100% 剩余毒层传染邻格
        if ((enemy._plagueRank || 0) >= 1 && (enemy.venomStacks || 0) > 0 && !enemy._plagueSpreadTriggered && typeof this.combat_refine_spreadPlagueContagion === 'function') {
            this.combat_refine_spreadPlagueContagion(enemy, enemy._plagueRank);
        }
        const smCfg = CONFIG?.balance?.v12Funnel?.slowMotion || CONFIG?.mechanics?.slow_motion || {};
        const minTargetMaxHp = Math.max(1, Number(smCfg.minTargetMaxHp ?? 10));
        const hadActiveSlowMo = (this.slowMotionTimer || 0) > 0;
        const prevTimeScale = this.timeScale;
        awardKillScore(this, enemy);
        // [v12.0] 低血杂兵（maxHp < 10）击杀严禁触发慢动作/顿帧拉低时间缩放
        if (!hadActiveSlowMo
            && enemy.type !== 'boss' && enemy.type !== 'elite'
            && (Number(enemy.maxHp) || 0) < minTargetMaxHp
            && (this.slowMotionTimer || 0) > 0 && !this._slowMotionLabel) {
            this.slowMotionTimer = 0;
            this.isSlowMotion = false;
            this.timeScale = Number.isFinite(this.baseTimeScale) ? this.baseTimeScale : (prevTimeScale || 1.0);
        }

        // [打击感] 击杀震动：伤害越高震幅越大，按敌人类型分级加成
        if (typeof this.triggerScreenShake === 'function') {
            // 基础震幅 = 伤害 / maxHp 的对数映射，上限 20px
            const dmgRatio = Math.min(1, hpDamage / Math.max(1, enemy.maxHp));
            const baseShake = 4 + dmgRatio * 16; // 4~20px
            let killShake;
            if (enemy.type === 'boss') {
                killShake = baseShake * 3.5;   // Boss 击杀：最强
            } else if (enemy.type === 'elite') {
                killShake = baseShake * 2.0;   // 精英击杀
            } else {
                killShake = baseShake * 1.2;   // 普通击杀
            }
            this.triggerScreenShake(Math.min(killShake, 40));
        }

        // [词条 Hook] 嗜血初锋 (bloodthirst_growth)
        // runewordKillCount 跨回合持久，仅在 sys_resetGame 中重置（每局一次）
        if (this.activeRunewordEffects && this.activeRunewordEffects['bloodthirst_growth']) {
            this.runewordKillCount = (this.runewordKillCount || 0) + 1;
        }

        // 事件总线广播敌人死亡
        eventBus.emit(EVENT_TYPES.COMBAT_ENEMY_KILLED, {
            enemy: enemy,
            maxHp: enemy.maxHp,
            shotId: shotId
        });

        // --- [遗物 Hook] 殒命爆裂 (mortal_burst) ---
        // 击杀时在敌人位置爆炸，对附近敌人造成 max(2, maxHp*10%) 的固定真实伤害
        if (this.ownedRelics && this.ownedRelics.includes('mortal_burst') && !enemy._mortalBurstTriggered) {
            enemy._mortalBurstTriggered = true; // 防止穿透/AOE 链反应触发死循环
            const relicBudget = CONFIG.performance[this.perfQualityLevel || 'high'];
            this._relicCombatCinematicFrames = Math.max(
                this._relicCombatCinematicFrames || 0,
                Math.ceil((relicBudget.relicCinematicDelayMs || 300) / 16.67)
            );
            this.isVisualEffectActive = true;
            const burstDmg = Math.max(2, Math.floor((enemy.maxHp || 0) * 0.10)) * explosionMult(this);
            const burstRadius = Math.max(60, (enemy.width || 40) * 2) * explosionMult(this);
            const cx = enemy.pos.x;
            const cy = enemy.pos.y;

            // 殒命爆裂特效：橙红爆炸主题，体现尸体爆炸的暴烈感
            // 1. 中心火焰波扩散（FireWave 橙红）
            // @perf-impact: 遗物击杀动画（殒命爆裂）- FireWave/粒子经 CONFIG.performance 三档预算限流
            if (this.fireWaves && this.fireWaves.length < (relicBudget.waveLimit || 0)) {
                this.fireWaves.push(new FireWave(cx, cy));
            }
            // 2. 双层冲击波（橙 → 深红，表现爆炸冲击与火焰余波）
            if (typeof this.spawn_createShockwave === 'function') {
                this.spawn_createShockwave(cx, cy, '#fb923c');
                setTimeout(() => { if (this.spawn_createShockwave) this.spawn_createShockwave(cx, cy, '#b91c1c'); }, 100);
            }
            this.combat_applyExplosionKnockback(cx, cy, burstRadius, 13);
            // 3. 大量橙红 ember 余烬粒子（焦碎感）
            const emberCount = Math.max(3, Math.floor((relicBudget.relicCinematicSparkCount || 0) * 0.8));
            for (let i = 0; i < emberCount; i++) {
                if (typeof this.spawn_createParticle === 'function') {
                    const p = this.spawn_createParticle(cx + (Math.random() - 0.5) * 20, cy + (Math.random() - 0.5) * 15, i % 3 === 0 ? '#fbbf24' : '#fb923c', 'ember');
                    if (p) { p.vel.x = (Math.random() - 0.5) * 3; p.vel.y = -(Math.random() * 3.5 + 0.5); }
                }
            }
            // 4. spark 碎片（爆炸飞溅）
            const shardCount = Math.max(2, Math.floor((relicBudget.relicCinematicSparkCount || 0) * 0.6));
            for (let i = 0; i < shardCount; i++) {
                if (typeof this.spawn_createParticle === 'function') {
                    this.spawn_createParticle(cx, cy, i % 2 === 0 ? '#f97316' : '#fcd34d', 'spark');
                }
            }
            // 5. 浮动文字：骷髅 + 伤害（体现"殒命"主题）
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(cx, cy - 28, `💀 爆裂 ${burstDmg}`, '#fb923c');
            }

            for (const other of this.enemies) {
                if (!other || !other.active || other === enemy) continue;
                const dx = (other.pos.x - cx);
                const dy = (other.pos.y - cy);
                if (dx * dx + dy * dy <= burstRadius * burstRadius) {
                    const aoeResult = other.takeDamage(burstDmg * frozenHitMult(this, other));
                    const aoeHpDamage = aoeResult.hpDamage ?? aoeResult.actualDamage ?? 0;
                    if (aoeHpDamage > 0 && typeof this.spawn_createExplosionHitGust === 'function') {
                        this.spawn_createExplosionHitGust(other, cx, cy, {
                            color: '#dc2626',
                            emberColor: '#fb923c',
                            intensity: 1.15,
                        });
                    }
                    if (aoeResult.killed) {
                        this.combat_finalizeEnemyKill(other, aoeHpDamage, shotId, true);
                    }
                }
            }
        }

        // [新增] 子剑回收逻辑：如果敌人被杀，插在上面的子剑需要回收
        if (enemy.stuckSwords && enemy.stuckSwords.length > 0) {
            enemy.stuckSwords.forEach(sword => {
                if (sword.active) {
                    // 寻找回收目标
                    let recallTarget = null;
                    // 寻找母剑是否还插在某个敌人身上
                    const motherBladeMarker = this.sonSwords.find(s => s.mother === sword.mother && s.isMotherBlade && s.state === 'stuck' && s.active);
                    if (motherBladeMarker) {
                        recallTarget = motherBladeMarker.pos;
                    } else {
                        // 母剑不存在或未插在敌人身上，回到玩家位置（[emitter-port] 对齐到素材上沿发射口）
                        recallTarget = { x: this.width / 2, y: this.height - 102 };
                    }
                    sword.triggerRecall(recallTarget);
                }
            });
            enemy.stuckSwords = [];
        }

        // ============================================================
        // [分级死亡特效系统] v2 - 区分普通/精英/Boss，支持冰冻/燃烧状态
        // ============================================================
        this.combat_grantSmugglerKillRune?.(enemy);
        this._triggerDeathFX(enemy, shotId);
        // 殒命爆裂可能清掉最后一批敌人，由最初的击杀统一清理弹丸。
        if (!isRelicChainKill) {
            const activeCount = typeof this.calc_countActiveCombatEnemies === 'function'
                ? this.calc_countActiveCombatEnemies({ includePendingBoss: true })
                : this.enemies.filter(e => e.active && (!this.phase_isEnemyClearable || this.phase_isEnemyClearable(e))).length;
            if (activeCount === 0) {
                this.data_clearProjectiles();
                if (this.isEnemyTurn) {
                    console.error(">>> [BUG] 严重错误：在清理子弹时，isEnemyTurn 竟然是 TRUE！");
                }
            }
        }
        if (enemy.type !== 'boss') {
            // 普通敌人：[符文掉落] 三因子动态掉落率公式
            // 因子1：基础掉落率（随回合数线性增长，上限 40%）
            const BaseDropRate = Math.min(0.05 + (this.round / 10) * 0.05, 0.40);
            // 因子2：敌人数量修正（敌人越多，单个掉落率越低）
            const spawnedEnemiesInRound = this.spawnedEnemiesInRound || Math.max(1, this.enemies.length);
            const EnemyModifier = Math.max(0.3, 1.0 / Math.sqrt(spawnedEnemiesInRound));
            // 因子3：背包与网格占用率衰减（防溢出机制）
            const MAX_RUNE_CAPACITY = 20;
            const runesInGrid = (this.runeGrid || []).filter(r => r !== null).length;
            const OccupancyPenalty = Math.max(0.2, 1.0 - (this.runeInventory.length + runesInGrid) / MAX_RUNE_CAPACITY);
            // 最终掉落率
            const FinalDropRate = BaseDropRate * EnemyModifier * OccupancyPenalty;
            const enemyAffixes = enemy.affixes || [];
            const runeDropAffix = enemyAffixes.includes('adaptiveRune')
                ? 'adaptiveRune'
                : (enemyAffixes.includes('runeBearer') ? 'runeBearer' : null);
            if (runeDropAffix || Math.random() < FinalDropRate) {
                const adaptiveElement = runeDropAffix === 'adaptiveRune' && typeof enemy._getAdaptiveRuneDropElement === 'function'
                    ? enemy._getAdaptiveRuneDropElement()
                    : null;
                const dropResult = loot_calcRuneDrop(this, adaptiveElement ? { forcedElement: adaptiveElement } : {});
                if (dropResult.runeId) {
                    const loot = new RuneLoot(enemy.pos.x, enemy.pos.y, dropResult.runeId);
                    loot.level = dropResult.level;
                    loot.sourceAffix = runeDropAffix;
                    loot.sourceElement = adaptiveElement;
                    this.runeLootItems.push(loot);
                }
            }
        }
    },

    // @perf-impact: Explosion knockback only iterates active enemies at explosion moments and updates visual offsets; no new particles or persistent physics state.
    combat_applyExplosionKnockback(cx, cy, radius = 100, maxOffset = 12) {
        if (!this.enemies) return;
        if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(radius) || !Number.isFinite(maxOffset)) return;
        if (radius <= 0 || maxOffset <= 0) return;
        for (const other of this.enemies) {
            if (!other || !other.active || typeof other.applyExplosionKnockback !== 'function') continue;
            other.applyExplosionKnockback(cx, cy, radius, maxOffset);
        }
    },

    // [已迁移至 src/combat/damage_calc.js] combat_triggerChromaticAberration
    // CRT 色差效果触发 —— 通过文件底部的 Object.assign(combat_system, DamageCalc) 注入
    // [Task 3.2 已完成] combat_triggerChromaticAberration 已在 damage_calc.js 中改为 EventBus 事件
    // [已迁移至 src/combat/damage_calc.js] combat_recordDamage
    // 伤害记录与统计汇总 —— 通过文件底部的 Object.assign(combat_system, DamageCalc) 注入

    // [已迁移至 src/combat/damage_calc.js] combat_lightning_triggerChain
    // 闪电链触发逻辑 —— 通过文件底部的 Object.assign(combat_system, DamageCalc) 注入

    /**
     * @method combat_swapAmmoSlot
     * @description [Ver 14.0] 战斗底部 3 槽弹珠直换：将 ammoQueue[slotIndex] 与 ammoQueue[0] 安全互换，
     *   仅在非发射中且安全状态下允许，播放黄铜点击音效并立即刷新底部 3 槽与发射器预览。
     * @param {number} slotIndex - 候补弹珠槽索引（1 或 2，或任意合法 >0 索引）
     * @returns {boolean} 是否互换成功
     */
    combat_swapAmmoSlot(slotIndex) {
        const idx = Math.floor(Number(slotIndex));
        if (!Array.isArray(this.ammoQueue) || !Number.isInteger(idx) || idx <= 0 || idx >= this.ammoQueue.length) {
            return false;
        }
        if (this.phase !== 'combat' || this.gameOver || this.isPaused || this.isEnemyTurn || this.enemyWaveActive
            || this._roundStartBannerActive || this._inWallClearLotteryActive || this.isDragging) {
            return false;
        }
        const isFiring = Boolean(
            this.isChargingShot
            || this.pendingFireVelocity
            || this._continuousLaserFiring
            || (Array.isArray(this.projectiles) && this.projectiles.length > 0)
            || (Array.isArray(this.burstQueue) && this.burstQueue.length > 0)
            || (Array.isArray(this.pendingShots) && this.pendingShots.length > 0)
        );
        if (isFiring) {
            try {
                if (typeof showToast === 'function' && typeof document !== 'undefined' && document.getElementById('toast')) {
                    showToast('子弹发射中，稍后再切换');
                }
            } catch { /* ignore in minimal DOM harness */ }
            return false;
        }

        let previous = null;
        try {
            previous = captureChamberBeforeCycle(this);
        } catch { /* ignore in headless mocks */ }

        const incoming = this.ammoQueue[idx];
        const outgoing = this.ammoQueue[0];
        this.ammoQueue[0] = incoming;
        this.ammoQueue[idx] = outgoing;

        // 保持未发射尾部快照同步，避免存档/重读顺序错位
        const snapshot = this._lastFiredAmmoSnapshot;
        if (Array.isArray(snapshot) && snapshot.length >= this.ammoQueue.length) {
            const baseOffset = snapshot.length - this.ammoQueue.length;
            const snapB = baseOffset + idx;
            if (baseOffset >= 0 && snapB < snapshot.length) {
                [snapshot[baseOffset], snapshot[snapB]] = [snapshot[snapB], snapshot[baseOffset]];
            }
        }

        try {
            recordAmmo(this, 'swap', `slot-${idx}-to-chamber`, 'player');
        } catch { /* ignore in minimal test harness */ }

        const swapStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this._mechSwapAnim = {
            active: true,
            fromSlot: idx,
            fromRecipe: outgoing,
            toRecipe: incoming,
            outgoingRecipe: outgoing,
            incomingRecipe: incoming,
            startMs: swapStartMs,
            durationMs: MECH_SWAP_DURATION_MS,
            gearDir: idx === 1 ? 1 : -1,
        };
        try {
            beginMechSwapAnim(this, {
                fromSlot: idx,
                fromRecipe: outgoing,
                toRecipe: incoming,
                startMs: swapStartMs,
                durationMs: MECH_SWAP_DURATION_MS,
            });
        } catch { /* ignore in minimal headless mocks */ }

        try {
            beginChamberCycle(this, previous);
        } catch { /* ignore in headless mocks */ }

        this._lastAmmoSwapTime = swapStartMs;
        this._lastAmmoSwapSlot = idx;
        this._mechGearDeg = (Number(this._mechGearDeg) || 0) + (idx === 1 ? 120 : -120);

        if (audio) {
            if (typeof audio.playCatchSlotLatch === 'function') {
                audio.playCatchSlotLatch(idx, idx === 1 ? -0.32 : 0.32);
            }
            if (typeof audio.playUiClick === 'function') {
                audio.playUiClick('select');
            }
        }

        if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
        if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();
        return true;
    },

    /**
     * @method fireNextShot
     * @description 发射下一发弹丸 (处理多重射击)。
     * @param {Vec2} vel - **重要参数** 初始速度向量。
     */
    // @section:fire_ammo_selection - 弹药选择与配方读取
    combat_fireNextShot(vel, origin = null) {
        if (!prepareAmmoForShot(this)) return;
        // 兼容旧存档和直接恢复的弹匣；已经换序的子弹保留原槽位。
        if (this.ammoQueue.length > MAGAZINE_SIZE || this.ammoQueue.some(r => r._isMirrorPhantom)
            || this.ammoQueue === this.workshopRun?.baseMagazine) {
            this.ammoQueue = issueMagazineSlots(this.ammoQueue);
            if (!this.ammoQueue.length) return;
        }
        this.combat_skillCharge_onShot?.();

        // 标记首发子弹
        if (this._roundFirstShotId == null) {
            this._roundFirstShotId = this.shotIdCounter;
            this._nextMagazineSlot = 0;
        }

        // [修复] 递归提取套娃配方，并确保使用深拷贝防止后续逻辑修改原始配方
        const pullNext = (nested = false) => {
            if (this.ammoQueue.length === 0) return null;
            let r = this.ammoQueue.shift();
            recordAmmo(this, 'fire', nested ? 'nested-payload' : 'chambered-shot', r._workshopCarry ? 'clear-carry' : 'chamber', [r]);
            // 深拷贝配方对象，防止引用污染（structuredClone 比 JSON 字符串往返快 2-5 倍且无字符串中间产物）
            const recipeCopy = (typeof structuredClone === 'function')
                ? structuredClone(r)
                : JSON.parse(JSON.stringify(r));
            if (!Number.isInteger(r.slotIndex) || r.slotIndex < 0 || r.slotIndex >= MAGAZINE_SIZE) {
                recipeCopy.slotIndex = this._nextMagazineSlot || 0;
            }
            this._nextMagazineSlot = ((this._nextMagazineSlot || 0) + 1) % MAGAZINE_SIZE;
            if (isCampaign100fMode(this) && Number.isFinite(Number(recipeCopy.damage))) {
                const previousBonus = Number(recipeCopy._campaignBaseDamageBonus) || 0;
                const currentBonus = getCampaignModifier(this, 'base_damage_up');
                recipeCopy.damage = Math.max(0, Number(recipeCopy.damage) - previousBonus + currentBonus);
                recipeCopy._campaignBaseDamageBonus = currentBonus;
            }
            if (recipeCopy.isMatryoshka) {
                const nextR = pullNext(true);
                if (nextR) recipeCopy.nestedPayload = nextR;
            }
            return recipeCopy;
        };
        const finalRecipe = pullNext();
        if (!finalRecipe) return;
        this.workshop_markRoundShot?.();
        const isRoundOpeningShot = this._roundFirstShotId === this.shotIdCounter;
        const fireOrigin = origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)
            ? { x: origin.x, y: origin.y }
            : null;

        applyFiringModifiers(this, finalRecipe, this.ammoQueue, isRoundOpeningShot);
        finalRecipe._runeColumnBonuses = shotColumnBonuses(this, finalRecipe);
        const buffs = this._runPreCombatBuffs;
        if (buffs?.flatDamageBonus || buffs?.damageMultBonus) {
            const flat = Number.isFinite(buffs.flatDamageBonus) ? Math.max(0, buffs.flatDamageBonus) : 0;
            const bonus = Number.isFinite(buffs.damageMultBonus) ? Math.max(0, buffs.damageMultBonus) : 0;
            const base = Number(finalRecipe.damage) || CONFIG.gameplay.baseDamage;
            finalRecipe.damage = (base + flat) * (1 + bonus);
        }
        if (this._potionNextShotAttrBoost > 0) this._potionNextShotAttrBoost = 0;
        if (isRoundOpeningShot && hasRelic(this, 'stars_shines')) {
            const ledger = getPinballLedger(this);
            this.scoreMultiplier = (this.scoreMultiplier || 1) + 2 * 0.25;
            this.ui_updateMultiplierUI?.();
            ledger.chain += 2;
            ledger.comboPoints += 2;
            const combo = Math.max(this.pinboardComboMult || 1, pinballComboMultFromPoints(ledger.comboPoints, this.round));
            this.pinboardComboMult = combo;
            this.pinboardResonanceSnapshot = Math.min(4, 1 + (combo - 1) * 1.25);
        }

        // [v15.4 · 05 §A.5] 出膛快照（唯一采样时刻）：
        //   ① 先按当前 `skillCatalystMult` 冻结五层快照（爆发窗内前 2 发都吃得到加成）
        //   ② 再消耗 1 次共鸣爆发窗口（窗口用尽后才更新 `skillCatalystMult`，第 3 发回落）
        //   ③ 写入配方 `cbl`，由 `Projectile.buildCblSnapshot` 副本继承（连射/散射整组同值）
        // 直接调用模块方法（部分测试宿主只挂了部分方法，不能依赖 `this.` 上的方法表）
        const muzzleCbl = combat_system.combat_buildMuzzleCblSnapshot.call(this);
        consumeBurstOnMuzzle(this);
        finalRecipe.cbl = muzzleCbl;

        // --- [Task 3.2] 触发UI动画 - 改为 EventBus 事件，由 hud.js 监听 ---
        eventBus.emit(EVENT_TYPES.UI_AMMO_FIRED, {});
        this.ui_renderRecipeHUD();

        // [修复] 为这次发射创建独立的shotId
        const shotId = this.shotIdCounter++;
        if (this.phase === 'combat' && (CONFIG.gameplay.skillChargeFirstShotBonus > 0
            || (isCampaign100fMode(this) && (this.campaignMeta?.ownedLevels?.sp_regen || 0) > 0))
            && this._shopChargeUsedRound !== this.round) {
            if (this._shopChargeShots?.round !== this.round) {
                this._shopChargeShots = { round: this.round, ids: new Set() };
            }
            this._shopChargeShots.ids.add(shotId);
        }
        this.shotDamageMap.set(shotId, { total: 0, byAttr: {}, projectileCount: 0, destroyedCount: 0 });
        // [Ver 13.1] 集束星雨 Ⅲ 阶：发射时按 shotId 去重调度 0.35s 延迟陨星雨
        if (_getRefineFormRank(finalRecipe, 'cluster') >= 3 && typeof this.combat_refine_scheduleClusterMeteor === 'function') {
            this.combat_refine_scheduleClusterMeteor(finalRecipe, shotId);
        }

        // 基础射击
        // 如果没有多重射击，那么这第一发就是最后一发
        // [修改] 风属性子弹也强制单发，不受 multicast 影响
        // @section:fire_post_effects - 射击后效果：后坐力/音效/HUD更新

        applyBeamModifiers(this, finalRecipe);
        const isReplacedSword = !!finalRecipe._replaceWithSonSword;
        // [v12.0] 统一连射权威语义：multicast = 额外连射次数（单发 = 0，总发数 = 1 + extraShots）
        // [Ver 17.1] 百层物理封顶：连射总发数硬锁 ≤ 12（extraShots ≤ 11）、帧间隔动态压缩到 5..20 帧
        // （总耗时 ≤ 1.1s）；超出上限的层数按对数折算成每发伤害倍率，溢层化能而不是刷屏。
        let multicastPlan = null;
        try {
            multicastPlan = computeAttrScalingProfile(finalRecipe).multicast;
        } catch (err) {
            multicastPlan = null;
        }
        const rawExtraShots = Math.max(0, Math.floor(Number(finalRecipe.multicast) || 0));
        const plannedExtraShots = Number(multicastPlan?.actualExtraShots);
        const extraShots = Number.isFinite(plannedExtraShots)
            ? Math.max(0, Math.min(rawExtraShots, plannedExtraShots))
            : rawExtraShots;
        finalRecipe.multicast = extraShots;
        // [Ver 17.1] 连射溢层化能：仅当确实存在溢层时 damageMult > 1（连射 ≤ 11 层严格 1.0，不动既有平衡）
        const multicastDamageMult = Math.max(1, Number(multicastPlan?.damageMult) || 1);
        if (multicastDamageMult > 1 && !isReplacedSword && extraShots > 0) {
            const rawShotDamage = Number(finalRecipe.damage);
            if (Number.isFinite(rawShotDamage) && rawShotDamage > 0) {
                finalRecipe.damage = rawShotDamage * multicastDamageMult;
            }
        }
        // [v12.0] 激光（含 isLaser 或 laser > 0）连射不再拆分为多次间隔发射，改为单道持续高频照射
        const isLaserBeamShot = !isReplacedSword && finalRecipe.type !== 'flying_sword' && !finalRecipe.wind
            && !!(finalRecipe.isLaser || (Number(finalRecipe.laser) || 0) > 0);
        if (isLaserBeamShot) {
            finalRecipe.isLaser = true;
        }
        const shouldQueuePhysicalMulticast = !isReplacedSword && !isLaserBeamShot
            && extraShots > 0 && finalRecipe.type != 'flying_sword' && !finalRecipe.wind;
        const isOnlyOne = !shouldQueuePhysicalMulticast;
        // [Ver 17.1] 连射帧间隔：按封顶后总发数动态压缩到 5..20 帧（小连射仍为 20 帧，不变手感）
        // [Ver 17.2] 【连携压制】/ 连射分阶 intervalScale：进一步压缩帧间隔（1 / 0.80 / 0.65 / 0.55）
        const mcPerks = v172_perksOf(finalRecipe);
        const mcAffixes = v172_affixesOf(finalRecipe);
        const mcIntervalScale = Math.max(0.35, Math.min(1, Number(mcPerks.multicast?.intervalScale) || 1));
        const multicastDelayStep = Math.max(3, Math.min(20, Math.round(
            (Number(multicastPlan?.delayStepFrames) || (extraShots > 0 ? Math.round(60 / Math.max(1, extraShots + 1)) : 20))
            * mcIntervalScale
        )));

        // 主弹、连射和首发回响共用一次缩放，不改变瞄准向量和对敌碰撞半径。
        const bladeScale = isRoundOpeningShot && this.activeRunewordEffects?.blade_storm ? 0.5 : 1;
        const speedScale = CONFIG.gameplay.projectileSpeedScale * bladeScale;
        const fireVel = new Vec2(vel.x * speedScale, vel.y * speedScale);

        if (!this.suppressCombatEffects && !this.isShowcaseSandbox) {
            const recoilAngle = Math.atan2(Number(fireVel?.y) || -1, Number(fireVel?.x) || 0);
            this._cannonRecoil = Math.min(15, (this._cannonRecoil || 0) + 11);
            this._cannonBrakeFlashAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            this._cannonRecoilDir = { x: Math.cos(recoilAngle), y: Math.sin(recoilAngle) };
        }

        // @perf-impact: 每件首发遗物只排入一次回响，不随连射、散射和轮盘复制。
        if (isRoundOpeningShot) {
            const queueEcho = (share, angle, mirror = false) => {
                this.burstQueue.push({
                    delay: 3, x: fireOrigin?.x, y: fireOrigin?.y, shotId, slotIndex: finalRecipe.slotIndex, isLast: false,
                    vel: fireVel.rotate(angle),
                    recipe: {
                        ...finalRecipe, damage: finalRecipe.damage * share, _isEchoChild: true,
                        _mirrorMagazineEcho: mirror, echo: 0, _echoShotChance: 0,
                        multicast: 0, _originalMulticast: 0, scatter: 0,
                        isMatryoshka: false, nestedPayload: null, _greedyWheelEnabled: false
                    }
                });
            };
            if (hasRelic(this, 'russian_doll')) queueEcho(0.5, 0.09);
            const mirror = countRelic(this, 'mirror_magazine');
            if (mirror) queueEcho(mirror >= 2 ? 0.85 : 0.65, -0.09, true);
        }

        this.burstQueue.push({
            delay: 0,
            x: fireOrigin ? fireOrigin.x : undefined,
            y: fireOrigin ? fireOrigin.y : undefined,
            vel: fireVel,
            recipe: finalRecipe,
            slotIndex: finalRecipe.slotIndex,
            shotId: shotId,
            isLast: isOnlyOne,
            greedyWheelChain: !!finalRecipe._greedyWheelEnabled,
            greedyWheelChainCount: 0
        });

        // 非激光实体子弹多重射击（激光连射已由单道持续高频照射接管）
        if (shouldQueuePhysicalMulticast) {
            // [Ver 17.2] 【连携压制】后段增伤（lateBurstBonus，0 / 0 / 0.15 / 0.40）与终结弹（apexFinisherShot）
            const mcLateBurstBonus = Math.max(0, Number(mcPerks.multicast?.lateBurstBonus) || 0);
            const mcAffixLv = v172_affixLevel(mcAffixes, 'multicast');
            const mcFinisherShot = mcPerks.multicast?.apexFinisherShot === true || mcAffixLv >= 4;
            for (let i = 1; i <= extraShots; i++) {
                const isLastInBurst = (i === extraShots);
                // 后段（后半段）连射每发递增伤害，词条每级再 +6%
                let shotRecipe = finalRecipe;
                const isLateBurst = extraShots >= 2 && i > extraShots / 2;
                const lateMult = (isLateBurst ? 1 + mcLateBurstBonus : 1) * (1 + 0.06 * mcAffixLv);
                const isFinisher = mcFinisherShot && i === extraShots;
                if (lateMult > 1 || isFinisher) {
                    const baseShotDmg = Number(finalRecipe.damage) || 0;
                    if (baseShotDmg > 0) {
                        shotRecipe = {
                            ...finalRecipe,
                            damage: baseShotDmg * lateMult * (isFinisher ? 1.5 : 1),
                        };
                    }
                }
                if (!this.suppressCombatEffects && !this.isShowcaseSandbox) {
            const recoilAngle = Math.atan2(Number(fireVel?.y) || -1, Number(fireVel?.x) || 0);
            this._cannonRecoil = Math.min(15, (this._cannonRecoil || 0) + 11);
            this._cannonBrakeFlashAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            this._cannonRecoilDir = { x: Math.cos(recoilAngle), y: Math.sin(recoilAngle) };
        }

        this.burstQueue.push({
                    delay: i * multicastDelayStep,
                    x: fireOrigin ? fireOrigin.x : undefined,
                    y: fireOrigin ? fireOrigin.y : undefined,
                    vel: fireVel,
                    recipe: shotRecipe,
                    slotIndex: shotRecipe.slotIndex,
                    shotId: shotId,
                    isLast: isLastInBurst
                });
            }
        }
    },

    /**
     * @method combat_calcContinuousLaserPlan
     * @description [v12.0] 计算激光持续高频照射计划：
     *   - extraShots = Math.max(0, Math.floor(recipe.multicast || 0))
     *   - totalHits = 1 + extraShots
     *   - durationSec = 0.38 + Math.min(0.42, extraShots * 0.08)
     *   - 高频脉冲间隔 65–85ms（~4.0–5.1帧），超大连射时自动压缩以确保全部 totalHits 次脉冲完整结算
     */
    combat_calcContinuousLaserPlan(recipe = {}) {
        const extraShots = Math.max(0, Math.floor(Number(recipe?.multicast) || 0));
        const irradiationFx = !!(this.activeRunewordEffects && this.activeRunewordEffects['irradiation']);
        const blazingBeamFx = !!(this.activeRunewordEffects && this.activeRunewordEffects['blazing_beam']);
        const origExtra = Math.max(0, Math.floor(Number(recipe?._originalMulticast) || 0));
        const effectiveExtra = (irradiationFx || blazingBeamFx) ? Math.max(extraShots, origExtra) : extraShots;
        const totalHits = 1 + effectiveExtra;
        const durationSec = 0.38 + Math.min(0.42, effectiveExtra * 0.08);
        const totalDurationFrames = Math.max(22, Math.round(durationSec * 60));
        let pulseIntervalMs = 75;
        if (effectiveExtra > 0) {
            const usableMs = Math.max(120, durationSec * 1000 - 65);
            const idealMs = usableMs / effectiveExtra;
            pulseIntervalMs = idealMs < 65
                ? Math.max(24, idealMs)
                : Math.min(85, Math.max(65, idealMs));
        }
        const tickIntervalFrames = Math.max(1.5, (pulseIntervalMs / 1000) * 60);
        const tickScaleInfo = calcLaserContinuousTickScale(effectiveExtra);
        return {
            extraShots: effectiveExtra,
            totalHits,
            durationSec,
            totalDurationFrames,
            pulseIntervalMs,
            tickIntervalFrames,
            perPulseDamageScale: tickScaleInfo.perPulseDamageScale,
            isContinuous: effectiveExtra > 0 || irradiationFx || blazingBeamFx,
        };
    },

/**
     * @method combat_laser_fire
     * @description 发射激光束，进行射线检测、穿透伤害和折射处理。
     *
     *   折射机制（Refraction）：
     *     - 激光击中普通敌人后，有概率触发折射，消耗 1 层 bounce 属性。
     *     - 折射光线从命中点出发，指向折射搜寻半径内的随机敌人。
     *     - 折射光线继承剩余长度，伤害和宽度按配置系数衰减。
     *     - 采用队列（BFS）而非递归，避免栈溢出，并受最大折射总次数限制。
     *
     * @param {number} startX - 激光起点 X
     * @param {number} startY - 激光起点 Y
     * @param {Vec2} vel - 初始速度向量（用于确定方向）
     * @param {Object} recipe - 子弹配方
     * @param {string|null} shotId - 本次发射的统计 ID
     */
    /**
     * @param {boolean} [isTickFire=false] - 是否是由持续照射状态机的 tick 触发。
     *   true：状态机 tick，执行完整伤害计算。
     *   false：首次发射或 burstQueue 额外连射。在照射持续模式下，首次发射执行伤害，额外连射跳过伤害。
     */
    // @section:laser_ray_cast - 激光射线投射与穿透检测
    combat_laser_fire(startX, startY, vel, recipe, shotId = null, isTickFire = false) {
        const random = this.combatRandom || Math.random;
        const showEffects = !this.suppressCombatEffects;
        const isSandbox = !!this.isShowcaseSandbox;
        const playGlobalAudio = showEffects && !isSandbox;
        const velVec = (vel && typeof vel.norm === 'function')
            ? vel
            : new Vec2(Number(vel?.x) || 0, Number(vel?.y) || -1);

        // [v12.0] 防御旧调用点残留的额外连射队列项：同一 shotId 已进入持续高频照射后直接跳过
        if (!isTickFire && this._continuousLaserFiring && this._continuousLaserState) {
            const existingState = this._continuousLaserState;
            if (existingState.elapsedFrames > 0 && existingState.shotId === shotId) {
                return;
            }
            if (existingState.shotId !== shotId) {
                if (Array.isArray(existingState.activeBeams)) {
                    existingState.activeBeams.forEach(b => { b.decay = 0.25; b.startFadeOut(); });
                }
                this._continuousLaserFiring = false;
                this._continuousLaserState = null;
            }
        }

        // 持续照射的计时伤害不是一次新的玩家射击。
        const chargeShotId = isTickFire ? null : shotId;

        // ─────────────────────────────────────────────────────────────────
        // [v12.0 激光连射 → 单道高能持续高频照射]
        // 当存在连射（extraShots = Math.max(0, floor(recipe.multicast || 0)) >= 1）
        // 或激活 irradiation / blazing_beam 词条时，启动持续高频照射状态机：
        //   - 总时长：0.38s + Math.min(0.42s, extraShots * 0.08s)
        //   - 高频脉冲：65–85ms 间隔，共 1 + extraShots 次完整照射/折射/元素伤害判定
        // ─────────────────────────────────────────────────────────────────
        const plan = typeof this.combat_calcContinuousLaserPlan === 'function'
            ? this.combat_calcContinuousLaserPlan(recipe)
            : {
                extraShots: Math.max(0, Math.floor(Number(recipe?.multicast) || 0)),
                totalHits: 1 + Math.max(0, Math.floor(Number(recipe?.multicast) || 0)),
                durationSec: 0.38,
                totalDurationFrames: 23,
                pulseIntervalMs: 75,
                tickIntervalFrames: 4.5,
                perPulseDamageScale: 1.0,
                isContinuous: false,
            };

        if (CONFIG.debug) {
            console.log(`[LASER_FIRE] isTickFire=${isTickFire} continuous=${plan.isContinuous} extraShots=${plan.extraShots} totalHits=${plan.totalHits} dur=${plan.durationSec.toFixed(2)}s`);
        }

        let startedContinuousNow = false;
        if (plan.isContinuous && !this._continuousLaserFiring && !isTickFire) {
            this._continuousLaserFiring = true;
            startedContinuousNow = true;
            const hasReservedShotStat = !!(shotId !== null && this.shotDamageMap?.has(shotId));
            if (hasReservedShotStat) {
                this.shotDamageMap.get(shotId).projectileCount++;
            }
            this._continuousLaserState = {
                startX,
                startY,
                vel: velVec,
                recipe,
                emitters: [{ startX, startY, vel: velVec, recipe }],
                tickFrames: 0,
                tickInterval: plan.tickIntervalFrames,
                pulseIntervalMs: plan.pulseIntervalMs,
                totalDuration: plan.totalDurationFrames,
                durationSec: plan.durationSec,
                totalHits: plan.totalHits,
                pulsesFired: 1,
                perPulseDamageScale: plan.perPulseDamageScale,
                elapsedFrames: 0,
                pulseFlash: 1.0,
                sparkCooldown: 0,
                shotId,
                hasReservedShotStat,
                lastHitEnemy: null,
                lastImpactPoints: [],
                activeBeams: [],
            };
        } else if (!isTickFire && this._continuousLaserFiring && this._continuousLaserState && this._continuousLaserState.elapsedFrames === 0) {
            // 同帧散射激光副束注册到持续照射发射器列表，随主束同步高频脉冲
            this._continuousLaserState.emitters.push({ startX, startY, vel: velVec, recipe });
        }

        const isContinuousMode = !!this._continuousLaserFiring;
        const contState = isContinuousMode ? this._continuousLaserState : null;

        // [统计] 非持续模式按单发即时统计；持续模式在状态机启动时占位、结束时统一结算
        if (!isContinuousMode && shotId !== null && this.shotDamageMap?.has(shotId)) {
            this.shotDamageMap.get(shotId).projectileCount++;
        }

        // [v12.0] 高连射持续脉冲应用防爆单脉冲缩放（extraShots <= 2 时为 1.0）
        const pulseScale = (isContinuousMode && contState && contState.perPulseDamageScale < 1)
            ? contState.perPulseDamageScale
            : 1.0;
        const share = recipe._scatterPairMainDamageScale == null ? 1 : recipe._scatterInheritRatio;
        const effectiveRecipe = pulseScale < 1
            ? { ...recipe, damage: Math.max(1, (Number(recipe.damage) || 1) / share * pulseScale) * share }
            : recipe;

        // --- 1. 参数计算 ---
        this.isVisualEffectActive = true;
        if (!this.suppressCombatEffects && !this.isShowcaseSandbox) {
            const recoilAngle = Math.atan2(velVec.y, velVec.x);
            this._cannonRecoil = Math.min(15, (this._cannonRecoil || 0) + (isTickFire ? 7 : 11));
            this._cannonBrakeFlashAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            this._cannonRecoilDir = { x: Math.cos(recoilAngle), y: Math.sin(recoilAngle) };
        }
        const toFiniteNumber = (value, fallback = 0) => {
            const numeric = Number(value);
            return Number.isFinite(numeric) ? numeric : fallback;
        };
        let pierceLevel = Math.max(0, toFiniteNumber(recipe.pierce, 0));
        if (pierceLevel > 0 && hasRelic(this, 'tactical_kit_pierce')) pierceLevel++;
        // [射程] 基础 500 * 1.35 + 每层穿透 250 (决定光线能跑多远)
        const maxLen = (500 * 1.35) + (pierceLevel * 250) + (CONFIG.gameplay.laserLengthBonus || 0)
            + getCampaignModifier(this, 'laser_focus');

        // [粗细] 基础 3px + 每层激光 4px + 爆破加成 (决定光线视觉宽度)
        // @perf-impact: widen the same beam geometry used by collision, no additional render pass.
        const mainWidth = getLaserBeamWidth(recipe) * laserWidthMult(this);

        // [颜色] 优先级：元素 > 爆破 > 默认青蓝
        let color = '#38bdf8';
        if (effectiveRecipe.pyro > 0) color = '#f97316';
        else if (effectiveRecipe.cryo > 0) color = '#06b6d4';
        else if (effectiveRecipe.lightning > 0) color = '#d8b4fe';
        else if (effectiveRecipe.venom > 0) color = '#4ade80';
        else if (effectiveRecipe.explosive) color = '#ef4444';

        // --- 2. 队列式射线处理（主射线 + 折射链）---
        // 已命中敌人集合：整条折射链共享，防止同一敌人被重复折射
        const hitEnemiesSet = new Set();
        const impactPoints = [];
        // 最大折射总次数限制（防止极端情况导致性能问题）
        const maxRefractionTotal = CONFIG.gameplay.laserRefractionMaxTotal || 14;
        let refractionCount = 0;
        // 同一束的所有墙撞和折射共用一次预算，分支不能复制剩余次数。
        let bouncesLeft = Math.min(PHYSICAL_ATTR_CAPS.bounce, readCappedAttrLayers(effectiveRecipe, 'bounce'));
        if (bouncesLeft > 0 && hasRelic(this, 'surge_bounce')) bouncesLeft += 2;
        const bounceBudget = bouncesLeft;

        // 所有射线的路径点集合，用于批量绘制
        // 每条折射光线单独绘制，以支持不同宽度
        const beamsToRender = [];
        const terrainHits = this.crystalTerrains?.length ? new Set() : null;

        // 初始化任务队列：主射线
        const laserQueue = [{
            startPos: new Vec2(startX, startY),
            dir: velVec.norm(),
            remainLen: maxLen,
            recipe: effectiveRecipe,
            width: mainWidth,
            isMain: true,
            refractionDepth: 0   // 主射线深度为 0
        }];

        // [v12.0] 绑定当前激光 shotId 上下文，确保单发与持续高频脉冲伤害均准确归入 shotDamageMap
        const prevActiveLaserShotId = this._activeLaserShotId;
        this._activeLaserShotId = shotId;
        try {
        while (laserQueue.length > 0) {
            const task = laserQueue.shift();
            let { startPos, dir, remainLen, recipe: taskRecipe, width, isMain, refractionDepth = 0 } = task;

            let points = [startPos];
            let currPos = startPos;
            let currDir = dir;

// @section:laser_hit_processing - 激光命中处理与连锁反应

            // 单条射线的射线追踪循环
            while (remainLen > 0) {
                // A. 寻找最近的反射面（墙壁或护盾敌人）
                const hitResult = this.combat_laser_castRay(currPos, currDir, remainLen, width / 2);

                // B. 结算这一段路径
                const segmentLen = hitResult.dist;
                const nextPos = currPos.add(currDir.mult(segmentLen));

                // One damage event per terrain per pulse, including reflected and refracted segments.
                if (terrainHits) {
                    for (const { terrain } of resolveLaserTerrainRay(this, currPos, currDir, segmentLen)) {
                        if (terrainHits.has(terrain)) continue;
                        terrainHits.add(terrain);
                        const beam = { config: { ...taskRecipe, isLaser: true }, primaryAttr: 'laser' };
                        if (this.phase_resolveCrystalTerrainHit) this.phase_resolveCrystalTerrainHit(beam, terrain);
                        else resolveProjectileTerrainHit(this, beam, terrain);
                    }
                }

                // C. 伤害路径上的普通敌人，并尝试触发折射
                const skipDmg = false;
                if (refractionCount < maxRefractionTotal) {
                    const penetrationResult = this.combat_laser_processPenetration(
                        currPos, nextPos, taskRecipe,
                        remainLen, bouncesLeft, hitEnemiesSet, width, refractionDepth, skipDmg, chargeShotId, bounceBudget - bouncesLeft
                    );
                    // 接收折射任务并加入队列
                    if (penetrationResult.refractionTasks && penetrationResult.refractionTasks.length > 0) {
                        for (const rfTask of penetrationResult.refractionTasks) {
                            if (refractionCount < maxRefractionTotal) {
                                laserQueue.push(rfTask);
                                refractionCount++;
                            }
                        }
                        // 同步更新当前射线的剩余反弹次数
                        bouncesLeft = penetrationResult.bouncesLeft;
                    }
                } else {
                    // 已达折射上限，仅处理穿透伤害，不再生成折射
                    this.combat_laser_processPenetration(
                        currPos, nextPos, taskRecipe,
                        0, 0, hitEnemiesSet, width, refractionDepth, skipDmg, chargeShotId, bounceBudget - bouncesLeft
                    );
                }

                // 记录路径点
                points.push(nextPos);
                remainLen -= segmentLen;
                currPos = nextPos;

                // D. 处理撞击结果（墙壁/护盾镜面反射，仍消耗 bounce）
                if (hitResult.hitType === 'none') {
                    break;
                } else {
                    if (bouncesLeft <= 0) {
                        // 反弹次数耗尽，光线终止
                        this.spawn_createParticle(nextPos.x, nextPos.y, color, 'spark');
                        impactPoints.push({ x: nextPos.x, y: nextPos.y, color });
                        break;
                    }
                    bouncesLeft--;

                    if (hitResult.hitType === 'wall') {
                        if (playGlobalAudio) audio.playHit('bounce');
                        this.spawn_createParticle(nextPos.x, nextPos.y, color, 'spark');
                        impactPoints.push({ x: nextPos.x, y: nextPos.y, color });
                    } else if (hitResult.hitType === 'shield') {
                        if (playGlobalAudio) audio.playHit('bounce');
                        this.spawn_createParticle(nextPos.x, nextPos.y, '#3b82f6', 'spark');
                        impactPoints.push({ x: nextPos.x, y: nextPos.y, color: '#3b82f6' });
                    } else if (hitResult.hitType === 'prism') {
                        // The incoming segment already settled damage on this reflecting surface.
                        if (playGlobalAudio) audio.playHit('bounce');
                        // 折光七色粒子
                        const prismCols = ['#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#facc15'];
                        for (let i = 0; i < 4; i++) {
                            this.spawn_createParticle(nextPos.x, nextPos.y, prismCols[Math.floor(random() * prismCols.length)], 'spark');
                        }
                        impactPoints.push({ x: nextPos.x, y: nextPos.y, color: '#fde047' });
                    }

                    // 镜面反射方向
                    if (hitResult.normal === 'x') currDir = new Vec2(-currDir.x, currDir.y);
                    else if (hitResult.normal === 'y') currDir = new Vec2(currDir.x, -currDir.y);
                    else currDir = currDir.sub(hitResult.normal.mult(2 * currDir.dot(hitResult.normal))).norm();
                    // Advance off the surface before testing the next segment at the reflected angle.
                    currPos = nextPos.add(currDir.mult(0.01));
                }
            }

            // 收集本条射线的绘制信息
            beamsToRender.push({ points, width, isMain });
        }
        } finally {
            this._activeLaserShotId = prevActiveLaserShotId;
        }

        // [v12.0] 持续照射命中点溅射烧灼火花（同步给状态机，在脉冲间隙也保持灼烧火花）
        for (const enemy of hitEnemiesSet) {
            if (!enemy?.pos) continue;
            impactPoints.push({ x: enemy.pos.x, y: enemy.pos.y, color });
            if (isContinuousMode && showEffects) {
                this.spawn_createParticle(enemy.pos.x, enemy.pos.y, '#ffffff', 'spark');
                this.spawn_createParticle(enemy.pos.x, enemy.pos.y, color, 'spark');
            }
        }
        if (isContinuousMode && contState && impactPoints.length > 0) {
            contState.lastImpactPoints.push(...impactPoints.slice(0, 6));
            if (contState.lastImpactPoints.length > 10) {
                contState.lastImpactPoints.length = 10;
            }
        }

        // --- 3. 生成视觉与音效 ---
        // 绘制所有射线（主射线 + 折射链）
        // @section:laser_visual_beam - 激光光束视觉渲染
        const newBeams = [];
        for (const beam of beamsToRender) {
            // 折射光线颜色略微偏绿（混入 bounce 属性的绿色），主射线保持原色
            const beamColor = beam.isMain ? color : this._laser_blendRefractionColor(color);
            if (!showEffects) {
                this.combat_onLaserBeam?.(beam.points, beam.width, beamColor, recipe._laserEmitterId);
                continue;
            }
            const laserBeam = new LaserBeam(beam.points, beam.width, beamColor, isContinuousMode);
            laserBeam.emitterId = recipe._laserEmitterId;
            // 扩展实例属性（不改 src/entities.js），供持续高频照射脉动核心宽度
            laserBeam._baseInitialWidth = beam.width;
            laserBeam._isContinuousMulticast = isContinuousMode;
            const pushed = this.spawn_pushParticleWithLimit(laserBeam);
            if (isContinuousMode && pushed) newBeams.push(laserBeam);
        }
        if (isContinuousMode && contState && newBeams.length > 0) {
            if (startedContinuousNow) {
                contState.activeBeams = newBeams;
            } else {
                contState.activeBeams.push(...newBeams);
            }
        }

        // @section:laser_audio - 激光束发射音效（首帧厚重起束 + 持续高频脉冲滋滋声）
        if (playGlobalAudio) {
            if (isTickFire) {
                const tickPitch = Math.max(180, 960 - mainWidth * 16 + ((contState?.pulsesFired || 1) * 32));
                audio.playTone(tickPitch, 'triangle', 0.045, 0.085);
            } else {
                audio.playTone(Math.max(100, 800 - mainWidth * 20), 'sawtooth', 0.14, 0.18 + mainWidth * 0.008);
            }
        }
        // 非持续单发模式使用紧凑帧计数淡出
        if (!isContinuousMode) {
            this._laserFadeOutFrames = 18; // ~300ms 紧凑收束
        }

        // [统计] 非持续单发模式即时结算；持续模式留待 combat_continuousLaser_update 结束时统一冲刷
        if (!isContinuousMode && shotId !== null && this.shotDamageMap?.has(shotId)) {
            const shotStats = this.shotDamageMap.get(shotId);
            shotStats.destroyedCount++;
            if (shotStats.destroyedCount >= shotStats.projectileCount && shotStats.total > 0) {
                this.shotDamageHistory.push({
                    total: shotStats.total,
                    byAttr: { ...shotStats.byAttr }
                });
                if (this.shotDamageHistory.length > 10) this.shotDamageHistory.shift();
                this.ui_updateDamageStats();
                this.shotDamageMap.delete(shotId);
            }
        }
    },

    /**
     * @method combat_continuousLaser_update
     * @description 持续照射状态机的每帧驱动函数。
     *   由 game_phase.js 的 combat update 循环调用。
     *   每 0.5s（30帧）重新执行一次 combat_laser_fire 进行伤害计算和视觉刷新。
     *   持续 3s 后自动结束，清理状态并释放 isVisualEffectActive。
     *   触发条件：irradiation 词条（持续照射累积伤害）或 blazing_beam 词条（持续升温）激活时启动。
     * @param {number} timeScale - 当前帧时间缩放（通常为 1）
     */
    /**
     * @method combat_triggerFrostNova
     * @description 在指定位置触发一次冰霜新星：对范围内敌人造成冰属性伤害与降温，
     *   并按敌人当前冻结概率进行链式触发（每次链式触发概率减半，避免无限链）。
     * @param {Vec2} centerPos - 新星中心位置
     * @param {Object} sourceConfig - 触发源配方（用于计算 novaDmg = damage * damageRatio）
     * @param {Object} novaParams - 来自 frost_nova 词条的 effectiveParams（radius/tempDrop/damageRatio）
     * @param {number} probMult - 链式触发概率倍率（每次链式调用减半，初始 = 1.0）
     * @param {number} chainDepth - 当前链深度，仅用于安全限制，避免极端递归
     */
    combat_triggerFrostNova(centerPos, sourceConfig, novaParams, probMult = 1.0, chainDepth = 0) {
        const random = this.combatRandom || Math.random;
        if (!centerPos || !novaParams) return;
        if (chainDepth > 8) return; // 安全上限，防止极端情况下无限递归

        const novaRadius = novaParams.radius || 80;
        const tempDrop = novaParams.tempDrop || 10;
        const damageRatio = novaParams.damageRatio || 0.30;
        const baseDmg = (sourceConfig && sourceConfig.damage) || 0;
        const novaDmg = Math.max(1, Math.floor(baseDmg * damageRatio));

        // 视觉特效：冰蓝冲击波
        this.spawn_createShockwave(centerPos.x, centerPos.y, '#06b6d4');
        for (let i = 0; i < 8; i++) {
            this.spawn_createParticle(centerPos.x, centerPos.y, '#a5f3fc', 'shard');
        }

        // 收集本次将链式触发的命中点（先扫描完再触发，避免遍历期间敌人状态被反复改写）
        const chainPositions = [];

        this.enemies.forEach(ne => {
            if (!ne.active) return;
            if (centerPos.dist(ne.pos) >= novaRadius) return;

            ne.applyTemp(-tempDrop);
            ne._cryoHitThisRound = true;

            if (novaDmg > 0) {
                const novaResult = ne.takeDamage(novaDmg * frozenHitMult(this, ne));
                const novaHpDamage = novaResult.hpDamage ?? novaResult.actualDamage ?? 0;
                this.combat_recordDamage(novaHpDamage, 'cryo', 'main', null);
                if (novaResult.killed) {
                    this.combat_finalizeEnemyKill(ne, novaHpDamage);
                }
            }

            // 按敌人当前冻结概率进行链式触发；每次链式调用概率倍率减半
            const freezeChancePct = Math.min(100, Math.abs(ne.temp || 0)) / 2; // 0~50（百分比）
            const chainProb = (freezeChancePct / 100) * probMult;
            if (chainProb > 0 && random() < chainProb) {
                chainPositions.push(new Vec2(ne.pos.x, ne.pos.y));
            }
        });

        if (typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(centerPos.x, centerPos.y - 20, '❄️ 冰霜新星', '#a5f3fc');
        }

        // 链式触发（每次概率减半），独立 sourceConfig，伤害基数沿用原始 baseDmg
        chainPositions.forEach(p => {
            this.combat_triggerFrostNova(p, sourceConfig, novaParams, probMult * 0.5, chainDepth + 1);
        });
    },

    // --- [修复] 剑刃风暴定期更新逻辑 ---
    combat_bladeStorm_update(timeScale) {
        const random = this.combatRandom || Math.random;
        const bladeStormFx = this.activeRunewordEffects && this.activeRunewordEffects['blade_storm'];
        if (!bladeStormFx) { this._bladeStorm_killVortex(); this._bladeStormLingerTimer = null; return; }

        const radius = (bladeStormFx.params && bladeStormFx.params.radius) || 120;
        const damageRatio = (bladeStormFx.params && bladeStormFx.params.damageRatio) || 0.6;
        const interval = Math.max(0.1, (bladeStormFx.params && bladeStormFx.params.interval) || 0.5);

        // 寻找首个子弹：shotId 等于 _roundFirstShotId 且不是分裂副子弹的主子弹
        let targetProj = this._bladeStormProjectile;
        if (!targetProj || !targetProj.active || targetProj.destroyed) {
            targetProj = this.projectiles.find(p => p.shotId === this._roundFirstShotId && !p.isCopy);
            this._bladeStormProjectile = targetProj || null;
        }

        // 确定本帧风暴中心：子弹存活→跟随子弹；子弹消亡→停留在最后坐标 3 秒后淡出
        let cx, cy;
        if (targetProj) {
            cx = targetProj.pos.x; cy = targetProj.pos.y;
            this._bladeStormLastPos = { x: cx, y: cy };
            this._bladeStormBaseDmg = targetProj.config ? targetProj.config.damage : (this._bladeStormBaseDmg || 2);
            this._bladeStormLingerTimer = null; // 子弹还在，不进入停留倒计时
        } else {
            // 子弹已消亡：若没有可停留的剑群或丢失坐标，直接收起
            if (!this._bladeStormVortexFx || !this._bladeStormLastPos) { this._bladeStorm_killVortex(); return; }
            if (this._bladeStormLingerTimer == null) this._bladeStormLingerTimer = 180; // 3 秒 = 180 帧
            this._bladeStormLingerTimer -= timeScale;
            cx = this._bladeStormLastPos.x; cy = this._bladeStormLastPos.y;
            if (this._bladeStormLingerTimer <= 0) { this._bladeStorm_killVortex(); this._bladeStormLingerTimer = null; return; }
        }

        // === 持续型剑刃风暴特效：环绕风暴中心、持续旋转的流光剑群（每帧跟随中心） ===
        if (!this._bladeStormVortexFx || !this._bladeStormVortexFx.active) {
            const fx = new BladeStormVortex(cx, cy, radius);
            this._bladeStormVortexFx = this.spawn_pushParticleWithLimit(fx) ? fx : null;
        }
        if (this._bladeStormVortexFx) {
            this._bladeStormVortexFx.setCenter(cx, cy);
        }

        this._bladeStormTimer = (this._bladeStormTimer || 0) + timeScale;
        // 60帧 = 1秒（停留期间在停留点同样持续造成斩击伤害）
        if (this._bladeStormTimer >= interval * 60) {
            this._bladeStormTimer = 0;

            const baseDmg = this._bladeStormBaseDmg || 2;
            const slashDmg = Math.ceil(baseDmg * damageRatio);
            const STORM_COLOR = '#7dd3fc'; // 钢冷青：与风属性翠绿 #34d399 区分
            const shotId = targetProj ? targetProj.shotId : this._roundFirstShotId;

            let hitAny = false;
            this.enemies.forEach(e => {
                if (!e.active) return;
                if (Math.hypot(e.pos.x - cx, e.pos.y - cy) < radius) {
                    const slashResult = e.takeDamage(slashDmg * frozenHitMult(this, e));
                    const slashHpDamage = slashResult.hpDamage ?? slashResult.actualDamage ?? 0;
                    this.combat_recordDamage(slashHpDamage, 'wind', 'main', shotId);
                    // [修复] 去掉伤害跳字，改为纯视觉特效

                    // === 敌人受击斩击光效（SlashEffect 梭形光束） ===
                    const slashAngle = random() * Math.PI * 2;
                    const slashLen = 40 + random() * 20;
                    this.spawn_pushParticleWithLimit(new SlashEffect(e.pos.x, e.pos.y, slashAngle, slashLen, STORM_COLOR));

                    // === 剑痕残留（短暂消逝的斜线刀痕） ===
                    this.spawn_pushParticleWithLimit(new SwordScar(e.pos.x, e.pos.y, STORM_COLOR));

                    hitAny = true;
                }
            });

            // 触发时在风暴中心额外加一道斩击光效（无论是否命中敌人）
            if (hitAny) {
                const angle = random() * Math.PI * 2;
                this.spawn_pushParticleWithLimit(new SlashAnim(cx, cy, angle, 0.4, STORM_COLOR));
            }
        }
    },

    // 收起剑刃风暴剑群：淡出并解除引用（停留结束 / 词条失效时调用）
    _bladeStorm_killVortex() {
        if (this._bladeStormVortexFx) {
            if (typeof this._bladeStormVortexFx.fadeOut === 'function') this._bladeStormVortexFx.fadeOut();
            this._bladeStormVortexFx = null;
        }
    },

    combat_continuousLaser_update(timeScale = 1) {
        const ts = Number.isFinite(timeScale) ? Math.max(0, timeScale) : 1;
        // [修复] 处理激光淡出等待帧计数（替代 setTimeout，避免回合切换后异步清理失效）
        if (this._laserFadeOutFrames > 0) {
            this._laserFadeOutFrames -= ts;
            if (this._laserFadeOutFrames <= 0) {
                this._laserFadeOutFrames = 0;
                this.isVisualEffectActive = false;
            }
        }
        if (!this._continuousLaserFiring || !this._continuousLaserState) return;

        const state = this._continuousLaserState;
        const emitters = (Array.isArray(state.emitters) && state.emitters.length > 0)
            ? state.emitters
            : [{ startX: state.startX, startY: state.startY, vel: state.vel, recipe: state.recipe }];
        const totalHits = Math.max(1, Number(state.totalHits) || 1);
        const tickInterval = Math.max(1.5, Number(state.tickInterval) || 4.5);

        state.elapsedFrames += ts;
        state.tickFrames += ts;
        state.pulseFlash = Math.max(0, (state.pulseFlash || 0) - 0.24 * ts);

        // 维持 isVisualEffectActive 为 true（阻止回合结束判定）
        this.isVisualEffectActive = true;

        const fireNextPulse = () => {
            state.pulsesFired = (state.pulsesFired || 1) + 1;
            state.pulseFlash = 1.0;
            state.lastImpactPoints = [];
            if (Array.isArray(state.activeBeams)) {
                state.activeBeams.forEach(b => {
                    b.decay = 0.28;
                    if (typeof b.startFadeOut === 'function') b.startFadeOut();
                    b.decay = 0.28;
                });
            }
            state.activeBeams = [];
            for (const em of emitters) {
                this.combat_laser_fire(em.startX, em.startY, em.vel, em.recipe, state.shotId, true);
            }
        };

        // 1. 高频脉冲结算：while 循环保证高倍速（2x/3x）下不丢任何一次脉冲伤害
        while ((state.pulsesFired || 1) < totalHits && state.tickFrames >= tickInterval) {
            state.tickFrames -= tickInterval;
            fireNextPulse();
        }

        // 2. 持续照射期间：光束核心高频脉动增亮 + 命中点持续溅射火花
        if (Array.isArray(state.activeBeams) && state.activeBeams.length > 0) {
            const pulseWave = 0.88 + 0.30 * Math.abs(Math.sin(state.elapsedFrames * 0.85)) + (state.pulseFlash || 0) * 0.42;
            const pulseLife = Math.min(1.0, 0.86 + (state.pulseFlash || 0) * 0.14);
            for (const b of state.activeBeams) {
                if (!b || b.life <= 0) continue;
                const baseW = b._baseInitialWidth || b.initialWidth || b.width || 6;
                b.initialWidth = baseW * pulseWave;
                b.life = pulseLife;
            }
        }
        if (!this.suppressCombatEffects && Array.isArray(state.lastImpactPoints) && state.lastImpactPoints.length > 0) {
            state.sparkCooldown = (state.sparkCooldown || 0) - ts;
            if (state.sparkCooldown <= 0) {
                state.sparkCooldown = 2.0;
                const random = this.combatRandom || Math.random;
                const count = Math.min(2, state.lastImpactPoints.length);
                for (let k = 0; k < count; k++) {
                    const pt = state.lastImpactPoints[Math.floor(random() * state.lastImpactPoints.length)];
                    if (pt && typeof this.spawn_createParticle === 'function') {
                        this.spawn_createParticle(
                            pt.x + (random() - 0.5) * 10,
                            pt.y + (random() - 0.5) * 10,
                            k === 0 ? '#ffffff' : (pt.color || '#38bdf8'),
                            'spark'
                        );
                    }
                }
            }
        }

        // 3. 持续时间结束：补齐任何未触发脉冲（确保精确 1 + extraShots 次）→ 干脆淡出 → 冲刷伤害统计
        if (state.elapsedFrames >= state.totalDuration) {
            while ((state.pulsesFired || 1) < totalHits) {
                fireNextPulse();
            }
            if (Array.isArray(state.activeBeams)) {
                state.activeBeams.forEach(b => {
                    if (typeof b.startFadeOut === 'function') b.startFadeOut();
                    b.decay = 0.14;
                });
            }
            const finishedShotId = state.shotId;
            const hadReserved = !!state.hasReservedShotStat;
            this._continuousLaserFiring = false;
            this._continuousLaserState = null;
            // 重置所有敌人的照射叠加层数
            (this.enemies || []).forEach(e => { if (e && e._irradiationStacks) e._irradiationStacks = 0; });
            // 统一冲刷本次持续激光的整发伤害统计
            if (hadReserved && finishedShotId !== null && this.shotDamageMap?.has(finishedShotId)) {
                const shotStats = this.shotDamageMap.get(finishedShotId);
                shotStats.destroyedCount++;
                if (shotStats.destroyedCount >= shotStats.projectileCount && shotStats.total > 0) {
                    this.shotDamageHistory.push({
                        total: shotStats.total,
                        byAttr: { ...shotStats.byAttr }
                    });
                    if (this.shotDamageHistory.length > 10) this.shotDamageHistory.shift();
                    this.ui_updateDamageStats?.();
                    this.shotDamageMap.delete(finishedShotId);
                }
            }
            this._laserFadeOutFrames = 10; // ~165ms 干脆收尾
        }
    },

    /**
     * @method _laser_blendRefractionColor
     * @description 将激光颜色与折射绿色（bounce 属性色）混合，用于区分折射光线。
     *   混合比例：原色 70% + 绿色 30%，保持视觉辨识度的同时体现折射特性。
     * @param {string} baseColor - 原始激光颜色（hex 格式）
     * @returns {string} 混合后的颜色（hex 格式）
     */
    _laser_blendRefractionColor(baseColor) {
        // 将 hex 颜色解析为 RGB
        const parseHex = (hex) => {
            const h = hex.replace('#', '');
            return [
                parseInt(h.substring(0, 2), 16),
                parseInt(h.substring(2, 4), 16),
                parseInt(h.substring(4, 6), 16)
            ];
        };
        const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
        try {
            const [r1, g1, b1] = parseHex(baseColor);
            // 折射绿色（bounce 属性颜色 #22c55e）
            const [r2, g2, b2] = [34, 197, 94];
            return toHex(r1 * 0.7 + r2 * 0.3, g1 * 0.7 + g2 * 0.3, b1 * 0.7 + b2 * 0.3);
        } catch (e) {
            return baseColor;
        }
    },

    // [已迁移至 src/combat/collision.js] combat_laser_castRay
    // 激光射线检测（墙壁反射面 + 护盾敌人）—— 通过文件底部的 Object.assign(combat_system, CollisionSystem) 注入

    // [已迁移至 src/combat/collision.js] combat_laser_processPenetration
    // 激光穿透伤害处理（线段与敌人碰撞）—— 通过文件底部的 Object.assign(combat_system, CollisionSystem) 注入

/**
    /**
     * @method updateHitProgress
     * @description 更新命中进度条UI。
     * @param {number} val - **重要参数** 当前命中次数。
     * @param {number} target - **重要参数** 目标命中次数。
     */
    combat_updateHitProgress(val, target) {
        if (isCampaign100fMode(this)) {
            const bonus = getCampaignModifier(this, 'combo_mastery');
            const initial = Number(CONFIG.gameplay.initTriggerThreshold) || 15;
            const step = Number(CONFIG.gameplay.nextTriggerThresholdIncrease) || 8;
            // Thresholds advance in fixed steps. Recover the previous campaign offset
            // so a restored run or a new signal value does not apply it twice.
            const updateThreshold = value => {
                if (!Number.isFinite(value)) return value;
                const remainder = ((value - initial) % step + step) % step;
                if (remainder !== 0 && (step - remainder > 3 || !Number.isInteger(remainder))) return value;
                const previousBonus = remainder === 0 ? 0 : remainder - step;
                return Math.max(1, value - previousBonus + bonus);
            };
            this.persistentThreshold = updateThreshold(this.persistentThreshold);
            const sessions = new Set([...(this.gatheringSessions || []), this.currentSession]);
            for (const session of sessions) {
                if (session) session.nextTriggerThreshold = updateThreshold(session.nextTriggerThreshold);
            }
            target = updateThreshold(target);
        }
        // [Task 3.2] 改为 EventBus 事件，由 hud.js 监听并更新命中进度条 DOM
        eventBus.emit(EVENT_TYPES.UI_HIT_PROGRESS, { val, target });
    },

    // ==================== [v2 即时感重塑] 遗物回合开始钩子 ====================

    combat_grantSmugglerKillRune(enemy) {
        // The death-loot dispatcher also covers DoTs and chained kills outside combat_damageEnemy.
        if (enemy._smugglerRuneGranted || !(enemy.isElite || enemy.isBoss || enemy.type === 'elite' || enemy.type === 'boss')) return;
        if (!hasRelic(this, 'smuggler_chest_rare') || typeof this._grantRunesByRarity !== 'function') return;
        enemy._smugglerRuneGranted = true;
        this._grantRunesByRarity('rare', 1);
    },

    // phase_finalizeRound calls this after the round advances.
    relic_runRoundStartHooks() {
        if (!this.ownedRelics) return 0;
        const budget = CONFIG.performance[this.perfQualityLevel || 'high'];
        let cinematicDelayMs = 0;
        const round = this.round || 1;
        const barrierStacks = countRelic(this, 'guardian_barrier');
        if (barrierStacks) {
            const interval = barrierStacks >= 2 ? 2 : 3;
            const cap = 5 + (barrierStacks - 1) * 3;
            if (round % interval === 0 && (this.playerShield || 0) < cap) {
                this.playerShield = (this.playerShield || 0) + 1;
            }
        }
        if (round % 4 === 0 && hasRelic(this, 'smuggler_pouch_common')) {
            this._grantRunesByRarity?.('common', 1);
        }

        // --- 末日计时器 ---
        if (hasRelic(this, 'doomsday_timer')) {
            const candidates = (this.enemies || []).filter(e => e && e.active && e.hp > 0);
            if (candidates.length > 0) {
                const baseDelayMs = budget.relicCinematicDelayMs || 0;
                this._doomsdayTimerTriggerCount = (this._doomsdayTimerTriggerCount || 0) + 1;
                const maxRetriggerCount = 1 + Math.floor(this._doomsdayTimerTriggerCount / 5);
                const playDoomsdayStrike = (target, chainIndex = 0) => {
                    if (!target || !target.active || target.hp <= 0) return null;
                    const cx = target.pos.x;
                    const cy = target.pos.y;
                    const dmg = calcDoomsdayTimerDamage(this.round, target);
                    const result = target.takeDamage(dmg * frozenHitMult(this, target));
                    const hpDamage = result.hpDamage ?? result.actualDamage ?? 0;
                    cinematicDelayMs = Math.max(cinematicDelayMs, baseDelayMs);

                    // 末日时钟特效：深红/黑金主题，模拟倒计时归零（T-00）与钟面崩裂。
                    // [PixiJS 引擎重做] 旧版由「通用 Shockwave×3 + 散点 Particle」拼装，
                    // 现统一为专属 DoomsdayClockEffect 钟面演出（秒针归零 + 钟盘龟裂 + 三重终末钟声）。
                    // @perf-impact: 遗物回合开始动画（末日计时器）- 使用 doomsdayClockLimit 预算，单 Graphics 演出
                    if (typeof this.spawn_createDoomsdayClock === 'function') {
                        this.spawn_createDoomsdayClock(cx, cy, chainIndex);
                    } else if (typeof this.spawn_createShockwave === 'function') {
                        // 兜底：旧式三重冲击波（极端环境下钟面演出不可用时）
                        this.spawn_createShockwave(cx, cy, chainIndex > 0 ? '#f97316' : '#dc2626');
                        setTimeout(() => { if (this.spawn_createShockwave) this.spawn_createShockwave(cx, cy, '#facc15'); }, 120);
                        setTimeout(() => { if (this.spawn_createShockwave) this.spawn_createShockwave(cx, cy, '#4c1d95'); }, 240);
                    }
                    // 浮动文字：计时器/骷髅语义 + 伤害数值，暗红色强调末日感
                    if (typeof this.spawn_createFloatingText === 'function' && hpDamage > 0) {
                        const label = chainIndex > 0 ? `☠️ 末日回响 -${Math.ceil(hpDamage)}` : `☠️ 末日 -${Math.ceil(hpDamage)}`;
                        this.spawn_createFloatingText(cx, cy - 36, label, chainIndex > 0 ? '#f97316' : '#dc2626');
                    }

                    if (typeof this.spawn_createFloatingText === 'function') {
                        setTimeout(() => {
                            if (this.spawn_createFloatingText) this.spawn_createFloatingText(cx, cy - 64, chainIndex > 0 ? '回响 T-00' : 'T-00', '#facc15', 16);
                        }, 180);
                    }
                    if (typeof this.triggerScreenShakeAdvanced === 'function') {
                        this.triggerScreenShakeAdvanced(this.perfQualityLevel === 'low' ? 2 : 5, 18);
                    }

                    if (result && result.killed && typeof this.spawn_addScore === 'function') {
                        awardKillScore(this, target);
                    }
                    return result;
                };

                const target = candidates[Math.floor(Math.random() * candidates.length)];
                const result = playDoomsdayStrike(target, 0);
                if (result && result.killed) {
                    const retriggerDelayMs = Math.min(360, Math.max(120, Math.floor((baseDelayMs || 300) * 0.45)));
                    const availableRetriggers = Math.min(maxRetriggerCount, Math.max(0, candidates.length - 1));
                    cinematicDelayMs = Math.max(cinematicDelayMs, baseDelayMs + retriggerDelayMs * availableRetriggers);
                    const scheduleDoomsdayRetrigger = (usedRetriggers) => {
                        if (usedRetriggers >= maxRetriggerCount) return;
                        const remaining = (this.enemies || []).filter(e => e && e.active && e.hp > 0);
                        if (remaining.length === 0) return;
                        const retriggerTarget = remaining[Math.floor(Math.random() * remaining.length)];
                        setTimeout(() => {
                            const retriggerResult = playDoomsdayStrike(retriggerTarget, usedRetriggers + 1);
                            if (retriggerResult && retriggerResult.killed) {
                                scheduleDoomsdayRetrigger(usedRetriggers + 1);
                            }
                        }, retriggerDelayMs);
                    };
                    scheduleDoomsdayRetrigger(0);
                }
            }
        }

        // --- 回廊电弧（回合开始边界电弧） ---
        if (hasRelic(this, 'corridor_arc')) {
            const wallThreshold = 72; // 紧贴墙壁的像素阈值
            const ammo = this.ammoQueue || [];
            // 取前三颗子弹中基础伤害最高的值
            let maxDmg = 0;
            for (let i = 0; i < Math.min(3, ammo.length); i++) {
                if (ammo[i] && (ammo[i].damage || 0) > maxDmg) maxDmg = ammo[i].damage;
            }
            if (maxDmg <= 0) maxDmg = (this.round || 1); // 兜底：用回合数作为伤害
            const stacks = this.round || 1;
            const w = this.width || 720;
            let arcCount = 0;
            const maxArcCount = budget.relicCinematicBoltCount || 0;
            let sparksLeft = budget.relicCinematicSparkCount || 0;
            for (const e of (this.enemies || [])) {
                if (!e || !e.active || e.hp <= 0) continue;
                const nearLeft = e.pos.x <= wallThreshold;
                const nearRight = e.pos.x >= (w - wallThreshold);
                if (!nearLeft && !nearRight) continue;
                // @perf-impact: every wall target chains. Existing per-tier bolt and spark budgets still apply.
                cinematicDelayMs = Math.max(cinematicDelayMs, Math.min(700, budget.relicCinematicDelayMs || 0));
                const arcDmg = Math.max(1, Math.floor(stacks * maxDmg * 0.33));
                const result = e.takeDamage(arcDmg * frozenHitMult(this, e));
                if (typeof this.combat_lightning_triggerChain === 'function') {
                    this.combat_lightning_triggerChain(e, arcDmg, [], stacks, null, 1.0, false, { _guaranteedLightningChains: 1 });
                }
                const arcHpDamage = result.hpDamage ?? result.actualDamage ?? 0;
                if (typeof this.spawn_createFloatingText === 'function' && arcHpDamage > 0) {
                    this.spawn_createFloatingText(e.pos.x, e.pos.y - 18, `电弧 ${Math.ceil(arcHpDamage)}`, '#a78bfa');
                }
                if (Array.isArray(this.lightningBolts) && arcCount < maxArcCount && this.lightningBolts.length < (budget.lightningLimit || 0)) {
                    const sx = nearLeft ? 0 : w;
                    this.lightningBolts.push(new LightningBolt(sx, e.pos.y, e.pos.x, e.pos.y));
                    arcCount++;
                }
                const arcSparkCount = Math.min(sparksLeft, Math.max(2, Math.floor((budget.relicCinematicSparkCount || 0) / 3)));
                sparksLeft -= arcSparkCount;
                for (let i = 0; i < arcSparkCount; i++) {
                    if (typeof this.spawn_createParticle === 'function') {
                        this.spawn_createParticle(e.pos.x, e.pos.y, '#d8b4fe', 'spark');
                    }
                }
                if (result && result.killed && typeof this.spawn_addScore === 'function') {
                    awardKillScore(this, e);
                }
            }
            if (arcCount > 0 && typeof this.triggerScreenShakeAdvanced === 'function') {
                this.triggerScreenShakeAdvanced(this.perfQualityLevel === 'low' ? 1.5 : 3.5, 14);
            }
        }
        return cinematicDelayMs;
    },

    // ==================== 技能充能系统 ====================

    /**
     * @method combat_skillCharge_init
     * @description 初始化技能充能状态。
     *   - 持久条（actualValue）跨回合累积：每回合开始时保留，仅整局重置时清零。
     *   - 临时条（tempValue）每回合刷新：回合开始恒为 0，回合内衰减。
     * @param {boolean} preservePersistent - 为 true 时保留持久条（每回合战斗开始用），
     *   为 false 时清零所有充能（整局重置 / 进入试炼场用）。
     */
    combat_skillCharge_init(preservePersistent = false) {
        this.skillChargeActualValue = preservePersistent
            ? Math.max(0, Math.min(1, this.skillChargeActualValue || 0))
            : 0;
        this.skillChargeTempValue = 0;
        this.skillChargeLevel = 0;
        this.runeChargeCurrentRune = null;
        this.runeChargeCurrentLevel = 1;
        this.combat_skillCharge_syncLegacyState();
        this.combat_skillCharge_initUI();
        // [v15.4 · 05 §A.7] 玩家回合开始（每个战斗回合恰一次）：
        // 写 pin 快照 → 排空 τ → 02 回合态（银行兑换 / gainedThisRound 清零）
        if (preservePersistent && typeof this.combat_beginRound === 'function'
            && this._combatBeginRoundMarker !== this.round) {
            this._combatBeginRoundMarker = this.round;
            this.combat_beginRound();
        }
    },

    /**
     * @method combat_skillCharge_initUI
     * @description 初始化技能充能 UI（实际条 + 临时条）。
     *   发送当前持久条数值，使跨回合保留的持久条在回合开始时即可见。
     */
    combat_skillCharge_initUI() {
        const actualValue = Math.max(0, Math.min(1, this.skillChargeActualValue || 0));
        const tempValue = Math.max(0, Math.min(1 - actualValue, this.skillChargeTempValue || 0));
        const totalValue = Math.max(0, Math.min(1, actualValue + tempValue));
        eventBus.emit(EVENT_TYPES.UI_SKILL_CHARGE_INIT, {
            actualValue,
            tempValue,
            totalValue
        });
    },

    /**
     * @method combat_skillCharge_onHit
     * @description 子弹击中敌人时获得技能充能；临时条会衰减，实际条保留。
     * @param {number} hitX - 击中X坐标（保留参数，徽章已移除）
     * @param {number} hitY - 击中Y坐标
     * @param {boolean} isKill - 是否为击杀
     */
    combat_skillCharge_onHit(hitX, hitY, isKill = false, damageMetaOrSource = null) {
        // [v15.4 · 05 §A.5 I1] 技能来源伤害零充能（含管线内的同步击杀事件）
        if (this._skillOriginDamageActive === true || isSkillOriginDamage(damageMetaOrSource)) return 0;
        const gameplay = CONFIG.gameplay || {};
        const baseCharge = isKill
            ? (gameplay.skillChargeKillGain ?? 0.10)
            : (gameplay.skillChargeHitGain ?? 0.03);

        const roll = Math.random();
        let multiplier = 1;
        if (roll < 0.01) {
            multiplier = 8;
        } else if (roll < 0.05) {
            multiplier = 4;
        } else if (roll < 0.18) {
            multiplier = 2;
        }

        let chargeAmount = baseCharge * multiplier;

        // 技能充能遗物加成：保留旧 ID 以兼容存档，实际推进技能充能条。
        if (isKill && hasRelic(this, 'rune_resonance_core')) {
            chargeAmount += 0.15;
        }
        if (hasRelic(this, 'rune_siphon')) {
            chargeAmount += isKill ? 0.10 : 0.04;
        }

        this.combat_skillCharge_add(chargeAmount);
    },

    combat_skillCharge_awardFirstShotBonus() {
        if (this.phase !== 'combat' || this._shopChargeUsedRound === this.round) return;
        const bonus = (CONFIG.gameplay.skillChargeFirstShotBonus || 0) + getCampaignModifier(this, 'sp_regen');
        if (bonus <= 0) return;
        const result = this.sys_commitFirstShotCharge(bonus * this.combat_skillCharge_getRetainRatio());
        if (result === 'failed') return;
        this._shopChargeUsedRound = this.round;
        this._shopChargeShots = null;
        if (result === 'applied') this.combat_skillCharge_add(bonus);
    },

    combat_skillCharge_onShot() {
        const gain = CONFIG.gameplay?.skillChargeShotGain ?? 0.25;
        this.combat_skillCharge_add(gain);
    },

    combat_skillCharge_onBreak(damageMetaOrSource = null) {
        // [v15.4 · 05 §A.5 I1] 技能来源伤害零充能
        if (this._skillOriginDamageActive === true || isSkillOriginDamage(damageMetaOrSource)) return 0;
        const gain = CONFIG.gameplay?.skillChargeReactionGain ?? 0.35;
        this.combat_skillCharge_add(gain);
    },

    combat_skillCharge_getRetainRatio() {
        return Math.min(1, Math.max(0, CONFIG.gameplay.skillChargeRetainRatio ?? 1.0));
    },

    combat_skillCharge_add(chargeAmount) {
        if (!Number.isFinite(chargeAmount) || chargeAmount <= 0) return;
        // [v10.0] 100% 永久整数充能，取消隐蔽衰减，直觉清晰
        this.skillChargeActualValue = Math.max(0, (this.skillChargeActualValue || 0) + chargeAmount);
        this.skillChargeTempValue = 0;
        this.combat_skillCharge_tryAward();
        this.combat_skillCharge_updateUI();
        if (typeof this.ui_renderMobileCombatDock === 'function') this.ui_renderMobileCombatDock();
    },

    /**
     * @method combat_skillCharge_tryAward
     * @description 总充能曾达到满条时，消耗一条充能并发放技能点。
     */
    combat_skillCharge_tryAward() {
        let totalValue = (this.skillChargeActualValue || 0) + (this.skillChargeTempValue || 0);
        if (totalValue < 1) {
            this.combat_skillCharge_syncLegacyState();
            return 0;
        }

        const configuredMaxSkillPoints = Number(CONFIG.gameplay?.maxSkillPoints ?? 3);
        const maxSkillPoints = relicSkillCap(this, Math.max(0, (Number.isFinite(configuredMaxSkillPoints) ? configuredMaxSkillPoints : 3)
            + getCampaignModifier(this, 'sp_capacity')));
        if ((this.skillPoints || 0) >= maxSkillPoints) {
            this.skillChargeActualValue = 1;
            this.skillChargeTempValue = 0;
            this.combat_skillCharge_syncLegacyState();
            return 0;
        }

        let awarded = 0;
        while (totalValue >= 1 && (this.skillPoints || 0) < maxSkillPoints) {
            const before = this.skillPoints || 0;
            if (!isCampaign100fMode(this) && !hasRelic(this, 'rune_siphon') && typeof this.spawn_addSkillPoint === 'function') {
                this.spawn_addSkillPoint(1);
            } else {
                this.skillPoints = Math.min(maxSkillPoints, before + 1);
                this.ui?.updateSkillPoints?.(this.skillPoints);
                this.ui?.updateSkillBar?.(this.skillPoints, this.activeSkills);
            }
            if ((this.skillPoints || 0) <= before) break;
            awarded += 1;
            this.skillChargeLevel = (this.skillChargeLevel || 0) + 1;
            totalValue -= 1;
        }

        this.skillChargeActualValue = Math.max(0, Math.min(1, totalValue));
        this.skillChargeTempValue = 0;
        this.combat_skillCharge_syncLegacyState();

        if (awarded > 0) {
            let awakenedNow = false;
            // [v13.0] 首次充能满条觉醒：仅解锁单技「过载填装」并播放觉醒光效与提示
            if (!this.firstSkillChargeUnlocked) {
                this.firstSkillChargeUnlocked = true;
                this._lastSpGrantRound = this.round || 1;
                awakenedNow = true;
                if (typeof this.combat_recomputeActiveSkills === 'function') {
                    this.combat_recomputeActiveSkills({ allowEditorPopup: false });
                }
                this.combat_playOverloadChamberVFX?.('#fbbf24', 1);
                eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: 'rgba(251, 191, 36, 0.22)', duration: 280 });
                this.spawn_createFloatingText?.(this.width / 2, Math.max(120, this.height - 148), '⚡ 觉醒：过载填装！', '#fbbf24', 15);
                try { showToast('⚡ 首次充能满条！觉醒主动技【过载填装】'); } catch (_) {}
                try { audio.playPowerup?.(5); } catch (e2) {}
                this.ui?.updateSkillPoints?.(this.skillPoints || 0);
                this.ui?.updateSkillBar?.(this.skillPoints || 0, this.activeSkills || []);
            }

            eventBus.emit(EVENT_TYPES.UI_SKILL_CHARGE_LEVEL_UP, {
                awarded,
                skillPoints: this.skillPoints || 0,
                maxSkillPoints,
                awakened: awakenedNow,
            });
            // @section:rune_charge_levelup_audio - 充能满条发放技能点音效（520Hz sine，轻柔上升感）
            try { if (audio?.playTone) audio.playTone(520, 'sine', 0.1, 0.25); } catch(e) {}
        }
        return awarded;
    },

    /**
     * @method combat_skillCharge_decay
     * @description 临时充能条自动衰减（每帧调用），实际条不衰减。
     * @param {number} timeScale - 时间缩放
     */
    combat_skillCharge_decay(timeScale) {
        // [v10.0] 充能永不衰减
        if (this.skillChargeTempValue) {
            this.skillChargeActualValue = Math.min(1, (this.skillChargeActualValue || 0) + this.skillChargeTempValue);
            this.skillChargeTempValue = 0;
            this.combat_skillCharge_updateUI();
        }
    },

    combat_selectV10SkillSlot(slotIdx, skillId) {
        if (slotIdx === 1) this._v10SelectedResonanceId = skillId;
        else if (slotIdx === 2) this._v10SelectedTrumpId = skillId;
        this.combat_recomputeActiveSkills({ allowEditorPopup: false });
    },

    /**
     * @method combat_skillCharge_updateUI
     * @description 更新技能充能条 UI。
     */
    combat_skillCharge_updateUI() {
        const actualValue = Math.max(0, Math.min(1, this.skillChargeActualValue || 0));
        const totalValue = Math.max(0, Math.min(1, actualValue + (this.skillChargeTempValue || 0)));
        const tempValue = Math.max(0, totalValue - actualValue);
        this.combat_skillCharge_syncLegacyState();
        eventBus.emit(EVENT_TYPES.UI_SKILL_CHARGE_UPDATE, {
            value: totalValue,
            actualValue,
            tempValue,
            totalValue
        });
    },

    combat_skillCharge_syncLegacyState() {
        const totalValue = Math.max(0, Math.min(1, (this.skillChargeActualValue || 0) + (this.skillChargeTempValue || 0)));
        this.runeChargeValue = totalValue;
        this.runeChargeLevel = this.skillChargeLevel || 0;
        this.runeChargeCurrentRune = null;
        this.runeChargeCurrentLevel = 1;
    },

    combat_runeCharge_init(preservePersistent = false) {
        this.combat_skillCharge_init(preservePersistent);
    },

    combat_runeCharge_initUI() {
        this.combat_skillCharge_initUI();
    },

    combat_runeCharge_onHit(hitX, hitY, isKill = false) {
        this.combat_skillCharge_onHit(hitX, hitY, isKill);
    },

    combat_runeCharge_levelUp() {
        return this.combat_skillCharge_tryAward();
    },

    combat_runeCharge_decay(timeScale) {
        this.combat_skillCharge_decay(timeScale);
    },

    combat_runeCharge_updateUI() {
        this.combat_skillCharge_updateUI();
    },

    combat_runeCharge_claimReward() {
        return false;
    },

    // =========================================
    // Boss 阶段变化系统
    // =========================================

    /**
     * @method combat_checkBossPhaseChange
     * @description 检测所有活跃 Boss 的阶段变化。
     * 当 Boss HP < CONFIG.balance.bossEnrageHpRatio 且未狂暴时，触发狂暴阶段。
     * 应在每次伤害结算后调用。
     */
    combat_checkBossPhaseChange() {
        const bosses = this.enemies.filter(e => e.active && e.type === 'boss' && !e.berserked);
        const bossEnrageRatio = CONFIG.balance.bossEnrageHpRatio ?? 0.2;
        for (const boss of bosses) {
            if (boss.hp <= boss.maxHp * bossEnrageRatio) {
                this.combat_triggerBossEnrage(boss);
            }
        }
    },

    /**
     * @method combat_triggerBossEnrage
     * @description 触发 Boss 狂暴阶段。
     * 根据 Boss 类型应用不同的狂暴效果。
     * @param {Enemy} boss - 要狂暴的 Boss 实例
     */
    combat_triggerBossEnrage(boss) {
        if (boss.berserked) return; // 防止重复触发
        boss.berserked = true;

        const bossId = boss.bossType;
        const bossConfigs = CONFIG.balance.bossConfigs;
        const bossCfg = bossConfigs ? bossConfigs[bossId] : null;

        // 广播狂暴事件
        eventBus.emit(EVENT_TYPES.BOSS_PHASE_CHANGE, {
            boss: boss,
            bossId: bossId,
            bossName: boss.bossName,
            phase: 'berserk',
            round: this.round
        });

        // 视觉反馈
        this.spawn_createShockwave(boss.pos.x, boss.pos.y, '#ff0000');
        for (let i = 0; i < 15; i++) {
            this.spawn_createParticle(boss.pos.x, boss.pos.y, '#ff4444', 'spark');
        }
        this.spawn_createFloatingText(boss.pos.x, boss.pos.y - 40, '❗狂暴', '#ff0000');
        showToast(`☠️ ${boss.bossName || '首领'} 进入狂暴阶段！`);
        try { audio.playBossEnrage?.(); } catch { /* ignore */ }
        playBossEnrageCeremony(this, boss);

        if (!bossCfg) return;

        // 根据 Boss 类型应用狂暴效果
        switch (bossId) {
            case 'ignis':
                // 狂暴后护盾层数翻倍
                if (boss.affixes.includes('shield')) {
                    boss.shieldCharges = Math.floor(boss.shieldCharges * (bossCfg.berserkedShieldMult || 2));
                }
                // 狂暴后每回合温度急升标志
                boss._berserkedTempRise = bossCfg.berserkedTempRisePerTurn || 30;
                // 狂暴后火焰溅射标志（存储半径和伤害）
                boss._berserkedFireSplash = {
                    radius: bossCfg.berserkedFireSplashRadius || 80,
                    damage: bossCfg.berserkedFireSplashDamage || 5
                };
                break;

            case 'glacies':
                // 狂暴后每回合跳跃 3 行
                boss._berserkedJumpRows = bossCfg.berserkedJumpRows || 3;
                // 狂暴后改为强化战斗场内霜缝，不再影响钉盘 Peg
                boss._glaciesBerserkSeamBoost = true;
                break;

            case 'mikro':
                // 狂暴后分身概率 100%
                boss._berserkedCloneChance = bossCfg.berserkedCloneChance || 1.0;
                break;

            case 'devourer':
                // 狂暴后全屏吞噬
                boss._berserkedDevourRange = bossCfg.berserkedDevourRange || 99;
                break;

            case 'viridis':
                // 狂暴后放弃治疗他人，集中治疗自身并加速孢甲网络
                boss._berserkedHealerRange = 0; // 治疗范围设为 0，停止治疗其他敌人
                boss._berserkedSelfRegenMult = bossCfg.berserkedSelfRegenMult || 3.0; // 自身再生倍率
                boss._viridisBerserkSporeArmor = true;
                if (typeof boss._addViridisSporeBloom === 'function') {
                    boss._addViridisSporeBloom(bossCfg.sporeArmorThreshold || 4, this, 'SPORE');
                }
                break;

            case 'tesla':
                // 狂暴后行动次数再+1
                boss._berserkedActionsBonus = bossCfg.berserkedActionsBonus || 1;
                break;

            case 'chimera':
                // 奇美拉不再注入 berserk 词条式升温/受击爆炸。
                // 热核/冰核按目标温度一比一累计；冷热抵消转流彩护盾，狂暴只翻倍护盾量。
                break;

            case 'ouroboros':
                // 狂暴后词缀轮转加速：每回合切换
                boss._berserkedRotation = true;
                break;
        }

        // [狂暴即时行动] 进入狂暴的瞬间，令 Boss 自身立刻额外触发一次行动。
        // 仅 Boss 本体行动（不触发其他敌人），且不进行移动/跳跃——只结算其词条效果。
        if (typeof boss.triggerImmediateAction === 'function') {
            boss.triggerImmediateAction(this);
        }
    },

    // ============================================================
    // [分级死亡特效系统] v2
    // 内部辅助方法，由 killed 分支调用
    // ============================================================
    /**
     * 触发敌人死亡特效
     * @param {Enemy} enemy - 死亡的敌人实例
     * @param {string} shotId - 弹丸射击 ID
     */
    _triggerDeathFX(enemy, shotId, options = {}) {
        const x = enemy.pos.x;
        const y = enemy.pos.y;
        const tier = enemy.type; // 'normal' | 'elite' | 'boss'
        // 只固化像素死亡绘制需要的原体位图/体型/材质状态，不保留实体、回调或可写游戏状态。
        const sourceSnapshot = buildDeathSourceSnapshot(enemy);

        // [剧毒火焰死亡] 毒素 DoT 击杀走专属死亡特效（绿色毒焰溶解），区别于普通/精英/Boss 死亡
        if (options && options.cause === 'venom') {
            this._triggerVenomDeathFX(enemy, x, y, tier, sourceSnapshot);
            return;
        }

        const isFrozen = enemy.temp <= -80;  // 冰冻状态门槛
        const isBurning = enemy.temp >= 100; // 燃烧状态门槛

        // --- 1. 冰冻状态死亡：冰晶碎片炸裂 ---
        if (isFrozen) {
            // 冰波扩散环
            if (!this.iceWaves) this.iceWaves = [];
            // @perf-impact: IceWave 数量上限 - 防清场时冰冻死亡批量炸裂卡顿，接入 iceWaveLimit 预算
            const _iwBudget = CONFIG.performance[this.perfQualityLevel || 'high'];
            if (this.iceWaves.length < _iwBudget.iceWaveLimit) {
                this.iceWaves.push(new IceWave(x, y));
            }
            // 冰晶碎片爆发
            const shardCount = tier === 'boss' ? 20 : (tier === 'elite' ? 12 : 8);
            for (let i = 0; i < shardCount; i++) {
                const p = this.spawn_createParticle(x, y, '#bae6fd', 'shard');
                if (p) {
                    const angle = (i / shardCount) * Math.PI * 2 + Math.random() * 0.4;
                    const speed = 3 + Math.random() * 4;
                    p.vel = new Vec2(Math.cos(angle) * speed, Math.sin(angle) * speed);
                    p.size = 2 + Math.random() * 3;
                    p.scaleX = 0.4 + Math.random() * 0.6;
                    p.scaleY = 1.2 + Math.random() * 1.5;
                    p.decay = 0.018 + Math.random() * 0.015;
                }
            }
            // 冰雾扩散
            const mistCount = tier === 'boss' ? 10 : (tier === 'elite' ? 6 : 4);
            for (let i = 0; i < mistCount; i++) {
                this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 20,
                    y + (Math.random() - 0.5) * 20,
                    'rgba(186,230,253,0.6)', 'mist'
                );
            }
            // @perf-impact: 冰冻死亡碎裂反馈 - 不再叠加通用 Shockwave，复用 shardLimit 表现冰裂残片。
            const crackShardCount = tier === 'boss' ? 6 : (tier === 'elite' ? 4 : 3);
            for (let i = 0; i < crackShardCount; i++) {
                const p = this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 14,
                    y + (Math.random() - 0.5) * 12,
                    i % 2 ? '#e0f2fe' : '#7dd3fc',
                    'shard'
                );
                if (p) {
                    const angle = Math.random() * Math.PI * 2;
                    const speed = 1.4 + Math.random() * 2.2;
                    p.vel = new Vec2(Math.cos(angle) * speed, Math.sin(angle) * speed - 0.3);
                    p.size = 2.5 + Math.random() * 2;
                    p.decay = 0.022 + Math.random() * 0.01;
                }
            }
            // 冰冻音效
            audio.playEffect('shatter');
            this.spawn_createFloatingText(x, y - 24, '❄️碎冰', '#7dd3fc');
        }

        // --- 2. 燃烧状态死亡：火焰爆炸扩散 ---
        if (isBurning) {
            // [自适应性能] FireWave 数量上限
            const _fwBudget = CONFIG.performance[this.perfQualityLevel || 'high'];
            if (this.fireWaves.length < _fwBudget.waveLimit) {
                this.fireWaves.push(new FireWave(x, y));
            }
            // 火焰燃烧爆炸粒子
            const emberCount = tier === 'boss' ? 25 : (tier === 'elite' ? 15 : 8);
            for (let i = 0; i < emberCount; i++) {
                this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 15,
                    y + (Math.random() - 0.5) * 15,
                    '#f97316', 'ember'
                );
            }
            // 黑烟
            const smokeCount = tier === 'boss' ? 8 : (tier === 'elite' ? 5 : 3);
            for (let i = 0; i < smokeCount; i++) {
                this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 20,
                    y - 10,
                    'rgba(0,0,0,0.5)', 'mist'
                );
            }
            // 燃烧扩散伤害
            audio.playExplosion();
            this.spawn_createFloatingText(x, y - 24, '🔥蔓延', '#f97316');
            const fireSpreadTargets = [];
            this.enemies.forEach(other => {
                if (other.active && other !== enemy && enemy.pos.dist(other.pos) < CONFIG.gameplay.fireSpreadRadius) {
                    other.applyTemp(CONFIG.gameplay.fireSpreadTempIncrease);
                    const spreadDmg = enemy.maxHp * CONFIG.gameplay.fireSpreadDamagePercent;
                    const spreadResult = other.takeDamage(spreadDmg * frozenHitMult(this, other));
                    const spreadHpDamage = spreadResult.hpDamage ?? spreadResult.actualDamage ?? 0;
                    this.combat_recordDamage(spreadHpDamage, 'pyro', 'main', shotId);
                    if (other.active) fireSpreadTargets.push(other);
                }
            });
            if ((enemy.venomStacks || 0) > 0 && fireSpreadTargets.length > 0 && typeof this.combat_spreadVenomStacks === 'function') {
                this.combat_spreadVenomStacks(enemy, fireSpreadTargets, enemy.venomStacks || 0);
            }
        }

        // --- 3. 分级死亡爆炸特效（在冰冻/燃烧特效之外叠加）---
        if (!this.deathExplosions) this.deathExplosions = [];
        // @perf-impact: DeathExplosion 数量上限 - 防清场/范围秒杀时同屏数十个多渐变爆炸卡顿。
        // Boss 死亡稀有且重要，不受上限约束；精英/普通受 deathExplosionLimit 约束。
        const _deBudget = CONFIG.performance[this.perfQualityLevel || 'high'];
        const _deUnderLimit = this.deathExplosions.length < _deBudget.deathExplosionLimit;

        if (tier === 'boss') {
            // Boss：内爆消散，先膨胀挥扎再塑陷
            this.deathExplosions.push(new DeathExplosion(x, y, 'boss', 'default', sourceSnapshot));
            // Pixel mode exposes the furnace and broken plates through the entire collapse.
            const mistCount = isPixelArtMode() ? 0 : 8;
            for (let i = 0; i < mistCount; i++) {
                const p = this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 20,
                    y + (Math.random() - 0.5) * 20,
                    'rgba(252,165,165,0.6)', 'mist'
                );
                if (p) {
                    // 慢慢向外漂移，不是爆炸
                    const angle = Math.random() * Math.PI * 2;
                    p.vel = new Vec2(Math.cos(angle) * 0.6, Math.sin(angle) * 0.6 - 0.3);
                    p.decay = 0.012;
                    p.size = 10 + Math.random() * 8;
                }
            }
            // 屏幕震动（内爆感）
            this.triggerScreenShake(12);
            audio.playExplosion();

        } else if (tier === 'elite') {
            // 精英：紫晶裂隙 + 少量棱片脱落，避免旧版光圈扩散。
            if (_deUnderLimit) this.deathExplosions.push(new DeathExplosion(x, y, 'elite', 'default', sourceSnapshot));
            const shardCount = this.perfQualityLevel === 'low' ? 3 : 7;
            for (let i = 0; i < shardCount; i++) {
                const p = this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 18,
                    y + (Math.random() - 0.5) * 14,
                    i % 2 ? '#e9d5ff' : '#a78bfa',
                    'shard'
                );
                if (p) {
                    const angle = Math.random() * Math.PI * 2;
                    const speed = 1.4 + Math.random() * 2.2;
                    p.vel = new Vec2(Math.cos(angle) * speed, Math.sin(angle) * speed - 0.45);
                    p.decay = 0.026 + Math.random() * 0.012;
                    p.size = 2.5 + Math.random() * 2.5;
                }
            }
            this.triggerScreenShake(5);

        } else {
            // @perf-impact: 普通死亡碎片反馈 - 复用 spawn_createParticle 的 shardLimit/maxParticles 预算，低档减少碎片数。
            // 普通敌人：短促碎裂，避免死亡反馈读成圆形扩散冲击波。
            if (_deUnderLimit) this.deathExplosions.push(new DeathExplosion(x, y, 'normal', 'default', sourceSnapshot));
            const splitAngle = Math.random() * Math.PI * 2;
            const shardCount = this.perfQualityLevel === 'low' ? 2 : 4;
            for (let i = 0; i < shardCount; i++) {
                const side = i % 2 === 0 ? -1 : 1;
                const angle = splitAngle + side * (Math.PI * 0.45 + Math.random() * 0.35);
                const p = this.spawn_createParticle(
                    x + (Math.random() - 0.5) * 10,
                    y + (Math.random() - 0.5) * 10,
                    i % 2 ? '#cbd5e1' : '#94a3b8',
                    'shard'
                );
                if (p) {
                    const speed = 0.9 + Math.random() * 1.5;
                    p.vel = new Vec2(Math.cos(angle) * speed, Math.sin(angle) * speed - 0.35);
                    p.decay = 0.028 + Math.random() * 0.012;
                    p.size = 2 + Math.random() * 2.5;
                    p.scaleX = 0.5 + Math.random() * 0.45;
                    p.scaleY = 1.0 + Math.random() * 0.65;
                }
            }
        }
    },

    // ============================================================
    // [剧毒火焰死亡] 毒素 DoT 击杀专属死亡特效
    // 主题：绿色毒焰溶解 —— 毒气云膨胀 + 上升毒焰舌 + 酸液气泡 + 飞溅毒滴，
    // 区别于冰冻碎裂 / 燃烧爆炸 / 分级内爆。按敌人等级缩放强度。
    // ============================================================
    _triggerVenomDeathFX(enemy, x, y, tier, sourceSnapshot = null) {
        if (!this.deathExplosions) this.deathExplosions = [];
        const _deBudget = CONFIG.performance[this.perfQualityLevel || 'high'];
        const bodyW = Number(sourceSnapshot?.bodyWidth) || Number(enemy.width) || 24;
        const bodyH = Number(sourceSnapshot?.bodyHeight) || Number(enemy.height) || 22;
        // Boss 死亡稀有且重要，不受上限约束；精英/普通受 deathExplosionLimit 约束
        if (tier === 'boss' || this.deathExplosions.length < _deBudget.deathExplosionLimit) {
            const source = sourceSnapshot
                ? buildDeathSourceSnapshot(enemy, sourceSnapshot)
                : buildDeathSourceSnapshot(enemy);
            this.deathExplosions.push(new DeathExplosion(x, y, tier, 'venom', source));
        }

        // 只让少量酸雾贴着原壳边缘，身体主体由 DeathExplosion 的原壳孔洞承担。
        const mistCount = tier === 'boss' ? 2 : 1;
        for (let i = 0; i < mistCount; i++) {
            const p = this.spawn_createParticle(
                x + (Math.random() - 0.5) * bodyW * 0.24,
                y + (Math.random() - 0.5) * bodyH * 0.2,
                i % 2 ? 'rgba(132,204,22,0.38)' : 'rgba(101,163,13,0.34)',
                'mist'
            );
            if (p) {
                p.vel = new Vec2((Math.random() - 0.5) * 0.2, -0.12 - Math.random() * 0.18);
                p.size = 2 + Math.random() * 1.5;
            }
        }

        // 飞溅只留在原壳近旁，避免重新读成绿色爆炸球。
        const splashCount = tier === 'boss' ? 4 : 2;
        for (let i = 0; i < splashCount; i++) {
            const p = this.spawn_createParticle(
                x + (Math.random() - 0.5) * bodyW * 0.34,
                y + (Math.random() - 0.5) * bodyH * 0.28,
                i % 2 ? '#84cc16' : '#bef264',
                'venom'
            );
            if (p) {
                const a = Math.random() * Math.PI * 2;
                const sp = 0.25 + Math.random() * 0.55;
                p.vel = new Vec2(Math.cos(a) * sp, Math.sin(a) * sp + 0.15);
                p.size = Math.max(1, (p.size || 2) * 0.55);
            }
        }

        // @perf-impact: 毒焰死亡溶解反馈 - 不再叠加通用 Shockwave，复用 venom 粒子预算表现酸液崩裂。
        const meltDropCount = tier === 'boss' ? 3 : (tier === 'elite' ? 2 : 1);
        for (let i = 0; i < meltDropCount; i++) {
            const p = this.spawn_createParticle(
                x + (Math.random() - 0.5) * bodyW * 0.28,
                y + (Math.random() - 0.5) * bodyH * 0.22,
                i % 2 ? '#bef264' : '#65a30d',
                'venom'
            );
            if (p) {
                p.vel = new Vec2((Math.random() - 0.5) * 0.25, 0.25 + Math.random() * 0.35);
                p.size = Math.max(1, (p.size || 2) * 0.5);
            }
        }

        // 击杀震动（毒焰溶解较柔，震幅低于爆炸）
        if (typeof this.triggerScreenShake === 'function') {
            this.triggerScreenShake(tier === 'boss' ? 10 : (tier === 'elite' ? 5 : 2.5));
        }

        // 音效 + 浮动文字
        if (audio && typeof audio.playEffect === 'function') audio.playEffect('venom_death');
        if (typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(x, y - 26, '☠️ 溶解!', '#84cc16');
        }
    },

    // ════════════════════════════════════════════════════════════════════════
    // [v15.4 · 05 §A.5/§A.7] CBL 五层 / 晶石弹幕 / 技能联动 —— 唯一入口
    // ════════════════════════════════════════════════════════════════════════

    /** 当前战斗深度 d（= 回合）。 */
    combat_getDepth() {
        const d = Number(this.round ?? this.currentRound ?? this.stageRound);
        return Math.max(1, Math.floor(Number.isFinite(d) && d > 0 ? d : 1));
    },

    /** 构筑档 τ（0–3）。跨回合持久化在 `cblBuildTier`。 */
    combat_getTau() {
        const t = Math.floor(Number(this.cblBuildTier) || 0);
        return Math.max(0, Math.min(3, Number.isFinite(t) ? t : 0));
    },

    /** `crystalResonance`（od 层上游）：整数、0–12。 */
    combat_getCrystalResonance() {
        const cfg = CONFIG.balance?.livingEnemies?.resonance || {};
        const cap = Math.max(0, Math.floor(Number(cfg.perTurnCap) || 12));
        const raw = Math.floor(Number(this.crystalResonance) || 0);
        return Math.max(0, Math.min(cap, Number.isFinite(raw) ? raw : 0));
    },

    /** 层键归一：UI/旧字段别名只在此解析（`pinboard`→`pin`、`skillCatalyst`→`cat`）。 */
    combat_normalizeLayerKey(key) {
        const alias = {
            pinboard: 'pin', pinboardCombo: 'pin', combo: 'pin',
            skillCatalyst: 'cat', catalyst: 'cat',
            reaction: 'rxn', escalation: 'rxn',
            overload: 'od', crystalOverload: 'od',
            exposure: 'vuln', vulnerable: 'vuln',
        };
        const k = typeof key === 'string' ? key : '';
        return alias[k] || k;
    },

    /**
     * 某层上游值 `U_k`（采样时刻 = 调用时；出膛快照另见 `combat_buildMuzzleCblSnapshot`）。
     *  `pin` → `pinboardResonanceSnapshot`（研磨提交的 `pinboardComboMult`）
     *  `cat` → `skillCatalystMult`（02 生产端，已按阶位/Upc 钳）
     *  `rxn` → `1 + 0.5·enemy._rxnEscalation`（命中时，逐敌人）
     *  `od`  → `1 + 0.35·crystalResonance`
     */
    combat_getLayerUpstream(key, opts = {}) {
        const k = this.combat_normalizeLayerKey(key);
        if (k === 'pin') {
            const v = Number(this.pinboardResonanceSnapshot);
            return Number.isFinite(v) && v > 0 ? Math.min(4, v) : 1;
        }
        if (k === 'cat') {
            const v = Number(this.skillCatalystMult);
            return Number.isFinite(v) && v > 0 ? v : 1;
        }
        if (k === 'rxn') {
            const enemy = opts.enemy || null;
            const steps = Math.max(0, Math.floor(Number(enemy?._rxnEscalation)
                ?? (Array.isArray(enemy?._rxnIds) ? enemy._rxnIds.length : 0)) || 0);
            const perStep = Number(CONFIG.balance?.v154Compound?.layers?.rxn?.perStep) || 0.25;
            return 1 + perStep * steps;
        }
        if (k === 'od') {
            const per = Number(CONFIG.balance?.v154Compound?.layers?.od?.perResonance) || 0.18;
            return 1 + per * this.combat_getCrystalResonance();
        }
        return 1;
    },

    /**
     * 五层唯一查询：`M_k = min(max(1,U_k), cap_k(d), Upc_k(d))`（`vuln` 走独立地板分支）。
     * @param {'pin'|'cat'|'rxn'|'vuln'|'od'} key
     * @param {object} [opts] - { depth, enemy, exposed, matchedAttrs, upstream }
     */
    combat_getEffectiveLayerMult(key, opts = {}) {
        const k = this.combat_normalizeLayerKey(key);
        const depth = Number.isFinite(Number(opts.depth)) ? Math.max(1, Number(opts.depth)) : this.combat_getDepth();
        if (k === 'vuln') {
            return calcCompoundVulnMult(depth, opts.exposed === true, Number(opts.matchedAttrs) || 0);
        }
        const upstream = opts.upstream != null ? opts.upstream : this.combat_getLayerUpstream(k, opts);
        return calcCompoundLayerMult(k, depth, upstream);
    },

    /** UI/调试：一次给出五层倍率与乘积（不改变任何状态）。 */
    combat_getCompoundBreakdown(enemy = null, opts = {}) {
        const depth = Number.isFinite(Number(opts.depth)) ? Math.max(1, Number(opts.depth)) : this.combat_getDepth();
        const tau = this.combat_getTau();
        const layers = {
            pin: this.combat_getEffectiveLayerMult('pin', { depth }),
            cat: this.combat_getEffectiveLayerMult('cat', { depth }),
            rxn: this.combat_getEffectiveLayerMult('rxn', { depth, enemy }),
            od: this.combat_getEffectiveLayerMult('od', { depth }),
            vuln: this.combat_getEffectiveLayerMult('vuln', {
                depth,
                exposed: opts.exposed === true || enemy?._bossVulnerabilityExposedTurns > 0 || enemy?.crystalFractureTurns > 0,
                matchedAttrs: Number(opts.matchedAttrs) || 0,
            }),
        };
        const product = layers.pin * layers.cat * layers.rxn * layers.od * layers.vuln;
        return {
            depth,
            tau,
            layers,
            product: Number.isFinite(product) && product > 0 ? product : 1,
            hp: calcCompoundRoundEnemyHp(depth, tau),
            hpScale: calcCompoundHpScale(depth, tau),
            caps: {
                pin: calcCompoundEffectiveCap('pin', depth),
                cat: calcCompoundEffectiveCap('cat', depth),
                rxn: calcCompoundEffectiveCap('rxn', depth),
                od: calcCompoundEffectiveCap('od', depth),
            },
            upc: {
                pin: calcCompoundUpc('pin', depth),
                cat: calcCompoundUpc('cat', depth),
            },
            ramp: calcCompoundDepthRamp(depth),
        };
    },

    /** 出膛快照（唯一采样时刻）：`{ pin, cat, od, depth }`，由 `Projectile` 继承到整组连射/散射。 */
    combat_buildMuzzleCblSnapshot() {
        // 自包含实现（不依赖 `this.combat_*` 方法）：部分测试宿主只挂了少数方法，
        // 采样逻辑与 `combat_getLayerUpstream` / `combat_getDepth` 逐字一致。
        const pinRaw = Number(this.pinboardResonanceSnapshot);
        const pin = Number.isFinite(pinRaw) && pinRaw > 0 ? Math.min(4, pinRaw) : 1;
        const catRaw = Number(this.skillCatalystMult);
        const cat = Number.isFinite(catRaw) && catRaw > 0 ? catRaw : 1;
        const resCfg = CONFIG.balance?.livingEnemies?.resonance || {};
        const resCap = Math.max(0, Math.floor(Number(resCfg.perTurnCap) || 12));
        const resPer = Number(CONFIG.balance?.v154Compound?.layers?.od?.perResonance) || 0.18;
        const resRaw = Math.floor(Number(this.crystalResonance) || 0);
        const od = 1 + resPer * Math.max(0, Math.min(resCap, Number.isFinite(resRaw) ? resRaw : 0));
        const dRaw = Number(this.round ?? this.currentRound ?? this.stageRound);
        const depth = Math.max(1, Math.floor(Number.isFinite(dRaw) && dRaw > 0 ? dRaw : 1));
        return { pin, cat, od, depth };
    },

    /** 段③ 预算口径：`chamberDamage = estimateRecipeExpectedShotDamage(ammoQueue[0])`（CBL 之前）。 */
    combat_getChamberDamage(recipe = null) {
        try {
            if (recipe) return Math.max(1, Math.min(1e7, estimateRecipeExpectedShotDamage(recipe)));
            return estimateChamberDamage(this);
        } catch (_) {
            return 1;
        }
    },

    /** 超频入账（唯一入口；≤capByTier、每回合 ≤2、银行 ≤2.0 由 02 侧硬钳）。 */
    combat_skillOverclock_add(n = 1, source = 'combat') {
        return addOverclock(this, n, source);
    },

    /** 敌方回合开始：清催化层 / 关爆发 / 反射窗仍在（回合结束才失效）。 */
    combat_skillSynergy_onEnemyTurnStart() {
        this._crystalResonanceGainThisTurn = 0;
        this._crystalPinBankUsedThisTurn = false;
        this._crystalParryThisTurn = 0;
        return onEnemyTurnStart(this);
    },

    /** 敌方回合结束：`parryWindow` 失效 + 晶片清场。 */
    combat_skillSynergy_onEnemyTurnEnd() {
        const res = onEnemyTurnEnd(this);
        if (Array.isArray(this.crystalShards)) this.crystalShards.length = 0;
        return res;
    },

    /** 玩家回合开始（由 `combat_beginRound` 调用）：τ 推进 + 02 回合态重置。 */
    combat_beginRound() {
        const depth = this.combat_getDepth();
        // ① pin 层快照：研磨提交的 `pinboardComboMult`（写一次，下次研磨前保留）
        const combo = Number(this.pinboardComboMult);
        this.pinboardResonanceSnapshot = Number.isFinite(combo) && combo > 1 ? Math.min(4, combo) : 1;
        // ② 构筑档 τ：五层填充率几何均值 → 每波最多 1 档
        const U = {
            pin: this.combat_getLayerUpstream('pin'),
            cat: this.combat_getLayerUpstream('cat'),
            rxn: 1,
            od: this.combat_getLayerUpstream('od'),
        };
        const fill = calcCompoundFill(U, null, depth);
        this.cblBuildTier = calcCompoundTau(fill, this.cblBuildTier);
        this.cblBuildFill = fill;
        // ③ 晶能超载：出膛/清场计数归零（晶片伤害不受 od 影响，仅记录）
        this._crystalResonanceGainThisTurn = 0;
        this._crystalPinBankUsedThisTurn = false;
        this._crystalParryThisTurn = 0;
        this.crystalSilt = 0;
        // ④ 02 技能联动：清 `gainedThisRound`、银行兑换（1.0 → 1 枚超频）
        onSkillRoundStart(this);
        return { depth, tau: this.cblBuildTier, fill, snapshot: this.pinboardResonanceSnapshot };
    },

    // ────────────────────────────────────────────────────────────────────────
    // 晶石弹幕（telegraph → flight → 结算/反射）
    // ────────────────────────────────────────────────────────────────────────

    combat_getEnemyShotsCfg() {
        return (CONFIG.balance?.livingEnemies?.shots) || {};
    },

    combat_getCrystalInterceptCfg() {
        return (CONFIG.balance?.v154Compound?.intercept) || {};
    },

    combat_getCrystalFieldMetrics() {
        const m = (typeof this.getCombatPlayfieldMetrics === 'function') ? this.getCombatPlayfieldMetrics() : null;
        const cannonX = Number(m?.cannonX);
        const defeatY = Number(m?.defeatLineY ?? this.defeatLineY);
        return {
            cannonX: Number.isFinite(cannonX) ? cannonX : (Number(this.width) || 390) / 2,
            defeatLineY: Number.isFinite(defeatY) ? defeatY : (Number(this.height) || 844) * 0.8,
            width: Number(this.width) || 390,
            height: Number(this.height) || 844,
        };
    },

    /**
     * 每帧推进晶石弹。挂在 `combat_updatePotionRuntime` 上（战斗渲染循环每帧调用）。
     * 终止性：寿命 600 帧硬上限 + 越过防线即结算（M9）。
     */
    combat_updateEnemyProjectiles(timeScale = 1, ctx = null) {
        const livingCfg = CONFIG.balance?.livingEnemies || {};
        if (livingCfg.enabled === false) {
            if (Array.isArray(this.enemyProjectiles)) this.enemyProjectiles.length = 0;
            return 0;
        }
        const list = Array.isArray(this.enemyProjectiles) ? this.enemyProjectiles : null;
        if (!list || list.length === 0) return 0;
        const cfg = this.combat_getEnemyShotsCfg();
        const lifeFrames = Math.max(60, Math.floor(Number(cfg.lifeFrames) || 600));
        const parryZone = Math.max(0, Number(cfg.parryZonePx) || 120);
        const metrics = this.combat_getCrystalFieldMetrics();
        const step = Math.max(0.001, Number(timeScale) || 1);
        let advanced = 0;

        for (const shot of list) {
            if (!shot || shot.state === 'dead' || shot.state === 'settled' || shot.state === 'reflected') continue;
            if (shot.state === 'telegraph') {
                // #8 活体晶石预警音效：只在晶弹刚进入 telegraph（发射预告）那一帧响一次；
                // Boss 能量弹幕另有 playBossTelegraphCue（enemy.js），此处不重复。
                if (shot._crystalTelegraphCued !== true) {
                    shot._crystalTelegraphCued = true;
                    if (shot.isBossProjectile !== true && !this.suppressCombatEffects) {
                        audio.playCrystalTelegraph?.();
                    }
                }
                shot.telegraphFrames = Math.max(0, Math.floor(Number(shot.telegraphFrames) || 0) - step);
                if (shot.telegraphFrames <= 0) {
                    shot.state = 'flight';
                    shot.age = 0;
                    shot.filled = 1;
                }
                continue;
            }
            if (shot.state !== 'flight') continue;

            const startX = Number(shot.x) || 0;
            const startY = Number(shot.y) || 0;
            shot.age = (Number(shot.age) || 0) + step;
            shot.x = startX + (Number(shot.vx) || 0) * step;
            shot.y = startY + (Number(shot.vy) || 0) * step;
            advanced += 1;

            // ① 玩家弹体拦截（真实碰撞函数；12 帧同弹去重由调用方记账）
            if (this.combat_tryBulletInterceptCrystalShot(shot)) continue;
            // ② 激光束拦截（每束每帧最多 1 发）
            if (this.combat_tryBeamInterceptCrystalShot(shot)) continue;
            const golem = this.combat_getActiveBetaGolem?.();
            if (golem && shot.y > startY) {
                const start = new Vec2(startX, startY);
                const delta = new Vec2(shot.x - startX, shot.y - startY);
                const radius = Number(shot.radius) || cfg.crystalRadiusPx || 9;
                if (traceEnemyContact(golem, start, delta.norm(), delta.mag(), radius, true)) {
                    golem.block(Math.max(1, Number(shot.damage) || 1));
                    shot.blockedBy = golem.id;
                    shot.state = 'dead';
                    continue;
                }
            }
            // ③ 自动格挡区（距炮台 ≤120px）
            if (shot.state === 'flight' && parryZone > 0) {
                const dx = (Number(shot.x) || 0) - metrics.cannonX;
                const dy = (Number(shot.y) || 0) - metrics.defeatLineY;
                if ((dx * dx + dy * dy) <= parryZone * parryZone) {
                    const parry = handleCrystalParry(this, shot);
                    if (parry?.reflected) {
                        this.combat_playCrystalParryFeedback(shot, parry);
                        return advanced;
                    }
                }
            }
            // ④ 越过防线 / 寿命 / 出界 → 结算
            const outOfBounds = shot.y < -40 || shot.y > metrics.height + 40
                || shot.x < -40 || shot.x > metrics.width + 40;
            if (shot.y >= metrics.defeatLineY) {
                this.combat_resolveCrystalShotBreach(shot);
            } else if (shot.age >= lifeFrames || outOfBounds) {
                shot.state = 'dead';
            }
        }

        // 清理 dead/reflected（reflected 的实体已由反射入口转成晶片）
        this.enemyProjectiles = list.filter(s => s && s.state !== 'dead');
        return advanced;
    },

    /** 玩家弹 × 晶弹：命中 → 击落 + 扣一发（唯一消耗点）。 */
    combat_tryBulletInterceptCrystalShot(shot) {
        const projectiles = Array.isArray(this.projectiles) ? this.projectiles : null;
        if (!projectiles || projectiles.length === 0) return false;
        const opts = { crystalRadiusPx: Number(this.combat_getEnemyShotsCfg().crystalRadiusPx) || 9 };
        for (const projectile of projectiles) {
            if (!projectile || projectile.active === false || projectile._spentOnIntercept === true) continue;
            if (projectile.isEnemyShot?.() === true) continue;
            if (!this.collideProjectileVsCrystalShot(projectile, shot, opts)) continue;
            projectile._spentOnIntercept = true;
            projectile.active = false;
            this.combat_crystalShot_reflect(shot, { source: 'bullet', projectile });
            return true;
        }
        return false;
    },

    /** 激光 × 晶弹：每束每帧最多处理 1 发。 */
    combat_tryBeamInterceptCrystalShot(shot) {
        const beams = Array.isArray(this.activeBeams) ? this.activeBeams
            : (Array.isArray(this.laserBeams) ? this.laserBeams : null);
        if (!beams || beams.length === 0) return false;
        const opts = { crystalRadiusPx: Number(this.combat_getEnemyShotsCfg().crystalRadiusPx) || 9 };
        for (const beam of beams) {
            if (!beam || beam.active === false) continue;
            if (!this.collideBeamVsCrystalShot(beam, shot, opts)) continue;
            this.combat_crystalShot_reflect(shot, { source: 'beam' });
            return true;
        }
        return false;
    },

    /** 越过防线：优先扣屏障，无屏障则沉积为晶尘淤泥（下回合子弹 ×(1−0.12·层)）。 */
    combat_resolveCrystalShotBreach(shot) {
        if (!shot || shot.state === 'dead') return null;
        const dmg = Math.max(1, Math.floor(Number(shot.damage) || 1));
        shot.state = 'dead';
        const shield = Number(this.playerShield) || 0;
        if (shield > 0) {
            this.playerShield = Math.max(0, shield - dmg);
            if (!this.suppressCombatEffects && typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(shot.x || this.width / 2, (this.defeatLineY || this.height * 0.8) - 12, `屏障 -${dmg} (${this.playerShield})`, '#93c5fd', 13);
            }
            this.combat_skillCharge_onBreak?.();
            return { blocked: true, shield: this.playerShield };
        }
        const silt = CONFIG.balance?.livingEnemies?.silt || {};
        const maxStacks = Math.max(0, Math.floor(Number(silt.max) || 3));
        this.crystalSilt = Math.min(maxStacks, Math.max(0, Math.floor(Number(this.crystalSilt) || 0) + 1));
        if (typeof this.ui_triggerScreenShake === 'function') this.ui_triggerScreenShake(120);
        this.combat_addCrystalResonance(0, 'breach');
        return { blocked: false, silt: this.crystalSilt };
    },

    /** 自动格挡的表现层（0.4× 慢放 + 火花）；逻辑与记账全部在 02 的 `handleCrystalParry`。 */
    combat_playCrystalParryFeedback(shot, parry) {
        const cfg = this.combat_getEnemyShotsCfg();
        const scale = Math.max(0.1, Math.min(1, Number(cfg.parrySlowScale) || 0.4));
        const budget = Math.max(0, Number(cfg.parrySlowBudgetMs) || 2000);
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const last = Number(this._lastCrystalParryAt) || 0;
        this.crystalParryFrames = Math.max(8, Math.floor(14 / scale));
        if (!(last > 0) || now - last >= budget) {
            this._lastCrystalParryAt = now;
            if (typeof this.combat_triggerBigDamageSlowMo === 'function' && !this.suppressCombatEffects) {
                try { this.combat_triggerBigDamageSlowMo(0, 'parry', '◆ 晶弹格挡', { force: true }); } catch (_) { /* 表现层失败不影响结算 */ }
            } else {
                this.slowMotionTimer = Math.max(this.slowMotionTimer || 0, 8);
                this.timeScale = Math.min(this.timeScale || 1, scale);
            }
        }
        if (!this.suppressCombatEffects && typeof this.spawn_createParticle === 'function') {
            for (let i = 0; i < 6; i++) this.spawn_createParticle(shot.x, shot.y, shot.color || '#e879f9', 'spark');
        }
        if (typeof this.ui_triggerScreenShake === 'function') this.ui_triggerScreenShake(90);
        return parry;
    },

    /**
     * 唯一反射入口（05 §A.6）：skill `ratio:3` ≤2 次/回合 0 弹药、只记共鸣；
     * bullet 击落 +1.2；格挡三路同入口。晶片本体伤害与 `ratio` 无关（03 §A.4）。
     */
    combat_crystalShot_reflect(shot, opts = {}) {
        if (!shot || shot.state === 'dead' || shot._reflected === true) return { ok: false, reason: 'invalid' };
        const source = opts.source === 'bullet' ? 'bullet' : (opts.source === 'skill' ? 'skill' : 'parry');
        const vc = this.combat_getCrystalInterceptCfg();
        const sc = CONFIG.skillSynergy?.crystal || {};
        let ratio = 1;
        if (source === 'skill') ratio = Number(vc.skillRatio ?? sc.reflectResonanceRatio) || 3;
        else if (source === 'bullet') ratio = Number(vc.ammoRatio) || 1.2;

        shot._reflected = true;
        shot.state = 'reflected';
        shot.filled = 0;

        // 晶片（X 段 = 0.15·HP_c，P 段 = 0.5·平均命中）—— `ratio` 不参与
        const shards = this.combat_spawnCrystalShards(shot, source);
        const resonance = this.combat_addCrystalResonance(ratio, source);
        this.crystalResonanceShots = Math.max(0, Math.floor(Number(this.crystalResonanceShots) || 0) + 1);
        return { ok: true, source, ratio, shards, resonance };
    },

    /** 晶片生成：≤8 片在飞；X 段豁免（percentHp），P 段同 bullet。 */
    combat_spawnCrystalShards(shot, source = 'parry') {
        const cfg = this.combat_getEnemyShotsCfg();
        const vc = this.combat_getCrystalInterceptCfg();
        const maxShards = Math.max(0, Math.floor(Number(cfg.maxShards) || 8));
        if (!Array.isArray(this.crystalShards)) this.crystalShards = [];
        if (maxShards === 0) return 0;
        const live = this.crystalShards.filter(s => s && s.active !== false).length;
        const remaining = Math.max(0, maxShards - live);
        if (remaining === 0) return 0;
        const count = Math.min(remaining, source === 'bullet' ? 1 : Math.max(1, Math.floor(Number(shot.splitOnParry) || 0) || 1));
        const depth = this.combat_getDepth();
        const tau = this.combat_getTau();
        const hp = calcCompoundRoundEnemyHp(depth, tau);
        const xDamage = Math.max(1, Math.floor(Number(vc.shardXCoeff ?? 0.15) * hp));
        const avgHit = Math.max(1, Math.floor(Number(vc.shardPCoeff ?? 0.5) * (Number(shot.damage) || 1) * (1 + 0.35 * this.combat_getCrystalResonance())));
        for (let i = 0; i < count; i++) {
            this.crystalShards.push({
                x: Number(shot.x) || 0,
                y: Number(shot.y) || 0,
                vx: (Number(shot.vx) || 0) * 0.5,
                vy: -(Math.abs(Number(shot.vy) || 2) * 0.5),
                radius: Math.max(3, (Number(shot.radius) || 9) * 0.45),
                xDamage,
                pDamage: avgHit,
                active: true,
                source,
                age: 0,
                lifeFrames: 90,
                _noReflect: true,
            });
        }
        return count;
    },

    /**
     * 唯一共鸣写入口（05 §BLOCKER 6）：
     * 只有「当回合真实的晶石事件」才能写入；同时排空 `pinballCrystalBank`（≤2，每回合 1 次）。
     */
    combat_addCrystalResonance(amount = 0, source = 'crystal') {
        const livingCfg = CONFIG.balance?.livingEnemies || {};
        const cfg = livingCfg.resonance || {};
        if (livingCfg.enabled === false) return { value: this.combat_getCrystalResonance(), gain: 0, reason: 'disabled' };
        const depth = this.combat_getDepth();
        const gate = Math.max(0, Number(cfg.gateDepth) || 5);
        if (depth < gate) return { value: this.combat_getCrystalResonance(), gain: 0, reason: 'gate' };

        const perTurnCap = Math.max(0, Number(cfg.perTurnCap) || 12);
        const turnGained = Math.max(0, Number(this._crystalResonanceGainThisTurn) || 0);
        let budget = Math.max(0, perTurnCap - turnGained);

        let gain = Math.max(0, Number(amount) || 0);
        // pin 银行兑换：每回合最多 1 次、≤ pinBankCap，且必须有当回合晶石事件
        const bankCap = Math.max(0, Number(cfg.pinBankCap ?? this.combat_getCrystalInterceptCfg().pinBank) ?? 2);
        const bank = Math.max(0, Math.floor(Number(this.pinballCrystalBank) || 0));
        if (this._crystalPinBankUsedThisTurn !== true && bank > 0 && bankCap > 0) {
            const drained = Math.min(bank, bankCap);
            this.pinballCrystalBank = Math.max(0, bank - drained);
            this.crystalResonancePinBank = drained;
            this._crystalPinBankUsedThisTurn = true;
            gain += drained;
        }
        gain = Math.min(gain, budget);
        if (!(gain > 0)) return { value: this.combat_getCrystalResonance(), gain: 0, reason: 'no_gain' };

        const before = this.combat_getCrystalResonance();
        this.crystalResonance = Math.max(0, Math.min(perTurnCap, Math.round(before + gain)));
        this._crystalResonanceGainThisTurn = turnGained + gain;
        try { eventBus.emit('crystal:resonance', { value: this.crystalResonance, source, gain }); } catch (_) { /* noop */ }
        return { value: this.crystalResonance, gain, before, source };
    },

    /**
     * 弹射洞灌注（F2）：命中时把 `projectile.infusion` 解开成元素状态 + 反应 id。
     * 只作用于 `bullet` 语义；同一发只解一次。
     */
    combat_applyProjectileInfusion(enemy, projectile, opts = {}) {
        const infusion = projectile?.infusion || opts.infusion || null;
        if (!enemy || !infusion || projectile?._infusionApplied === true) return null;
        const element = String(infusion.element || infusion.type || '').toLowerCase();
        if (!element) return null;
        projectile._infusionApplied = true;
        const level = Math.max(1, Math.min(3, Math.floor(Number(infusion.level) || 1)));
        if (element === 'pyro' || element === 'fire') {
            enemy.applyTemp?.((CONFIG.balance.pyroAmount + getCampaignModifier(this, 'pyro_efficiency')) * level || level * 5);
        } else if (element === 'cryo' || element === 'ice') {
            enemy.applyTemp?.(-((CONFIG.balance.cryoAmount + getCampaignModifier(this, 'cryo_efficiency')) * level || level * 3));
        } else if (element === 'venom' || element === 'poison') {
            enemy.applyVenom?.(level);
        }
        if (typeof enemy.recordCblReaction === 'function') {
            enemy.recordCblReaction(`infusion_${element}`);
        }
        return { element, level };
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// Mixin 合并：将 DamageCalc 和 CollisionSystem 的方法注入到 combat_system
// 这样 Game 实例通过 Object.assign(this, combat_system) 后，
// 可以直接调用 this.combat_recordDamage / this.combat_tryMoveEnemy 等方法。
// ─────────────────────────────────────────────────────────────────────────────
Object.assign(combat_system, DamageCalc, CollisionSystem);

// DamageCalc passes the proc key on recursive jumps. Scale the seed once, not every hop.
// @perf-impact: use the existing bounded chain scheduler, jump cap and lightning budgets.
combat_system.combat_lightning_triggerChain = function (
    source, damage, history, level, shotId, chanceBonus = 0, extra, state, procKey
) {
    const stone = hasRelic(this, 'lightning_stone');
    if (!procKey) {
        if (stone) damage *= 1.20;
        damage *= 1 + (state?._thunderCoilDmgBonus || 0);
    }
    return DamageCalc.combat_lightning_triggerChain.call(this, source, damage, history, level, shotId,
        chanceBonus + (stone ? 0.15 : 0), extra, state, procKey);
};

// ─────────────────────────────────────────────────────────────────────────────
// [v15.4 · 05 C.4 N9] 数值安全阀：`roundDamage` 超 1e15 停累加并打 `cblOverflow`
// ─────────────────────────────────────────────────────────────────────────────
const _v154RecordDamageBase = DamageCalc.combat_recordDamage;
const V154_ROUND_DAMAGE_CEIL = 1e15;
combat_system.combat_recordDamage = function combat_recordDamage(amount, attrType = 'damage', sourceType = 'main', shotId = null) {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const current = Number(this.roundDamage);
    const base = Number.isFinite(current) && current > 0 ? current : 0;
    if (base >= V154_ROUND_DAMAGE_CEIL) {
        if (this.cblOverflow !== true) {
            this.cblOverflow = true;
            this.cblOverflowRound = this.round;
            try { eventBus.emit('cbl:overflow', { round: this.round, roundDamage: base }); } catch (_) { /* noop */ }
        }
        return;
    }
    if (base + amt > V154_ROUND_DAMAGE_CEIL) {
        const clamped = Math.max(0, V154_ROUND_DAMAGE_CEIL - base);
        this.cblOverflow = true;
        this.cblOverflowRound = this.round;
        try { eventBus.emit('cbl:overflow', { round: this.round, roundDamage: base + clamped }); } catch (_) { /* noop */ }
        if (clamped > 0) _v154RecordDamageBase.call(this, clamped, attrType, sourceType, shotId);
        return;
    }
    _v154RecordDamageBase.call(this, amt, attrType, sourceType, shotId);
};

// [Ver 16.0] 圣殿门誓·库斯托斯权限锁柱反转 & 阿刻记忆晶柱击碎回调
combat_system.boss_onAuthPylonConverted = function boss_onAuthPylonConverted(terrain) {
    const custos = (this.enemies || []).find(e => e && e.active && e.type === 'boss' && e.bossType === 'custos');
    if (custos) {
        custos.repairIntegrity = 0;
        custos._bossVulnerabilityExposedTurns = Math.max(custos._bossVulnerabilityExposedTurns || 0, 1);
        custos._custosBackfireTimer = 26;
        if (typeof this.spawn_createShockwave === 'function' && custos.pos) {
            this.spawn_createShockwave(custos.pos.x, custos.pos.y, '#67e8f9');
        }
    }
    if (typeof this.spawn_createFloatingText === 'function' && terrain) {
        this.spawn_createFloatingText(terrain.cx, terrain.y, '🔓 权限反转！', '#34d399', 14);
    }
};

combat_system.boss_onArcheMemoryPillarBroken = function boss_onArcheMemoryPillarBroken(terrain) {
    this._archeTempMulticastBonus = (this._archeTempMulticastBonus || 0) + 1;
    this._archeGuaranteedRefineProc = true;
    this.skillPoints = relicSkillCap(this, isCampaign100fMode(this)
        ? (Number(CONFIG.gameplay?.maxSkillPoints ?? 3) + getCampaignModifier(this, 'sp_capacity'))
        : (this.maxSkillPoints || 3));
    const arche = (this.enemies || []).find(e => e && e.active && e.type === 'boss' && e.bossType === 'arche');
    if (arche) {
        arche._archeMemoryGrantTimer = 26;
    }
    if (typeof this.spawn_createShockwave === 'function' && terrain) {
        this.spawn_createShockwave(terrain.cx, terrain.y, '#fde047');
    }
    if (typeof this.spawn_createFloatingText === 'function' && terrain) {
        this.spawn_createFloatingText(terrain.cx, terrain.y, '✨ 无声共鸣！', '#fde047', 14);
    }
};
