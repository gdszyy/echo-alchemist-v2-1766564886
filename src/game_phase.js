import {
    hasRelic, countRelic, buildMirrorMagazinePhantomShot, calcGreedyWheelNextChance,
    relicSkillCap, laserWidthMult, burnMult, frozenHitMult, venomTickMult
} from './relic_passives.js';
import { 
    META_SHOP_CONFIG, ATTRIBUTES_FOR_SHOP, setDeepValue, CONFIG, RELIC_DB, SKILL_DB, CAMPAIGN_100F_CONFIG 
} from './config.js';
import { 
    Vec2, MarbleDefinition, SpecialSlot, FortuneWheel, TriangleSideWheel, GhostPeg, Peg, DropBall, Enemy, SwordQi, 
    SlashAnim, SonSword, Projectile, CloneSpore, Particle, SlashEffect, PierceCutEffect, CollectionBeam,
    Shockwave, LaserBeam, FloatingText, EnergyOrb, LightningBolt, FireWave, SwordScar, BladeStormVortex, AffixSkillVFX, showToast,
    rotateTowards, adjustColorBrightness, lerpColor, lerp, hexToRgba 
} from './entities.js';
import { UIManager, TrainingGround, TruthBook } from './systems.js';
import { resolveProjectileTerrainHit, tickCrystalTerrainEndOfTurn, spawnCampaignTerrainForRound } from './combat/crystal_terrain_system.js';
import { ecaEmit, mountEcaCompanionToast } from './campaign/eca_companion.js';
import { CELL_TYPE } from './world_sim/cell.js';
import { previewVeinCutImpact } from './world_sim/campaign/alpha_network_telemetry.js';
import { isCampaign100fMode } from './campaign/campaign_meta_economy.js';
import { getCampaignModifier } from './campaign/campaign_meta_talents.js';
import {
    prepareCampaignMarchBattle, recordCampaignBossDefeated, recordCampaignCrystalVeinDestroyed, stepCampaignMarchTurn,
} from './campaign/world_march_runtime.js';
import { audio } from './audio.js';
import { eventBus, EVENT_TYPES } from './event_bus.js';
import { ceremonyDirector, playBossEntranceCeremony } from './ui/ceremony_director.js';
import { RUNE_DB } from './rune_config.js';
import { sb as _sb } from './utils/perf.js';
import { pixiReleaseParticleSprite, pixiCssColor } from './render/pixi_bridge.js';
import {
    iceWave_pixiDestroy, collectionBeam_pixiDestroy,
    healWave_pixiDestroy, laserBeam_pixiDestroy,
    lightningBolt_pixiDestroy,
    fireWave_pixiDestroy, deathExplosion_pixiDestroy,
    rewardDropEffect_pixiDestroy, greedyWheelEffect_pixiDestroy,
    doomsdayClock_pixiDestroy,
    shockwave_pixiDestroy, energyOrb_pixiDestroy,
    slashEffect_pixiDestroy, pierceCutEffect_pixiDestroy,
    swordScar_pixiDestroy, bladeStormVortex_pixiDestroy,
    floatingText_pixiDestroy, affixSkillVFX_pixiDestroy,
    pixiCleanupAllEffects,
} from './render/pixi_effect_adapter.js';
import { calcCombatLauncherGeometry, calcCombatLauncherGeometryToTarget } from './utils/emitter_geometry.js';
import { pinball_mechanisms } from './pinball_mechanisms.js';
import { pxDrawAimPath } from './pixel/launcher_render.js';
import { canAimCombatShot, compileKnownAmmo, hasUnexpectedEmptyOpening, ignoreRepeatedCombatEntry, recoverEmptyMagazine } from './combat/ammo_magazine.js';
import { isUsableAmmo, recordAmmo } from './combat/ammo_diagnostics.js';
import { BURN_TEMPERATURE, getTurnBurnDamage, isFurnaceBoss } from './combat/turn_burn.js';
import { calcCompoundBossHp, calcBossVolleyScale } from './combat/damage_calc.js';
import {
    calcDropDistribution,
    generateHeatmapData,
    adjustDistributionForEntry,
    getLayoutParams,
    getAllLayoutHints,
} from './plinko_physics.js';
import {
    buildModuleEntities,
    calcModuleSlotRect,
    createDefaultModuleLayout,
    ensureModuleLayoutInstances,
    getActiveModuleSlots,
    MODULE_DEFS,
    getModuleIdFromEntry,
    getModuleSpan,
    isModuleRef,
    selectFusionTargetPegs,
    setModulePegState,
    initializeStarterPinboard,
} from './pinboard_modules.js';
import { applyPinboardStageBonuses } from './pinboard_stage_bonuses.js';
import { getLaserBeamWidth, traceEnemyContact } from './combat/collision_shapes.js';
import { DISCLOSURE_KEYS, triggerFeatureTip } from './ui/progressive_disclosure.js';
import {
    getMarbleInnateCollected,
    resolveMarbleTier,
    resolveMarbleInnateStacks,
} from './render/marble_craft_renderer.js';
// [Ver 17.1] 超凡珠编译层 + 单层特殊属性（laser/overcharge/echo）强制钳制
import {
    applyTranscendentMarbleCompile,
    clampSingleLayerCollectedSpecials,
    clampSingleLayerSpecialRecipe,
    clampSingleLayerStackCount,
    pushCollectedWithSingleLayerClamp,
    resolveTranscendentForm,
} from './workshop_flow.js';
// [Ver 17.1] 配方级单层特殊属性 0|1 规范化的单一事实源（@scaling-engine 提供）
import { clampSingleLayerSpecials as clampSingleLayerSpecialsOnRecipe } from './combat/attribute_scaling.js';
// [Ver 17.2] 毒伤斐波那契 / 回合衰减 / 分阶强化（契约 A–E）。命名空间导入以兼容并行落地。
import * as AttrScalingV2 from './combat/attribute_scaling.js';

/** [Ver 17.2] 毒层 → 毒伤本金（引擎未就位时退化为恒等）。 */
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

/** [Ver 17.2] 毒伤按伤害数值衰减（引擎未就位时按 25% 衰减并保底 -1）。 */
function v172_venomTurnDecay(dmg, decayReduction = 0) {
    const cur = Math.max(0, Number(dmg) || 0);
    if (cur <= 0) return 0;
    if (typeof AttrScalingV2.calcVenomTurnDecay === 'function') {
        try {
            const v = Number(AttrScalingV2.calcVenomTurnDecay(cur, decayReduction));
            if (Number.isFinite(v) && v >= 0) return v;
        } catch (_) { /* 退化 */ }
    }
    const rate = 0.25 * (1 - Math.max(0, Math.min(0.8, Number(decayReduction) || 0)));
    const next = Math.floor(cur * (1 - rate));
    return next === cur ? Math.max(0, cur - 1) : next;
}

function getCombatAimEnemyHit(game, start, dir, maxDist, radius, pierced, includeStart) {
    let closest = null;
    for (const enemy of game.enemies || []) {
        if (!enemy?.active || enemy === pierced) continue;
        if (game.phase_isEnemyClearable && !game.phase_isEnemyClearable(enemy)) continue;
        const hit = traceEnemyContact(enemy, start, dir, closest?.dist ?? maxDist, radius, includeStart);
        if (hit && (!closest || hit.dist < closest.dist)) closest = {...hit, enemy};
    }
    return closest;
}

function buildCombatAimGuide(game, start, dir, bounceCount = 3, options = {}) {
    const radius = options.radius ?? CONFIG.physics.bulletRadius;
    const topBound = (game.combatGridTopY != null && game.enemyHeight != null)
        ? (game.combatGridTopY - game.enemyHeight / 2 + radius)
        : radius;
    const combatBounds = game.sys_getCombatBounds ? game.sys_getCombatBounds() : { left: 0, right: game.width };
    const leftBound = combatBounds.left + radius;
    const rightBound = combatBounds.right - radius;
    const bottomBound = game.height - radius;
    const points = [start];
    const bouncePoints = [];
    const enemyBouncePoints = [];
    let piercesLeft = Math.max(0, options.pierce || 0);
    let current = start;
    let pierced = null;
    let currentDir = new Vec2(dir.x, dir.y);

    for (let i = 0; i < bounceCount; i++) {
        let hitDist = Infinity;
        let normal = null;
        let hitType = 'wall';

        if (currentDir.x > 0) {
            const dist = (rightBound - current.x) / currentDir.x;
            if (dist > 0.01 && dist < hitDist) {
                hitDist = dist;
                normal = 'x';
            }
        } else if (currentDir.x < 0) {
            const dist = (leftBound - current.x) / currentDir.x;
            if (dist > 0.01 && dist < hitDist) {
                hitDist = dist;
                normal = 'x';
            }
        }

        if (currentDir.y < 0) {
            const dist = (topBound - current.y) / currentDir.y;
            if (dist > 0.01 && dist < hitDist) {
                hitDist = dist;
                normal = 'y';
            }
        } else if (game.hasCombatWall && currentDir.y > 0) {
            const dist = (bottomBound - current.y) / currentDir.y;
            if (dist > 0.01 && dist < hitDist) {
                hitDist = dist;
                normal = 'y';
            }
        } else if (currentDir.y > 0) {
            const terminalDist = (bottomBound - current.y) / currentDir.y;
            if (terminalDist > 0.01 && terminalDist < hitDist) {
                hitDist = terminalDist;
                hitType = 'exit';
            }
        }

        const enemyHit = getCombatAimEnemyHit(game, current, currentDir, hitDist, radius, pierced, i === 0);
        if (!enemyHit && hitType === 'exit') {
            points.push(current.add(currentDir.mult(hitDist)));
            return { points, bouncePoints, enemyBouncePoints };
        }
        if (enemyHit && enemyHit.normal) {
            hitDist = enemyHit.dist;
            normal = enemyHit.normal;
            hitType = 'enemy';
        }

        if (!Number.isFinite(hitDist) || !normal) break;

        const hitPoint = current.add(currentDir.mult(hitDist));
        points.push(hitPoint);
        if (hitType === 'enemy' && piercesLeft > 0) {
            piercesLeft--;
            pierced = enemyHit.enemy;
            current = hitPoint.add(currentDir.mult(0.01));
            continue;
        }

        pierced = null;
        if (hitType === 'enemy') enemyBouncePoints.push(hitPoint);
        else bouncePoints.push(hitPoint);

        if (typeof normal === 'string') {
            if (normal === 'x') currentDir.x *= -1;
            else currentDir.y *= -1;
        } else {
            const dot = currentDir.dot(normal);
            currentDir = currentDir.sub(normal.mult(2 * dot)).norm();
        }
        current = hitPoint.add(currentDir.mult(0.5));
    }

    const tailLength = Math.min(Math.max(game.width, game.height) * 0.65, 460);
    points.push(current.add(currentDir.mult(tailLength)));
    return { points, bouncePoints, enemyBouncePoints };
}

export function buildCombatAimGuides(game, start, dir, recipe) {
    const scatterOffsets = buildCombatAimScatterOffsets(game, recipe);
    let pierce = recipe ? Math.max(0, Math.floor(recipe.pierce || 0)) : 0;
    if (pierce && hasRelic(game, 'tactical_kit_pierce')) pierce++;
    const beamRadius = (recipe?.isLaser || recipe?.laser > 0) ? getLaserBeamWidth(recipe) * laserWidthMult(game) / 2 : null;
    const radiusFor = isCopy => beamRadius ?? (recipe
        ? Projectile.calculateVisualParams(recipe, isCopy).radius
        : CONFIG.physics.bulletRadius);
    const guides = [{
        kind: 'main',
        guide: buildCombatAimGuide(game, start, dir, 3, { pierce, radius: radiusFor(false) }),
    }];

    scatterOffsets.forEach((angleOffset) => {
        guides.push({
            kind: 'scatter',
            guide: buildCombatAimGuide(game, start, dir.rotate(angleOffset), 3, { pierce, radius: radiusFor(true) }),
        });
    });

    return guides;
}

// One extra pellet, independent of scatter's five-layer steps and two-layer symmetric pair.
const KIT_PELLET_ANGLE = -0.12;
function hasKitPellet(game, recipe) {
    return recipe?.scatter > 0 && !recipe.wind && !recipe._replaceWithSonSword &&
        recipe.type !== 'flying_sword' && hasRelic(game, 'tactical_kit_scatter');
}

function buildCombatAimScatterOffsets(game, recipe) {
    if (!recipe || recipe.wind) return [];

    const baseScatter = Math.max(0, Math.floor(recipe.scatter || 0));
    if (baseScatter <= 0) return [];

    // [Ver 17.2] 散射编队改由「子弹自身」驱动（符文属性共鸣已取消）：
    // 20%/层 → 5 层 1 满副弹、50 层 10 满副弹，余数补 1 枚 partial 副弹。
    let childCount = Math.floor(baseScatter / 5) + ((baseScatter % 5) > 0 ? 1 : 0);
    if (typeof AttrScalingV2.computeScatterSplit === 'function') {
        try {
            const split = AttrScalingV2.computeScatterSplit(baseScatter);
            const total = Number(split?.physicalCopies);
            if (Number.isFinite(total) && total >= 0) childCount = total;
        } catch (_) { /* 退化到 20%/层 */ }
    }
    let scatterAngleReduction = 0;
    if (typeof AttrScalingV2.resolveBulletAttrPerks === 'function') {
        try {
            const perks = AttrScalingV2.resolveBulletAttrPerks(recipe) || {};
            scatterAngleReduction = Math.max(0, Math.min(1, Number(perks?.scatter?.scatterAngleReduction) || 0));
        } catch (_) { /* 退化 */ }
    }
    const guideCount = Math.min(10, childCount);
    const baseAngleMult = recipe._scatterAngleMultiplier !== undefined ? recipe._scatterAngleMultiplier : 1.0;
    const scatterAngleMult = baseAngleMult * (1 - scatterAngleReduction);
    const offsets = [];

    for (let idx = 1; idx <= Math.min(guideCount, 6); idx++) {
        const sign = idx % 2 === 0 ? -1 : 1;
        const multiplier = Math.ceil(idx / 2);
        offsets.push(0.2 * multiplier * sign * scatterAngleMult);
    }

    if (hasKitPellet(game, recipe)) offsets.push(KIT_PELLET_ANGLE);
    return offsets;
}

function drawModuleFootprintOutline(ctx, rect, footprint, color, pulse = 0) {
    if (!ctx || !rect || !footprint) return false;
    const { x, y, w, h } = rect;
    const px = (v) => x + w * v;
    const py = (v) => y + h * v;
    const wobble = 1 + pulse * 0.04;

    ctx.save();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();

    switch (footprint) {
        case 'fin-left':
            ctx.moveTo(px(0.20), py(0.18));
            ctx.lineTo(px(0.52), py(0.48));
            ctx.lineTo(px(0.80), py(0.84));
            break;
        case 'fin-right':
            ctx.moveTo(px(0.80), py(0.18));
            ctx.lineTo(px(0.48), py(0.48));
            ctx.lineTo(px(0.20), py(0.84));
            break;
        case 'diamond':
            ctx.moveTo(px(0.50), py(0.18));
            ctx.lineTo(px(0.76), py(0.48));
            ctx.lineTo(px(0.50), py(0.84));
            ctx.lineTo(px(0.24), py(0.48));
            ctx.closePath();
            break;
        case 'chamber':
            ctx.ellipse(px(0.50), py(0.52), w * 0.30 * wobble, h * 0.30, 0, 0, Math.PI * 2);
            break;
        case 'triangle-core':
            ctx.moveTo(px(0.50), py(0.18));
            ctx.lineTo(px(0.78), py(0.82));
            ctx.lineTo(px(0.22), py(0.82));
            ctx.closePath();
            break;
        case 'cup':
            ctx.moveTo(px(0.18), py(0.30));
            ctx.quadraticCurveTo(px(0.18), py(0.84), px(0.50), py(0.84));
            ctx.quadraticCurveTo(px(0.82), py(0.84), px(0.82), py(0.30));
            break;
        case 'yoke':
            ctx.moveTo(px(0.50), py(0.18));
            ctx.lineTo(px(0.50), py(0.48));
            ctx.moveTo(px(0.50), py(0.48));
            ctx.lineTo(px(0.24), py(0.82));
            ctx.moveTo(px(0.50), py(0.48));
            ctx.lineTo(px(0.76), py(0.82));
            break;
        case 'hourglass':
            ctx.moveTo(px(0.22), py(0.14));
            ctx.lineTo(px(0.78), py(0.14));
            ctx.lineTo(px(0.50), py(0.50));
            ctx.lineTo(px(0.78), py(0.86));
            ctx.lineTo(px(0.22), py(0.86));
            ctx.lineTo(px(0.50), py(0.50));
            ctx.closePath();
            break;
        case 'crescent':
            ctx.moveTo(px(0.22), py(0.28));
            ctx.quadraticCurveTo(px(0.86), py(0.10), px(0.78), py(0.62));
            ctx.quadraticCurveTo(px(0.72), py(0.90), px(0.34), py(0.78));
            break;
        case 'spiral':
            ctx.arc(px(0.50), py(0.50), Math.min(w, h) * 0.32, -0.3, Math.PI * 1.75);
            ctx.arc(px(0.50), py(0.50), Math.min(w, h) * 0.17, Math.PI * 1.75, Math.PI * 0.45, true);
            break;
        case 'prism':
            ctx.moveTo(px(0.50), py(0.18));
            ctx.lineTo(px(0.76), py(0.74));
            ctx.lineTo(px(0.24), py(0.74));
            ctx.closePath();
            ctx.moveTo(px(0.50), py(0.18));
            ctx.lineTo(px(0.50), py(0.84));
            break;
        case 'bridge':
            ctx.moveTo(px(0.12), py(0.72));
            ctx.quadraticCurveTo(px(0.50), py(0.20), px(0.88), py(0.72));
            ctx.moveTo(px(0.32), py(0.72));
            ctx.lineTo(px(0.68), py(0.72));
            break;
        default:
            return false;
    }

    ctx.stroke();
    ctx.restore();
    return true;
}

const DEFAULT_DELAYED_SLOT_ROUNDS = Object.freeze({
    multicast: 1,
    recall: 2,
    split: 2,
    wheel: 3,
    giant: 4,
    energy_wheel: 5,
    launcher: 4,
    explosive: 2,
    overcharge: 3,
    relic: 5,
    laser: 4,
});

const DEFAULT_ZONE_CHANCE_BY_ROUND = Object.freeze([
    { maxRound: 3, chance: 0.12, maxCount: 1 },
    { maxRound: 5, chance: 0.14, maxCount: 1 },
    { maxRound: 9, chance: 0.20, maxCount: 2 },
    { maxRound: 999, chance: 0.24, maxCount: 2 },
]);

const SLOT_RELIC_ACCELERATORS = Object.freeze({
    explosive: { relicId: 'explosive_ammo', minRound: 3 },
    laser: { relicId: 'optical_lens', minRound: 4 },
});

function getV12BottomRewardGates() {
    const gates = CONFIG?.balance?.v12Funnel?.bottomRewardGates || {};
    const unlockRounds = {
        ...DEFAULT_DELAYED_SLOT_ROUNDS,
        ...(gates.specialSlotMinRound || {}),
        ...(gates.unlockRoundByType || {}),
    };
    const zoneChanceByRound = Array.isArray(gates.zoneChanceByRound) && gates.zoneChanceByRound.length > 0
        ? gates.zoneChanceByRound
        : DEFAULT_ZONE_CHANCE_BY_ROUND;
    return {
        minZoneRound: Math.max(1, Math.floor(Number(gates.minZoneRound ?? 2))),
        unlockRounds,
        zoneChanceByRound,
    };
}

function getZoneTierForRound(zoneChanceByRound, round) {
    for (const tier of zoneChanceByRound) {
        if (round <= (Number(tier?.maxRound) || 999)) {
            return {
                chance: Math.max(0, Math.min(1, Number(tier?.chance) || 0)),
                maxCount: Math.max(0, Math.floor(Number(tier?.maxCount) || 0)),
            };
        }
    }
    return { chance: 0, maxCount: 0 };
}

/**
 * [Ver 12.0] 判断高阶特殊槽/底部高阶槽在当前回合与前置资源条件下是否已解锁。
 * 消费 CONFIG.balance.v12Funnel.bottomRewardGates：R1–R2 仅保留最基础槽位（连射槽 multicast）。
 */
export function isHighTierSlotUnlocked(game, slotType) {
    if (!slotType) return false;
    if (game?._isTutorialRun) return true;
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const { unlockRounds } = getV12BottomRewardGates();
    const requiredRound = Math.max(1, Math.floor(Number(unlockRounds[slotType] ?? 4)));
    if (round >= requiredRound) return true;

    const accel = SLOT_RELIC_ACCELERATORS[slotType];
    if (accel && Array.isArray(game?.ownedRelics) && game.ownedRelics.includes(accel.relicId)) {
        return round >= accel.minRound;
    }
    return false;
}

export function filterAllowedSpecialSlots(game, slotTypes = []) {
    if (!Array.isArray(slotTypes)) return [];
    const owned = new Set(Array.isArray(game?.unlockedSlots) ? game.unlockedSlots : []);
    return slotTypes.filter(type => {
        if (!type) return false;
        if (type === 'multicast' || type === 'skill_point') return true;
        if (owned.has(type)) return true;
        return isHighTierSlotUnlocked(game, type);
    });
}

function buildEffectiveSpecialSlotPool(game) {
    const ownedPool = Array.from(new Set([
        'multicast',
        'skill_point',
        ...(Array.isArray(game?.unlockedSlots) ? game.unlockedSlots : []),
    ])).filter(Boolean);
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    // 常规特殊槽（分裂/轮盘/巨化）在 R2+ 有自然概率随机客串；回溯(recall)及额外槽位上限仍由商店/遗物解锁
    if (round >= 2 && !game?._suppressSurpriseConventionalSlots) {
        const candidates = ['split', 'wheel', 'giant'].filter(t => !ownedPool.includes(t));
        if (candidates.length > 0 && Math.random() < 0.25) {
            const pick = candidates[Math.floor(Math.random() * candidates.length)];
            if (pick) ownedPool.push(pick);
        }
    }
    const seq = ownedPool.slice();
    for (let i = seq.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [seq[i], seq[j]] = [seq[j], seq[i]];
    }
    if (game?._lastUnlockedSlotType && seq.includes(game._lastUnlockedSlotType)) {
        const prioritized = game._lastUnlockedSlotType;
        game._lastUnlockedSlotType = null;
        return [prioritized, ...seq.filter(t => t !== prioritized)];
    }
    return seq;
}

export function getAllowedBottomRewardTypes(game) {
    const cfg = CONFIG.gameplay || {};
    const allTypes = Array.isArray(cfg.bottomRewardOnlyTypes) ? cfg.bottomRewardOnlyTypes : ['explosive', 'laser', 'overcharge'];
    if (game?._isTutorialRun) return allTypes.slice();
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const { minZoneRound } = getV12BottomRewardGates();
    return allTypes.filter(type => {
        if (isHighTierSlotUnlocked(game, type)) {
            if (round >= minZoneRound) return true;
            const accel = SLOT_RELIC_ACCELERATORS[type];
            return !!(accel && Array.isArray(game?.ownedRelics) && game.ownedRelics.includes(accel.relicId) && round >= accel.minRound);
        }
        return false;
    });
}

/**
 * [Ver 12.0] 初期钉盘稀缺化种子函数（直接消费 CONFIG.balance.v12Funnel.starterPinboard）：
 * R1 开局保底 2 弹 + 1 伤，至多 3 弹 + 2 伤，其余全为普通白钉，严禁白送穿透/散射/元素大礼包。
 */
export function seedScarceStarterPinboard(game, random = Math.random) {
    if (!game || game._runStateRestoreActive || game.pinboardStarterSeeded !== false) {
        return { seeded: false, legacy: game?.pinboardStarterSeeded === undefined, results: [] };
    }
    const candidates = (game.pegs || []).filter(peg => peg
        && peg.shape !== 'barrier'
        && Number.isInteger(peg.moduleSlotIdx)
        && Number.isInteger(peg.modulePegIdx));
    const starterCfg = CONFIG?.balance?.v12Funnel?.starterPinboard || {};
    const guaranteed = starterCfg.guaranteedCounts || {};
    const maxInit = starterCfg.maxInitialCounts || {};
    const extraChances = starterCfg.extraRandomChances || {};

    const minBounce = Math.max(0, Math.floor(Number(guaranteed.bounce ?? 3)));
    const maxBounce = Math.max(minBounce, Math.floor(Number(maxInit.bounce ?? 4)));
    const minDamage = Math.max(0, Math.floor(Number(guaranteed.damage ?? 2)));
    const maxDamage = Math.max(minDamage, Math.floor(Number(maxInit.damage ?? 3)));
    const extraBounceChance = Math.max(0, Number(extraChances.bounce ?? 0.025));
    const extraDamageChance = Math.max(0, Number(extraChances.damage ?? 0.015));
    const starterTypes = (starterCfg.randomStarterTypes || []).filter(type => maxInit[type] >= 1);
    const guaranteedCount = minBounce + minDamage + (starterTypes.length ? 1 : 0);
    if (candidates.length < guaranteedCount) {
        return { seeded: false, reason: 'not-enough-pegs', results: [] };
    }

    // 全部先重置为纯净普通白钉，杜绝模块预置或旧逻辑混入穿透/元素钉
    for (const peg of candidates) {
        peg.type = 'normal';
        peg.level = 1;
        delete peg.infusedRuneId;
        delete peg.fusionSourceLevel;
        if (Array.isArray(game.currentModuleLayout)) {
            setModulePegState(game.currentModuleLayout[peg.moduleSlotIdx], peg, {
                type: 'normal', level: 1, source: 'v12-starter-white', infusedRuneId: null, fusionSourceLevel: null,
            });
        }
    }

    // Fisher-Yates 随机洗牌挑选稀缺属性钉位点
    const pool = candidates.slice();
    for (let i = pool.length - 1; i > 0; i--) {
        const raw = Number(random());
        const j = Math.min(i, Math.max(0, Math.floor((Number.isFinite(raw) ? raw : 0) * (i + 1))));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const results = [];
    const assignPeg = (peg, type, isGuaranteed) => {
        peg.type = type;
        peg.level = 1;
        if (Array.isArray(game.currentModuleLayout)) {
            setModulePegState(game.currentModuleLayout[peg.moduleSlotIdx], peg, {
                type, level: 1, source: isGuaranteed ? 'v12-starter' : 'v12-starter-extra',
            });
        }
        results.push({
            order: results.length,
            type,
            level: 1,
            guaranteed: isGuaranteed,
            x: peg.pos.x,
            y: peg.pos.y,
            moduleSlotIdx: peg.moduleSlotIdx,
            modulePegIdx: peg.modulePegIdx,
        });
    };

    let cursor = 0;
    let bounceCount = 0;
    let damageCount = 0;
    for (let i = 0; i < minBounce && cursor < pool.length; i++, cursor++) {
        assignPeg(pool[cursor], 'bounce', true);
        bounceCount++;
    }
    for (let i = 0; i < minDamage && cursor < pool.length; i++, cursor++) {
        assignPeg(pool[cursor], 'damage', true);
        damageCount++;
    }
    // 其余白钉仅按极低概率尝试补至 maxInitialCounts 上限（禁止穿透/散射/元素）
    if (starterTypes.length) {
        const index = Math.min(starterTypes.length - 1, Math.floor(Math.max(0, Number(random()) || 0) * starterTypes.length));
        assignPeg(pool[cursor++], starterTypes[index], true);
    }
    for (; cursor < pool.length; cursor++) {
        if (bounceCount >= maxBounce && damageCount >= maxDamage) break;
        const roll = Number(random());
        if (!Number.isFinite(roll)) continue;
        if (bounceCount < maxBounce && roll < extraBounceChance) {
            assignPeg(pool[cursor], 'bounce', false);
            bounceCount++;
        } else if (damageCount < maxDamage && roll >= extraBounceChance && roll < extraBounceChance + extraDamageChance) {
            assignPeg(pool[cursor], 'damage', false);
            damageCount++;
        }
    }

    game.pinboardStarterSeeded = true;
    game.pinboardCollectionVersion = 1;
    game.pinboardStarterResults = results;
    const randomChances = {
        bounce: extraBounceChance,
        damage: extraDamageChance,
        pierce: 0,
    };
    eventBus.emit('pinboard:starter-seeded', {
        results,
        guaranteedCount,
        randomChances,
        legacy: false,
        v12Scarce: true,
    });
    return { seeded: true, legacy: false, results, guaranteedCount, randomChances };
}

function pickBottomRewardType(game, allowedTypes = null) {
    const cfg = CONFIG.gameplay || {};
    const types = Array.isArray(allowedTypes) && allowedTypes.length > 0
        ? allowedTypes
        : (Array.isArray(cfg.bottomRewardOnlyTypes) ? cfg.bottomRewardOnlyTypes : ['explosive', 'laser']);
    const baseWeights = cfg.bottomRewardZoneWeights || {};
    const runtimeWeights = game && game.unlockedWeights ? game.unlockedWeights : {};
    const weighted = types
        .map(type => ({ type, weight: Math.max(0, runtimeWeights[type] || baseWeights[type] || 0) }))
        .filter(item => item.weight > 0);
    if (!weighted.length) return types[0] || 'explosive';
    const total = weighted.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * total;
    for (const item of weighted) {
        r -= item.weight;
        if (r <= 0) return item.type;
    }
    return weighted[0].type;
}

function makeBottomRewardBarrier(x, y1, y2, rewardType) {
    const peg = new Peg(x, (y1 + y2) / 2, 'pink');
    peg.shape = 'barrier';
    peg.segment = { x1: x, y1, x2: x, y2 };
    peg.thickness = Math.max((CONFIG.physics.pegRadius || 4) * 2.15, 8.5);
    peg.radius = peg.thickness / 2;
    peg.level = 1;
    peg.layoutRole = 'bottom_reward_gate';
    peg.rewardLaneType = rewardType;
    return peg;
}

// @perf-impact: Bottom reward lanes add a small capped number of barrier Peg strokes and flat HUD bands; Peg shadow remains CONFIG.performance-gated.
export function buildBottomRewardZones(game, maxPegY, canvasWidth, canvasHeight) {
    const allowedTypes = getAllowedBottomRewardTypes(game);
    if (allowedTypes.length === 0) return { zones: [], barriers: [] };

    const cfg = CONFIG.gameplay || {};
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const { zoneChanceByRound } = getV12BottomRewardGates();
    const tier = game?._isTutorialRun
        ? { chance: cfg.bottomRewardZoneChance ?? 0.22, maxCount: cfg.bottomRewardZoneMaxCount || 1 }
        : getZoneTierForRound(zoneChanceByRound, round);
    // 若玩家凭借遗物提前解锁了高阶奖励区但尚未到 minZoneRound，则给予最小概率与 1 槽上限
    const effectiveChance = tier.chance > 0 ? tier.chance : (allowedTypes.length > 0 && round >= 3 ? 0.12 : 0);
    const maxCount = tier.maxCount > 0 ? tier.maxCount : (effectiveChance > 0 ? 1 : 0);
    if (effectiveChance <= 0 || maxCount <= 0 || Math.random() >= effectiveChance) return { zones: [], barriers: [] };

    const maxRadius = (CONFIG.physics.marbleRadius || 5.8) + (CONFIG.physics.maxMarbleSizeBonus || 0);
    const zoneWidth = Math.max(18, maxRadius * 2 * (cfg.bottomRewardZoneWidthMultiplier || 1.5));
    const zoneHeight = Math.max(34, cfg.bottomRewardZoneHeight || 48);
    const barrierHalf = Math.max((CONFIG.physics.pegRadius || 4) * 2.15, 8.5) / 2;
    const centerClearance = Math.min(zoneWidth / 2 - 2, maxRadius + barrierHalf);
    const top = Math.min(
        canvasHeight - zoneHeight - 28,
        Math.max(maxPegY + 46, canvasHeight - 128)
    );
    const minX = Math.max(18, (CONFIG.physics.marbleRadius || 5.8) * 2);
    const maxX = Math.max(minX, canvasWidth - zoneWidth - minX);
    const lanes = [
        canvasWidth * 0.28 - zoneWidth / 2,
        canvasWidth * 0.50 - zoneWidth / 2,
        canvasWidth * 0.72 - zoneWidth / 2,
    ].map(x => Math.max(minX, Math.min(maxX, x)));
    const shuffled = lanes
        .map(x => ({ x, roll: Math.random() }))
        .sort((a, b) => a.roll - b.roll)
        .map(item => item.x);
    const additionalChance = Math.max(0, Math.min(1, cfg.bottomRewardZoneAdditionalChance ?? 0.35));
    const targetCount = 1;
    let count = targetCount;
    while (count < Math.min(maxCount, shuffled.length) && Math.random() < additionalChance) {
        count++;
    }

    const zones = [];
    const barriers = [];
    for (let i = 0; i < count; i++) {
        const x = shuffled[i];
        const type = pickBottomRewardType(game, allowedTypes);
        const display = CONFIG.ui.attributeDisplay[type] || {};
        const zone = {
            id: `bottom_reward_${type}_${Math.round(x)}_${Math.round(top)}_${i}`,
            x,
            y: top,
            w: zoneWidth,
            h: zoneHeight,
            entryX1: x + centerClearance,
            entryX2: x + zoneWidth - centerClearance,
            type,
            color: display.color || '#fbbf24',
            label: display.name || type,
        };
        zones.push(zone);
        barriers.push(
            makeBottomRewardBarrier(x, top, top + zoneHeight, type),
            makeBottomRewardBarrier(x + zoneWidth, top, top + zoneHeight, type),
        );
    }
    return { zones, barriers };
}

function drawBottomRewardZones(ctx, zones) {
    if (!ctx || !Array.isArray(zones) || zones.length === 0) return;
    ctx.save();
    for (const zone of zones) {
        if (!zone) continue;
        if (zone.workshopDevice) continue;
        const color = zone.color || '#fbbf24';
        const attrMeta = CONFIG?.ui?.attributeDisplay?.[zone.type] || {};
        const icon = attrMeta.icon || '✦';

        // 深色黑曜石凹槽底 + 元素发光内井（告别细线框与杂乱挡板文字）
        ctx.fillStyle = 'rgba(8, 12, 22, 0.78)';
        ctx.beginPath();
        ctx.roundRect(zone.x, zone.y, zone.w, zone.h, 5);
        ctx.fill();

        const wellGrad = ctx.createLinearGradient(zone.x, zone.y, zone.x, zone.y + zone.h);
        wellGrad.addColorStop(0, hexToRgba(color, 0.34));
        wellGrad.addColorStop(0.55, hexToRgba(color, 0.14));
        wellGrad.addColorStop(1, 'rgba(7, 10, 20, 0.45)');
        ctx.fillStyle = wellGrad;
        ctx.beginPath();
        ctx.roundRect(zone.x + 2, zone.y + 2, Math.max(2, zone.w - 4), Math.max(2, zone.h - 4), 4);
        ctx.fill();

        // 厚实古铜底托门槛
        const sillGrad = ctx.createLinearGradient(zone.x, zone.y + zone.h - 6, zone.x, zone.y + zone.h);
        sillGrad.addColorStop(0, '#efc75a');
        sillGrad.addColorStop(0.55, '#8a5d22');
        sillGrad.addColorStop(1, '#26180a');
        ctx.fillStyle = sillGrad;
        ctx.fillRect(zone.x + 1, zone.y + zone.h - 5.5, Math.max(2, zone.w - 2), 5.5);

        // 顶部柔和元素导引光条
        if (Number.isFinite(zone.entryX1) && Number.isFinite(zone.entryX2) && zone.entryX2 > zone.entryX1) {
            ctx.fillStyle = hexToRgba(color, 0.55);
            ctx.fillRect(zone.entryX1, zone.y + 1, zone.entryX2 - zone.entryX1, 3);
        }

        // 居中紧凑元素徽章（无挡板文字）
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 13px sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(icon, zone.x + zone.w / 2, zone.y + zone.h * 0.46);
    }
    ctx.restore();
}

export function getEffectiveSelectionReq(game) {
    return Math.min(5, (CONFIG.gameplay.selectionReq || 3) + Math.max(0, Math.floor(Number(game?.runMagazineBonusSlots) || 0)));
}

function buildFallbackMarbleQueue(game) {
    const cfg = CONFIG.gameplay || {};
    const required = getEffectiveSelectionReq(game);
    const existingPool = Array.isArray(game.marblesPool) ? game.marblesPool : [];
    const selected = Array.isArray(game.selectedMarbles) ? game.selectedMarbles : [];
    const queue = selected
        .map(i => existingPool[i])
        .filter(Boolean);

    for (const marble of existingPool) {
        if (queue.length >= required) break;
        if (marble && !queue.includes(marble)) queue.push(marble);
    }

    const rewardOnlyTypes = new Set(cfg.bottomRewardOnlyTypes || []);
    const weighted = Object.entries(game.unlockedWeights || CONFIG.probabilities || {})
        .filter(([type, weight]) => (weight || 0) > 0 && !rewardOnlyTypes.has(type) && type !== 'normal')
        .map(([type, weight]) => ({ type, weight }));
    const total = weighted.reduce((sum, item) => sum + item.weight, 0);
    const pickType = () => {
        if (total <= 0 || weighted.length === 0) return 'white';
        let roll = Math.random() * total;
        for (const item of weighted) {
            roll -= item.weight;
            if (roll <= 0) return item.type;
        }
        return weighted[0].type;
    };

    while (queue.length < required) {
        queue.push(new MarbleDefinition(pickType()));
    }
    return queue.slice(0, required);
}

/**
 * [Ver 17.2] 50 层上限收口（契约 A）：
 * 任何路径编译出的子弹属性层数严格 ≤ `MAX_BULLET_ATTR_LAYERS`，超出部分转入
 * `_attrOverflow[attr]`（供「精炼专精 · 溢层化词条」消耗），绝不静默丢弃。
 */
function applyAttributeLayerCeiling(recipe) {
    if (!recipe || typeof recipe !== 'object') return recipe;
    const cap = Math.max(1, Math.floor(Number(AttrScalingV2.MAX_BULLET_ATTR_LAYERS) || 50));
    const keys = Array.isArray(AttrScalingV2.STACKABLE_ATTR_KEYS) && AttrScalingV2.STACKABLE_ATTR_KEYS.length
        ? AttrScalingV2.STACKABLE_ATTR_KEYS
        : ['damage', 'bounce', 'pierce', 'scatter', 'multicast', 'pyro', 'cryo', 'lightning', 'venom'];
    for (const key of keys) {
        const raw = Number(recipe[key]);
        if (!Number.isFinite(raw) || raw <= cap) continue;
        const overflow = raw - cap;
        if (!recipe._attrOverflow || typeof recipe._attrOverflow !== 'object') recipe._attrOverflow = {};
        recipe._attrOverflow[key] = Math.max(0, Number(recipe._attrOverflow[key]) || 0) + overflow;
        recipe[key] = cap;
    }
    return recipe;
}

/**
 * [Ver 17.1] 弹珠 → 子弹编译的唯一收口：
 *  1) 超凡珠（type === 'transcendent:<formKey>'）补写 `_refine.forms[form].rank=1`、
 *     `_transcendentForm` / `_transcendentOrigin` / `rarity: 'transcendent'` 与签名基础属性；
 *  2) laser / overcharge / echo 严格 ≤ 1 层，溢出层友好转化为 `+1 damage`。
 * @param {object} recipe
 * @param {object} marbleDef
 */
function applyMarbleCompileContract(recipe, marbleDef) {
    if (!recipe || typeof recipe !== 'object') return recipe;
    applyTranscendentMarbleCompile(recipe, marbleDef);
    // 先由工坊侧把溢出层转化为 +1 damage，再由缩放引擎 SSOT 做最终 0|1 归一与 isLaser 同步
    clampSingleLayerSpecialRecipe(recipe);
    clampSingleLayerSpecialsOnRecipe(recipe);
    // [Ver 17.2] 严守 50 层上限，溢层转 `_attrOverflow` 供精炼专精词条消耗
    applyAttributeLayerCeiling(recipe);
    return recipe;
}

/**
 * [Ver 17.1] 弹珠进入收集阶段前的一次性收口：超凡珠标记 + 单层特殊属性去重
 */
function prepareMarbleCollected(marbleDef, collected) {
    const transcendentMeta = resolveTranscendentForm(marbleDef?.type);
    if (transcendentMeta && marbleDef) {
        marbleDef.rarity = 'transcendent';
        marbleDef.isTranscendent = true;
        marbleDef._transcendentForm = transcendentMeta.key;
        marbleDef._transcendentOrigin = marbleDef._transcendentOrigin || 'distillation';
        marbleDef.innateStacks = clampSingleLayerStackCount(marbleDef.type, 1);
    }
    return clampSingleLayerCollectedSpecials(collected);
}

export const game_phase = {
    ...pinball_mechanisms,
/**
     * @method advanceWave
     * @description [DEAD CODE] 此方法从未被调用，其职责已由 phase_finalizeRound 完全承担。
     * [fix] 移除了幽灵调用 this.resolveTemperatureAndAdvance()：
     *   - 该方法在整个项目历史中从未被实现（只有调用，没有定义）
     *   - 温度结算逻辑已完整实现于 phase_enemy_processTurn() 中
     *   - 此方法本身也是死代码（无调用者），保留仅作历史参考
     */
    phase_advanceWave() { 
        // [fix] 移除幽灵调用：this.resolveTemperatureAndAdvance() 从未被实现
        // 温度结算已在 phase_enemy_processTurn() 中逐敌处理，无需在此重复
        // 根据场上敌人行数决定生成多少行新敌人
        const rows = new Set(this.enemies.filter(e=>e.active).map(e => Math.floor(e.pos.y))); 
        let spawnCount = 1; 
        if (rows.size < 3) spawnCount = 2; // 如果敌人行数少于3，则生成2行
        this.spawn_spawnEnemyRow(spawnCount); 
        
        // [BUGFIX #5b] 删除此处的 round++，避免与 phase_finalizeRound 中的 round++ 重复执行
        // 原 Bug: round++ 在 phase_advanceWave 和 phase_finalizeRound 中均执行，导致回合计数异常
        // 回合计数的唯一执行位置保留在 phase_finalizeRound 中
        this.prevRoundDamage = this.roundDamage; // 记录上一回合伤害
        this.roundDamage = 0; // 重置本回合伤害
        // 重置实时 DPS 滑窗
        this._damageRecentSamples = [];
        this._dps = 0;
        // 事件总线广播波次推进（[BUGFIX #5b] 保留：不在此处更新 DOM，由 UI 监听 wave:advance 事件处理）
        eventBus.emit(EVENT_TYPES.WAVE_ADVANCED, { round: this.round });
    },

/**
     * @method switchPhase
     * @description 切换游戏阶段。
     * @param {string} newPhase - **重要参数** 新阶段名称 ('selection', 'gathering', 'combat', 'gameover')。
     */
    phase_switchPhase(newPhase) {
        const oldPhase = this.phase;
        // game_over.js owns a short presentation delay. If a new run starts
        // during that delay, reject the stale transition at the coordinator.
        if (newPhase === 'gameover' && !this.gameOver) return false;
        ceremonyDirector.dismissAll(this, 'phase_switch');
        if (oldPhase !== newPhase) {
            this._phaseLifecycleEpoch = (Number.isInteger(this._phaseLifecycleEpoch) ? this._phaseLifecycleEpoch : 0) + 1;
            if (oldPhase === 'combat' && typeof this.flushPendingShardDrops === 'function') {
                this.flushPendingShardDrops();
            }
            if (typeof this.input_cancelActiveInteraction === 'function') {
                this.input_cancelActiveInteraction(null, { reason: `phase:${oldPhase}->${newPhase}` });
            }
            if (newPhase === 'combat' || newPhase === 'training' || newPhase === 'gameover' || newPhase === 'meta') {
                if (this._onRuneLauncherClosedRestoreWorkshop) {
                    this._onRuneLauncherClosedRestoreWorkshop = null;
                }
                const isPCMode = typeof document !== 'undefined'
                    && (document.body?.classList?.contains('pc-mode') || (typeof window !== 'undefined' && window.innerWidth > 1024));
                if (!isPCMode && typeof this._isRuneLauncherOpen === 'function' && this._isRuneLauncherOpen()) {
                    this.ui_closeRuneLauncher?.({ force: true, restoreFocus: false, interruptContext: 'phase_switch' });
                }
            }
        }
        this.phase = newPhase;

        // [DEBUG-LOG] 记录每次 phase 切换的来源和调用栈
        // [BUGFIX] 使用 _isRuneLauncherOpen() 兼容 PC 模式和移动端模式
        const launcherVisible = this._isRuneLauncherOpen ? this._isRuneLauncherOpen() : false;
        if (launcherVisible) {
            console.warn('[phase_switchPhase] ⚠️ 符文发射器打开期间发生 phase 切换！' + oldPhase + ' -> ' + newPhase + '\n调用栈:', new Error().stack);
        } else {
            console.log('[phase_switchPhase] ' + oldPhase + ' -> ' + newPhase);
        }
        
        // 事件总线广播阶段切换
        eventBus.emit(EVENT_TYPES.PHASE_CHANGED, { from: oldPhase, to: newPhase });
        
        // [修复] 每次切换阶段时重置 container 的 3D 变换，防止研磨阶段的倾斜特效泄漏到其他阶段
        if (newPhase !== 'combat') {
            document.getElementById('boss-souls-bar')?.classList?.remove?.('is-visible');
        }
        const container = document.getElementById('game-container');
        if (container) {
            container.style.transform = '';
            container.style.perspective = '';
            container.style.transition = '';
        }
        
        this.ui_updateUI(); // 更新 UI 界面
        // [重构] 将阶段标题的 DOM 操作集中到 ui_system.js 的 ui_onPhaseChange 方法中
        this.ui_onPhaseChange(newPhase);
        if (newPhase === 'gathering' && typeof this.workshop_renderHud === 'function') {
            this.workshop_renderHud();
        } else if (typeof this.workshop_hideHud === 'function') {
            this.workshop_hideHud();
        }
        if (typeof this.sys_flushDeferredLifecycleContinuations === 'function') {
            this.sys_flushDeferredLifecycleContinuations();
        }
        return true;
    },

/**
     */
    phase_startGatheringPhase() {
        const isRegrind = !!this.workshopState?.regrind;
        const suspendedBattle = !!this._workshopBattleReturn;
        // 保存上一回合的伤害数据
        if (!suspendedBattle && this.shotDamageHistory.length > 0) {
            this.roundDamageHistory.push({
                round: this.round,
                shots: this.shotDamageHistory.map(s => ({ total: s.total, byAttr: { ...s.byAttr } }))
            });
        }

        // --- [遗物 Hook] 混沌契约 (chaos_pact)：跳过研磨阶段，直接进入战斗 ---
        // 规则：契约持有者无法进行研磨；ammoQueue 复用上一回合的子弹快照，没有则用默认基础子弹兜底。
        // [v2 重构] 必须在切换到 gathering / 构建钉板之前判断并提前返回。
        if (this.ownedRelics && this.ownedRelics.includes('chaos_pact')) {
            const baseDmg = (CONFIG && CONFIG.gameplay && CONFIG.gameplay.baseDamage) || 1;
            const defaultRecipe = () => ({
                damage: baseDmg, bounce: 0, pierce: 0, scatter: 0, explosive: false,
                isMatryoshka: false, isLaser: false, nestedPayload: null, chainPayload: null,
                multicast: 0, flying_sword: 0, cryo: 0, pyro: 0, lightning: 0, laser: 0,
                wind: 0, overcharge: 0, level: 1, type: 'normal'
            });
            const snapshot = this._lastFiredAmmoSnapshot?.filter(r => !r?._isMirrorPhantom);
            if (snapshot && snapshot.length > 0) {
                this.ammoQueue = snapshot.map(r => ({ ...r }));
            } else {
                this.ammoQueue = [defaultRecipe(), defaultRecipe(), defaultRecipe()];
            }
            if (typeof showToast === 'function') showToast('混沌契约：跳过研磨，直接进入战斗！');
            if (typeof this.phase_startCombatPhase === 'function') this.phase_startCombatPhase();
            else this.phase_switchPhase('combat');
            return;
        }

        // Round-start banner switches to the gathering background before this initializer runs.
        // If that transitional state is saved/restored or a special flow cleared marbleQueue,
        // rebuild launchable marble definitions here instead of entering an empty grind.
        if (!isRegrind && (!Array.isArray(this.marbleQueue) || this.marbleQueue.length === 0)) {
            this.marbleQueue = buildFallbackMarbleQueue(this);
            this.marblesPool = this.marbleQueue.slice();
            this.selectedMarbles = this.marbleQueue.map((_, idx) => idx);
        }
        // [Ver 14.0] 兑现遗物解锁赠予的保底属性弹珠（guaranteedNextRound），替换本轮白胚珠让玩家切实收到
        if (!isRegrind && !this._runStateRestoreActive && !this._isTutorialRun
            && Array.isArray(this.guaranteedNextRound) && this.guaranteedNextRound.length > 0
            && Array.isArray(this.marbleQueue) && this.marbleQueue.length > 0) {
            const remainingGuaranteed = [];
            for (const rawKey of this.guaranteedNextRound) {
                const key = typeof rawKey === 'string' ? rawKey : rawKey?.type;
                if (!key || !CONFIG.ui?.attributeDisplay?.[key]) continue;
                const whiteIdx = this.marbleQueue.findIndex(m => m?.type === 'white');
                if (whiteIdx >= 0 && !this.marbleQueue.some(m => m?.type === key)) {
                    this.marbleQueue[whiteIdx] = new MarbleDefinition(key);
                    if (Array.isArray(this.workshopState?.marbleTypes) && whiteIdx < this.workshopState.marbleTypes.length) {
                        this.workshopState.marbleTypes[whiteIdx] = key;
                    }
                    if (Array.isArray(this.workshopState?.pack?.marbleTypes) && whiteIdx < this.workshopState.pack.marbleTypes.length) {
                        this.workshopState.pack.marbleTypes[whiteIdx] = key;
                    }
                } else {
                    remainingGuaranteed.push(rawKey);
                }
            }
            this.guaranteedNextRound = remainingGuaranteed;
            this.marblesPool = this.marbleQueue.slice();
        }
        if (typeof this.workshop_ensureActiveForGathering === 'function') {
            this.workshop_ensureActiveForGathering('legacy_save');
        }

        const initialSlotCount = Math.max(3, Array.isArray(this.marbleQueue) ? this.marbleQueue.length : 0);
        this._gatheringCatcherSlots = new Array(initialSlotCount).fill(null);
        this._gatheringExitTransition = null;
        this._showcaseFromPegboardExit = false;

        this.phase_switchPhase('gathering');
        if (typeof this.sys_scheduleLifecycleFrame === 'function') {
            this.sys_scheduleLifecycleFrame(() => this.ui_updateUICache(), { phaseBound: true });
        } else {
            requestAnimationFrame(() => this.ui_updateUICache());
        }
        // 确保每次进入收集阶段都初始化钉板，因为钉板可能在战斗阶段被清空
        // 或者在游戏重置后需要初始化。
        this.phase_gathering_initPachinko(this.round > 1);
        
        // --- 新增：初始化持久阈值变量 ---
        this.persistentThreshold = CONFIG.gameplay.initTriggerThreshold; 
        // -----------------------------
        this.ui.updateSkillPoints(this.skillPoints);
        // [PixiJS 迁移] 销毁所有残留特效的 PixiJS 适配器，防止阶段切换后孤立 Sprite 残留
        if (!suspendedBattle) pixiCleanupAllEffects(this);
        this.ammoQueue = [];
        this.dropBalls = []; 
        this.gatheringSessions = [];
        this.currentSession = null;
        this.activeMarbleIndex = 0; 
        this.combat_updateHitProgress(0, this.persistentThreshold);
        this.ui_updateGatheringQueueUI();
        this.ui_renderRecipeHUD();
        this.combat_updateMulticastDisplay(0);
        this.ui_renderRecipeHUD();

        // The workshop station owns the visible action and editor availability.
        // Editing is only exposed while the package is still awaiting a throw.
        if (typeof this.workshop_renderHud === 'function') this.workshop_renderHud();
        if (typeof this.workshop_syncEditorAvailability === 'function') this.workshop_syncEditorAvailability();
        // Gathering initialization is the single owner of its stable checkpoint,
        // regardless of whether the entry came from a pack or a selection flow.
        if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
    },

/**
     */
    // @section:pachinko_board_layout - 弹珠台布局计算与钉子生成
    // [v2 模块化重写] 钉板由 CONFIG.gameplay.moduleCols/Rows 定义，解锁顺序通过 moduleUnlockOrder 居中展开。
    // 每个模块独立生成自己区域内的钉子/特殊槽。普通钉子会按当前 unlockedWeights 随机赋予属性，随后符文融合继续补充注入。

    phase_gathering_initPachinko_v2(shouldInherit = false) {
        const cfg = CONFIG.gameplay;
        const canvasWidth = (this.width && this.width > 0) ? this.width : 400;
        const canvasHeight = (this.height && this.height > 0) ? this.height : 600;
        const moduleBuildCtx = this;
        const totalSlots = (cfg.moduleCols || 4) * (cfg.moduleRows || 3);

        // 确保 currentModuleLayout 存在；长度不匹配时由 ensureModuleLayoutInstances 迁移到当前网格。
        if (!Array.isArray(this.currentModuleLayout)) {
            this.currentModuleLayout = createDefaultModuleLayout(totalSlots, cfg.moduleDefaultSlots || 3);
        }
        this.currentModuleLayout = ensureModuleLayoutInstances(
            this.currentModuleLayout,
            totalSlots,
            cfg.moduleDefaultSlots || 3
        );

        const previousPegs = [...(this.pegs || [])];
        this.pegs = [];
        this.specialSlots = [];

        let maxPegY = 0;
        const activeSlots = getActiveModuleSlots(
            this.unlockedModuleSlots || cfg.moduleDefaultSlots || 3,
            totalSlots,
            cfg
        );

        for (const i of activeSlots) {
            const entry = this.currentModuleLayout[i];
            // 跳过空槽和被多格模块覆盖的非锚点槽（{ ref: anchorIdx }）
            if (!entry || isModuleRef(entry)) continue;
            const moduleId = getModuleIdFromEntry(entry);
            if (!moduleId) continue;
            const span = getModuleSpan(moduleId);
            const rect = calcModuleSlotRect(i, canvasWidth, canvasHeight, cfg, span);
            const result = buildModuleEntities(entry, rect.x, rect.y, rect.w, rect.h, moduleBuildCtx, i);
            if (result.pegs && result.pegs.length > 0) {
                for (const p of result.pegs) {
                    p.moduleSlotIdx = i;
                    this.pegs.push(p);
                    if (p.pos.y > maxPegY) maxPegY = p.pos.y;
                }
            }
            if (result.specialSlots && result.specialSlots.length > 0) {
                for (const s of result.specialSlots) {
                    s.moduleSlotIdx = i;
                    this.specialSlots.push(s);
                }
            }
        }

        const bottomReward = buildBottomRewardZones(this, maxPegY, canvasWidth, canvasHeight);
        this.bottomRewardZones = bottomReward.zones;
        for (const barrier of bottomReward.barriers) {
            this.pegs.push(barrier);
            if (barrier.segment && barrier.segment.y2 > maxPegY) maxPegY = barrier.segment.y2;
        }

        this.boardBottomY = maxPegY;

        // [继承] 上一回合钉子按索引保留 type/level（仅当数量一致且非粉色）
        if (shouldInherit && this.pinboardCollectionVersion !== 1 && previousPegs.length > 0) {
            for (let i = 0; i < this.pegs.length && i < previousPegs.length; i++) {
                const cur = this.pegs[i];
                const prev = previousPegs[i];
                if (prev && prev.type !== 'pink' && cur.type === 'normal') {
                    cur.type = prev.type;
                    cur.level = prev.level || 1;
                    if (prev.cooldownTimer !== undefined) cur.cooldownTimer = prev.cooldownTimer;
                }
            }
        }

        // [技能来源扩展] 进入钉盘前先重算技能并集；SP 由技能充能条发放，不再生成 skill_point 槽
        if (!this.workshopState?.regrind && typeof this.combat_recomputeActiveSkills === 'function') {
            this.combat_recomputeActiveSkills({ allowEditorPopup: false });
        }
        // [unlock_slot 遗物 + slot_count_up] 在模块外额外创建随机特殊槽
        // 默认开启连射(multicast)+技能(skill_point)，已购特殊槽无回合锁死，全盘 18%~86% 高度均匀随机打散
        const effectiveSlots = buildEffectiveSpecialSlotPool(this);
        const effectiveSlotCount = Math.max(2, Math.min(5, this.slotCount || 2));
        if (effectiveSlots.length > 0 && effectiveSlotCount > 0) {
            const validIdx = this.pegs.map((p, i) => i).filter(i => {
                const peg = this.pegs[i];
                if (!peg || peg.type === 'mech') return false;
                if (peg.type === 'pink' || peg.shape === 'barrier') return false;
                // 机构构件周围半径 + 20 px 内不撒槽（避开扣留/旋翼/落靶的物理区）。
                return !this.pegs.some(m => m && m.type === 'mech' && m.pos
                    && Math.hypot((m.pos.x || 0) - peg.pos.x, (m.pos.y || 0) - peg.pos.y)
                        < (Number(m.radius) || 8) + 20);
            });
            const used = new Set();
            for (const s of this.specialSlots) {
                if (s.pegIndex !== undefined) used.add(s.pegIndex);
                if (s.pegIndex2 !== undefined) used.add(s.pegIndex2);
            }
            const ys = validIdx.map(i => this.pegs[i].pos.y);
            const minY = ys.length ? Math.min(...ys) : 0;
            const maxY = ys.length ? Math.max(...ys) : 1;
            const bandLo = minY + (maxY - minY) * 0.18;
            const bandHi = minY + (maxY - minY) * 0.86;
            const candidatePairs = [];
            for (let a = 0; a < validIdx.length; a++) {
                const idxA = validIdx[a];
                if (used.has(idxA)) continue;
                const pA = this.pegs[idxA];
                if (pA.pos.y < bandLo || pA.pos.y > bandHi) continue;
                let bestIdxB = -1;
                let bestDist = Infinity;
                for (let b = 0; b < validIdx.length; b++) {
                    const idxB = validIdx[b];
                    if (idxB === idxA || used.has(idxB)) continue;
                    const pB = this.pegs[idxB];
                    if (pB.pos.x <= pA.pos.x || Math.abs(pB.pos.y - pA.pos.y) > 26) continue;
                    const d = Math.hypot(pB.pos.x - pA.pos.x, pB.pos.y - pA.pos.y);
                    if (d < bestDist && d < 95 && d > 16) { bestDist = d; bestIdxB = idxB; }
                }
                if (bestIdxB !== -1) candidatePairs.push([idxA, bestIdxB]);
            }
            if (candidatePairs.length < effectiveSlotCount * 3) {
                for (let a = 0; a < validIdx.length; a++) {
                    const idxA = validIdx[a];
                    if (used.has(idxA)) continue;
                    const pA = this.pegs[idxA];
                    if (pA.pos.y < bandLo || pA.pos.y > bandHi) continue;
                    for (let b = 0; b < validIdx.length; b++) {
                        const idxB = validIdx[b];
                        if (idxB === idxA || used.has(idxB)) continue;
                        const pB = this.pegs[idxB];
                        if (pB.pos.x <= pA.pos.x || Math.abs(pB.pos.y - pA.pos.y) > 48) continue;
                        const d = Math.hypot(pB.pos.x - pA.pos.x, pB.pos.y - pA.pos.y);
                        if (d < 95 && d > 14) {
                            candidatePairs.push([idxA, idxB]);
                            break;
                        }
                    }
                }
            }
            for (let k = candidatePairs.length - 1; k > 0; k--) {
                const j = Math.floor(Math.random() * (k + 1));
                [candidatePairs[k], candidatePairs[j]] = [candidatePairs[j], candidatePairs[k]];
            }
            const placedCenters = this.specialSlots.map(s => ({ x: s.x, y: s.y }));
            let created = 0;
            const tryPlacePairs = (minSpacing) => {
                for (const [idxA, idxB] of candidatePairs) {
                    if (created >= effectiveSlotCount) break;
                    if (used.has(idxA) || used.has(idxB)) continue;
                    const pegA = this.pegs[idxA];
                    const pegB = this.pegs[idxB];
                    const cx = (pegA.pos.x + pegB.pos.x) * 0.5;
                    const cy = (pegA.pos.y + pegB.pos.y) * 0.5;
                    if (placedCenters.some(c => Math.hypot(c.x - cx, c.y - cy) < minSpacing)) continue;
                    const type = effectiveSlots[created % effectiveSlots.length];
                    const slot = new SpecialSlot(pegA.pos.x, pegA.pos.y, pegB.pos.x, pegB.pos.y, type);
                    slot.pegIndex = idxA;
                    slot.pegIndex2 = idxB;
                    this.specialSlots.push(slot);
                    placedCenters.push({ x: cx, y: cy });
                    used.add(idxA); used.add(idxB);
                    created++;
                }
            };
            tryPlacePairs(50);
            if (created < effectiveSlotCount) tryPlacePairs(28);
            if (created < effectiveSlotCount) {
                const remaining = validIdx.filter(i => !used.has(i) && this.pegs[i].pos.y >= bandLo && this.pegs[i].pos.y <= bandHi);
                for (let k = remaining.length - 1; k > 0; k--) {
                    const j = Math.floor(Math.random() * (k + 1));
                    [remaining[k], remaining[j]] = [remaining[j], remaining[k]];
                }
                for (const idxA of remaining) {
                    if (created >= effectiveSlotCount) break;
                    const pegA = this.pegs[idxA];
                    const type = effectiveSlots[created % effectiveSlots.length];
                    const slot = new SpecialSlot(pegA.pos.x - 18, pegA.pos.y, pegA.pos.x + 18, pegA.pos.y, type);
                    slot.pegIndex = idxA;
                    slot.pegIndex2 = idxA;
                    this.specialSlots.push(slot);
                    used.add(idxA);
                    created++;
                }
            }
        }

        // ==================== [v2 符文融合] 应用 pendingFusions ====================
        // 将玩家在模块编辑器选择的符文随机注入到普通钉子上
        if (!this.workshopState?.regrind && !this._runStateRestoreActive
            && Array.isArray(this.pendingFusions) && this.pendingFusions.length > 0) {
            for (const f of this.pendingFusions) {
                if (!f || !f.element || !f.count) continue;
                const targets = selectFusionTargetPegs(this.pegs, f, canvasWidth, canvasHeight, false);
                for (const peg of targets) {
                    peg.type = f.element;
                    peg.level = Math.min(3, Math.max(peg.level || 1, f.sourceLevel || 1));
                    peg.infusedRuneId = f.runeId || null;
                    peg.fusionSourceLevel = f.sourceLevel || 1;
                    setModulePegState(this.currentModuleLayout[peg.moduleSlotIdx], peg, {
                        type: peg.type,
                        level: peg.level,
                        source: 'fusion',
                        infusedRuneId: peg.infusedRuneId,
                        fusionSourceLevel: peg.fusionSourceLevel,
                    });
                }
            }
            this.pendingFusions = [];
        }

        // [兼容] boardLayout='triangle' 仍然在底部生成两个倍率转盘（Ver 12.0 按高阶轮盘解锁回合门控）
        this.ghostPegs = [];
        this.triangleSideWheels = [];
        if ((this.boardLayout || 'default') === 'triangle' && isHighTierSlotUnlocked(this, 'wheel')) {
            const wheelY = maxPegY + 40;
            const wheelXLeft = canvasWidth * 0.15;
            const wheelXRight = canvasWidth * 0.85;
            this.triangleSideWheels = [
                new TriangleSideWheel(wheelXLeft, wheelY, 'left', this),
                new TriangleSideWheel(wheelXRight, wheelY, 'right', this),
            ];
        }

        this.currentLayout = this.boardLayout || 'default';
        this._dropDistribution = null;
        this._heatmapData = null;
        if (this.phase === 'gathering' && !this._runStateRestoreActive) {
            const starter = this.workshopState?.active
                ? (this._isTutorialRun ? initializeStarterPinboard(this) : seedScarceStarterPinboard(this))
                : { seeded: false };
            applyPinboardStageBonuses(this, cfg, starter.seeded);
            if (starter.seeded) {
                this.pinboardReveal?.showInitial({
                    id: this._runId + ':starter', pegs: this.pegs, specialPegs: starter.results,
                    bounceChance: starter.randomChances.bounce,
                });
            }
        }
        if (!this._runStateRestoreActive
            && (this.workshopState?.regrind || this.workshop_addsPackGuidance?.())) this.workshop_buildRegrindBoard();
        this.ui_updateGatheringQueueUI();
        this.ui_renderRecipeHUD();
        console.log(`[Plinko v2] 模块化钉板初始化完成: ${this.pegs.length} 钉, ${this.specialSlots.length} 特殊槽, ${activeSlots.length}/${totalSlots} 槽位`);
    },

    // ==================== [兼容包装] ====================
    // 调用 v2 模块化实现；旧的 phase_gathering_initPachinko_legacy 保留作参考
    phase_gathering_initPachinko(shouldInherit = false) {
        return this.phase_gathering_initPachinko_v2(shouldInherit);
    },

    // @perf-impact: 仅在编辑状态变化时重绘静态钉盘。即使传入 0，研磨更新仍会推进物理与冷却。
    render_moduleEditorBoard(pegs = this.pegs) {
        const ctx = this.ctx;
        if (this.phase !== 'gathering' || !ctx) return;
        ctx.save();
        try {
            if (this.pixelLayout) ctx.setTransform(this.pixelLayout.sx, 0, 0, this.pixelLayout.sy, 0, 0);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
            ctx.shadowBlur = 0;
            this.render_clearCanvas();
            this.render_background();
            if (this.fortuneWheel?.active) this.fortuneWheel.draw(ctx);
            for (const wheel of this.triangleSideWheels || []) wheel.draw(ctx);
            drawBottomRewardZones(ctx, this.bottomRewardZones);
            const radius = Math.max(3.2, Math.min(5.6, CONFIG.physics.pegRadius || (this.width || 400) / 85));
            for (const peg of pegs || []) peg.draw(ctx, radius);
            for (const slot of this.specialSlots || []) {
                if (!slot.hit) slot.draw(ctx);
            }
            for (const ghost of this.ghostPegs || []) {
                if (ghost.active) ghost.draw(ctx);
            }
            if (this.render_getGatheringCatcherLayout?.()) {
                this.render_drawGatheringCatcherRail?.(ctx, { exitProgress: 0 });
            }
        } finally {
            ctx.restore();
        }
    },

    /**
     * [v2 重构] 在实时钉板画布上绘制「可编辑钉盘区域」虚框描边。
     * 每个已解锁的模块槽位用虚框标出；已装备组件的区域显示图标+名称，
     * 空区域显示「＋ 空槽」。点击命中只选中槽位，装备/卸下由库存栏按钮确认。
     * 编辑器暂停主循环时，由控件更新入口绘到独立透明层。
     */
    render_moduleEditorOverlay(ctx = this.ctx) {
        const state = this._moduleEditorState;
        // Circle targeting has its own transparent layer. Keep every peg visible.
        if (state?.pinboardInfusion?.selected || state?.pinboardInfusion?.dragging) return;
        const rects = this._moduleEditor_getSlotRects?.() || [];
        if (!rects.length) return;
        const pulse = (Math.sin(Date.now() / 500) + 1) / 2;
        const placement = this._moduleEditorPlacementPreview;
        const selectedIdx = this._moduleEditorSelectedSlotIdx ?? placement?.slotIdx;
        const engraving = state?.view === 'runes';

        // @perf-impact: flat strokes and tags only. No per-slot blur, gradients or particles.
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 12px "Microsoft YaHei", sans-serif';
        for (const { idx, rect, moduleId } of rects) {
            const { x, y, w, h } = rect;
            const selected = !engraving && idx === selectedIdx;
            const change = state?.stagedOperations?.find(item => item.slotIdx === idx);
            const mode = change?.kind || (placement?.slotIdx === idx ? placement.mode : null);
            const removing = mode === 'remove';
            const equipping = mode === 'equip' || mode === 'candidate';
            const staged = removing || equipping;
            const accent = removing ? '#fb7185' : equipping ? '#34d399' : selected ? '#f4c856' : '#897963';
            if (selected || staged) {
                ctx.fillStyle = removing ? 'rgba(251, 113, 133, 0.18)'
                    : equipping ? 'rgba(52, 211, 153, 0.13)' : 'rgba(244, 200, 86, 0.11)';
                ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
            }
            ctx.strokeStyle = accent;
            ctx.lineWidth = staged || selected ? 2.5 : 1;
            ctx.setLineDash(removing || (!staged && !selected) ? [5, 4] : []);
            ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
            ctx.setLineDash([]);
            if (selected && staged) {
                ctx.strokeStyle = '#f4c856';
                ctx.lineWidth = 1.5;
                ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
            }
            const def = MODULE_DEFS[moduleId];
            if (def && selected) {
                ctx.save();
                drawModuleFootprintOutline(ctx, rect, def.shape?.footprint, 'rgba(244, 200, 86, 0.7)', pulse);
                ctx.restore();
            }
            if (engraving && !staged) continue;
            const tag = removing ? '暂存取下' : equipping ? (change?.previousModuleId ? '暂存替换' : '暂存装入')
                : (def?.name || '＋ 空槽');
            ctx.fillStyle = 'rgba(15, 13, 12, 0.9)';
            ctx.fillRect(x + 4, y + 4, w - 8, 18);
            ctx.fillStyle = staged || selected ? accent : '#d0c5ac';
            ctx.fillText(tag, x + w / 2, y + 13, w - 12);
            if (equipping && def) {
                ctx.fillStyle = 'rgba(15, 13, 12, 0.9)';
                ctx.fillRect(x + 4, y + h - 22, w - 8, 18);
                ctx.fillStyle = '#d5f8e7';
                ctx.fillText(def.name, x + w / 2, y + h - 13, w - 12);
            }
        }

        // @perf-impact: use the same cached draft geometry as the auto-fusion card.
        const preview = this._moduleEditorRunePreview;
        if (preview && engraving) {
            const targets = this._moduleEditor_getRunePreviewTargets(preview);
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#f4c856';
            ctx.fillStyle = `rgba(244, 200, 86, ${0.16 + pulse * 0.08})`;
            for (const peg of targets) {
                ctx.beginPath();
                ctx.arc(peg.pos.x, peg.pos.y, Math.max((peg.radius || 4) + 5, 9), 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        }
        ctx.restore();
    },

    // [legacy] 旧的 10×5 平铺钉板生成器，保留作参考但不再被默认调用
    phase_gathering_initPachinko_legacy(shouldInherit = false) {
        // [修复] 使用动态行数
        const rows = this.currentRows || CONFIG.gameplay.rows;
        const baseCols = CONFIG.gameplay.cols || 10;
        const spacingX = CONFIG.gameplay.spacingX || 35;
        const spacingY = CONFIG.gameplay.spacingY || 32;
        // [钉盘形态遗物] 读取异型布局模式
        const boardLayout = this.boardLayout || 'default';
        
        // [修复] 修正 width 引用
        // 确保 this.width 在初始化时已正确设置，否则使用默认值 400
        const canvasWidth = (this.width && this.width > 0) ? this.width : 400; 
        const canvasHeight = (this.height && this.height > 0) ? this.height : 600;
        
        // [钉盘形态遗物] 使用 baseCols 计算水平居中偏移（布局基准宽度）
        const offsetX = (canvasWidth - (baseCols - 1) * spacingX) / 2;
        
        // [优化] 动态计算 offsetY，确保在矮屏幕下钉子不会被挤出屏幕
        // 预留顶部空间 (约占高度的 20%，但不超过 120px)
        const offsetY = Math.min(120, canvasHeight * 0.2);
        
        // [优化] 如果屏幕太矮，自动压缩垂直间距
        const adjustedSpacingY = (offsetY + rows * spacingY > canvasHeight - 50) 
            ? (canvasHeight - offsetY - 80) / rows 
            : spacingY;

        const previousPegs = [...this.pegs];
        this.pegs = [];
        this.specialSlots = [];
        let pegIndex = 0;
        let maxPegY = 0;

        for (let r = 0; r < rows; r++) {
            // ==================== [钉盘形态遗物] 异型布局逻辑 ====================
            // 根据 boardLayout 计算每行的列数和水平偏移
            let rowCols, rowOffsetX;
            const isOddRow = r % 2 !== 0;

            if (boardLayout === 'triangle') {
                // 三角形：顶行最宽，每行递减 1 列，最少保留 3 列
                const colsThisRow = Math.max(3, baseCols - r);
                rowCols = colsThisRow;
                // 水平居中：计算该行实际宽度，居中对齐
                const rowWidth = (colsThisRow - 1) * spacingX;
                rowOffsetX = (canvasWidth - rowWidth) / 2 - offsetX;
                // 保持标准交错偏移
                rowOffsetX += isOddRow ? spacingX / 2 : 0;

            } else if (boardLayout === 'diamond') {
                // 菱形：前半段每行 +1 列，后半段每行 -1 列
                const half = Math.floor(rows / 2);
                const colsDelta = r <= half ? r : (rows - 1 - r);
                const colsThisRow = Math.max(3, (baseCols - half) + colsDelta);
                rowCols = colsThisRow;
                const rowWidth = (colsThisRow - 1) * spacingX;
                rowOffsetX = (canvasWidth - rowWidth) / 2 - offsetX;
                rowOffsetX += isOddRow ? spacingX / 2 : 0;

            } else if (boardLayout === 'sparse') {
                // 稀疏间隔：偶数行正常列数，奇数行减 4 列居中
                // 设计意图：行与行之间不交错（奇数行纯居中），只有最后两行交错，
                // 以便弹珠顺利触发底部粉色陷阱效果并被底部反弹。
                const isLastTwoRows = (r >= rows - 2);
                if (!isOddRow) {
                    rowCols = baseCols;
                    rowOffsetX = 0; // 偶数行正常，不交错偏移
                } else {
                    const narrowCols = Math.max(3, baseCols - 4);
                    rowCols = narrowCols;
                    const rowWidth = (narrowCols - 1) * spacingX;
                    // 普通奇数行：纯居中，不加交错偏移（行间对齐，弹珠可直线穿越蓄力）
                    // 最后两行：加标准交错偏移，形成「底部粉色陷阱」必经区
                    const staggerOffset = isLastTwoRows ? spacingX / 2 : 0;
                    rowOffsetX = (canvasWidth - rowWidth) / 2 - offsetX + staggerOffset;
                }

            } else if (boardLayout === 'mirror_sync') {
                // 镜像同步：列数减 2，奇数行加标准交错偏移
                // [修复] 恢复奇偶行交错，防止弹珠直线穿透；镜像基于 x 坐标对称
                const syncCols = Math.max(3, baseCols - 2);
                rowCols = syncCols;
                const rowWidth = (syncCols - 1) * spacingX;
                // @section:pachinko_slot_setup - 底部槽位配置与属性分配
                rowOffsetX = (canvasWidth - rowWidth) / 2 - offsetX;
                rowOffsetX += isOddRow ? spacingX / 2 : 0; // 恢复标准交错

            } else if (boardLayout === 'wide_narrow') {
                // 宽窄交替：偶数行 +2 列，奇数行 -2 列
                // [修复] 奇数行加标准交错偏移，防止弹珠直线穿透
                if (!isOddRow) {
                    const wideCols = baseCols + 2;
                    rowCols = wideCols;
                    const rowWidth = (wideCols - 1) * spacingX;
                    rowOffsetX = (canvasWidth - rowWidth) / 2 - offsetX;
                } else {
                    const narrowCols = Math.max(3, baseCols - 2);
                    rowCols = narrowCols;
                    const rowWidth = (narrowCols - 1) * spacingX;
                    rowOffsetX = (canvasWidth - rowWidth) / 2 - offsetX + spacingX / 2;
                }

            } else {
                // default：标准交错矩形
                rowCols = isOddRow ? baseCols - 1 : baseCols;
                rowOffsetX = isOddRow ? spacingX / 2 : 0;
            }

            for (let c = 0; c < rowCols; c++) {
                const x = offsetX + rowOffsetX + c * spacingX;
                const y = offsetY + r * adjustedSpacingY;
                maxPegY = Math.max(maxPegY, y);

                let type = 'normal';
                let level = 1;

                // [继承逻辑]
                if (shouldInherit && previousPegs[pegIndex]) {
                    const prevPeg = previousPegs[pegIndex];
                    // 排除粉色钉子（假设它是临时Buff）
                    if (prevPeg.type !== 'pink') {
                        type = prevPeg.type;
                        level = prevPeg.level || 1;
                    } else {
                        type = this.phase_gathering_getRandomPegType();
                    }
                } else {
                    type = this.phase_gathering_getRandomPegType();
                }

                let p = new Peg(x, y, type);
                p.level = level;
                p.row = r;
                p.col = c;
                // [继承逻辑] 如果继承，保留当前的冷却状态
                if (shouldInherit && previousPegs[pegIndex]) {
                     p.cooldownTimer = previousPegs[pegIndex].cooldownTimer;
                }
                
                this.pegs.push(p);
                pegIndex++;
            }
        }

        // ==================== [布局位置标记] ====================
        // 在所有钉子创建完成后，根据布局类型标记功能性位置的 layoutRole
        // 供 Peg.draw 方法绘制专属视觉样式
        if (boardLayout !== 'default') {
            const totalRows = rows;
            const rowQ1 = Math.floor(totalRows * 0.25);
            const rowQ3 = Math.floor(totalRows * 0.75);

            for (const p of this.pegs) {
                const r = p.row;
                const c = p.col;

                if (boardLayout === 'diamond') {
                    // 中段（25%~75% 行）：触发「中段爆发」效果的区域
                    if (r >= rowQ1 && r <= rowQ3) {
                        p.layoutRole = 'diamond_mid';
                    }

                } else if (boardLayout === 'sparse') {
                    // 奇数行（窄行）：弹珠穿越此行未碰撞则蓄力
                    if (r % 2 !== 0) {
                        p.layoutRole = 'sparse_narrow';
                    }

                } else if (boardLayout === 'wide_narrow') {
                    // 偶数行（宽行）的边缘钉子（列号 0/1 或倒数 0/1）：触发「边缘共振」
                    if (r % 2 === 0) {
                        const rowPegs = this.pegs.filter(rp => rp.row === r);
                        const rowLen = rowPegs.length;
                        if (c <= 1 || c >= rowLen - 2) {
                            p.layoutRole = 'wide_edge';
                        }
                    }

                } else if (boardLayout === 'triangle') {
                    // 下半段（50%~100% 行）：漏斗收窄区，触发「漏斗共鸣」
                    if (r >= Math.floor(totalRows * 0.5)) {
                        p.layoutRole = 'triangle_funnel';
                    }

                // @section:pachinko_inherit_state - 继承上局状态（符文/弹珠/加成）
                } else if (boardLayout === 'mirror_sync') {
                    // 中轴附近钉子（列号 0 或最后一列）：镜像同步的对称轴标识
                    const rowPegs = this.pegs.filter(rp => rp.row === r);
                    const rowLen = rowPegs.length;
                    if (c === 0 || c === rowLen - 1) {
                        p.layoutRole = 'mirror_center';
                    }
                    // [镜像裂分] 中轴线特殊钉子：距离中心最近的钉子标记为 mirror_axis
                    // 每行只标记一颗最靠近中轴的钉子（奇数列数取中间列，偶数列数取中间偏左）
                    const midCol = Math.floor((rowLen - 1) / 2);
                    if (c === midCol) {
                        p.layoutRole = 'mirror_axis';
                    }
                }
            }
        }

        // [镜像同步] 预计算钉子的镜像索引
        // [修复] 交错后奇偶行的 x 坐标不再简单对称于列号，改为基于 x 坐标对称于画布中心
        if (boardLayout === 'mirror_sync') {
            const centerX = (this.width && this.width > 0) ? this.width / 2 : 200;
            for (let i = 0; i < this.pegs.length; i++) {
                const p = this.pegs[i];
                // 镜像 x = 2 * centerX - p.x，在同行中寻找 x 最近的钉子作为镜像
                const mirrorX = 2 * centerX - p.pos.x;
                const samRowPegs = this.pegs.filter((mp, mi) => mi !== i && mp.row === p.row);
                let bestMirror = null;
                let bestDist = Infinity;
                for (const mp of samRowPegs) {
                    const dist = Math.abs(mp.pos.x - mirrorX);
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestMirror = mp;
                    }
                }
                // 容差：半个钉子间距内才认为是有效镜像
                if (bestMirror && bestDist < spacingX * 0.6 && bestMirror !== p) {
                    p.mirrorIdx = this.pegs.indexOf(bestMirror);
                }
            }
        }

        if (this.round === 1 && !shouldInherit) {
            const replaceWithSpecial = (count, type) => {
                if (!count || count <= 0) return;
                const normalPegs = this.pegs.filter(p => p.type === 'normal');
                for (let i = normalPegs.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [normalPegs[i], normalPegs[j]] = [normalPegs[j], normalPegs[i]];
                }
                for (let i = 0; i < Math.min(count, normalPegs.length); i++) {
                    normalPegs[i].type = type;
                    normalPegs[i].level = 1;
                }
            };
            // [爽游模式] 新手教程局使用专属字段的钉子数量，避免全局 CONFIG 被污染
            const windPegsCount = this._isTutorialRun && this._tutorialInitWindPegs
                ? this._tutorialInitWindPegs
                : CONFIG.gameplay.initWindPegs;
            const swordPegsCount = this._isTutorialRun && this._tutorialInitSwordPegs
                ? this._tutorialInitSwordPegs
                : CONFIG.gameplay.initSwordPegs;
            console.log('[PachinkoInit] wind:', windPegsCount, 'sword:', swordPegsCount);
            replaceWithSpecial(windPegsCount, 'wind');
            replaceWithSpecial(swordPegsCount, 'flying_sword');
            // [爽游模式] 新手教程局：将 wind/flying_sword 钉子等级提升到 3
            if (this._isTutorialRun) {
                this.pegs.forEach(p => {
                    if (p.type === 'wind' || p.type === 'flying_sword') {
                        p.level = 3;
                    }
                });
                replaceWithSpecial(CONFIG.gameplay.initWindPegs, 'wind');
                replaceWithSpecial(CONFIG.gameplay.initSwordPegs, 'flying_sword');
            }
        }

        this.boardBottomY = maxPegY;
        const pinkCount = this.pinkPegCount;
        for (let i = 0; i < pinkCount; i++) {
            if (this.pegs.length > 0) {
                const idx = Math.floor(Math.random() * this.pegs.length);
                this.pegs[idx].type = 'pink';
            }
        }

        // ==================== [sparse 布局专属] 最后两行强制交错粉色钉子 ====================
        // 设计意图：直道钉盘（sparse_interval）的最后两行永远有交错的粉色钉子，
        // 形成「底部粉色陷阱」，让弹珠在落底前必经一段高弹性区域，增加策略性。
        // 交错规则：倒数第2行（偶数列为粉色），倒数第1行（奇数列为粉色）
        if (boardLayout === 'sparse') {
            const lastRow = rows - 1;
            const secondLastRow = rows - 2;
            for (const p of this.pegs) {
                if (p.row === lastRow || p.row === secondLastRow) {
                    // 交错：最后一行奇数列粉色，倒数第二行偶数列粉色
                    const isLastRow = (p.row === lastRow);
                    const shouldBePink = isLastRow ? (p.col % 2 === 1) : (p.col % 2 === 0);
                    if (shouldBePink) {
                        p.type = 'pink';
                        p.level = 1;
                    }
                // @section:pachinko_special_pegs - 特殊钉子生成（布局角色分配）
                }
            }
        }

        // [技能来源扩展] 进入钉盘前先重算技能并集；SP 由技能充能条发放，不再生成 skill_point 槽
        if (typeof this.combat_recomputeActiveSkills === 'function') {
            this.combat_recomputeActiveSkills({ allowEditorPopup: false });
        }
        let effectiveSlots = buildEffectiveSpecialSlotPool(this);
        const effectiveSlotCount = Math.max(2, Math.min(5, this.slotCount || 2));
        if (CONFIG.debug) console.log(`[DEBUG] Starting special slot creation: effectiveSlots=${JSON.stringify(effectiveSlots)}, slotCount=${effectiveSlotCount}`);
        if (effectiveSlots.length > 0 && effectiveSlotCount > 0) {
            const slotTypes = effectiveSlots;
            
            // [重构] 不再使用随机坐标匹配，而是直接从合法候选钉子池中抽取
            // 1. 筛选出所有合法的候选钉子索引 (非粉色且未被占用)
            // [双钉子连线模式 v2] 基于行列坐标的严格相邻匹配
            // 相邻定义：
            //   同行水平相邻：同一行，列号相差 1
            //   上下行断对角相邻：行号相差 1，列号相差 0 或 1（奇偶行偏移导致）

            // 1. 筛选候选钉子（非粉色）
            const validPegIndices2 = this.pegs
                .map((p, i) => i)
                .filter(i => this.pegs[i].type !== 'pink');

            // 2. 构建严格相邻对列表：只允许同行相邻或上下行断对角
            const strictPairs = [];
            const addedPairKeys = new Set();

            for (const idxA of validPegIndices2) {
                const pegA = this.pegs[idxA];
                if (pegA.row === undefined) continue;

                for (const idxB of validPegIndices2) {
                    if (idxB <= idxA) continue;
                    const pegB = this.pegs[idxB];
                    if (pegB.row === undefined) continue;

                    const dr = Math.abs(pegA.row - pegB.row);
                    const dc = Math.abs(pegA.col - pegB.col);

                    const isSameRowAdj = (dr === 0 && dc === 1);
                    const isDiagAdj   = (dr === 1 && dc <= 1);

                    if (isSameRowAdj || isDiagAdj) {
                        const key = `${idxA}-${idxB}`;
                        if (!addedPairKeys.has(key)) {
                            strictPairs.push([idxA, idxB]);
                            addedPairKeys.add(key);
                        }
                    }
                }
            }

            console.log(`[DEBUG] Found ${strictPairs.length} strict adjacent peg pairs`);

            // 3. 打乱对列表，随机选取所需数量的对
            for (let i = strictPairs.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [strictPairs[i], strictPairs[j]] = [strictPairs[j], strictPairs[i]];
            }

            let createdCount = 0;
            const usedPegs = new Set();

            for (const [idxA, idxB] of strictPairs) {
                if (createdCount >= effectiveSlotCount) break;
                if (usedPegs.has(idxA) || usedPegs.has(idxB)) continue;

                const pegA = this.pegs[idxA];
                const pegB = this.pegs[idxB];
                 // 按顺序分配类型：第 i 个槽使用 slotTypes[i]，确保类型确定性
                const type = slotTypes[createdCount % slotTypes.length];
                const slot = new SpecialSlot(pegA.pos.x, pegA.pos.y, pegB.pos.x, pegB.pos.y, type);
                slot.pegIndex  = idxA;
                slot.pegIndex2 = idxB;
                this.specialSlots.push(slot);
                createdCount++;
                usedPegs.add(idxA);
                usedPegs.add(idxB);

                // [镜像同步] 如果是镜像布局，尝试在镜像位置也生成一个
                if (boardLayout === 'mirror_sync') {
                    const mIdxA = pegA.mirrorIdx;
                    const mIdxB = pegB.mirrorIdx;
                    if (mIdxA !== -1 && mIdxB !== -1 && !usedPegs.has(mIdxA) && !usedPegs.has(mIdxB)) {
                        const mPegA = this.pegs[mIdxA];
                        const mPegB = this.pegs[mIdxB];
                        const mSlot = new SpecialSlot(mPegA.pos.x, mPegA.pos.y, mPegB.pos.x, mPegB.pos.y, type);
                        mSlot.pegIndex = mIdxA;
                        mSlot.pegIndex2 = mIdxB;
                        this.specialSlots.push(mSlot);
                        usedPegs.add(mIdxA);
                        usedPegs.add(mIdxB);
                        // 注意：镜像生成的槽位不计入 createdCount 限制，从而实现数量 x2
                    }
                }
            }

            // @section:pachinko_ui_init - 弹珠台 UI 初始化与事件绑定
            // 如果严格对不够，退化为单钉子水平短连线
            if (createdCount < effectiveSlotCount) {
                const usedIdx = new Set(this.specialSlots.flatMap(s => [s.pegIndex, s.pegIndex2]));
                const remaining = validPegIndices2.filter(i => !usedIdx.has(i));
                for (const idxA of remaining) {
                    if (createdCount >= effectiveSlotCount) break;
                    const pegA = this.pegs[idxA];
                    // 按顺序分配类型，与主逻辑保持一致
                    const type = slotTypes[createdCount % slotTypes.length];
                    const halfW = spacingX * 0.35;
                    const slot = new SpecialSlot(pegA.pos.x - halfW, pegA.pos.y, pegA.pos.x + halfW, pegA.pos.y, type);
                    slot.pegIndex  = idxA;
                    slot.pegIndex2 = idxA;
                    this.specialSlots.push(slot);
                    createdCount++;
                    console.log(`[DEBUG] Created fallback single-peg slot: type=${type}, pegIdx=${idxA}`);
                }
            }

            console.log(`[DEBUG] Finished special slot creation: final count=${this.specialSlots.length}, target=${effectiveSlotCount}`);
        } else {
            console.log(`[DEBUG] Skipping special slot creation: effectiveSlots.length=${effectiveSlots.length}, effectiveSlotCount=${effectiveSlotCount}`);
        }
        this.ui_updateGatheringQueueUI();
        this.ui_renderRecipeHUD();

        // [概率分析] 存储当前布局类型，并初始化落点分布缓存
        this.currentLayout = boardLayout;
        this._dropDistribution = null;  // 待首次发射时计算
        this._heatmapData = null;
        console.log(`[Plinko] 布局初始化完成: ${boardLayout}，物理参数:`, getLayoutParams(boardLayout).distributionHint);

        // ==================== [diamond 布局专属] 清空虚影钉子数组 ====================
        this.ghostPegs = [];

        // ==================== [triangle 布局专属] 底部左右倍率转盘初始化 ====================
        // 设计：三角钉盘底部左右各放一个倍率转盘，弹珠落入后触发属性翻倍
        // 转盘位置：底部最后一行的左侧和右侧，紧贴三角形底部边缘
        this.triangleSideWheels = [];
        if (boardLayout === 'triangle') {
            const wheelY = maxPegY + 40; // 转盘在最后一行钉子下方 40px
            const wheelXLeft  = canvasWidth * 0.15; // 左侧转盘：距左边缘 15%
            const wheelXRight = canvasWidth * 0.85; // 右侧转盘：距右边缘 15%
            this.triangleSideWheels = [
                new TriangleSideWheel(wheelXLeft,  wheelY, 'left',  this),
                new TriangleSideWheel(wheelXRight, wheelY, 'right', this),
            ];
            console.log(`[Triangle] 侧边倍率转盘已初始化: left=(${wheelXLeft.toFixed(0)}, ${wheelY.toFixed(0)}), right=(${wheelXRight.toFixed(0)}, ${wheelY.toFixed(0)})`);
        }
    },

phase_gathering_getRandomPegType() { 
    // [BUGFIX #1] 恢复完整 pegTypes 数组，根据玩家已解锁属性动态过滤
    // 原 Bug: pegTypes 被硬编码为 ['bounce']，导致所有元素属性钉子无法生成
    // 初始随机属性钉只保留纯净弹珠属性；wind 是变异属性，不参与初始化随机刷新。
    // [设计约束] laser 已从钉子类型中移除：激光属性仅能通过弹珠本身或符文提供，不能由钉子给予。
    // 参考先例：lightning 属性同样不拥有对应钉子（见 .cursor/rules/config.md 第5节）。
    const allPegTypes = ['bounce', 'damage'];
    const pegTypes = allPegTypes.filter(t => (this.unlockedWeights[t] || 0) > 0);
    // 1. 获取 normal 的基础权重
    // 我们手动从 unlockedWeights 中取 white 作为普通钉子的权重基准（默认 100）
    const normalWeight = this.unlockedWeights['white'] || 100; 

    // 2. 计算当前所有“已解锁”类型的总权重
    let totalWeight = normalWeight;
    pegTypes.forEach(t => {
        // 只有在 unlockedWeights 中权重 > 0 的才会被计入
        totalWeight += (this.unlockedWeights[t] || 0);
    });
    
    // 3. 生成 0 到 totalWeight 之间的随机数
    let r = Math.random() * totalWeight;
    
    // 4. 区间判定：首先判定是否落在 normal 区间
    if (r < normalWeight) return 'normal';
    r -= normalWeight;
    
    // 5. 依次判定落在哪个特殊属性区间
    for (const t of pegTypes) {
        const w = this.unlockedWeights[t] || 0;
        if (w > 0) {
            if (r < w) return t; // 落在当前属性的权重区间内
            r -= w;
        }
    }
    
    return 'normal'; // 兜底返回
},

/**
     * 开始战斗阶段
     */
    /**
     * @method startCombatPhase
     * @description 开始战斗阶段，初始化敌人和UI。
     */
    phase_startCombatPhase() {
        if (ignoreRepeatedCombatEntry(this)) return false;
        if (typeof this.ui_handlePotionAlchemyInterrupt === 'function'
            && !this.ui_handlePotionAlchemyInterrupt('enter_combat')) {
            if (typeof this.sys_deferPotionBlockedContinuation === 'function') {
                this.sys_deferPotionBlockedContinuation(
                    `enter-combat:${this._runLifecycleEpoch || 0}:${this.round || 1}`,
                    () => this.phase_startCombatPhase(),
                    { expectedPhase: this.phase }
                );
            }
            return false;
        }
        if (this.workshopState?.active
            && ['choice', 'ready', 'launched', 'settled'].includes(this.workshopState.status)) {
            if (typeof this.workshop_renderHud === 'function') this.workshop_renderHud();
            return false;
        }
        // [PixiJS 迁移] 销毁所有残留特效的 PixiJS 适配器，防止阶段切换后孤立 Sprite 残留
        pixiCleanupAllEffects(this);
        this._marblePackGrindActive = false;

        this.isEnemyTurn = false;
        this.energyOrbs = [];
        this.sonSwordQueue = []; 
        this.sonSwordTimer = 0;
        this.phase_switchPhase('combat'); 
        // [BUGFIX #5a] 删除冗余的 this.phase = 'combat' 赋值
        // 原 Bug: phase_switchPhase 内部已赋值 this.phase = newPhase，此处重复赋值冗余
        // --- [核心修复 1]：修复属性访问错误 ---
        this.ammoQueue = Array.isArray(this.ammoQueue) ? this.ammoQueue.filter(isUsableAmmo) : [];

        this.workshop_rechargeOldAmmo?.();

        // [feat] 每回合开始检查 ammoQueue：若为空则从 marbleQueue 重新编译充能。
        // 覆盖所有进入战斗的路径（无精华直接充能、有精华研磨后进入战斗均适用）。
        if (this.ammoQueue.length === 0 && this.marbleQueue && this.marbleQueue.length > 0) {
            this.ammoQueue = compileKnownAmmo(this);
            if (this.ammoQueue.length) recordAmmo(this, 'reload', 'compile-known-marbles', 'marble-queue');
        }

        // [perfect-clear-upgrade] 上回合「围墙清空且仍有剩余弹药」蓄能升级保留下来的子弹，
        // prepend 回本回合 ammoQueue 首部，让升级首先生效。
        if (Array.isArray(this._carryOverAmmo) && this._carryOverAmmo.length > 0) {
            const carried = this._carryOverAmmo.filter(recipe => isUsableAmmo(recipe) && !recipe._isMirrorPhantom).map(recipe => ({ ...recipe, _workshopCarry: true }));
            this.ammoQueue = [...carried, ...this.ammoQueue];
            this._carryOverAmmo = null;
        }
        // 子弹持有上限：基础 3 颗，局内扩容最多 5 颗
        const _bulletCap = getEffectiveSelectionReq(this);
        if (this.ammoQueue.length > _bulletCap) {
            this.ammoQueue = this.ammoQueue.slice(0, _bulletCap);
        }
        if (!this.ammoQueue.length && !recoverEmptyMagazine(this, 'round-entry')) return false;
        // 仅成功装填后兑现一次护盾。伤害加成随本轮所有实弹生效。
        const buffs = this._runPreCombatBuffs;
        if (buffs && Number.isFinite(buffs.shieldGrant) && buffs.shieldGrant > 0) {
            this.playerShield = (this.playerShield || 0) + buffs.shieldGrant;
            buffs.shieldGrant = 0;
        }
        const mirrorStacks = countRelic(this, 'mirror_magazine');
        if (mirrorStacks && this.ammoQueue.length && this._mirrorMagazineRound !== (this.round || 1)) {
            if (!this.ammoQueue.some(r => r?._isMirrorPhantom)) {
                const phantom = buildMirrorMagazinePhantomShot(this.ammoQueue, mirrorStacks);
                if (phantom) this.ammoQueue.push(phantom);
            }
            this._mirrorMagazineRound = this.round || 1;
        }
        this._combatAmmoRound = this.round;
        this._ammoFailureRound = null;
        recordAmmo(this, 'issue', 'round-opening', 'chamber');
        // [perfect-clear-upgrade] 重置「本回合是否已触发蓄能升级」标志
        this._chargeUpgradeApplied = false;
        // [in-wall-clear-lottery] 重置「本回合是否已触发围墙清空抽奖」标志
        this._inWallClearTriggered = false;
        this._inWallClearLotteryActive = false;

        // [bullet-charge-fix] 拍摄本回合实际进入战斗的 ammoQueue 快照，作为下回合
        // 「子弹充能 / 精华触发时的充能子弹」的真实数据源。
        // 之前使用 marbleQueue 编译，导致玩家在子弹替换阶段保留了「上回合充能子弹」时，
        // 下回合反而以本回合 marbleQueue（即玩家「未选择/未发射」的新研磨子弹）作为充能源，
        // 出现「充能子弹混乱、不是上回合实际打出的子弹」的 BUG。
        if (Array.isArray(this.ammoQueue) && this.ammoQueue.length > 0) {
            this._lastFiredAmmoSnapshot = this.ammoQueue.map(r => ({ ...r }));
        }

        const march = isCampaign100fMode(this);
        if (march) {
            prepareCampaignMarchBattle(this);
        } else if (this.phase !== 'training' && Array.isArray(this.enemies)) {
            // 标准局没有围墙内或待入场敌人时，补一行避免空场。
            const hasInWallEnemy = this.enemies.some(e =>
                e.active && (
                    this.phase_isEnemyClearable(e) ||
                    (e.type === 'boss' && (e.entranceTimer > 0 || e._pendingEntrance))
                )
            );
            if (!hasInWallEnemy && typeof this.spawn_spawnEnemyRowAt === 'function') {
                this.spawn_spawnEnemyRowAt(this.combatGridTopY);
            }
        }

        // --- [核心修复 2]：UI 渲染 ---
        // 修复后，上面的代码不再报错，这一行将被正确执行，HUD 会在进入战斗时立即出现
        this.ui_updateUI();
        this.ui_renderRecipeHUD(); 

        this.sys_resetMultiplier(); 
        this.burstQueue = []; 
        this.pendingShots = [];
        // [照射词条] 每回合开始时重置持续照射状态
        this._continuousLaserFiring = false;
        this._continuousLaserState = null;
        // [修复] 每回合开始时清除激光相关的视觉效果锁和淡出计时器，
        // 防止上一回合的 setTimeout/帧计数残留导致本回合 isVisualEffectActive 永远为 true
        this.isVisualEffectActive = false;
        this._laserFadeOutFrames = 0;
        this._potionOrbCarriers = [];
        this._potionTowers = [];
        // [修复-照射残留] 兜底清理：将所有处于 isContinuous 模式（decay=0）的残留激光强制淡出，
        // 防止任何路径下未追踪到 activeBeams 的连续激光在新回合永久滞留屏幕。
        if (this.particles && this.particles.length > 0) {
            for (const p of this.particles) {
                if (p instanceof LaserBeam && p.isContinuous && typeof p.startFadeOut === 'function') {
                    p.startFadeOut();
                }
            }
        }
        
        // [剑刃风暴] 重置回合首发子弹标记与更新定时器
        this._roundFirstShotId = null;
        this._bladeStormProjectile = null;
        this._bladeStormTimer = 0;
        
        // 初始化当前回合伤害记录
        this.shotDamageHistory = [];
        this.currentViewingRound = 0; 
        
        // [符文系统] 记录本回合开始时的敌人数量，用于动态掉落率计算
        this.spawnedEnemiesInRound = this.enemies.filter(e => e.active).length;

        // [词条 Hook] 每回合开始时重置敌人的回合状态标记
        // 包括元素聚变的火/冰/雷状态标记，以及绝对零度的命中计数器
        this.enemies.forEach(e => {
            e._pyroHitThisRound = false;
            e._cryoHitThisRound = false;
            e._lightningHitThisRound = false;
            e._absoluteZeroHitCount = 0;
            // [技能系统迭代] 重置技能相关状态标记
            e._forceFusionThisRound = false; // 棱光炮强制聚变标记
            if (e._frostPrisonAmp) e._frostPrisonAmp = 0; // 冰牢封印伤害加成每回合清除
        });
        
        // [技能充能系统] 初始化充能状态：持久条跨回合累积保留，临时条每回合刷新清零
        this.combat_skillCharge_init(true);
        
        if (this.ui) {
            this.ui.updateSkillPoints(this.skillPoints);
            this.ui.updateSkillBar(this.skillPoints, this.activeSkills);
        }

        // [演出时机修复] 在进入战斗阶段时，检测是否有待播放入场演出的 Boss。
        // 原来的 boss:spawned 事件和入场动画在 spawn_spawnBoss() 中立即触发，
        // 导致在研磨阶段就播放完毕而战斗时完全看不到演出。
        // 现在统一延迟到此处触发，确保玩家进入战斗阶段时能看到完整的 Boss 出场演出。
        const pendingBoss = this.enemies.find(e => e.active && e.type === 'boss' && e._pendingEntrance);
        if (pendingBoss) {
            pendingBoss._pendingEntrance = false;
            // 激活入场动画计时器
            pendingBoss.entranceTimer = 90;
            // 延迟一帧再触发事件，确保战斗阶段已完全切换后再播放全屏演出
            const announceBoss = () => {
                eventBus.emit('boss:spawned', {
                    boss: pendingBoss,
                    bossId: pendingBoss.bossType,
                    bossName: pendingBoss.bossName,
                    isBigBoss: pendingBoss.isBigBoss,
                    round: this.round
                });
                showToast(`☠️ ${pendingBoss.bossName} 出现！`);
                ecaEmit(this, 'boss_encounter', { bossKey: pendingBoss.bossType, round: this.round });
                playBossEntranceCeremony(this, pendingBoss, {
                    onSkipDrop: () => {
                        pendingBoss.entranceTimer = 0;
                        if (Number.isFinite(pendingBoss.dropTargetY)) {
                            pendingBoss.pos.y = pendingBoss.dropTargetY;
                        }
                        this.spawn_createShockwave?.(pendingBoss.pos.x, pendingBoss.pos.y, '#ef4444');
                    },
                });
            };
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                this.sys_scheduleLifecycleTimeout(announceBoss, 100, { phaseBound: true });
            } else {
                setTimeout(announceBoss, 100);
            }
        }
        // 100 关沿用行军投影，无尽模式仍生成独立地形。
        if (march || this.campaignMode === 'endless_101+') {
            const actCfg = CAMPAIGN_100F_CONFIG.acts.find(a => this.round >= a.range[0] && this.round <= a.range[1])
                || CAMPAIGN_100F_CONFIG.acts[CAMPAIGN_100F_CONFIG.acts.length - 1];
            if (!pendingBoss) {
                const spawned = march ? this.crystalTerrains : spawnCampaignTerrainForRound(this, this.round, actCfg);
                if (spawned.length > 0) {
                    ecaEmit(this, 'terrain_first_seen', { terrainId: spawned[0].typeId, round: this.round });
                }
            }
            this.audio?.music?.setCampaignActTheme?.(actCfg.act);
            if (this.round === 21 || this.round === 41 || this.round === 61 || this.round === 81) {
                ecaEmit(this, 'act_enter', { act: actCfg.act, round: this.round });
            }
        }
        // Only this post-initialization instant is a replay-safe combat
        // checkpoint. Later shop/module saves must preserve it instead of
        // serializing a partially consumed player turn.
        this._combatCheckpointReady = true;
        try {
            if (typeof this.sys_saveRunState === 'function') this.sys_saveRunState();
        } finally {
            this._combatCheckpointReady = false;
            this.workshop_publishAvailability?.();
        }
        return true;
    },

    phase_gathering_createSession(marbleDef, marbleIndex) {
        let inheritedCollected = Array.isArray(marbleDef?.collected)
            ? marbleDef.collected.map(item => (typeof item === 'string' ? item : { ...item }))
            : [];
        // [Ver 14.1 Item 2] 兜底补齐未走 MarbleDefinition 构造器的纯对象弹珠自带 1–5 层属性（纯净白胚 white 不加元素）
        if (
            marbleDef
            && !marbleDef.innateApplied
            && inheritedCollected.length === 0
            && marbleDef.type
            && marbleDef.type !== 'white'
            && marbleDef.type !== 'normal'
        ) {
            const innateStacks = resolveMarbleInnateStacks(marbleDef);
            inheritedCollected = getMarbleInnateCollected(marbleDef.type, innateStacks);
            marbleDef.rarity = marbleDef.rarity || resolveMarbleTier(marbleDef);
            marbleDef.innateStacks = innateStacks;
            marbleDef.collected = inheritedCollected.map(item => (typeof item === 'string' ? item : { ...item }));
            marbleDef.innateApplied = true;
        }
        const runeSlotCollected = typeof marbleDef?.getRuneSlotCollected === 'function'
            ? marbleDef.getRuneSlotCollected()
            : (Array.isArray(marbleDef?.runeSlots)
                ? marbleDef.runeSlots
                    .filter(slot => slot && slot.element)
                    .map(slot => ({
                        type: slot.element,
                        level: Math.max(1, Math.floor(slot.statAmount || slot.level || 1)),
                        source: 'rune_slot',
                        runeId: slot.runeId,
                    }))
                : []);
        // [Ver 17.1] 超凡珠标记 + 单层特殊属性（laser/overcharge/echo）入口钳制
        const sanitizedInherited = prepareMarbleCollected(marbleDef, inheritedCollected);
        const session = {
            game: this,
            marbleIndex,
            marbleDef,
            random: this._workshopRegrindRandom || Math.random,
            physics: this.workshopState?.physics || null,
            collected: [...sanitizedInherited, ...runeSlotCollected],
            multicast: Math.max(0, Math.floor(marbleDef?.multicast || 0)),
            activeBalls: 1,
            _totalPegHits: 0,
            _pinkPegHits: 0,
            currentHits: 0,
            nextTriggerThreshold: this.persistentThreshold,
            totalHits: 0,
            multicastAdded: [],
            isFinished: false,
            infusions: [],
        };
        if (marbleDef?.type === 'colored' && marbleDef.type) {
            session.collected.push(marbleDef.type);
        }
        return session;
    },

    /**
     * [Ver 12.0] 记录钉子永久同化并持久化到模块 pegStates（确保跨回合保留）+ 首次触发渐进式机制说明
     */
    phase_recordPegAssimilation(peg, ballType, opts = {}) {
        if (!peg || !ballType) return false;
        if (Number.isInteger(peg.moduleSlotIdx) && Array.isArray(this.currentModuleLayout)) {
            const entry = this.currentModuleLayout[peg.moduleSlotIdx];
            if (entry) {
                setModulePegState(entry, peg, {
                    type: peg.type,
                    level: peg.level || 1,
                    source: 'assimilation',
                });
            }
        }
        if (!opts.isMirror) {
            this.roundAssimilationCount = (Number(this.roundAssimilationCount) || 0) + 1;
            this.runAssimilationCount = (Number(this.runAssimilationCount) || 0) + 1;
            if (this.workshopState?.active) {
                this.workshopState.assimilationCount = (Number(this.workshopState.assimilationCount) || 0) + 1;
            }
            const attrName = opts.attrName || CONFIG?.ui?.attributeDisplay?.[ballType]?.name || ballType;
            if (typeof document !== 'undefined') {
                showToast(`✨ 钉子同化！白钉永久转化为【${attrName}钉】`);
            }
            triggerFeatureTip(this, DISCLOSURE_KEYS.PEG_ASSIMILATION);
        }
        eventBus.emit('pinboard:peg-assimilated', {
            round: this.round || 1,
            type: ballType,
            x: peg.pos?.x,
            y: peg.pos?.y,
            isMirror: !!opts.isMirror,
            roundAssimilationCount: this.roundAssimilationCount || 0,
            runAssimilationCount: this.runAssimilationCount || 0,
        });
        return true;
    },

    phase_gathering_launchMarbleBatch(pos) {
        const rawQueue = Array.isArray(this.marbleQueue) ? this.marbleQueue : [];
        const cap = Math.max(getEffectiveSelectionReq(this), rawQueue.length);
        const queue = rawQueue.slice(0, cap);
        if (queue.length === 0) return false;
        this.roundAssimilationCount = 0;
        if (typeof this.phase_pinballResetRuntime === 'function') this.phase_pinballResetRuntime();
        this.gatheringSessions = [];
        this.currentSession = null;
        this.activeMarbleIndex = 0;
        this._gatheringCatcherSlots = new Array(Math.max(3, queue.length)).fill(null);
        this._gatheringExitTransition = null;
        this._showcaseFromPegboardExit = false;
        this.combat_updateHitProgress(0, this.persistentThreshold);
        this.combat_updateMulticastDisplay(0);

        const maxSpreadW = Math.max(48, (this.width || 375) - 56);
        const spread = queue.length <= 1
            ? 0
            : Math.min(30, Math.max(12, Math.min((this.width || 375) / 18, maxSpreadW / Math.max(1, queue.length - 1))));
        const centerOffset = (queue.length - 1) / 2;
        queue.forEach((marbleDef, marbleIndex) => {
            const session = this.phase_gathering_createSession(marbleDef, marbleIndex);
            const offsetX = (marbleIndex - centerOffset) * spread;
            const spawnX = Math.max(20, Math.min((this.width || 375) - 20, pos.x + offsetX));
            const newBall = new DropBall(spawnX, 30 - marbleIndex * 6, marbleDef, session);
            newBall.vel.x += offsetX * 0.018;
            newBall.layoutParams = getLayoutParams(this.currentLayout || 'default');
            this.gatheringSessions.push(session);
            this.dropBalls.push(newBall);
            this._updateDropDistribution(spawnX);
        });
        this.currentSession = this.gatheringSessions[0] || null;
        this.ui_updateGatheringQueueUI();
        audio.playShoot({ x: pos?.x, width: this.width });
        return true;
    },

/**
     * @method handleInputStart
     * @description 处理输入开始 (鼠标按下/触摸开始) - [修改版：直射模式]
     */
    phase_handleInputStart(pos) {
        audio.resume();
        this.lastMousePos = pos;

        // 处理 gameOver 状态的点击（gameover 阶段由其自身 UI 按钮处理，此处直接忽略）
        if (this.gameOver) {
            return;
        }

        if (this.phase === 'combat' || this.phase === 'training') {
             const hitEnemy = this.input_checkEnemyHover(pos);
             if (hitEnemy) return; 
             if (this.ui?.isOpen) {
                 this._dismissEnemyDrawerInput = true;
                 this.ui.closeDrawer();
                 return;
             }
             const canAim = this.phase === 'training'
                 ? (!this.gameOver && !this.isPaused && !this.isEnemyTurn
                     && !this.isDragging && !this.isChargingShot && !this.pendingFireVelocity
                     && !this.projectiles?.length && !this.burstQueue?.length && !this.pendingShots?.length
                     && !this._continuousLaserFiring)
                 : canAimCombatShot(this);
             if (canAim) {
                this.isDragging = true;
                // [emitter-anchor] 发射锚点固定为炮台旋转圆心，统一由 emitter_geometry 计算。
                this.dragStart = calcCombatLauncherGeometry(this.width, this.height).muzzle;
                this.dragCurrent = pos;
                this.ui?.closeDrawer?.();
                // 试炼场画布手瞄兜底：若当前弹匣为空，自动用试炼场 bulletConfig 预装填一枚测试弹
                if (this.phase === 'training' && (!Array.isArray(this.ammoQueue) || this.ammoQueue.length === 0)) {
                    const cfg = this.trainingGround?.bulletConfig;
                    if (cfg) {
                        this.ammoQueue = [{
                            ...cfg,
                            isLaser: !!(cfg.isLaser || (Number(cfg.laser) || 0) > 0),
                        }];
                    }
                }
            } else if (this.phase === 'combat' && !this._roundStartBannerActive && !this._inWallClearLotteryActive) {
                // [v9] 消除静默拦截：起手被阻断时给出简洁原因（直接调用模块导入的 showToast）
                const reason = this.isEnemyTurn ? '敌军行动中，请稍候'
                    : (this.projectiles?.length || this.burstQueue?.length || this._continuousLaserFiring) ? '弹药飞行中'
                    : !(this.ammoQueue?.length > 0) ? '当前弹匣已空'
                    : null;
                if (reason) showToast(reason, 'aim-block');
            }
        }
        else if (this.phase === 'gathering') {
            if (this.isWheelSpinning) {
                showToast("请等待轮盘结算...");
                return;
            }
            if (this.dropBalls.length > 0 || this.energyOrbs.length > 0) {
                // showToast("充能中..."); // 移除正常情况下的提示
                return;
            }
            if (this.workshopState?.active && this.workshopState.status !== 'ready') {
                return;
            }
            
            // ---  判断点击区域 ---
            // [BUGFIX] 将阈值从 0.4 提升至 0.85，使玩家点击钉盘绝大部分区域都能触发发射。
            // 原阈值 0.4 仅覆盖屏幕上方 40%，导致点击钉盘中下部区域时被错误路由到倾斜模式。
            // 底部手柄区域（height - 40 ± 40px）已在 input_handleInputStart 中提前拦截，无需在此重复判断。
            if (pos.y < this.height * 0.85) {
                // Canvas click/drag only places the horizontal launch marker.
                // The package is committed by the explicit button or Enter/Space.
                if (typeof this.workshop_selectLaunchX === 'function'
                    && this.workshop_selectLaunchX(pos.x)) {
                    this.isWorkshopAiming = true;
                }
            } else {
                // ---  下方区域：进入“抓取倾斜”模式，暂不报错 ---
                this.isTiltingGrip = true;
                this.gripStartPos = pos;
                // 这里不显示 toast，等到松开时如果没动才显示
            }
        } 
    },

    phase_calcVenomEffectiveStacks(rawStacks) {
        const stacks = Math.max(0, Math.floor(rawStacks || 0));
        const venomCfg = (CONFIG.mechanics && CONFIG.mechanics.venom) || {};
        const linearStacks = Math.max(0, Math.floor(venomCfg.linearStacks ?? 30));
        const overflowSqrtScale = Math.max(0, venomCfg.overflowSqrtScale ?? 6);
        if (stacks <= linearStacks) return stacks;
        return linearStacks + Math.sqrt(stacks - linearStacks) * overflowSqrtScale;
    },

    phase_playThawFeedback(enemy) {
        if (!enemy || !enemy.pos) return;
        // @perf-impact: 解冻反馈 - 复用 skill ignition 既有粒子/冲击波预算，仅在扫描波触发解冻瞬间执行。
        if (typeof this.spawn_createSkillIgnition === 'function') {
            this.spawn_createSkillIgnition(enemy.pos.x, enemy.pos.y, '#67e8f9', { skillType: 'thaw' });
        }
        if (typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 42, '解冻', '#67e8f9', 12);
        }
        if (audio && typeof audio.playEffect === 'function') {
            audio.playEffect('shatter');
        }
    },

//  处理单个敌人的回合逻辑 (当波扫到它时调用)
    /**
     * @param {any} e - TODO: Describe this parameter.
     */
    phase_enemy_processTurn(e) {
        if (!e.active || e.hasActedThisTurn) return;
        const random = this.combatRandom || Math.random;

        e.hasActedThisTurn = true;
        const wasFrozenAtTurnStart = e._wasFrozenLastTurn === true || e.isFrozenCurrentTurn === true;
        const isFrozenAtTurnStart = e.temp <= -80;
        const thawedAtTurnStart = wasFrozenAtTurnStart && !isFrozenAtTurnStart;
        if (thawedAtTurnStart) {
            e._wasFrozenLastTurn = false;
            e.isFrozenCurrentTurn = false;
            if (typeof this.phase_playThawFeedback === 'function') {
                this.phase_playThawFeedback(e);
            }
        }

        // --- [新属性] 毒素 DoT 结算（[Ver 17.2] 以毒伤本金 venomDamage 为权威计量） ---
        // 命中时已按斐波那契（契约 D）把毒层折算成毒伤本金，本回合直接结算该金额：
        //  - 过热（temp >= 100）每回合结算 2 跳；解冻当回合追加 1 次（thawExtraTickMultiplier）；
        //  - 分阶强化/词条：dotMultiplier 全额生效，ignoreShield 对护盾敌人双倍；
        //  - 冻结（temp <= 冻结门槛）当回合暂停：不跳、不衰减，毒伤本金完整保留；
        //  - 结算后按伤害数值衰减（calcVenomTurnDecay），绝不按层数清零。
        const venomPrincipal = Math.max(
            0,
            Number.isFinite(Number(e.venomDamage)) && Number(e.venomDamage) > 0
                ? Number(e.venomDamage)
                : v172_venomLayersToDamage(e.venomStacks || 0)
        );
        if (venomPrincipal > 0) {
            const venomCfg = (CONFIG.mechanics && CONFIG.mechanics.venom) || {};
            const dotMultiplier = Math.max(1, Number(e._venomDotMultiplier) || 1);
            const ignoreShield = e._venomIgnoreShield === true;
            const decayReduction = Math.max(0, Number(e._venomDecayReduction) || 0);
            const apexContagion = Math.max(0, Number(e._venomApexContagion) || 0);

            const isFrozen = (e.temp <= -80);
            // 解冻当回合在扫描波触发点结算：thawedAtTurnStart 与解冻动画共用同一状态边沿。
            if (isFrozen) {
                // 冻结当回合不发作、不衰减，仅标记
                e._wasFrozenLastTurn = true;
            } else {
                let ticks = 1;
                if (e.temp >= 100) ticks = 2;
                const baseTickDmg = venomPrincipal * dotMultiplier * venomTickMult(this);
                let dotDmg = baseTickDmg * ticks;
                if (thawedAtTurnStart) {
                    // 解冻加成优先取敌人身上记录的分阶/词条参数（无则沿用旧全局口径）
                    const frozenDamageAmp = Math.max(0, Number(e._cryoFrozenDmgAmp) || 0);
                    const thawExtraTickMultiplier = venomCfg.thawExtraTickMultiplier ?? 1.0;
                    dotDmg += baseTickDmg * thawExtraTickMultiplier * (1 + frozenDamageAmp);
                }
                // 对 shield 敌人 DoT 双倍（分阶强化 / 蚀脉瘟种 ignoreShield）
                if (ignoreShield && e.affixes && e.affixes.includes('shield')) {
                    dotDmg *= 2;
                }
                if (dotDmg > 0) {
                    const dmg = Math.max(1, Math.ceil(dotDmg));
                    // bypassShield=true 让毒素 DoT 不受护盾减伤
                    const r = e.takeDamage(dmg * frozenHitMult(this, e), null, true);
                    const venomHpDamage = r ? (r.hpDamage ?? r.actualDamage ?? 0) : 0;
                    if (venomHpDamage > 0 && this.combat_recordDamage) this.combat_recordDamage(venomHpDamage, 'venom', 'main');
                    if (r && r.killed) {
                        // [剧毒火焰死亡] 毒素 DoT 击杀：触发专属毒焰溶解死亡特效
                        if (typeof this._triggerDeathFX === 'function') {
                            this._triggerDeathFX(e, null, { cause: 'venom' });
                        }
                        // [Ver 17.2] 蚀脉瘟种 Lv.4（apexContagion）：尸毒扩散半额毒伤给周围敌人
                        if (apexContagion > 0 && typeof this.combat_spreadVenomStacks === 'function') {
                            const spreadDmg = Math.floor(venomPrincipal * apexContagion);
                            const neighbors = (this.enemies || []).filter(other => other && other !== e && other.active
                                && other.pos && e.pos && other.pos.dist(e.pos) <= 90);
                            if (spreadDmg > 0 && neighbors.length > 0) {
                                for (const other of neighbors) {
                                    if (typeof other.applyVenomDamage === 'function') other.applyVenomDamage(spreadDmg);
                                }
                            }
                        }
                    } else {
                        if (this.spawn_createFloatingText) {
                            this.spawn_createFloatingText(e.pos.x, e.pos.y - 30, `-${dmg}`, '#4ade80', undefined, { kind: 'damage', enemy: e });
                        }
                        if (this.spawn_createParticle) {
                            for (let i = 0; i < 3; i++) this.spawn_createParticle(e.pos.x, e.pos.y, '#84cc16', 'mist');
                        }
                    }
                }
                // 结算后按「伤害数值」衰减（冻结时走上面的暂停分支，不衰减）
                const nextVenom = v172_venomTurnDecay(venomPrincipal, decayReduction);
                e.venomDamage = nextVenom;
                e.venomStacks = Math.round(nextVenom);
            }
        }

        
        //  只要触发了结算，强迫扫描波在接下来的 45 帧内保持慢速
        // 这样即使敌人被烧死消失了，波浪也会慢慢扫过尸体位置，展现"击杀确认"的感觉
        this.waveMomentumTimer = 45; 

        // --- 1. 温度结算逻辑 ---
        // 封装单次温度结算逻辑为函数，便于 berserk 重复执行
        // --- [Ver 17.2] 冰霜分阶强化：冰冻门槛改由「命中时记录在敌人身上的参数」驱动 ---
        // （此前读全局 activeElementResonances，已随符文共鸣取消而废弃）
        // 一阶: -80, 二阶: -60, 三阶: -40, 四阶: -20（默认: -100 必冻 / -50~-100 概率冻）
        const _freezeHardThreshold = Number.isFinite(Number(e._cryoFreezeThreshold))
            && Number(e._cryoFreezeThreshold) < 0
            ? Number(e._cryoFreezeThreshold)
            : -100;
        const _freezeSoftThreshold = _freezeHardThreshold + 50; // 概率触发起始点（比必冻阈值高50度）
        const _isIgnisFurnace = isFurnaceBoss(e);
        const _ignisCfg = _isIgnisFurnace && CONFIG.balance.bossConfigs ? CONFIG.balance.bossConfigs.ignis : null;
        const _ignisPressureThreshold = _ignisCfg ? (_ignisCfg.furnacePressureThreshold || 45) : 45;
        const _applyIgnisPressurePulse = (label = '温压流彩') => {
            if (!_isIgnisFurnace || !e.active) return;
            const pulsePct = _ignisCfg ? (_ignisCfg.furnacePressurePulsePct || 0.02) : 0.02;
            const pulseAmount = Math.max(1, Math.ceil(e.maxHp * pulsePct));
            if (typeof e._grantRadiantAegisPulse === 'function') {
                e._grantRadiantAegisPulse(this, pulseAmount, { rearmBroken: true, label });
            }
            e._furnacePressurePulseTimer = 30;
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(e.pos.x, e.pos.y - e.height / 2 - 34, '温压释放', '#fb923c');
            }
        };
        const _addIgnisPressure = (rawAmount) => {
            if (!_isIgnisFurnace || !e.active) return;
            const baseGain = _ignisCfg ? (_ignisCfg.furnacePressureBaseGain || 5) : 5;
            const gain = Math.max(1, Math.ceil((rawAmount || 0) + baseGain));
            e.furnacePressureThreshold = _ignisPressureThreshold;
            e.furnacePressure = Math.max(0, (e.furnacePressure || 0) + gain);
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(e.pos.x, e.pos.y - 34, `温压+${gain}`, '#fb923c');
            }
            while (e.furnacePressure >= _ignisPressureThreshold) {
                e.furnacePressure -= _ignisPressureThreshold;
                _applyIgnisPressurePulse();
            }
        };
        const _ventIgnisPressure = () => {
            if (!_isIgnisFurnace || !e.active || (e.furnacePressure || 0) <= 0) return;
            const ventRatio = _ignisCfg ? (_ignisCfg.furnacePressureCryoVentRatio || 0.6) : 0.6;
            const vent = Math.max(1, Math.ceil(Math.abs(e.temp || 0) * ventRatio));
            const before = e.furnacePressure || 0;
            e.furnacePressure = Math.max(0, before - vent);
            e.furnacePressureThreshold = _ignisPressureThreshold;
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(e.pos.x, e.pos.y - 48, `泄压-${Math.ceil(before - e.furnacePressure)}`, '#67e8f9');
            }
        };
        const _processTempOnce = () => {
            if (e.temp < 0) {
                let shouldFreeze = false;
                if (e.temp <= _freezeHardThreshold) {
                    shouldFreeze = true;
                } else if (e.temp <= _freezeSoftThreshold) {
                    const chance = (Math.abs(e.temp) - Math.abs(_freezeSoftThreshold)) / 50;
                    if (random() < chance) shouldFreeze = true;
                }
                if (shouldFreeze && !(e.affixes && e.affixes.includes('siege'))) {
                    e.isFrozenCurrentTurn = true;
                    e.frozenCount = (e.frozenCount || 0) + 1;
                    this.spawn_createSkillIgnition(e.pos.x, e.pos.y, '#06b6d4');
                    if (!this.suppressCombatEffects) audio.playEffect('freeze');
                } else {
                    e.isFrozenCurrentTurn = false;
                    if (shouldFreeze && e.affixes && e.affixes.includes('siege')) {
                        this.spawn_createFloatingText(e.pos.x, e.pos.y - 35, '免疫冻结', '#facc15');
                    }
                }
                _ventIgnisPressure();
                e.temp = Math.ceil(e.temp / 2);
            }
            if (e.temp > 0 && e.active) {
                const decayRate = hasRelic(this, 'pyro_stone') ? 0.5 : 1;
                if (_isIgnisFurnace && e.temp >= BURN_TEMPERATURE) {
                    const overflow = e.temp - BURN_TEMPERATURE;
                    _addIgnisPressure(overflow);
                    const decay = Math.max(5, Math.floor(e.temp / 20));
                    e.temp = Math.max(0, BURN_TEMPERATURE - decay * decayRate);
                } else if (e.temp < BURN_TEMPERATURE) {
                    e.temp = Math.max(0, e.temp - 5 * decayRate);
                } else {
                    const burnDamage = e.takeDamage(getTurnBurnDamage(e.temp) * burnMult(this) * frozenHitMult(this, e)).hpDamage;
                    if (burnDamage > 0) {
                        this.combat_recordDamage(burnDamage, 'pyro', 'main');
                        if (!this.suppressCombatEffects) e.playBurnTickEffect(this, Math.floor(burnDamage));
                    }
                    const decay = Math.floor(e.temp / 20);
                    e.temp = Math.max(0, e.temp - decay * decayRate);
                }
            }
        };

        // [改动] berserk 词条：先执行两次温度结算，再 +20℃
        _processTempOnce();
        if (e.affixes && e.affixes.includes('berserk')) {
            _processTempOnce();
            e.temp += 20;
            this.spawn_createFloatingText(e.pos.x, e.pos.y - 30, '+20℃', '#f97316');
        }

        // --- 2. Ignis 狂暴阶段：温度急升 + 火焰溅射 ---
        if (e.active && e.type === 'boss' && e.bossType === 'ignis' && e._berserkedTempRise && (e._bossVulnerabilityExposedTurns || 0) <= 0) {
            // 每回合温度上升
            e.temp += e._berserkedTempRise;
            this.spawn_createFloatingText(e.pos.x, e.pos.y - 30, `+${e._berserkedTempRise}℃`, '#f97316');

            // 火焰溅射：对周围半径内的其他活跃敌人造成火焰伤害
            if (e._berserkedFireSplash) {
                const { radius, damage } = e._berserkedFireSplash;
                // 橙红色火焰粒子视觉反馈（在 Ignis 周围生成）
                for (let i = 0; i < 12; i++) {
                    const angle = (i / 12) * Math.PI * 2;
                    const px = e.pos.x + Math.cos(angle) * (radius * 0.5);
                    const py = e.pos.y + Math.sin(angle) * (radius * 0.5);
                    this.spawn_createParticle(px, py, '#ff4500', 'ember');
                }
                for (let i = 0; i < 8; i++) {
                    this.spawn_createParticle(e.pos.x, e.pos.y, '#ff6b00', 'spark');
                }

                // 对周围敌人造成火焰溅射伤害
                const activeEnemies = this.enemies.filter(other =>
                    other.active && other !== e
                );
                activeEnemies.forEach(other => {
                    const dx = other.pos.x - e.pos.x;
                    const dy = other.pos.y - e.pos.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist <= radius) {
                        const splashDamage = other.takeDamage(damage, null, false, { enemyAttack: true }).hpDamage;
                        if (splashDamage > 0) {
                            this.combat_recordDamage(splashDamage, 'pyro', 'main');
                            this.spawn_createFloatingText(other.pos.x, other.pos.y - 20, `🔥-${Math.floor(splashDamage)}`, '#f97316');
                        }
                        // 被溅射敌人的火焰粒子特效
                        for (let i = 0; i < 4; i++) {
                            this.spawn_createParticle(other.pos.x, other.pos.y, '#ff4500', 'spark');
                        }
                    }
                });
            }
        }

        // --- 3. 行动逻辑 ---
        // 只有活着的敌人才移动
        const isBossVulnerabilityExposed = e.type === 'boss' && (e._bossVulnerabilityExposedTurns || 0) > 0;
        if (e.active && (e.isFrozenCurrentTurn == false || isBossVulnerabilityExposed)) {
            // 奥罗波罗斯 Boss：回合开始时进行词缀轮转
            if (!isBossVulnerabilityExposed && e.type === 'boss' && e.bossType === 'ouroboros' && typeof e._performOuroborosRotation === 'function') {
                e._performOuroborosRotation(this);
            }
            e.startTurnAction(this);
        }
    },

/**
     * @method phase_claimPendingRunes
     * @description 敌人动作后领取待入库符文：
     *   1. 场地掉落符文（回合结算自动拾取）
     * 对每个符文触发飞入背包动画，让玩家知道获得了这些符文。
     * 应在 phase_finalizeRound 之前调用（敌人动作后）。
     */
    phase_claimPendingRunes() {
        if (Array.isArray(this.crystalTerrains) && this.crystalTerrains.length > 0) {
            tickCrystalTerrainEndOfTurn(this);
        }
        // 收集所有待领取符文（仅掉落符文；充能已迁移为技能点奖励）
        const pendingRunes = [];

        // 掉落符文：将场地掉落符文入库，加入动画队列
        if (this.runeLootItems && this.runeLootItems.length > 0) {
            this.runeLootItems.forEach(loot => {
                if (!loot.active) return;
                const runeDef = RUNE_DB.find(r => r.id === loot.runeId);
                if (!runeDef) { loot.active = false; return; }
                const level = loot.level || 1;
                this.runeInventory.push({ id: loot.runeId, level });
                pendingRunes.push({ runeDef, level, source: 'loot', x: loot.x, y: loot.y });
                loot.active = false;
            });
            this.runeLootItems = [];
        }

        // 3. 如果有待领取符文，触发飞入背包动画事件
        if (pendingRunes.length > 0) {
            eventBus.emit(EVENT_TYPES.UI_RUNE_CLAIM_AFTER_ENEMY, { runes: pendingRunes });
            // 4. 延迟检测是否可以组成词条，如可以则展示气泡提示
            //    延迟 800ms 以等待符文飞入动画播放完毕
            const showRunewordHint = () => {
                if (this._ui_checkRunewordBubble) {
                    // 重置气泡关闭标记（新符文入库应重新提示）
                    this._runewordBubbleDismissed = false;
                    this._ui_checkRunewordBubble();
                }
            };
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                this.sys_scheduleLifecycleTimeout(showRunewordHint, 800, { phaseBound: true });
            } else {
                setTimeout(showRunewordHint, 800);
            }
        }
    },

/**
     * @method phase_inWallClearTrigger
     * @description [in-wall-clear-lottery] 当围墙内（pos.y > 0）的敌人全部死亡时触发：
     *   1. 清空场上所有子弹（projectiles / sonSwords / burstQueue 等）。
     *   2. 拍摄当前 ammoQueue 快照作为老虎机抽奖输入，剩余子弹数量作为额外加成。
     *   3. 弹出「与跳过混沌精华一致」的子弹老虎机，按 (base + 剩余子弹数) 提升属性。
     *   4. 抽奖期间设置 `_inWallClearLotteryActive` 暂停标志，阻止 `phase_enemy_startLogic` 自动启动。
     *   5. 抽奖结束后立刻刷出至少 3 排画面外精英援军（强制 jump+haste 词条），随后解除暂停。
     * 整个流程每回合最多触发一次，由 `_inWallClearTriggered` 守卫。
     */
    phase_inWallClearTrigger() {
        if (this._inWallClearTriggered) return;
        if (this.gameOver) return;
        if (this.phase !== 'combat') return;
        if (this.isEnemyTurn) return;
        this._inWallClearTriggered = true;
        this._chargeUpgradeApplied = true;

        // [v9] 翻转奖励函数：完美清场不再清空弹匣或刷 3 行精英援军，而是给予正面激励！
        const remaining = Array.isArray(this.ammoQueue) ? this.ammoQueue.length : 0;
        const maxSp = relicSkillCap(this, isCampaign100fMode(this)
            ? 3 + getCampaignModifier(this, 'sp_capacity')
            : CONFIG.gameplay?.maxSkillPoints || 3);
        const bonusFragments = 5 + Math.min(remaining, 3) * 2;
        if (typeof this.skillPoints === 'number') {
            this.skillPoints = Math.min(maxSp, this.skillPoints + 1);
            if (typeof this.ui_updateSkillBar === 'function') this.ui_updateSkillBar();
        }
        this.runFragments = (this.runFragments || 0) + bonusFragments;
        if (typeof this.ui_updateRunFragments === 'function') this.ui_updateRunFragments();

        // 清空飞行中的残留子弹，但保留至少 1 发未用弹药进下回合，不清空玩家成果
        if (typeof this.data_clearProjectiles === 'function') {
            this.data_clearProjectiles();
        }
        if (remaining > 0 && !this.ammoQueue[0]?._isMirrorPhantom) {
            this._carryOverAmmo = [this.ammoQueue[0]];
        }
        // 本回合敌军已清光，清空当前队列让回合顺滑进入奖励结算（不刷惩罚精英）
        recordAmmo(this, 'clear', 'perfect-clear-reward', 'reward', this.ammoQueue);
        this.ammoQueue = [];
        if (typeof this.ui_updateAmmoUI === 'function') this.ui_updateAmmoUI();
        if (typeof this.ui_renderRecipeHUD === 'function') this.ui_renderRecipeHUD();

        if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(8);
        if (audio && typeof audio.playPowerup === 'function') audio.playPowerup();
        showToast(`✨ 完美清场！+1 SP · +${bonusFragments} 局内碎片`);
        this._inWallClearLotteryActive = false;
    },

/**
     * @method startEnemyTurnLogic
     * @description 启动敌人回合：锁定状态、显示UI提示、并计算所有敌人的移动与技能
     */
    phase_enemy_startLogic() {
        this.isEnemyTurn = true;
        this.enemyTurnTimer = 0;

        // 初始化扫描波
        this.enemyWaveActive = true;
        this.enemyWaveY = this.height + 50; // 从屏幕最下方开始
        this.waveSpeed = 8 * this.timeScale; // 根据倍速调整扫描速度
        // 重置所有敌人的行动标记
        this.enemies.forEach(e => {
            e.hasActedThisTurn = false;
            e.isFrozenCurrentTurn = false; // 重置上一轮的冰冻状态
            // [照射词条] 回合结束时清零照射叠加层数，防止残留到下一回合
            if (e._irradiationStacks) e._irradiationStacks = 0;

            // [V2 echoRelay] 重置回合内的 echo 触发标记
            e._echoedThisTurn = false;
            e._defenseBarrierArrivedThisTurn = false;
            e._defenseBarrierHitThisTurn = false;
            if (typeof e._tickRuneBearerForTurn === 'function') e._tickRuneBearerForTurn(this);

            // [敌人针对] 回合开始状态：活体护甲恢复、相位护盾节奏、护甲孢子分派。
            if (typeof e._restoreLivingArmorForTurn === 'function') e._restoreLivingArmorForTurn();
            if (typeof e._tickPhaseShieldForTurn === 'function') e._tickPhaseShieldForTurn(this);
            if (typeof e._tickArmorSporeForTurn === 'function') e._tickArmorSporeForTurn(this);
            if (typeof e._tickTeslaConductorForTurn === 'function') e._tickTeslaConductorForTurn(this);
            if (typeof e._tickGlaciesFrostSeamForTurn === 'function') e._tickGlaciesFrostSeamForTurn(this);

            // [V2 deflectionWard] 偏折屏障：若上一回合未被击破，则本回合开始恢复至满屏障值
            if (e.affixes && e.affixes.includes('deflectionWard')) {
                if (e.wardBarrierMax === undefined) {
                    const pct = (CONFIG.balance.affixes && CONFIG.balance.affixes.deflectionWardBarrierPct) || 0.10;
                    e.wardBarrierMax = Math.max(1, Math.floor(e.maxHp * pct));
                }
                if (!e.wardBrokenThisTurn) {
                    e.wardBarrier = e.wardBarrierMax;
                }
                e.wardBrokenThisTurn = false;
            }

            // [radiantAegis] 流彩护盾：未破时回合开始自增；满层后转化为周围一格敌人的护盾层。
            if (e.affixes && e.affixes.includes('radiantAegis') && typeof e._tickRadiantAegis === 'function') {
                e._tickRadiantAegis(this);
            }

            // [Boss 移动提示预计算]
            // 在回合开始时预计算 Boss 本回合是否会移动，以便 UI 标签能在回合开始时就显示正确提示
            if (e.type === 'boss' && e.bossType && typeof e._moveCooldown !== 'undefined') {
                if ((e._bossVulnerabilityExposedTurns || 0) > 0) {
                    e._willMoveThisTurn = false;
                } else {
                    e._willMoveThisTurn = (e._moveCooldown === 0);
                }
            }
        });

        // UI 提示
        const msgEl = document.getElementById('combat-message');
        if (msgEl) {
            msgEl.innerHTML = '<span class="text-yellow-400 font-bold text-xl drop-shadow-md">敌方行动</span>';
            msgEl.classList.remove('opacity-0');
            msgEl.classList.add('pop-anim'); 
        }
    },

/**
     * @method finalizeRound
     * @description [修改版] 回合结算，包含劣势补偿机制(自动极速)
     */
    phase_finalizeRound() {

        // @section:finalize_guard_snapshot - 幂等闸门与战场快照
        if (this.gameOver) {
            this._runPreCombatBuffs = null;
            return false;
        }
        const finalizeKey = `${this._runLifecycleEpoch || 0}:${this.round || 1}`;
        if (this._roundFinalizeKey === finalizeKey) return false;
        this._roundFinalizeKey = finalizeKey;
        this._runPreCombatBuffs = null;
        this.runShopPotionsBoughtThisRound = 0;
        const nextRound = this.round + 1;
        const march = isCampaign100fMode(this);
        // 1. 统计当前存活敌人数据
        const activeEnemies = this.enemies.filter(e => e.active);
        // [清屏检测] 仅统计围墙内 (pos.y > 0) 且能被子弹击中的敌人。
        // 顶部两排（row 0 & row 1）位于顶部墙的死角内，子弹无法触及，因此不参与清场判定。
        const clearedThisRound = !activeEnemies.some(e => this.phase_isEnemyClearable(e));
        // 使用 Set 统计有多少个不同的 Y 坐标（即有多少行）
        // Math.round 处理浮点误差，/50 是行高，确保归类准确
        const uniqueRows = new Set(activeEnemies.map(e => Math.round(e.pos.y / this.enemyHeight)));
        
        // @section:finalize_pressure_relief - 劣势补偿与敌军增援
        // 2. 触发条件判定：行数 <= 1 或 总数 <= 5
        if (!march && (uniqueRows.size <= 1 || activeEnemies.length <= 5)) {
            let buffCount = 0;
            activeEnemies.forEach(e => {
                if (!e.affixes.includes('haste')) {
                    e.affixes.push('haste');
                    buffCount++;
                    // [视觉] 获得Buff的特效
                    this.spawn_createParticle(e.pos.x, e.pos.y, '#facc15', 'spark');
                }
            });
            
            if (buffCount > 0) {
                showToast("⚠️ 敌军狂暴：全体获得极速 ⚠️");
                audio.playPowerup(); // 播放警示音
            }
        }

        // 3. [补充行] 结算时存活敌人 ≤5，额外多生成一行，并给原空列的新敌人赋予极速词条
        // 注意：此处仅在非 Boss 回合且存活敌人 ≤5 时触发（清屏时 activeEnemies.length === 0，不触发）
        // [issue-2] 改为画面外入场：调用 spawn_spawnEnemyRowOffScreen，新敌人从画面外滑入"队列"位置
        if (!march && activeEnemies.length > 0 && activeEnemies.length <= 5) {
            const totalCols = CONFIG.gameplay.enemyCols;
            // 记录生成前已有敌人的列（用于对比找出原空列）
            const colsWithEnemiesBefore = new Set(
                activeEnemies.map(e => e._spawnColIndex).filter(c => c !== undefined)
            );
            // 额外生成一行（画面外入场，下回合敌人行动阶段移动进入网格顶部）
            this.spawn_spawnEnemyRowOffScreen(1, { spawnRound: nextRound });
            // 找出原本没有敌人的列（生成前的空列）
            const emptyCols = [];
            for (let c = 0; c < totalCols; c++) {
                if (!colsWithEnemiesBefore.has(c)) {
                    emptyCols.push(c);
                }
            }
            // 给新生成的、位于原空列的敌人赋予极速词条
            if (emptyCols.length > 0) {
                const newEnemies = this.enemies.filter(e => e.active && !activeEnemies.includes(e));
                let hasteCount = 0;
                newEnemies.forEach(e => {
                    if (emptyCols.includes(e._spawnColIndex) && !e.affixes.includes('haste')) {
                        e.affixes.push('haste');
                        hasteCount++;
                        this.spawn_createParticle(e.pos.x, e.pos.y, '#facc15', 'spark');
                    }
                });
                if (hasteCount > 0) {
                    showToast("⚡ 增援部队！空列敌人获得极速！");
                }
            }
        }

        this.sys_saveData();

        // @section:finalize_next_wave - 下一回合波次生成
        // =========================================
        // Boss 回合触发检测
        // =========================================
        // 新一波先入场，再推进界面回合数。
        const bossCheck = march ? null : this.spawn_checkBossRoundFor(nextRound);
        if (bossCheck?.shouldSpawn) {
            // Boss 回合：不生成普通敌人行，改为生成 Boss
            const bossId = this.spawn_selectBossForRound(bossCheck.isBigBoss);
            // 延迟到回合切换后生成 Boss，确保 round++ 已执行
            this._pendingBossSpawn = { bossId, isBigBoss: bossCheck.isBigBoss };
        } else if (!march) {
            // 普通回合：生成敌人行（[v9] 移除清屏反扑强制 3 行惩罚，清场后平滑刷新 2 行）
            const rowCountCurrent = uniqueRows.size;
            let spawnCount = 1;
            if (rowCountCurrent < 3) spawnCount = 2;
            // [Feature 2: 围墙非空保证] 本回合清屏 → 下回合若全部从画面外滑入，将出现"围墙范围内
            // 短暂无敌人"的空窗（玩家若仍持有子弹会立刻被 perfect-clear-upgrade 再次结算）。
            // 因此清屏后第一行直接生成在网格顶部（IN-WALL），其余行保留画面外入场演出。
            if (clearedThisRound) {
                this.spawn_spawnEnemyRowAt(this.combatGridTopY, { spawnRound: nextRound });
                for (let i = 1; i < spawnCount; i++) {
                    this.spawn_spawnEnemyRowAt(
                        this.combatGridTopY - i * this.enemyHeight,
                        { offScreenEntrance: true, spawnRound: nextRound }
                    );
                }
            } else {
                // [issue-2] 非清屏回合维持画面外入场，新敌人从画面外滑入网格顶部，避免凭空出现
                this.spawn_spawnEnemyRowOffScreen(spawnCount, { spawnRound: nextRound });
            }
        }
        // [清屏状态] 将本回合清屏结果写入标志位，供下一回合读取
        this._prevRoundCleared = clearedThisRound;

        // @section:finalize_round_decay - 跨回合增益递减
        // 重置倍率
        if (this.nextRoundHpMultiplier > 1) {
            showToast("强敌来袭！HP x" + this.nextRoundHpMultiplier);
            this.nextRoundHpMultiplier = 1;
        }

        // [修复] 回合切换时清空蝶蝶法阵和风刃，防止残留
        if (this.butterflyCircles) this.butterflyCircles = [];
        if (this.butterflyBlades) this.butterflyBlades = [];

        // [难度平衡] 战后高压因子递减
        if (this.postBossSurgeRoundsLeft > 0) {
            this.postBossSurgeRoundsLeft--;
            this.postBossMultiplier = Math.max(1.0, this.postBossMultiplier - 0.1);
            if (this.postBossSurgeRoundsLeft === 0) {
                this.postBossMultiplier = 1.0;
                console.log('[DifficultyBalance] 战后高压因子已恢复正常');
            }
        }
        // [Task C.2] 战后高压期：双词缀精英概率提升计数器递减
        if (this.postBossRoundsLeft > 0) {
            this.postBossRoundsLeft--;
            if (this.postBossRoundsLeft === 0) {
                console.log('[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常');
            }
        }

        // [新增] 遗物效果递减：同化涌潮系列
        if (this.assimilationBoostRounds && typeof this.assimilationBoostRounds === 'object') {
            for (const mt of Object.keys(this.assimilationBoostRounds)) {
                if (this.assimilationBoostRounds[mt] > 0) {
                    this.assimilationBoostRounds[mt]--;
                    if (this.assimilationBoostRounds[mt] === 0) {
                        delete this.assimilationBoostRounds[mt];
                    }
                }
            }
        }
        if (this.doubleAssimilationBoostRounds && typeof this.doubleAssimilationBoostRounds === 'object') {
            for (const mt of Object.keys(this.doubleAssimilationBoostRounds)) {
                if (this.doubleAssimilationBoostRounds[mt] > 0) {
                    this.doubleAssimilationBoostRounds[mt]--;
                    if (this.doubleAssimilationBoostRounds[mt] === 0) {
                        delete this.doubleAssimilationBoostRounds[mt];
                    }
                }
            }
        }

        this.phase_tickRunShopStarterBoost();
        
        // @section:finalize_round_hooks - 回合递增与遗物钩子
        this.round++;
        if (march) {
            this._pendingBossSpawn = null;
            stepCampaignMarchTurn(this, { round: this.round });
            // The combat dock may render before the round-start resolver.
            if (this.phase === 'combat' && this.firstSkillChargeUnlocked && this._lastSpGrantRound !== this.round) {
                this._lastSpGrantRound = this.round;
                const spCap = relicSkillCap(this, 3 + getCampaignModifier(this, 'sp_capacity'));
                this.skillPoints = Math.min(spCap, (this.skillPoints || 0) + 1);
            }
        }
        this.prevRoundDamage = this.roundDamage;
        this.roundDamage = 0;
        eventBus.emit(EVENT_TYPES.UI_ROUND_NUM_UPDATE, { round: this.round });
        document.getElementById("round-num").innerText = this.round;

        // --- [遗物 Hook] 末日计时器 (doomsday_timer) & 回廊电弧 (corridor_arc) 回合开始触发 ---
        // 在 round++ 之后立即结算，使用新回合数作为伤害基数。
        let relicHookDelayMs = 0;
        if (typeof this.relic_runRoundStartHooks === 'function') {
            relicHookDelayMs = this.relic_runRoundStartHooks() || 0;
        }
        if (relicHookDelayMs > 0) {
            this._roundStartRelicHookDelayActive = true;
            const lifecycleToken = typeof this.sys_captureLifecycleToken === 'function'
                ? this.sys_captureLifecycleToken()
                : null;
            const cancelHookContinuation = () => {
                this._roundStartRelicHookDelayActive = false;
            };
            const continueAfterHooks = () => {
                this._roundStartRelicHookDelayActive = false;
                this.phase_continueFinalizeRoundAfterRelicHooks();
            };
            const runContinuation = () => {
                if (typeof this.sys_runOrDeferLifecycleContinuation === 'function') {
                    return this.sys_runOrDeferLifecycleContinuation(
                        `round-start-hooks:${this._runLifecycleEpoch || 0}:${this.round || 1}`,
                        continueAfterHooks,
                        {
                            token: lifecycleToken,
                            expectedPhase: 'combat',
                            onCancel: cancelHookContinuation,
                        }
                    );
                }
                return continueAfterHooks();
            };
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                this.sys_scheduleLifecycleTimeout(runContinuation, relicHookDelayMs, {
                    token: lifecycleToken,
                    onCancel: cancelHookContinuation,
                });
            } else {
                setTimeout(runContinuation, relicHookDelayMs);
            }
            return;
        }
        this.phase_continueFinalizeRoundAfterRelicHooks();
        return;
    },

    _phase_triggerGameOverWithCeremony(lastRound, breachedBy = null, victory = false) {
        this._runPreCombatBuffs = null;
        this._gameover_triggerPhase(lastRound, breachedBy, { victory: !!victory });
    },

    phase_recordCampaignBossDefeated(enemy) {
        return recordCampaignBossDefeated(this, enemy);
    },

    phase_warnCampaignVein(terrain) {
        if (isCampaign100fMode(this) && terrain?.marchVein && !terrain._ecaCutWarningSent) {
            const coord = terrain.marchWorldCoord;
            const cell = this.worldSession?.engine?.grid?.[coord?.gy]?.[coord?.gx];
            if (cell?.crystalState === CELL_TYPE.ALPHA && !cell.dormantTicks) {
                const preview = previewVeinCutImpact(this.worldSession, [coord]);
                const warning = ecaEmit(this, 'carrier_cut_preview', { preview, round: this.round, silent: true });
                if (warning) {
                    warning.line = `当前活网 ${preview.activeBefore} 格，预计减少 ${Math.max(0, preview.activeLost)} 格；载波系数 ${Math.round(preview.factorBefore * 100)}% → ${Math.round(preview.factorAfter * 100)}%。`;
                    warning.subline = 'A2 与 B 类加成可能衰减，基础段数和基础过载效果仍保留。';
                    const last = this._ecaState?.history?.at(-1);
                    if (last?.event === 'carrier_cut_preview') Object.assign(last, warning);
                    mountEcaCompanionToast(this, warning);
                }
                terrain._ecaCutWarningSent = true;
            }
        }
    },

    phase_resolveCrystalTerrainHit(projectile, terrain) {
        this.phase_warnCampaignVein(terrain);
        const result = resolveProjectileTerrainHit(this, projectile, terrain);
        if (isCampaign100fMode(this)) recordCampaignCrystalVeinDestroyed(this, terrain, result);
        return result;
    },

    phase_continueFinalizeRoundAfterRelicHooks() {
        // [DropV2] 紧急救援冷却计数器逐回合递减
        if (this.emergencyCooldown > 0) this.emergencyCooldown--;
        // [tsk-f35c6d10] 移除旧的小 Toast 回合提示，改由 sys_showRoundStartBanner 提供更醒目的大字居中提示

        // [v9] 1) 新手试炼通关：真正击杀第 5 回合首领（场上无存活 Boss）
        const hasAliveBoss = (this.enemies || []).some(e => e && e.type === 'boss' && e.active && !e.isDead && e.hp > 0);
        if (this._isTutorialRun && this.round > 5 && !hasAliveBoss && (this._bossSpawnCount || 0) > 0) {
            this.gameOver = true;
            this._isTutorialRunCleared = true;
            if (typeof this.sys_invalidateRunLifecycle === 'function') this.sys_invalidateRunLifecycle('gameover');
            this._phase_triggerGameOverWithCeremony(this.round - 1, null, true);
            return;
        }
        const march = isCampaign100fMode(this);
        // [v9 里程碑2] 2) 标准局 20 回合真通关（击败第 4 位终局大首领，且尚未切入无尽模式）
        if (!march && !this._isTutorialRun && !this._endlessMode && this.round > 20 && !hasAliveBoss && (this._bossSpawnCount || 0) >= 4) {
            this.gameOver = true;
            this._isStandardVictory = true;
            if (typeof this.sys_invalidateRunLifecycle === 'function') this.sys_invalidateRunLifecycle('gameover');
            this._phase_triggerGameOverWithCeremony(this.round - 1, null, true);
            return;
        }

        // 检查失败
        const breachingEnemy = this.input_findBreachingEnemy();
        if (breachingEnemy) {
            this.gameOver = true;
            // [游戏结束] 切换到结算阶段
            if (typeof this.sys_invalidateRunLifecycle === 'function') this.sys_invalidateRunLifecycle('gameover');
            this._phase_triggerGameOverWithCeremony(this.round - 1, breachingEnemy, false);
            return;
        }
        document.getElementById('combat-message').innerHTML = '';
        // [BUGFIX tsk-gathering-phase-leak] 删除此处提前调用的 phase_gathering_initPachinko(true)。
        // 原 Bug：钉板在战斗结算时就被初始化，随后 sys_showRoundStartBanner() 切换到 gathering 阶段，
        //         Canvas 更新循环立即绘制已初始化的钉板，导致研磨阶段在每回合战斗结束后就提前出现。
        // 修复：钉板初始化的唯一入口是 phase_startGatheringPhase()，由 sys_showRoundStartBanner 在
        //       1.5 秒横幅结束后调用，确保研磨阶段只在命运抉择之后出现。

        // =========================================
        // 待执行 Boss 生成（round++ 后执行）
        // =========================================
        if (this._pendingBossSpawn) {
            const { bossId, isBigBoss } = this._pendingBossSpawn;
            this._pendingBossSpawn = null;
            const boss = this.spawn_spawnBoss(bossId, isBigBoss);
            if (boss && !this._isTutorialRun && !isCampaign100fMode(this)
                && this.round <= 20 && CONFIG.balance.v154Compound.enabled) {
                const hp = Math.round(calcCompoundBossHp(this.round, this.cblBuildTier ?? 0));
                boss.hp = boss.maxHp = boss.displayHp = boss.delayedHp = boss.greenHp = hp;
                boss._bossVolleyScale = calcBossVolleyScale(this.round, hp, this._lastFiredAmmoSnapshot);
            }
            // [Boss 调度] 记录本次 Boss 生成回合，用于计算击杀用时
            this._lastBossSpawnRound = this.round;
            if (!this._bossSpawnCount) this._bossSpawnCount = 0;
            this._bossSpawnCount++;
            console.log(`[BossSchedule] 首领 #${this._bossSpawnCount} 已在 Round ${this.round} 生成`);
        }

        this.isEnemyTurn = false;
        if (typeof this.ui_renderMobileCombatDock === 'function') this.ui_renderMobileCombatDock();

        if (this.ammoQueue.length === 0) {
            // [局内存档] 每回合结算完毕后自动存档，防止刷新丢失进度
            // round-start resolver 会在存档恢复时继续处理 pendingRoundStartRewards。
            this._roundStartCheckpointReady = true;
            this.sys_saveRunState();

            // [v2 局内商店] 不再每回合自动弹出；商店仅在「跳过遗物」(ui_skipRelic) 路径下打开。
            this.sys_startRoundStartResolver();
        }
    },

    /**
     * [Ver 16.2 · Tier 3] 根据最近敌人距失败线距离与护盾实时驱动 BGM 危险层低通与濒危心跳
     */
    _phase_syncCombatAudioDanger(maxEnemyBottomY = -Infinity) {
        const music = typeof window !== 'undefined' ? window.__music : null;
        if (!music || typeof music.setPlayerDanger !== 'function') return;
        this._dangerAudioTick = (this._dangerAudioTick || 0) + 1;
        if ((this._dangerAudioTick % 12) !== 1 && maxEnemyBottomY !== -Infinity) return;

        let nextDanger = 0;
        if (this.phase === 'combat' && !this.gameOver && Number.isFinite(maxEnemyBottomY) && maxEnemyBottomY > 0) {
            const defeatY = Number(this.defeatLineY) || ((Number(this.height) || 844) - 120);
            const cellH = Math.max(24, Number(this.enemyHeight) || 50);
            const gridDist = Math.max(0, (defeatY - maxEnemyBottomY) / cellH);
            let pressure = Math.max(0, Math.min(1, 1 - (gridDist - 0.65) / 2.6));
            if ((this.playerShield || 0) > 0) pressure *= 0.72;
            nextDanger = pressure;
        }
        const prev = Number(this._lastAudioDangerRatio);
        if (!Number.isFinite(prev) || Math.abs(nextDanger - prev) >= 0.06 || (nextDanger === 0 && prev > 0)) {
            this._lastAudioDangerRatio = nextDanger;
            music.setPlayerDanger(nextDanger);
        }
    },

    /**
     * @method phase_playChargeUpgradeFX
     * @description [perfect-clear-upgrade] 播放剩余弹药"蓄能升级"显著特效。
     *              围墙清空时若仍有剩余子弹，触发本特效并将每发子弹累加属性 +1。
     * @perf-impact: 单次回合结算事件，固定上限：3 个 Shockwave + 1 个 HealWave + ~30~70 个 spark 粒子。
     *               所有创建均经过 spawn_create* 中的 perf budget 检查。
     */
    phase_playChargeUpgradeFX(leftoverCount = 1) {
        const cx = this.width / 2;
        const cy = this.height - 80;
        // 1. 中心三层 Shockwave（金/紫/青，错峰模拟蓄能层叠）
        if (typeof this.spawn_createShockwave === 'function') {
            this.spawn_createShockwave(cx, cy, '#fde047');
            const secondWave = () => this.spawn_createShockwave && this.spawn_createShockwave(cx, cy, '#a78bfa');
            const thirdWave = () => this.spawn_createShockwave && this.spawn_createShockwave(cx, cy, '#22d3ee');
            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                this.sys_scheduleLifecycleTimeout(secondWave, 90, { phaseBound: true });
                this.sys_scheduleLifecycleTimeout(thirdWave, 180, { phaseBound: true });
            } else {
                setTimeout(secondWave, 90);
                setTimeout(thirdWave, 180);
            }
        }
        // 2. 大范围扩散光晕（复用 HealWave 的扩散环 + 中心光晕表达）
        if (typeof this.spawn_createHealWave === 'function') {
            this.spawn_createHealWave(cx, cy, 240);
        }
        // 3. 多方向闪电（向上向四周辐射），随剩余子弹数缩放
        if (typeof LightningBolt !== 'undefined' && Array.isArray(this.lightningBolts)) {
            const _budget = (CONFIG && CONFIG.performance && CONFIG.performance[this.perfQualityLevel || 'high']) || null;
            const limit = _budget ? _budget.lightningLimit : 12;
            const n = Math.min(8, 4 + leftoverCount);
            for (let i = 0; i < n && this.lightningBolts.length < limit; i++) {
                const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
                const tx = cx + Math.cos(ang) * 220;
                const ty = cy + Math.sin(ang) * 220;
                this.lightningBolts.push(new LightningBolt(cx, cy, tx, ty));
            }
        }
        // 4. 大量金色 spark 粒子，数量随剩余子弹数线性增长
        const sparkCount = 28 + leftoverCount * 6;
        for (let i = 0; i < sparkCount; i++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 12 + Math.random() * 60;
            this.spawn_createParticle(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, '#fde047', 'spark');
        }
        // 5. 居中浮动文字提示
        if (typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(cx, cy - 90, `+${leftoverCount} 蓄能升级！`, '#fde047');
        }
    },

    smartScientific(num, fractionDigits = 2) {
        // 1. 处理 0 和 非数字 的情况
        if (isNaN(num)) return "NaN";
        if (num === 0) return "0";

        const absVal = Math.abs(num);

        // 2. 设定阈值：绝对值 >= 10000 或 < 0.001 时使用科学计数法
        // 你可以根据需求修改这个范围
        if (absVal >= 10000 || absVal < 0.001) {
            // --- 方案 2 的美化逻辑 ---
            
            // 获取标准格式 (如 "1.23e+5")
            const str = num.toExponential(fractionDigits);
            
            // 分割底数和指数
            const [base, exponent] = str.split('e');
            
            // 去掉指数的正号 (如 "+5" -> "5")
            const cleanExponent = exponent.replace('+', '');
            
            // 返回美化格式
            return `${base} × 10^${cleanExponent}`;
        }

        // 3. 正常范围内的数字
        // 使用 parseFloat + toFixed 是为了处理 JS 浮点数精度问题 (如 0.1+0.2)
        // 并自动去掉末尾多余的 0 (例如 5.500 -> 5.5)
        return parseFloat(num.toFixed(fractionDigits)).toString();
    },
    phase_tickRunShopStarterBoost() {
        if ((this.runShopStarterBoostDamageRounds || 0) > 0) {
            this.runShopStarterBoostDamageRounds--;
            if (this.runShopStarterBoostDamageRounds <= 0) {
                const boostDamage = this.runShopStarterBoostDamageAmount || 0;
                this.flatDamageBonus = Math.max(0, (this.flatDamageBonus || 0) - boostDamage);
                this.runShopStarterBoostDamageAmount = 0;
            }
        }
    },

    // Greedy Wheel chain helpers: split post-shot delay, prelude VFX, roll, and outcome feedback.
    phase_queueGreedyWheelPrelude(shot, spawnX, spawnY) {
        const maxChain = CONFIG.gameplay.greedyWheelMaxChain ?? 4;
        const chainCount = shot.greedyChainCount ?? shot.greedyWheelChainCount ?? 0;
        if (chainCount >= maxChain) {
            if (typeof this.spawn_createGreedyWheelEffect === 'function') {
                this.spawn_createGreedyWheelEffect(spawnX, spawnY, 'fail');
            }
            if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(5);
            return;
        }

        this.burstQueue.push({
            type: 'greedy_wheel_prelude',
            delay: CONFIG.gameplay.greedyWheelIntervalFrames ?? 24,
            x: spawnX,
            y: spawnY,
            vel: shot.vel,
            recipe: shot.recipe,
            shotId: shot.shotId,
            greedyWheelChainCount: chainCount
        });
    },

    phase_handleGreedyWheelQueueEvent(shot) {
        const fallbackMuzzle = calcCombatLauncherGeometry(this.width, this.height, shot.vel).muzzle;
        const gx = (typeof shot.x === 'number') ? shot.x : fallbackMuzzle.x;
        const gy = (typeof shot.y === 'number') ? shot.y : fallbackMuzzle.y;
        if (shot.type === 'greedy_wheel_prelude') {
            if (typeof this.spawn_createGreedyWheelEffect === 'function') {
                this.spawn_createGreedyWheelEffect(gx, gy, 'prelude');
            }
            this.burstQueue.push({
                type: 'greedy_wheel_roll',
                delay: CONFIG.gameplay.greedyWheelPreludeFrames ?? 22,
                x: gx,
                y: gy,
                vel: shot.vel,
                recipe: shot.recipe,
                shotId: shot.shotId,
                greedyWheelChainCount: shot.greedyChainCount ?? shot.greedyWheelChainCount ?? 0
            });
            return;
        }

        const chainCount = shot.greedyChainCount ?? shot.greedyWheelChainCount ?? 0;
        const chance = calcGreedyWheelNextChance(chainCount);
        // @perf-impact: Greedy wheel chain VFX - queue events create capped GreedyWheelEffect instances only
        if (Math.random() < chance) {
            if (typeof this.spawn_createGreedyWheelEffect === 'function') {
                this.spawn_createGreedyWheelEffect(gx, gy, 'success');
            }
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(gx, gy - 34, '贪婪 +1', '#fbbf24', 16);
            }
            this.burstQueue.push({
                delay: CONFIG.gameplay.greedyWheelFireDelayFrames ?? 10,
                x: gx,
                y: gy,
                vel: shot.vel,
                recipe: { ...shot.recipe, _greedyWheelChainShot: true },
                shotId: shot.shotId,
                isLast: true,
                greedyWheelChain: true,
                greedyWheelChainCount: chainCount + 1
            });
        } else {
            if (typeof this.spawn_createGreedyWheelEffect === 'function') {
                this.spawn_createGreedyWheelEffect(gx, gy, 'fail');
            }
            if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(6);
            if (typeof this.spawn_createFloatingText === 'function') {
                this.spawn_createFloatingText(gx, gy - 34, '贪婪落空', '#fca5a5', 14);
            }
        }
    },

/**
     * @method updateCombat
     * @description 战斗阶段的游戏逻辑更新 (含可视化墙壁与分层视差)。
     */
    // @section:combat_update_timescale - 时间缩放与暂停状态检查
    phase_combat_update(timeScale) {
        if (this.gameOver) return;
        if (this._roundStartCheckpointReady || this._potionBlockedContinuation) return;
        if (this._relicCombatCinematicFrames > 0) {
            this._relicCombatCinematicFrames -= timeScale;
            this.isVisualEffectActive = true;
            if (this._relicCombatCinematicFrames <= 0) {
                this._relicCombatCinematicFrames = 0;
                if (!this._continuousLaserFiring && !(this._laserFadeOutFrames > 0)) {
                    this.isVisualEffectActive = false;
                }
            }
        }

        // === [新增] 处理子剑动态生成队列 ===
        if (this.sonSwordQueue.length > 0) {
            this.sonSwordTimer -= timeScale;
            
            if (this.sonSwordTimer <= 0) {
                // 取出一个生成请求
                const req = this.sonSwordQueue.shift();
                
                // 只要母剑还活着(或者没飞太远)，就生成子剑
                if (req.mother.active || !req.mother.destroyed) {
                    // 这里 startDelay 传 0，因为我们已经通过队列控制了时间
                    this.combat_flyingSword_addSon(req.x, req.y, req.mother, req.level, req.config, 0);
                    
                    // 播放一个轻微的生成音效 (可选)
                    // audio.playTone(600 + this.sonSwordQueue.length * 50, 'sine', 0.05, 0.1);
                }

                // [核心算法] 动态延迟计算
                // 剩余数量越多，延迟越短 (喷射而出)；剩余越少，延迟越长 (慢慢收尾)
                const fsCfg = CONFIG.mechanics.flying_sword;
                const remaining = this.sonSwordQueue.length;
                
                // 公式：基础延迟，每多一个排队减少 2帧，最快限制
                this.sonSwordTimer = Math.max(fsCfg.sonSwordDelayMin, fsCfg.sonSwordDelayBase - (remaining * 2));
            }
        }

        if (this.isChargingShot) {
            // 吸收速度：0.08 大约需要 12 帧 (0.2秒)，手感比较干脆
            this.chargeProgress += 0.08 * timeScale;
            
            if (this.chargeProgress >= 1.0) {
                // 动画结束，真正发射
                this.isChargingShot = false;
                this.chargeProgress = 0;
                if (this.pendingFireVelocity) {
                    const firedVelocity = this.pendingFireVelocity;
                    const firedOrigin = this.pendingFireOrigin;
                    this._launcherShotAimRotation = Math.atan2(firedVelocity.y, firedVelocity.x);
                    this._launcherReturnDelay = Math.max(this._launcherReturnDelay || 0, 42);
                    this.combat_fireNextShot(firedVelocity, firedOrigin);
                    this.pendingFireVelocity = null;
                    this.pendingFireOrigin = null;
                    // --- [新增] 发射后立即触发“能量注入”动画 ---
                    this.isReloading = true;
                    this.reloadProgress = 0;
                }
            }
        }
        // --- [修改] 2. 处理能量注入 (变慢 & 增加撞击反馈) ---
        if (this.isReloading) {
            // [修改点] 速度从 0.1 改为 0.035，让过程持续约 0.5秒，更具重量感
            this.reloadProgress += 0.035 * timeScale;
            
            if (this.reloadProgress >= 1.0) {
                this.isReloading = false;
                this.reloadProgress = 1.0;
            }
        }

        this.ui_updateSlowMotion();
        // [技能充能系统] 临时充能条自动衰减
        if (this.phase === 'combat' || this.phase === 'training') {
            this.combat_skillCharge_decay(timeScale);
        }
        const tilt = this.boardTilt.current;
        // @section:combat_update_entities - 实体批量更新（敌人/子弹/特效）
        const container = document.getElementById('game-container');
        if (container) {
            container.style.perspective = "1200px";
            const rotateX = tilt.y * -8;
            const rotateY = tilt.x * 8;
            const translateZ = -20;
            // container.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateZ(${translateZ}px)`;
            container.style.transform = `rotateX(0deg) rotateY(0deg) translateZ(0px)`;
        }

        // === 1. 计算视差参数 ===
        // 背景层 (地板)：正向移动
        const bgShiftX = tilt.x * 20;
        const bgShiftY = tilt.y * 15;

        // 实体层 (敌人/UI/墙壁)：反向移动
        const entityShiftX = tilt.x * -15;
        const entityShiftY = tilt.y * -10;

        // 应用 CSS 到 DOM UI
        // const skillBar = document.getElementById('skill-bar');
        // const hud = document.getElementById('recipe-hud-container');
        // const uiTransform = `translate3d(${entityShiftX}px, ${entityShiftY}px, 0)`;
        // if (skillBar) skillBar.style.transform = uiTransform;
        // if (hud) hud.style.transform = uiTransform;

        if (this.swordQis) {
            for (let i = this.swordQis.length - 1; i >= 0; i--) {
                const qi = this.swordQis[i];
                qi.update(timeScale, this.enemies, this); // 传入 enemies 和 game 实例
                if (!qi.active) {
                    this.swordQis.splice(i, 1);
                }
            }
        }
        // --- 逻辑更新 ---
        for (let i = this.burstQueue.length - 1; i >= 0; i--) {
            const shot = this.burstQueue[i];
            shot.delay -= timeScale;
            if (shot.delay <= 0) {
                if (shot.type === 'greedy_wheel_prelude' || shot.type === 'greedy_wheel_roll') {
                    this.phase_handleGreedyWheelQueueEvent(shot);
                    this.burstQueue.splice(i, 1);
                    continue;
                }
                // 常规发射从瞄准方向的炮口生成；回响弹保留明确给出的反弹位置。
                // [echo-origin] 若 shot 携带 x/y（如回响弹），则从该坐标发射，否则回退到发射器
                const fallbackMuzzle = calcCombatLauncherGeometry(this.width, this.height, shot.vel).muzzle;
                const spawnX = (typeof shot.x === 'number') ? shot.x : fallbackMuzzle.x;
                const spawnY = (typeof shot.y === 'number') ? shot.y : fallbackMuzzle.y;
                if (shot.vel && Number.isFinite(shot.vel.x) && Number.isFinite(shot.vel.y)) {
                    this._launcherShotAimRotation = Math.atan2(shot.vel.y, shot.vel.x);
                    this._launcherReturnDelay = Math.max(this._launcherReturnDelay || 0, 36);
                }
                if (typeof this.render_queueLauncherBarrelFireEffect === 'function') {
                    this.render_queueLauncherBarrelFireEffect(shot.vel, shot.recipe);
                }
                this.spawn_spawnBullet(spawnX, spawnY, shot.vel, shot.recipe, shot.shotId, shot.isLast);
                // @perf-impact: reuse the standard projectile/beam path, one extra pellet per volley in all tiers.
                if (hasKitPellet(this, shot.recipe)) {
                    const pellet = {
                        ...shot.recipe, scatter: 0, multicast: 0, _originalMulticast: 0,
                        _scatterRole: 'full', _kitPellet: true, nestedPayload: null, isMatryoshka: false
                    };
                    const velocity = new Vec2(shot.vel.x, shot.vel.y).rotate(KIT_PELLET_ANGLE);
                    this.spawn_spawnBullet(spawnX, spawnY, velocity, pellet, shot.shotId, false);
                }
                audio.playShoot({ x: spawnX, width: this.width });
                if (shot.greedyWheelChain) {
                    this.phase_queueGreedyWheelPrelude(shot, spawnX, spawnY);
                }
                this.burstQueue.splice(i, 1);
            }
        }
        if (this.waveMomentumTimer > 0) this.waveMomentumTimer -= timeScale;

        // ==========================================
        //  LAYER 0: 固定 UI 层 (防线 / 失败警戒线)
        if (typeof this.render_combat_defeatLine === 'function') {
            this.render_combat_defeatLine(this.ctx);
        }

        // ==========================================
        //  LAYER 0: 背景层 (网格 & 扫描波)
        // ==========================================
        this.ctx.save();
        this.ctx.translate(bgShiftX, bgShiftY); 

            // A. 绘制背景网格 (双层刻线效果)
            this.ctx.save();
            const gridOffsetX = bgShiftX * 1.5;
            const gridOffsetY = bgShiftY * 1.5;
            this.ctx.beginPath();
            for (let x = -50; x < this.width + 50; x += 40) {
                this.ctx.moveTo(x, -50); this.ctx.lineTo(x, this.height + 50);
            }
            for (let y = -50; y < this.height + 50; y += 40) {
                this.ctx.moveTo(-50, y); this.ctx.lineTo(this.width + 50, y);
            }
            // 第一遍：沟槽阴影
            this.ctx.lineWidth = 2;
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
            this.ctx.stroke();
            // 第二遍：发光刻线
            this.ctx.lineWidth = 1;
            this.ctx.strokeStyle = 'rgba(94, 163, 184, 0.18)';
            this.ctx.stroke();
            // 网格交叉点微小发光点
            this.ctx.globalAlpha = 0.08;
            this.ctx.fillStyle = 'rgba(255, 255, 255, 1)';
            for (let x = -50; x < this.width + 50; x += 40) {
                for (let y = -50; y < this.height + 50; y += 40) {
                    this.ctx.beginPath();
                    this.ctx.arc(x, y, 1.5, 0, Math.PI * 2);
                    this.ctx.fill();
                }
            }
            this.ctx.globalAlpha = 1;
            this.ctx.restore();

            // B. 绘制扫描波
            if (this.isEnemyTurn && this.enemyWaveActive) {
                const currentSpeed = this.calc_calculateWaveSpeed();
                this.enemyWaveY -= currentSpeed;

                this.ctx.save();
                this.ctx.globalCompositeOperation = 'lighter';
                
                const trailHeight = 220; 
                const gridGrad = this.ctx.createLinearGradient(0, this.enemyWaveY, 0, this.enemyWaveY + trailHeight);
                gridGrad.addColorStop(0, 'rgba(251, 191, 36, 0.5)'); 
                gridGrad.addColorStop(0.3, 'rgba(217, 119, 6, 0.2)'); 
                gridGrad.addColorStop(1, 'rgba(180, 83, 9, 0)');     
                this.ctx.strokeStyle = gridGrad;
                this.ctx.lineWidth = 1;
                this.ctx.beginPath();
                const cols = 8;
                for(let i=0; i<=cols; i++) {
                    const x = (this.width / cols) * i;
                    this.ctx.moveTo(x, this.enemyWaveY);
                    this.ctx.lineTo(x, this.enemyWaveY + trailHeight);
                }
                const gridSize = 40;
                const startGridY = Math.floor(this.enemyWaveY / gridSize) * gridSize;
                for(let y = startGridY; y < this.enemyWaveY + trailHeight; y += gridSize) {
                    if(y > this.enemyWaveY) { 
                        this.ctx.moveTo(0, y);
                        this.ctx.lineTo(this.width, y);
                    }
                }
                this.ctx.stroke();

                const time = Date.now() / 50; 
                this.ctx.beginPath();
                this.ctx.strokeStyle = '#ffffff'; 
                this.ctx.lineWidth = 4;
                this.ctx.shadowColor = '#fef08a'; 
                this.ctx.shadowBlur = _sb(20);
                for (let x = 0; x <= this.width; x += 10) {
                    const offset = Math.sin(x * 0.1 + time) * 2 + (Math.random() - 0.5) * 6;
                    const y = this.enemyWaveY + offset;
                    if (x === 0) this.ctx.moveTo(x, y);
                    else this.ctx.lineTo(x, y);
                }
                this.ctx.stroke();

                // [T4-B] 余晖线：在前沿线下方 20px 处绘制一条淡金色余晖
                this.ctx.beginPath();
                this.ctx.strokeStyle = 'rgba(251, 191, 36, 0.3)';
                this.ctx.lineWidth = 1.5;
                this.ctx.shadowBlur = 0;
                for (let x = 0; x <= this.width; x += 10) {
                    const offset = Math.sin(x * 0.1 + time) * 2 + (Math.random() - 0.5) * 6;
                    const y = this.enemyWaveY + offset + 20;
                    if (x === 0) this.ctx.moveTo(x, y);
                    else this.ctx.lineTo(x, y);
                }
                this.ctx.stroke();
                
                // @section:combat_update_collision - 碰撞检测与伤害结算调度
                this.ctx.fillStyle = '#fef3c7'; 
                for(let i=0; i<5; i++) {
                    const lx = Math.random() * this.width;
                    const ly = this.enemyWaveY + (Math.random() - 0.5) * 30;
                    const lw = Math.random() * 50 + 10;
                    this.ctx.fillRect(lx, ly, lw, 1);
                }
                this.ctx.restore();

                const triggerLine = this.enemyWaveY; 
                this.enemies.forEach(e => {
                    if (!e.active) return;
                    if (e.pos.y + e.height/2 >= triggerLine && !e.hasActedThisTurn) {
                        e.playScanFeedback();
                        this.phase_enemy_processTurn(e);
                    }
                });
                if (this.enemyWaveY < -50) {
                    this.enemyWaveActive = false;
                    this.enemyTurnTimer = 0;
                }
            }

        // [T4-A] 底部能量粉尘：基于时间的伪随机上升光点，增加场地空气感
        this.ctx.save();
        const dustTime = Date.now() / 60;
        for (let i = 0; i < 25; i++) {
            const baseX = (Math.sin(i * 137.508) * 0.5 + 0.5) * this.width;
            const speed = 0.6 + (i % 3) * 0.4;
            const dustY = this.defeatLineY - ((dustTime * speed + i * 91.3) % (this.defeatLineY * 0.8));
            const alpha = 0.08 + Math.sin(dustTime * 0.5 + i) * 0.04;
            const size = 1 + (i % 2) * 0.5;
            this.ctx.globalAlpha = Math.max(0, alpha);
            this.ctx.fillStyle = i % 3 === 0 ? '#38bdf8' : '#94a3b8';
            this.ctx.fillRect(baseX, dustY, size, size);
        }
        this.ctx.globalAlpha = 1;
        this.ctx.restore();

        this.ctx.restore(); 


        // ==========================================
        //  LAYER 2: 实体层 (墙壁 / 敌人 / 子弹)
        // ==========================================
        this.ctx.save();
        this.ctx.translate(entityShiftX, entityShiftY); 

            // --- 绘制可视化边界墙壁（从顶部栏下边界开始，不遮挡顶部栏内容）---
            // 顶部栏下边界 Y（combatGridTopY - enemyHeight/2 即第一行敌人上边界，也是顶部栏底部）
            const wallTopY = this.combatGridTopY - this.enemyHeight / 2;
            const combatBounds = this.sys_getCombatBounds ? this.sys_getCombatBounds() : { left: 0, right: this.width };
            const wallLeftX = combatBounds.left;
            const wallRightX = combatBounds.right;
            this.render_combat_walls(this.ctx, wallLeftX, wallRightX, wallTopY);
            // ------------------------------------

            // C. 绘制游戏实体
            let activeEnemies = 0;
            let anyEnemyMoving = false;
            let maxEnemyDangerY = -Infinity;
            this.enemies.forEach(e => {
                if (e.active) {
                    e.update(this.timeScale, this);
                    e.draw(this.ctx);
                    // Boss 入场动画期间（pos.y 在屏幕外）也计入活跃敌人，防止误判完美清场
                    // [演出时机修复] 同时兼容 _pendingEntrance 状态（Boss 在屏幕外待机）
                    // [issue-2] 普通敌人画面外入场（_spawnedThisTurn）也计入活跃，避免误判完美清场
                    // 顶部两排敌人（row 0 / row 1）被顶部墙挡住，子弹无法击中，
                    // 不计入「围墙内活跃敌人」用以触发清场抽奖判定。
                    const inWallAndClearable = this.phase_isEnemyClearable(e);
                    if (inWallAndClearable || (e.type === 'boss' && (e.entranceTimer > 0 || e._pendingEntrance))) {
                        activeEnemies++;
                    }
                    if (e.pos && e.pos.y > 0) {
                        const bottomY = e.pos.y + (e.height || this.enemyHeight || 48) * 0.5;
                        if (bottomY > maxEnemyDangerY) maxEnemyDangerY = bottomY;
                    }
                    if (Math.abs(e.pos.y - e.dropTargetY) > 1) anyEnemyMoving = true;
                } else if (e._burnEffect || e._electrocuteEffect || e._venomEffect || e._windMarkEffect) {
                    // [持续特效残留修复] 敌人因非 HP 死亡路径（被吞噬 / Boss 落点清除等）失活，
                    // 其燃烧/电弧/毒液/风场等持续特效不会再被 update 清理。此处兜底销毁，
                    // 防止火焰等 PixiJS Sprite 永久残留在屏幕上。
                    if (typeof e.releasePersistentEffects === 'function') e.releasePersistentEffects();
                }
            });
            if (typeof this._phase_syncCombatAudioDanger === 'function') {
                this._phase_syncCombatAudioDanger(maxEnemyDangerY);
            }

            // [猎人本能] 绘制持续标记特效：找到血量最低的活跃敌人并渲染动态瞄准十字准星
            if (this.ownedRelics && this.ownedRelics.includes('hunter_instinct')) {
                let hunterTarget = null;
                let lowestHp = Infinity;
                for (const e of this.enemies) {
                    if (e && e.active && e.hp > 0 && e.pos.y > 0) {
                        if (e.hp < lowestHp) { lowestHp = e.hp; hunterTarget = e; }
                    }
                }
                if (hunterTarget) {
                    const tx = hunterTarget.pos.x;
                    const ty = hunterTarget.pos.y;
                    const ew = (hunterTarget.width || 40) * 0.5;
                    const eh = (hunterTarget.height || 40) * 0.5;
                    // 动画参数：基于时间的脉动/旋转
                    const now = Date.now();
                    const pulse = (Math.sin(now / 200) + 1) / 2;       // 0→1 脉动
                    const spin = (now / 800) % (Math.PI * 2);           // 慢速旋转
                    const innerR = (ew + 4) + pulse * 4;                // 动态内径
                    const outerR = innerR + 10 + pulse * 3;
                    const alpha = 0.65 + pulse * 0.35;

                    this.ctx.save();
                    this.ctx.translate(tx, ty);
                    this.ctx.rotate(spin);
                    this.ctx.globalCompositeOperation = 'lighter';

                    // 外圈 — 橙红渐变光环
                    const grad = this.ctx.createRadialGradient(0, 0, innerR * 0.7, 0, 0, outerR);
                    grad.addColorStop(0, `rgba(239,68,68,0)`);
                    grad.addColorStop(0.5, `rgba(239,68,68,${alpha * 0.4})`);
                    grad.addColorStop(1, `rgba(239,68,68,0)`);
                    this.ctx.fillStyle = grad;
                    this.ctx.beginPath();
                    this.ctx.arc(0, 0, outerR, 0, Math.PI * 2);
                    this.ctx.fill();

                    // 主光环边线
                    this.ctx.strokeStyle = `rgba(239,68,68,${alpha})`;
                    this.ctx.lineWidth = 2;
                    this.ctx.shadowColor = '#ef4444';
                    this.ctx.shadowBlur = _sb(8 + pulse * 6);
                    this.ctx.beginPath();
                    this.ctx.arc(0, 0, innerR, 0, Math.PI * 2);
                    this.ctx.stroke();

                    // 四条角缺口准星线（每条 120° 间隔断口，形成 4 段弧）
                    const segAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
                    const segSpan = Math.PI * 0.32;
                    this.ctx.lineWidth = 2.5;
                    this.ctx.strokeStyle = `rgba(251,113,133,${alpha})`;
                    for (const sa of segAngles) {
                        this.ctx.beginPath();
                        this.ctx.arc(0, 0, innerR + 6, sa - segSpan / 2, sa + segSpan / 2);
                        this.ctx.stroke();
                    }

                    // 中心十字（短划线）
                    const crossLen = 5 + pulse * 2;
                    this.ctx.lineWidth = 1.5;
                    this.ctx.strokeStyle = `rgba(239,68,68,${alpha * 0.9})`;
                    this.ctx.beginPath();
                    this.ctx.moveTo(-crossLen, 0); this.ctx.lineTo(crossLen, 0);
                    this.ctx.moveTo(0, -crossLen); this.ctx.lineTo(0, crossLen);
                    this.ctx.stroke();

                    this.ctx.restore();
                }
            }

            const breachingEnemy = this.input_findBreachingEnemy();
            if (breachingEnemy) {
                this.gameOver = true;
                // [游戏结束] 切换到结算阶段
                if (typeof this.sys_invalidateRunLifecycle === 'function') this.sys_invalidateRunLifecycle('gameover');
                this._phase_triggerGameOverWithCeremony(this.round, breachingEnemy, false);
                return;
            }

            // 更新和绘制弹丸
            for (let i = this.projectiles.length - 1; i >= 0; i--) { 
                const p = this.projectiles[i]; 
                if(p) { 
                    p.update(this.width, this.height, this.enemies, (spawnInfo) => { this.spawn_spawnBullet(spawnInfo.x, spawnInfo.y, spawnInfo.vel, spawnInfo.config, p.shotId); }, timeScale); 
                    if (Array.isArray(this.crystalTerrains) && this.crystalTerrains.length > 0 && p.active && !p.destroyed && p.pos) {
                        for (const terrain of this.crystalTerrains) {
                            if (!terrain || !terrain.active) continue;
                            const r = Number(p.radius) || 6;
                            if (p.pos.x + r >= terrain.x && p.pos.x - r <= terrain.x + terrain.width
                                && p.pos.y + r >= terrain.y && p.pos.y - r <= terrain.y + terrain.height) {
                                const hitRes = this.phase_resolveCrystalTerrainHit(p, terrain);
                                if (hitRes?.overloaded) ecaEmit(this, 'prism_overload', { round: this.round });
                                if (hitRes?.severedNetwork) ecaEmit(this, 'conduit_severed', { round: this.round });
                                if (hitRes?.convertedToAlly) ecaEmit(this, 'pylon_converted', { round: this.round });
                                if (terrain.isMemoryPillar && hitRes?.destroyed && typeof this.boss_onArcheMemoryPillarBroken === 'function') {
                                    this.boss_onArcheMemoryPillarBroken(terrain);
                                }
                                break;
                            }
                        }
                    }
                    p.draw(this.ctx, entityShiftX, entityShiftY);
                    if (p.destroyed) {
                        // [修复] 当该shotId的所有子弹都销毁时，保存统计
                        if (p.shotId !== null && this.shotDamageMap.has(p.shotId)) {
                            const shotStats = this.shotDamageMap.get(p.shotId);
                            shotStats.destroyedCount++;
                            
                            // 当所有子弹都销毁时，保存统计
                            if (shotStats.destroyedCount >= shotStats.projectileCount && shotStats.total > 0) {
                                this.shotDamageHistory.push({
                                    total: shotStats.total,
                                    byAttr: { ...shotStats.byAttr }
                                });
                                // 增加容量到 10 发子弹，方便查看
                                if (this.shotDamageHistory.length > 10) {
                                    this.shotDamageHistory.shift();
                                }
                                this.ui_updateDamageStats();
                                this.shotDamageMap.delete(p.shotId);
                            }
                        }
                        this.projectiles.splice(i, 1);
                    } else if (!p.active) {
                        // [v9.1 修复] 子弹经非 destroy() 路径失活时同样计入 destroyedCount，避免伤害统计永久滞留在 shotDamageMap
                        if (p.shotId !== null && this.shotDamageMap?.has(p.shotId)) {
                            const shotStats = this.shotDamageMap.get(p.shotId);
                            shotStats.destroyedCount++;
                            if (shotStats.destroyedCount >= shotStats.projectileCount && shotStats.total > 0) {
                                this.shotDamageHistory.push({
                                    total: shotStats.total,
                                    byAttr: { ...shotStats.byAttr }
                                });
                                if (this.shotDamageHistory.length > 10) this.shotDamageHistory.shift();
                                this.ui_updateDamageStats();
                                this.shotDamageMap.delete(p.shotId);
                            }
                        }
                        // [拖尾残留修复] 子弹经非 destroy() 路径失活（如被吞噬），
                        // 释放其拖尾/光晕 GPU 精灵后再移出数组，避免残留 + 长期滞留
                        if (typeof p.releasePixiResources === 'function') p.releasePixiResources();
                        this.projectiles.splice(i, 1);
                    }
                }
                // [v9.1 修复] 当所有投射物与连发队列均清空后，冲刷残余 shotDamageMap，确保伤害面板永不丢数
                if (this.projectiles.length === 0
                    && (!this.burstQueue || this.burstQueue.length === 0)
                    && this.shotDamageMap && this.shotDamageMap.size > 0) {
                    let flushed = false;
                    for (const [sid, shotStats] of this.shotDamageMap.entries()) {
                        if (shotStats && shotStats.total > 0) {
                            this.shotDamageHistory.push({
                                total: shotStats.total,
                                byAttr: { ...shotStats.byAttr }
                            });
                            if (this.shotDamageHistory.length > 10) this.shotDamageHistory.shift();
                            flushed = true;
                        }
                        this.shotDamageMap.delete(sid);
                    }
                    if (flushed) this.ui_updateDamageStats();
                    if (typeof this.ui_renderMobileCombatDock === 'function') this.ui_renderMobileCombatDock();
                }
            }

            // [v10.1] 长循环弹道自动加速状态胶囊指示
            const boostPill = typeof document !== 'undefined' ? document.getElementById('trajectory-boost-pill') : null;
            if (boostPill) {
                let maxBoost = 1;
                for (let k = 0; k < (this.projectiles?.length || 0); k++) {
                    const pr = this.projectiles[k];
                    if (pr?.active && pr._isAutoAccelerated && (pr._autoBoostScale || 1) > maxBoost) {
                        maxBoost = pr._autoBoostScale;
                    }
                }
                if (maxBoost > 1.1 && !this.isSlowMotion) {
                    boostPill.textContent = `⚡ 弹道加速 ×${maxBoost.toFixed(1)}`;
                    boostPill.style.display = 'inline-flex';
                } else {
                    boostPill.style.display = 'none';
                }
            }

            // 更新和绘制 FireWaves
            for (let i = this.fireWaves.length - 1; i >= 0; i--) {
                const fw = this.fireWaves[i];
                fw.update(timeScale);
                fw.draw(this.ctx);
                if (fw.life <= 0) {
                    if (fw._pixi) { fireWave_pixiDestroy(fw._pixi); fw._pixi = null; }
                    this.fireWaves.splice(i, 1);
                }
            }
            // @section:combat_update_wave_logic - 波次推进与 Boss 生成判断
            // 更新和绘制 IceWaves（冰冻状态死亡特效）
            if (this.iceWaves) {
                for (let i = this.iceWaves.length - 1; i >= 0; i--) {
                    const iw = this.iceWaves[i];
                    iw.update(timeScale);
                    iw.draw(this.ctx);
                    if (iw.life <= 0) {
                        if (iw._pixi) { iceWave_pixiDestroy(iw._pixi); iw._pixi = null; }
                        this.iceWaves.splice(i, 1);
                    }
                }
            }
            // 更新和绘制 HealWaves（范围治疗扩散波特效）
            if (this.healWaves) {
                for (let i = this.healWaves.length - 1; i >= 0; i--) {
                    const hw = this.healWaves[i];
                    hw.update(timeScale);
                    hw.draw(this.ctx);
                    if (hw.life <= 0) {
                        if (hw._pixi) { healWave_pixiDestroy(hw._pixi); hw._pixi = null; }
                        this.healWaves.splice(i, 1);
                    }
                }
            }
            // 更新和绘制 DeathExplosions（分级死亡爆炸特效）
            if (this.deathExplosions) {
                for (let i = this.deathExplosions.length - 1; i >= 0; i--) {
                    const de = this.deathExplosions[i];
                    de.update(timeScale);
                    de.draw(this.ctx);
                    if (de.life <= 0) {
                        if (de._pixi) { deathExplosion_pixiDestroy(de._pixi); de._pixi = null; }
                        this.deathExplosions.splice(i, 1);
                    }
                }
            }
            // 更新和绘制 RewardDropEffects（遗物/精华掉落特效）
            if (this.rewardDropEffects) {
                for (let i = this.rewardDropEffects.length - 1; i >= 0; i--) {
                    const rde = this.rewardDropEffects[i];
                    rde.update(timeScale);
                    rde.draw(this.ctx);
                    if (rde.life <= 0) {
                        if (rde._pixi) { rewardDropEffect_pixiDestroy(rde._pixi); rde._pixi = null; }
                        this.rewardDropEffects.splice(i, 1);
                    }
                }
            }

            // 更新和绘制特效（两指针原地压缩，避免 splice O(N²) 与临时数组分配；死亡粒子归还对象池）
            if (this.greedyWheelEffects) {
                for (let i = this.greedyWheelEffects.length - 1; i >= 0; i--) {
                    const gwe = this.greedyWheelEffects[i];
                    gwe.update(timeScale);
                    gwe.draw(this.ctx);
                    if (gwe.life <= 0) {
                        if (gwe._pixi) { greedyWheelEffect_pixiDestroy(gwe._pixi); gwe._pixi = null; }
                        this.greedyWheelEffects.splice(i, 1);
                    }
                }
            }

            // [末日计时器] 更新和绘制终末钟面演出
            if (this.doomsdayClockEffects) {
                for (let i = this.doomsdayClockEffects.length - 1; i >= 0; i--) {
                    const dce = this.doomsdayClockEffects[i];
                    dce.update(timeScale);
                    dce.draw(this.ctx);
                    if (dce.life <= 0) {
                        if (dce._pixi) { doomsdayClock_pixiDestroy(dce._pixi); dce._pixi = null; }
                        this.doomsdayClockEffects.splice(i, 1);
                    }
                }
            }

            // [词条技能特效] 更新和绘制 AffixSkillVFX
            if (this.affixSkillVFXList) {
                for (let i = this.affixSkillVFXList.length - 1; i >= 0; i--) {
                    const vfx = this.affixSkillVFXList[i];
                    vfx.update(timeScale);
                    vfx.draw(this.ctx);
                    if (vfx.dead) {
                        if (vfx._pixi) { affixSkillVFX_pixiDestroy(vfx._pixi); vfx._pixi = null; }
                        this.affixSkillVFXList.splice(i, 1);
                    }
                }
            }

            {
                const arr = this.particles;
                const counts = this.particleCounts;
                const pool = this._particlePool;
                let w = 0;
                for (let r = 0; r < arr.length; r++) {
                    const p = arr[r];
                    if (!p) continue;
                    p.update(timeScale);
                    p.draw(this.ctx);
                    // [PixiJS 迁移 · 阶段二] 同步 WebGL Sprite 属性
                    if (p._pixiSprite) {
                        const sp = p._pixiSprite;
                        sp.x = p.pos.x;
                        sp.y = p.pos.y;
                        sp.alpha = p.mode === 'mist' ? Math.max(0, p.life * 0.5) : Math.max(0, p.life);
                        // [T2.7] wind_slash/line: 速度方向旋转 + 非均匀缩放 + 预彩色纹理不上 tint
                        if (p.mode === 'wind_slash') {
                            const speed = p.vel ? Math.hypot(p.vel.x, p.vel.y) : 0;
                            sp.rotation = speed > 0.1 ? Math.atan2(p.vel.y, p.vel.x) : 0;
                            const stretch = Math.min(3.0, 1.0 + speed * 0.1);
                            const baseScale = (p.size || 10) / 32;
                            sp.scale.set(baseScale * stretch, baseScale);
                        } else if (p.mode === 'line') {
                            const speed = p.vel ? Math.hypot(p.vel.x, p.vel.y) : 0;
                            sp.rotation = speed > 0.1 ? Math.atan2(p.vel.y, p.vel.x) : 0;
                            sp.scale.set(p.scale ? p.scale.x : 1, p.scale ? p.scale.y : 1);
                        } else {
                            const sz = (p.size || 4) * 2.5;
                            sp.scale.set(sz / 64, sz / 64);  // 64 = 纹理边长
                            sp.rotation = p.angle || 0;
                            sp.tint = pixiCssColor(p.color);
                        }
                    }
                    if (p.life > 0) {
                        if (w !== r) arr[w] = p;
                        w++;
                    } else {
                        // [PixiJS 迁移] 释放 Sprite 回池
                        if (p._pixiSprite) {
                            pixiReleaseParticleSprite(p._pixiSprite);
                            p._pixiSprite = null;
                        }
                        // [PixiJS 迁移 · 阶段三] 特效对象使用 _pixi 而非 _pixiSprite
                        if (p._pixi) {
                            if (p instanceof LaserBeam) { laserBeam_pixiDestroy(p._pixi); }
                            else if (p instanceof SlashEffect) { slashEffect_pixiDestroy(p._pixi); }
                            else if (p instanceof PierceCutEffect) { pierceCutEffect_pixiDestroy(p._pixi); }
                            else if (p instanceof SwordScar) { swordScar_pixiDestroy(p._pixi); }
                            else if (p instanceof BladeStormVortex) { bladeStormVortex_pixiDestroy(p._pixi); }
                            p._pixi = null;
                        }
                        if (counts[p.mode] !== undefined && counts[p.mode] > 0) counts[p.mode]--;
                        if (pool.length < 200 && typeof p.reset === 'function') pool.push(p);
                    }
                }
                arr.length = w;
            }
            for(let i=this.shockwaves.length-1; i>=0; i--) { let s = this.shockwaves[i]; if(s) { s.update(timeScale); s.draw(this.ctx); if(s.alpha <= 0) { if(s._pixi) { shockwave_pixiDestroy(s._pixi); s._pixi = null; } this.shockwaves.splice(i,1); } } }
            for(let i=this.lightningBolts.length-1; i>=0; i--) { let b = this.lightningBolts[i]; b.update(timeScale); b.draw(this.ctx); if(b.life <= 0) { if(b._pixi) { lightningBolt_pixiDestroy(b._pixi); b._pixi = null; } this.lightningBolts.splice(i,1); } }
            for(let i=this.spores.length-1; i>=0; i--) { let s = this.spores[i]; if(s) { s.update(timeScale); s.draw(this.ctx); if(!s.active) this.spores.splice(i,1); } }
            if (this.swordQis) {
                this.swordQis.forEach(qi => qi.draw(this.ctx));
            }
            // 蝴蝶法阵更新和绘制
            this.combat_wind_updateButterflyCircles(timeScale);
            this.combat_wind_drawButterflyCircles(this.ctx);
            this.combat_wind_updateButterflyBlades(timeScale);
            this.combat_wind_drawButterflyBlades(this.ctx);
            // 风暴核心更新和绘制
            this.combat_wind_updateStormCores(timeScale);
            this.combat_wind_drawStormCores(this.ctx);
            // 活跃大旋风更新（基于 Tick 的同步伤害与粒子）
            this.combat_wind_updateActiveCyclones(timeScale);
            // 活跃暴风绞杀更新（基于 Tick 的同步切割伤害）
            this.combat_wind_updateActiveStrangles(timeScale);
            // 活跃风道更新（基于 Tick 的同步切割伤害）
            this.combat_wind_updateActiveTunnels(timeScale);
            // [照射词条] 持续照射状态机驱动（每 0.5s 重算一次激光）
            // [修复] 当 _laserFadeOutFrames > 0 时也需要驱动，以处理淡出等待帧计数
            if (this._continuousLaserFiring || this._laserFadeOutFrames > 0) {
                this.combat_continuousLaser_update(timeScale);
            }
            
            // [剑刃风暴词条] 绑定首个子弹的周期性风斩更新
            if (this.combat_bladeStorm_update) {
                this.combat_bladeStorm_update(timeScale);
            }
            if (this.combat_updatePotionRuntime) {
                this.combat_updatePotionRuntime(timeScale, this.ctx);
            }
            // 拖拽瞄准线
            if (this.isDragging && this.projectiles.length === 0 && this.ammoQueue.length > 0 && this.burstQueue.length === 0) {
                // 瞄准方向以炮台圆心计算，轨迹起点与实际发射炮口一致。
                const aimGeometry = calcCombatLauncherGeometryToTarget(this.width, this.height, this.lastMousePos);
                const start = aimGeometry.muzzle;
                let force = this.lastMousePos.sub(aimGeometry.port);
                
                if (force.y < -20) {
                    let dir = aimGeometry.aimDir;
                    const aimRecipe = this.ammoQueue && this.ammoQueue.length > 0 ? this.ammoQueue[0] : null;
                    const guides = buildCombatAimGuides(this, start, dir, aimRecipe);
                    
                    this.ctx.save();
                    guides.forEach(({ kind, guide }, guideIndex) => {
                        const isMainGuide = kind === 'main';
                        if (this.pixelArtMode) {
                            pxDrawAimPath(this.ctx, guide.points, isMainGuide);
                        } else {
                            this.ctx.strokeStyle = isMainGuide ? 'rgba(255, 255, 255, 0.55)' : 'rgba(250, 204, 21, 0.34)';
                            this.ctx.lineWidth = isMainGuide ? 2 : 1.4;
                            this.ctx.setLineDash(isMainGuide ? [6, 6] : [4, 8]);
                            this.ctx.beginPath();
                            guide.points.forEach((point, index) => {
                                if (index === 0) this.ctx.moveTo(point.x, point.y);
                                else this.ctx.lineTo(point.x, point.y);
                            });
                            this.ctx.stroke();
                        }

                        if (guideIndex > 0) return;

                        this.ctx.setLineDash([]);
                        if (typeof this.render_combat_aimGuideNode === 'function') {
                            this.render_combat_aimGuideNode(this.ctx, start.x, start.y, 'origin', 17, 0.86);
                        }
                        guide.bouncePoints.forEach((point, index) => {
                            if (typeof this.render_combat_aimGuideNode === 'function') {
                                this.render_combat_aimGuideNode(this.ctx, point.x, point.y, 'wall', 18 + index * 1.8, 0.82);
                            } else {
                                this.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                                this.ctx.beginPath();
                                this.ctx.arc(point.x, point.y, 3 + index * 0.5, 0, Math.PI * 2);
                                this.ctx.fill();
                            }
                        });
                        guide.enemyBouncePoints.forEach((point, index) => {
                            if (typeof this.render_combat_aimGuideNode === 'function') {
                                this.render_combat_aimGuideNode(this.ctx, point.x, point.y, 'enemy', 20 + index * 1.8, 0.9);
                            } else {
                                this.ctx.fillStyle = 'rgba(250, 204, 21, 0.92)';
                                this.ctx.beginPath();
                                this.ctx.arc(point.x, point.y, 4 + index * 0.4, 0, Math.PI * 2);
                                this.ctx.fill();
                            }
                        });
                        const endPoint = guide.points[guide.points.length - 1];
                        if (endPoint) {
                            if (typeof this.render_combat_aimGuideNode === 'function') {
                                this.render_combat_aimGuideNode(this.ctx, endPoint.x, endPoint.y, 'endpoint', 16, 0.7);
                            } else {
                                this.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                                this.ctx.beginPath();
                                this.ctx.arc(endPoint.x, endPoint.y, 3, 0, Math.PI * 2);
                                this.ctx.fill();
                            }
                        }
                    });
                    this.ctx.restore();

                } else {
                    // [v9] 无效瞄准方向：在炮口上方可见区域绘制红色警示线与“向上瞄准”标签（避免被底部炮台面板遮盖）
                    const warnY = Math.min(start.y - 26, this.height - 148);
                    this.ctx.save();
                    this.ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
                    this.ctx.lineWidth = 2;
                    this.ctx.setLineDash([5, 5]);
                    this.ctx.beginPath();
                    this.ctx.moveTo(Math.max(24, start.x - 84), warnY);
                    this.ctx.lineTo(Math.min(this.width - 24, start.x + 84), warnY);
                    this.ctx.stroke();
                    this.ctx.setLineDash([]);
                    this.ctx.fillStyle = 'rgba(127, 29, 29, 0.88)';
                    this.ctx.fillRect(start.x - 66, warnY - 26, 132, 20);
                    this.ctx.strokeStyle = '#f87171';
                    this.ctx.lineWidth = 1;
                    this.ctx.strokeRect(start.x - 66, warnY - 26, 132, 20);
                    this.ctx.fillStyle = '#fecaca';
                    this.ctx.font = 'bold 11px sans-serif';
                    this.ctx.textAlign = 'center';
                    this.ctx.textBaseline = 'middle';
                    this.ctx.fillText('↑ 向上拖入战场发射', start.x, warnY - 16);
                    this.ctx.restore();
                }
            }

        this.sonSwords.forEach(s => s.update(timeScale, this.enemies, this));
        this.sonSwords.forEach(s => s.draw(this.ctx));
        // 清理不活跃的子剑
        this.sonSwords = this.sonSwords.filter(s => s.active);

        // --- 符文采落物渲染与自动拾取 ---
        if (this.runeLootItems && this.runeLootItems.length > 0) {
            for (let i = this.runeLootItems.length - 1; i >= 0; i--) {
                const loot = this.runeLootItems[i];
                if (!loot || !loot.active) {
                    this.runeLootItems.splice(i, 1);
                    continue;
                }
                // 绘制符文采落物
                loot.draw(this.ctx);
                // 当所有敌人被清除时，自动拾取尚在场地上的符文
                if (activeEnemies === 0 && loot.active) {
                    const runeDef = RUNE_DB.find(r => r.id === loot.runeId);
                    if (runeDef) {
                        // loot.level 由掉落生成时设置（Boss 掉落可能为 2+），默认为 1
                        // @section:combat_update_ui_sync - 战斗 HUD 同步更新
                        const runeObj = { id: loot.runeId, level: loot.level || 1 };
                        this.runeInventory.push(runeObj);
                        loot.active = false;
                        const runeName = runeDef.icon ? `${runeDef.icon} ${runeDef.name}` : runeDef.name;
                        showToast(`拾取符文：${runeName}`);
                    }
                }
            }
            // 清理已拾取的采落物
            this.runeLootItems = this.runeLootItems.filter(l => l && l.active);
        }

        // --- 持久掉落物渲染（遗物/精华宝石）---
        // [BUGFIX] fieldLootItems 必须在 LAYER 2（实体层）内渲染，原因：
        // 1. 享有与敌人相同的视差偏移（entityShiftX/Y），位置正确
        // 2. 只在 combat/training 阶段渲染，不会泄漏到 selection 等其他阶段
        if (this.fieldLootItems) {
            for (let i = this.fieldLootItems.length - 1; i >= 0; i--) {
                const item = this.fieldLootItems[i];
                if (item.active) {
                    item.update(timeScale);
                    item.draw(this.ctx);
                } else {
                    this.fieldLootItems.splice(i, 1);
                }
            }
        }

        this.ctx.restore(); // 结束实体层


        // --- UI Overlays ---
        if (this.gameOver) { 
            // [游戏结束] 已切换到 gameover 阶段，combat 渲染循环直接返回
            return; 
        }

        // [in-wall-clear-lottery] 围墙范围内（pos.y > 0）已无敌人时优先触发抽奖 + 精英援军流程。
        // 该触发会内部置 `_chargeUpgradeApplied = true`，覆盖原 perfect-clear-upgrade 路径。
        if (activeEnemies === 0 && this.phase === 'combat' && !this.gameOver
            && !this._inWallClearTriggered && !this.isEnemyTurn
            && typeof this.phase_inWallClearTrigger === 'function') {
            this.phase_inWallClearTrigger();
        }

        // [perfect-clear-upgrade] 兜底分支：若新机制未启用（如试炼场或抽奖跳过），
        // 仍然走原蓄能升级流程，将剩余子弹 +1 携带到下回合。
        if (activeEnemies === 0) {
            const hasLeftoverAmmo = this.ammoQueue.length > 0;
            if (hasLeftoverAmmo && !this._chargeUpgradeApplied) {
                this._chargeUpgradeApplied = true;
                const leftoverCount = this.ammoQueue.length;
                // 1. 维持原有奖励：分数倍率 + 下回合难度
                const scoreMult = Math.pow(CONFIG.balance.unusedAmmoScoreMult, leftoverCount);
                this.score *= scoreMult;
                this.nextRoundHpMultiplier = CONFIG.balance.nextRoundDifficultyMult;
                // 2. 对每发剩余子弹施加 +1 强化（所有可累加属性）
                const STACKABLE_KEYS = ['damage', 'pierce', 'bounce', 'scatter', 'pyro', 'cryo', 'lightning', 'laser', 'overcharge', 'wind'];
                const upgradedAmmo = this.ammoQueue.map(recipe => {
                    const enhanced = { ...recipe };
                    STACKABLE_KEYS.forEach(k => {
                        enhanced[k] = (enhanced[k] || 0) + 1;
                    });
                    if (enhanced.laser >= 1) enhanced.isLaser = true;
                    enhanced._chargeUpgraded = true;
                    return enhanced;
                });
                // 3. 携带升级子弹到下一回合（在 phase_startCombatPhase 中 prepend 回 ammoQueue）
                this._carryOverAmmo = upgradedAmmo.filter(recipe => !recipe._isMirrorPhantom);
                // 4. 清空当前队列，让 playerTurnFinished 自然成立、回合正常结算
                this.ammoQueue = [];
                // 5. 显著的蓄能发光升级特效
                this.phase_playChargeUpgradeFX(leftoverCount);
                showToast(`⚡ 完美清场！剩余 ${leftoverCount} 发弹药蓄能升级 +1！`);
                audio.playPowerup();
                this.ui_updateAmmoUI();
                this.ui_renderRecipeHUD();
                this.data_clearProjectiles();
            }
        }

        // [BUGFIX] 风暴核心合并/衰减必须在 playerTurnFinished 块之前执行，
        // 因为该块内所有路径都有 return，会导致后续代码永远不可达。
        const _roundAmmoClear = this.ammoQueue.length === 0 &&
                                this.projectiles.length === 0 &&
                                this.burstQueue.length === 0;
        // 防重复守卫：合并/衰减每轮只触发一次，避免每帧衰减导致能量瞬间归零
        if (!_roundAmmoClear) this._windMergeDone = false;
        if (_roundAmmoClear && !this.gameOver && !this._windMergeDone) {
            this._windMergeDone = true;
            // 回合弹药清空：合并相交风暴核心 + 衰减能量
            this.combat_wind_mergeStormCores();
            this.combat_wind_decayStormCoresEnergy();
            // @section:combat_update_phase_end - 战斗结束条件检查与阶段切换
            document.getElementById('combat-message').innerHTML = '<div class="bg-black/50 p-4 rounded-xl backdrop-blur-md border border-blue-500/50 pointer-events-none"><span class="text-blue-300 font-bold text-xl">本轮弹药已用完</span></div>';
        } else if (!_roundAmmoClear && !this.gameOver) {
            document.getElementById('combat-message').innerHTML = '';
        }

        const playerTurnFinished = _roundAmmoClear && !this.isVisualEffectActive;

        if (playerTurnFinished && !this.gameOver) {
            // [enemy-turn-launcher] 玩家本回合弹药已打完 / 敌人行动期间：发射器不再直接消失，
            // 而是留在原位，循环播放“充能装填下一轮弹药”的动画。必须在所有 return 之前绘制，
            // 才能覆盖敌人扫描波 / 移动 / 结算等所有提前返回的分支。
            this.render_combat_launcher(timeScale, entityShiftX, entityShiftY, true);
            // [in-wall-clear-lottery] 抽奖暂停期间禁止启动敌人回合，等待玩家关闭老虎机覆盖层
            if (this._inWallClearLotteryActive) return;
            // [回合开始横幅保护] 横幅期间不触发敌人行动，避免与上一回合结束时的敌人行动重复
            if (this._roundStartBannerActive) return;
            if (this._roundStartRelicHookDelayActive) return;
            // [遗物/命运时刻保护] 遗物或命运时刻 overlay 显示期间，必须等待玩家选择完毕
            // 否则会在 phase_finalizeRound 调用 sys_startRoundStartResolver 后立刻再次触发
            // phase_enemy_startLogic（因为 isEnemyTurn 已被置 false 且 ammoQueue 为空），
            // 表现为：遗物卡片弹出时背景中敌人继续行动、进入下一回合。
            // [BUGFIX tsk-agnet-stage] 不再使用 `pendingRoundStartRewards.length > 0` 作为守卫——该
            // 队列在「敌人战斗中掉落遗物/精华」时立刻被填充，但此时本回合的敌人回合尚未进行，
            // 加该守卫会让玩家在第 2/3 回合打完所有子弹后无法进入敌人回合。
            // 替代方案：`_roundStartResolverActive` 现已覆盖 loot 飞行动画期间（见
            // sys_startRoundStartResolver 的 relic 分支修复），余下的 overlay 显示阶段由下面的
            // `#phase-relic.active-phase` 检测；精华路径会切换到 selection 阶段，phase_combat_update
            // 不会再被调用，因此无需额外守卫。
            if (this._roundStartResolverActive) return;
            const _relicOverlay = document.getElementById('phase-relic');
            if (_relicOverlay && _relicOverlay.classList.contains('active-phase')) return;
            // 试炼场模式下，不自动进入敌人回合
            if (this.phase === 'training') {
                if (this.isEnemyTurn) {
                    if (this.enemyWaveActive) return;
                    if (anyEnemyMoving) {
                        this.enemyTurnTimer = 0; 
                        return;
                    }
                    this.enemyTurnTimer += this.timeScale;
                    if (this.enemyTurnTimer > 60) { 
                        this.isEnemyTurn = false;
                        this.enemyTurnTimer = 0;
                        this.enemies.forEach(e => e.hasActedThisTurn = false);
                        return;
                    }
                }
                return;
            }

            if (!this.isEnemyTurn) {
                if (hasUnexpectedEmptyOpening(this)) {
                    if (recoverEmptyMagazine(this, 'empty-before-first-shot')) {
                        this.ui_updateAmmoUI?.();
                        this.ui_renderRecipeHUD?.();
                    }
                    return;
                }
                recordAmmo(this, 'exhaust', 'player-turn-complete', 'combat');
                this.phase_enemy_startLogic();
            } else {
                if (this.enemyWaveActive) return;
                if (anyEnemyMoving) {
                    this.enemyTurnTimer = 0; 
                    return;
                }
                this.enemyTurnTimer += this.timeScale;
                if (this.enemyTurnTimer > 60) { 
                    if (this.phase === 'training') {
                        // 试炼场不进入下一阶段，只重置敌人回合状态
                        this.isEnemyTurn = false;
                        this.enemyTurnTimer = 0;
                        this.enemies.forEach(e => e.hasActedThisTurn = false);
                    } else {
                        // [敌人动作后领取符文] 先领取待入库符文（飞入背包动画），再进入回合结算
                        // 使用 _runeClaimPending 标志防止重复触发
                        if (!this._runeClaimPending) {
                            this._runeClaimPending = true;
                            this.phase_claimPendingRunes();
                            // 延迟 600ms 让符文飞入动画播放完毕，再进入回合结算
                            const lifecycleToken = typeof this.sys_captureLifecycleToken === 'function'
                                ? this.sys_captureLifecycleToken()
                                : null;
                            const cancelRuneFinalize = () => {
                                this._runeClaimPending = false;
                            };
                            const finalizeAfterRuneClaim = () => {
                                this._runeClaimPending = false;
                                this.phase_finalizeRound();
                            };
                            const runFinalize = () => {
                                if (typeof this.sys_runOrDeferLifecycleContinuation === 'function') {
                                    return this.sys_runOrDeferLifecycleContinuation(
                                        `rune-claim-finalize:${this._runLifecycleEpoch || 0}:${this.round || 1}`,
                                        finalizeAfterRuneClaim,
                                        {
                                            token: lifecycleToken,
                                            expectedPhase: 'combat',
                                            onCancel: cancelRuneFinalize,
                                        }
                                    );
                                }
                                return finalizeAfterRuneClaim();
                            };
                            if (typeof this.sys_scheduleLifecycleTimeout === 'function') {
                                this.sys_scheduleLifecycleTimeout(runFinalize, 600, {
                                    token: lifecycleToken,
                                    onCancel: cancelRuneFinalize,
                                });
                            } else {
                                setTimeout(runFinalize, 600);
                            }
                        }
                    }
                    return;
                }
            }
            return;
        }

        // [launcher-render] 正常玩家回合：在帧末绘制发射器（含瞄准 / 蓄力 / 装填动画）。
        this.render_combat_launcher(timeScale, entityShiftX, entityShiftY, false);

        // --- [新增] 手机偏移提示强化：绘制边缘泛光 ---
        this.drawTiltVignette(this.ctx, this.boardTilt.current);
        // [移除] 删除底部倾斜指示条调用，设计上不够简洁且在战斗阶段会被结算 UI 遮挡
        // this.drawTiltIndicator(this.ctx, this.boardTilt.current);

    },

    /**
     * @method render_combat_launcher
     * @description 绘制战斗发射器（底座 + 炮管 + 下一发信号）。从 phase_combat_update 抽出，
     *   以便在「玩家正常回合」与「敌人行动回合」两种情形下复用同一套绘制逻辑。
     * @param {number} timeScale 当前帧时间缩放
     * @param {number} entityShiftX 实体层视差偏移 X
     * @param {number} entityShiftY 实体层视差偏移 Y
     * @param {boolean} idle  true=敌人行动/弹药打完的待机态：炮口回正，循环播放充能装填动画，
     *                        不渲染可交互的下一发信号；false=玩家可操作的正常态。
     */
    render_combat_launcher(timeScale, entityShiftX, entityShiftY, idle = false) {
        // --- 调整层级，先画轨道，再画炮台 ---
        this.ctx.save();
        // 应用与实体层相同的视差偏移
        this.ctx.translate(entityShiftX, entityShiftY);

        // base/port 位于炮台旋转圆心，muzzle 为预瞄及常规发射的起点。
        let launcherGeometry = (this.pendingFireVelocity && !idle)
            ? calcCombatLauncherGeometry(this.width, this.height, this.pendingFireVelocity)
            : calcCombatLauncherGeometry(this.width, this.height);
        const startPos = launcherGeometry.base;
        let portPos = launcherGeometry.port;
        // 待机态强制炮口回正、不读取队列里的下一发（敌人回合不展示可交互信息）。
        let nextAmmo = (!idle && this.ammoQueue.length > 0) ? this.ammoQueue[0] : null;
        let previewRotation = launcherGeometry.aimRotation;
        let deformation = {x: 1, y: 1};
        if (nextAmmo && this.isDragging) {
            launcherGeometry = calcCombatLauncherGeometryToTarget(this.width, this.height, this.dragCurrent);
            portPos = launcherGeometry.port;
            previewRotation = launcherGeometry.aimRotation;
            const aimVector = this.dragCurrent.sub(portPos);
            if (aimVector.mag() > 10) {
                deformation = {x: 1.15, y: 0.85};
            }
        }
        const returningAfterShot = !idle && !this.isDragging && !this.pendingFireVelocity && !this.isChargingShot
            && (this._launcherReturnDelay || 0) > 0
            && Number.isFinite(this._launcherShotAimRotation);
        if (returningAfterShot) {
            previewRotation = this._launcherShotAimRotation;
            this._launcherReturnDelay = Math.max(0, (this._launcherReturnDelay || 0) - Math.max(0.25, timeScale || 1));
        }
        if (!Number.isFinite(this._launcherAimRotation)) {
            this._launcherAimRotation = previewRotation;
        }
        const rotationStep = (!idle && (this.isDragging || this.pendingFireVelocity || this.isChargingShot))
            ? 0.34 * Math.max(0.25, timeScale || 1)
            : 0.055 * Math.max(0.25, timeScale || 1);
        this._launcherAimRotation = rotateTowards(this._launcherAimRotation, previewRotation, rotationStep);
        previewRotation = this._launcherAimRotation;

        // [enemy-turn idle] 敌人行动回合：用时间驱动的循环充能脉冲，
        // 复用炮管蓄力发光层，表现为发射器持续“吸能 / 充能装填下一轮弹药”。
        let baseIsCharging = this.isChargingShot;
        let baseChargeProgress = this.chargeProgress;
        if (idle) {
            const tt = Date.now() / 1000;
            const loopPulse = (Math.sin(tt * 2.2) + 1) / 2; // 0~1 平滑循环
            baseIsCharging = true;
            baseChargeProgress = 0.2 + loopPulse * 0.7;      // 0.2~0.9 之间呼吸式蓄能
        }

        // [bitmap-emitter] 优先使用 emitter_base.png + emitter_charging_*.png 渲染发射器底座；
        // 位图未加载时 fallback 到原始 arc 椭圆。
        this.render_combat_launcherEmitterBase(this.ctx, startPos.x, startPos.y, baseIsCharging, baseChargeProgress, this.isReloading ? this.reloadProgress : 0, previewRotation);

        if (idle && !this.pixelArtMode) {
            // 像素炮座已用六盏符文灯表达装填；位图炮膛用连续能量晕。
            const tt = Date.now() / 1000;
            const corePulse = 0.4 + 0.6 * ((Math.sin(tt * 3.2) + 1) / 2);
            const coreR = 22 + corePulse * 8;
            const quality = this.perfQualityLevel || 'high';
            this.ctx.save();
            this.ctx.globalCompositeOperation = 'screen';
            if (quality !== 'low') {
                const grad = this.ctx.createRadialGradient(portPos.x, portPos.y, 0, portPos.x, portPos.y, coreR);
                grad.addColorStop(0, `rgba(186, 245, 255, ${0.6 * corePulse})`);
                grad.addColorStop(0.45, `rgba(56, 189, 248, ${0.3 * corePulse})`);
                grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
                this.ctx.fillStyle = grad;
            } else {
                this.ctx.globalAlpha = 0.32 * corePulse;
                this.ctx.fillStyle = '#38bdf8';
            }
            this.ctx.beginPath();
            this.ctx.arc(portPos.x, portPos.y, coreR, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.restore();
        }

        if (nextAmmo) {
            const params = Projectile.calculateVisualParams(nextAmmo, false);
            if (this.isChargingShot) {
                const shake = Math.random() * 2; // 吸收时的剧烈抖动
                portPos.x += (Math.random()-0.5) * shake;
                portPos.y += (Math.random()-0.5) * shake;
                // 核心随着能量吸收变大变亮
                const absorbScale = 1.0 + this.chargeProgress * 0.3;
                deformation.x *= absorbScale;
                deformation.y *= absorbScale;
            }

            this.render_combat_launcherSignal(this.ctx, startPos.x, startPos.y, portPos.x, portPos.y, nextAmmo, {
                previewRotation,
                deformation,
                params,
                chargeProgress: this.chargeProgress,
                reloadProgress: this.isReloading ? this.reloadProgress : 0,
                isCharging: this.isChargingShot,
                isReloading: this.isReloading,
            });

        }
        this.ctx.restore();
    },

    /**
     * [Ver 14.0 Item 7] 撞钉散溢的能量微粒直接弯曲吸附并汇入当前下落弹珠本体（不再飞向底部空气条）
     */
    phase_spawnBallChargeOrb(ball, x, y, velocity, type = 'normal', options = {}) {
        const chargeSession = options.session || ball?.session || this.currentSession;
        const physics = chargeSession?.physics;
        const random = physics ? chargeSession.random : Math.random;
        const attrDisplay = CONFIG?.ui?.attributeDisplay || {};
        const colorMap = {
            cryo: CONFIG.colors.matCryo,
            pyro: CONFIG.colors.matPyro,
            lightning: CONFIG.colors.matLightning,
            bounce: CONFIG.colors.matBounce,
            damage: CONFIG.colors.matDamage,
            pierce: CONFIG.colors.matPierce,
            scatter: CONFIG.colors.matScatter,
            venom: CONFIG.colors.matVenom,
            wind: CONFIG.colors.matWind,
            laser: CONFIG.colors.laser,
            resonance: CONFIG.colors.resonance,
            pink: CONFIG.colors.pegPink,
            echo: CONFIG.colors.matEcho,
            overcharge: CONFIG.colors.matOvercharge,
        };
        const color = colorMap[type] || attrDisplay[type]?.color || '#fbbf24';
        const initVel = velocity && typeof velocity.mag === 'function'
            ? new Vec2(velocity.x, velocity.y)
            : new Vec2((random() - 0.5) * 4.5, -4.2);
        const secondaryScale = options.secondary ? 0.78 : 1;
        const isHighSignal = type !== 'normal' && type !== 'pink';
        const targetX = ball?.pos?.x ?? x;
        const targetY = ball?.pos?.y ?? y;

        const orbOptions = {
            baseSize: (isHighSignal ? 1.85 : 1.55) * secondaryScale,
            maxTrailLen: 7,
            trailAlpha: options.secondary ? 0.28 : 0.42,
            haloAlpha: options.secondary ? 0.24 : 0.36,
            coreAlpha: 0.96,
            compositeOperation: 'lighter',
            burstXMult: options.secondary ? 1.35 : 1.75,
            burstYMult: options.secondary ? 0.45 : 0.62,
            minSpeed: options.secondary ? 1.8 : 2.3,
            hoverTime: options.secondary ? 20 : 28,
            friction: 0.90,
            floatForce: 0.06,
            suctionAcc: 0.30,
            arriveRadius: Math.max(16, (ball?.radius || 6) + 10),
            physicsRandom: random,
            independentFlight: true,
            curveSign: random() < 0.5 ? -1 : 1,
        };

        const orb = new EnergyOrb(x, y, targetX, targetY, color, initVel, () => {
            const absorbBall = this._resolveOrbTargetBall(orb) || ball;
            const ax = absorbBall?.pos?.x ?? orb.pos.x;
            const ay = absorbBall?.pos?.y ?? orb.pos.y;

            if (chargeSession) {
                chargeSession.currentHits++;
                chargeSession.totalHits++;

                const progress = Math.min(1, chargeSession.currentHits / Math.max(1, chargeSession.nextTriggerThreshold));
                if (chargeSession.currentHits < chargeSession.nextTriggerThreshold) {
                    if (Math.random() < 0.55) {
                        if (audio._playFoleySlot?.('forge_peg_hit', { rateMul: 1.12 + progress * 0.32, volumeMul: 0.32, cooldown: 36 }) !== 'replaced') {
                            audio.playTone?.(520 * (1.0 + progress * 0.52), 'triangle', 0.045, 0.14);
                        }
                    }
                }

                this.combat_updateHitProgress?.(chargeSession.currentHits, chargeSession.nextTriggerThreshold);

                if (absorbBall && typeof absorbBall.onEnergyAbsorbed === 'function') {
                    absorbBall.onEnergyAbsorbed(color);
                }

                // 在弹珠本体表面绽放吸收火花
                for (let k = 0; k < 3; k++) {
                    const p = new Particle(ax, ay, color, 'spark');
                    p.vel = new Vec2((Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 3.2);
                    this.spawn_pushParticleWithLimit?.(p);
                }

                if (chargeSession.currentHits >= chargeSession.nextTriggerThreshold) {
                    chargeSession.currentHits = 0;
                    chargeSession.multicast = (chargeSession.multicast || 0) + 1;
                    chargeSession.nextTriggerThreshold += CONFIG.gameplay.nextTriggerThresholdIncrease;
                    this.persistentThreshold = Math.max(this.persistentThreshold || 0, chargeSession.nextTriggerThreshold);
                    this.combat_updateMulticastDisplay?.(1);
                    audio.playPowerup?.(chargeSession.multicast);

                    const tier = chargeSession.multicast;
                    const tierColor = tier >= 3 ? '#fde047' : (tier === 2 ? '#fbbf24' : '#60a5fa');
                    if (absorbBall && typeof absorbBall.triggerChargeBreakthrough === 'function') {
                        absorbBall.triggerChargeBreakthrough(tier, tierColor);
                    }
                    this.spawn_createShockwave?.(ax, ay, tierColor);
                    const sparkN = Math.min(10, 4 + tier * 2);
                    for (let k = 0; k < sparkN; k++) {
                        const ang = (Math.PI * 2 * k) / sparkN + Math.random() * 0.25;
                        const spd = 1.6 + Math.random() * 2.0;
                        const sp = new Particle(ax, ay, tierColor, 'spark');
                        sp.vel = new Vec2(Math.cos(ang) * spd, Math.sin(ang) * spd);
                        this.spawn_pushParticleWithLimit?.(sp);
                    }
                    this.spawn_createFloatingText?.(ax, ay - 20, `✦ ×${tier + 1}连射`, tierColor);
                }

                // 若弹珠已滚入底部卡槽，实时同步该槽位的最新属性显示
                if (Array.isArray(this._gatheringCatcherSlots)) {
                    for (const slotState of this._gatheringCatcherSlots) {
                        if (slotState && slotState.session === chargeSession) {
                            this._refreshCatcherSlotRecipe(slotState);
                        }
                    }
                }
            }
            this.phase_gathering_attemptComplete();
        }, orbOptions);

        orb._targetBall = ball || null;
        orb._targetSession = chargeSession || null;
        orb._absorbMode = 'ball';
        orb._curveSign = random() < 0.5 ? -1 : 1;
        if (!Array.isArray(this.energyOrbs)) this.energyOrbs = [];
        this.energyOrbs.push(orb);
        return orb;
    },

    /** 解析能量微粒当前追踪的弹珠本体（优先原弹珠，含滚动入槽及已落槽弹珠） */
    _resolveOrbTargetBall(orb) {
        if (!orb) return null;
        if (orb._targetBall && (orb._targetBall.active || orb._targetBall._catchState)) {
            return orb._targetBall;
        }
        if (orb._targetSession && Array.isArray(this.dropBalls)) {
            const sameSessionBall = this.dropBalls.find(b => b && b.session === orb._targetSession && (b.active || b._catchState));
            if (sameSessionBall) return sameSessionBall;
        }
        if (orb._targetSession && Array.isArray(this._gatheringCatcherSlots)) {
            const docked = this._gatheringCatcherSlots.find(s => s && s.session === orb._targetSession && s.ball);
            if (docked?.ball) return docked.ball;
        }
        if (Array.isArray(this.dropBalls) && this.dropBalls.length > 0) {
            let best = null;
            let bestDist = Infinity;
            for (const b of this.dropBalls) {
                if (!b || (!b.active && !b._catchState)) continue;
                const d = Math.hypot(b.pos.x - orb.pos.x, b.pos.y - orb.pos.y);
                if (d < bestDist) { bestDist = d; best = b; }
            }
            if (best) return best;
        }
        return null;
    },

    /** 绘制撞钉能量独立飞行的渐细彗尾与亮芯（零拉丝导引线；targetBall 仅用作抵达充能反馈端点） */
    _drawBallAbsorbOrbStream(ctx, orb, targetBall) {
        if (!ctx || !orb || !orb.active) return;
        const trail = Array.isArray(orb.trail) ? orb.trail : [];
        const baseR = orb.baseSize || 1.6;
        const maxWidth = Math.max(2.0, baseR * 1.45);

        // [P1 #13] 能量球真实消费 targetBall：
        // 旧版函数首行用 void 空转声明抛弃了 targetBall，断掉了「充能 → 目标」的因果，只能在命中瞬间凭空消失。
        // 现改为：距离目标越近 ⇒ 目标弹珠上绽一圈微弱充能脉冲环 + 单段上行亮弧，
        // 同时能量晶核外晕随 charge01 亮度提升（抵达前的蓄势感）。全程零导引丝、零位置瞬移。
        const hasTarget = !!(targetBall && targetBall.pos
            && Number.isFinite(targetBall.pos.x) && Number.isFinite(targetBall.pos.y));
        let charge01 = 0;
        let targetR = Math.max(baseR * 1.8, baseR * 2.6);
        if (hasTarget) {
            const tdx = targetBall.pos.x - orb.pos.x;
            const tdy = targetBall.pos.y - orb.pos.y;
            const dist = Math.hypot(tdx, tdy);
            targetR = Math.max(baseR * 1.8, Number(targetBall.radius) || Number(targetBall.r) || baseR * 2.6);
            const reach = targetR * 6 + baseR * 5;
            charge01 = Math.max(0, Math.min(1, 1 - dist / reach));
        }

        ctx.save();

        // 0. 目标弹珠微弱充能脉冲反馈（仅在接近段生效，alpha ≤ 0.6，不干扰弹珠本体辨识）
        if (hasTarget && charge01 > 0.001) {
            const phase = (Number(orb.age) || Number(orb.life) || 0) * 0.35 + charge01 * 6;
            const pulse = 0.5 + 0.5 * Math.sin(phase);
            const ringR = targetR * (1.06 + 0.10 * charge01 * pulse);
            ctx.strokeStyle = orb.color || '#fbbf24';
            ctx.lineWidth = Math.max(1, targetR * 0.09);
            ctx.globalAlpha = 0.10 + 0.28 * charge01;
            ctx.beginPath();
            ctx.arc(targetBall.pos.x, targetBall.pos.y, ringR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.20 + 0.34 * charge01;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(targetBall.pos.x, targetBall.pos.y, ringR, -Math.PI * 0.95, -Math.PI * 0.55);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';

        // 1. 独立彗尾轨迹（无任何连向目标弹珠的导引丝）
        if (trail.length >= 1) {
            const pts = [...trail, { x: orb.pos.x, y: orb.pos.y }];
            const segCount = pts.length - 1;
            ctx.strokeStyle = orb.color || '#fbbf24';
            for (let k = 0; k < segCount; k++) {
                const t = (k + 1) / segCount;
                ctx.globalAlpha = 0.08 + 0.58 * t;
                ctx.lineWidth = 0.8 + (maxWidth - 0.8) * t;
                ctx.beginPath();
                ctx.moveTo(pts[k].x, pts[k].y);
                ctx.lineTo(pts[k + 1].x, pts[k + 1].y);
                ctx.stroke();
            }
        }

        // 2. 能量晶核外晕与亮芯（接近目标时随 charge01 蓄势提亮）
        ctx.globalAlpha = 0.34 + 0.16 * charge01;
        ctx.fillStyle = orb.color || '#fbbf24';
        ctx.beginPath();
        ctx.arc(orb.pos.x, orb.pos.y, baseR * (2.15 + 0.45 * charge01), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.96;
        ctx.beginPath();
        ctx.arc(orb.pos.x, orb.pos.y, baseR * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(orb.pos.x, orb.pos.y, Math.max(0.9, baseR * 0.72), 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    },

    /** 确保底部接球槽数组长度至少覆盖当前动态 N 槽（支持 3..8+ 颗弹珠） */
    _ensureGatheringCatcherSlots(minCount = 3) {
        const target = Math.max(
            3,
            Math.floor(Number(minCount) || 3),
            Array.isArray(this.marbleQueue) ? this.marbleQueue.length : 0,
            Array.isArray(this.gatheringSessions) ? this.gatheringSessions.length : 0
        );
        if (!Array.isArray(this._gatheringCatcherSlots)) {
            this._gatheringCatcherSlots = new Array(target).fill(null);
        } else if (this._gatheringCatcherSlots.length < target) {
            while (this._gatheringCatcherSlots.length < target) {
                this._gatheringCatcherSlots.push(null);
            }
        }
        return this._gatheringCatcherSlots;
    },

    /** 刷新底部接球槽位展示的实时编译属性快照 */
    _refreshCatcherSlotRecipe(slotState) {
        if (!slotState) return;
        const session = slotState.session;
        const marbleDef = slotState.marbleDef || slotState.ball?.def;
        if (!marbleDef || !session) return;
        const extraMulticast = Math.max(0, Math.floor(Number(session.multicast) || 0));
        if (typeof this.calc_compileCollectionToRecipe === 'function') {
            const preview = this.calc_compileCollectionToRecipe(marbleDef, session.collected || [], extraMulticast, session);
            preview.multicast = extraMulticast;
            // [Ver 17.1] 超凡珠编译 + 单层特殊属性钳制
            applyMarbleCompileContract(preview, marbleDef);
            preview._marbleType = marbleDef.type;
            preview._marbleRarity = marbleDef.rarity || resolveMarbleTier(marbleDef);
            preview._innateStacks = resolveMarbleInnateStacks(marbleDef);
            if (marbleDef.miracle) preview._isMiracle = true;
            slotState.recipe = preview;
        }
    },

    /** [Ver 14.1 Item 4] 启动弹珠落入底部动态 N 槽黄铜接球漏斗并 100% 物理滚入对应槽位的动画状态 */
    _beginBallCatchRoll(ball, catcher) {
        if (!ball || !catcher || ball._catchState) return;
        const totalSlots = Math.max(3, Array.isArray(catcher.slots) ? catcher.slots.length : 3);
        const slotsArr = this._ensureGatheringCatcherSlots(totalSlots);
        const session = ball.session || this.currentSession;
        const rawIdx = session && Number.isInteger(session.marbleIndex) ? session.marbleIndex : 0;
        let slotIndex = Math.max(0, Math.min(totalSlots - 1, rawIdx));
        // 若目标槽已被其他不同 session 占用，则顺延寻找空闲槽；若为同一 session 的分身/彩虹碎片则汇入同槽
        if (slotsArr[slotIndex] && slotsArr[slotIndex].session !== session) {
            const freeIdx = slotsArr.findIndex((s, idx) => idx < totalSlots && !s);
            if (freeIdx >= 0) slotIndex = freeIdx;
        }
        const targetSlot = catcher.slots[slotIndex] || catcher.slots[0];
        const railTopY = catcher.railTopY ?? catcher.railY;
        const entryX = Math.max(catcher.railLeft + 10, Math.min(catcher.railRight - 10, ball.pos.x));
        // 若高速下落弹珠当帧已越过漏斗底甚至屏外，夹取回漏斗入口高度以完整演出物理落轨→滚槽动画
        const clampedStartY = Math.min(ball.pos.y, railTopY - 4);
        ball.pos.y = clampedStartY;
        ball.active = true;
        ball._catchState = {
            phase: 'funnel',
            slotIndex,
            targetRow: targetSlot.row || 0,
            startX: ball.pos.x,
            startY: clampedStartY,
            entryX,
            railY: railTopY,
            slotX: targetSlot.x,
            slotY: targetSlot.y,
            elapsedMs: 0,
            funnelDurationMs: 105,
            rollDurationMs: (targetSlot.row || 0) > 0 ? 340 : 295,
            prevX: ball.pos.x,
            clinkedRail: false,
        };
        ball.stopSound?.();
    },

    /** 步进底部动态 N 槽接球滚动状态机：漏斗落轨 (~105ms) → 沿古铜导轨（含双排弹匣滑道）物理滚入卡槽 → 精准落槽并弹出属性标签 */
    _stepBallCatchRoll(ball, timeScale = 1) {
        const st = ball?._catchState;
        if (!st) return null;
        const dtMs = Math.max(4, (Number(timeScale) || 1) * (1000 / 60));
        st.elapsedMs += dtMs;
        const prevX = ball.pos.x;

        if (ball._absorbFlash > 0) {
            ball._absorbFlash = Math.max(0, ball._absorbFlash - 0.065 * timeScale);
        }
        if (Array.isArray(ball._chargeBurstRings) && ball._chargeBurstRings.length > 0) {
            for (let ri = ball._chargeBurstRings.length - 1; ri >= 0; ri--) {
                const ring = ball._chargeBurstRings[ri];
                ring.r += (ring.maxR - ring.r) * Math.min(1, 0.16 * timeScale);
                ring.life -= 0.042 * timeScale;
                if (ring.life <= 0) ball._chargeBurstRings.splice(ri, 1);
            }
        }

        if (st.elapsedMs < st.funnelDurationMs) {
            const u = Math.max(0, Math.min(1, st.elapsedMs / st.funnelDurationMs));
            const easeY = 1 - Math.pow(1 - u, 2);
            ball.pos.x = st.startX + (st.entryX - st.startX) * u;
            ball.pos.y = st.startY + (st.railY - st.startY) * easeY;
            ball.vel.x = (ball.pos.x - prevX);
            ball.vel.y = 2.5 * (1 - u);
            ball.rollAngle = (ball.rollAngle || 0) + (ball.vel.x / Math.max(4, ball.radius || 6)) * 0.95;
            return null;
        }

        if (!st.clinkedRail) {
            st.clinkedRail = true;
            st.phase = 'rolling';
            if (typeof audio.playCatchRailRoll === 'function') {
                audio.playCatchRailRoll();
            } else {
                audio.playTone?.(560, 'triangle', 0.04, 0.14);
            }
        }

        const rollElapsed = st.elapsedMs - st.funnelDurationMs;
        if (rollElapsed < st.rollDurationMs) {
            const u = Math.max(0, Math.min(1, rollElapsed / st.rollDurationMs));
            const isSecondRow = (st.slotY - st.railY) > 4;
            if (isSecondRow) {
                // 双排错位弹匣：前 58% 沿上层古铜主轨滚至对应竖向滑道口，后 42% 顺弹匣滑槽落入下排卡槽
                if (u < 0.58) {
                    const u1 = u / 0.58;
                    const easeX = u1 < 0.5 ? 4 * u1 * u1 * u1 : 1 - Math.pow(-2 * u1 + 2, 3) / 2;
                    ball.pos.x = st.entryX + (st.slotX - st.entryX) * easeX;
                    ball.pos.y = st.railY - Math.sin(u1 * Math.PI) * 1.2;
                } else {
                    const u2 = (u - 0.58) / 0.42;
                    const easeDrop = u2 * u2 * (3 - 2 * u2);
                    ball.pos.x = st.slotX;
                    ball.pos.y = st.railY + (st.slotY - st.railY) * easeDrop;
                }
            } else {
                // 单排宽敞古铜导轨：三次缓入缓出平滑滚动入槽
                const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
                ball.pos.x = st.entryX + (st.slotX - st.entryX) * ease;
                ball.pos.y = st.railY - Math.sin(u * Math.PI) * 1.4;
            }
            const dx = ball.pos.x - prevX;
            ball.vel.x = dx;
            ball.vel.y = 0;
            ball.rollAngle = (ball.rollAngle || 0) + ((dx !== 0 ? dx : 1.2) / Math.max(4, ball.radius || 6)) * 1.15;
            return null;
        }

        // 精准滚入卡槽并锁定
        st.phase = 'docked';
        ball.pos.x = st.slotX;
        ball.pos.y = st.slotY;
        ball.vel.x = 0;
        ball.vel.y = 0;
        ball.active = false;
        ball.stopSound?.();

        const session = ball.session || this.currentSession;
        const marbleIndex = session && Number.isInteger(session.marbleIndex) ? session.marbleIndex : st.slotIndex;
        const marbleDef = (this.marbleQueue && this.marbleQueue[marbleIndex]) || ball.def;
        const slotsArr = this._ensureGatheringCatcherSlots(st.slotIndex + 1);
        const existingSlot = slotsArr[st.slotIndex];
        if (existingSlot && existingSlot.session === session) {
            existingSlot.lockFlash = 1.0;
            existingSlot.revealProgress = Math.max(existingSlot.revealProgress || 0.2, 0.2);
            this._refreshCatcherSlotRecipe(existingSlot);
        } else {
            const slotState = {
                slotIndex: st.slotIndex,
                marbleIndex,
                ball,
                session,
                marbleDef,
                recipe: null,
                revealProgress: 0.04,
                lockFlash: 1.0,
            };
            this._refreshCatcherSlotRecipe(slotState);
            slotsArr[st.slotIndex] = slotState;
        }

        // 清脆黄铜落槽音（随槽位编号微升音高）
        if (typeof audio.playCatchSlotLatch === 'function') {
            audio.playCatchSlotLatch(st.slotIndex);
        } else {
            audio.playCollect?.();
            audio.playTone?.(720 + st.slotIndex * 85, 'triangle', 0.09, 0.2);
        }

        const activeCardIdx = marbleIndex + 1;
        const activeCard = document.querySelector?.(`#gathering-hud-mount .recipe-card:nth-child(${activeCardIdx})`);
        if (activeCard) {
            activeCard.classList.remove('locked-anim');
            void activeCard.offsetWidth;
            activeCard.classList.add('locked-anim');
        }
        return 'docked';
    },

/**
     * @method attemptCompleteGatheringTurn
     * @description 尝试完成收集回合。修复了最后一个能量球导致无法结算的BUG。
     */
    phase_gathering_attemptComplete() {
        if (this.isWheelSpinning) return;
        if (this.triangleSideWheels && this.triangleSideWheels.some(w => w.spinning)) return;

        const activeOrbsCount = this.energyOrbs.filter(orb => orb.active).length;
        const sessions = Array.isArray(this.gatheringSessions) && this.gatheringSessions.length > 0
            ? this.gatheringSessions
            : (this.currentSession ? [this.currentSession] : []);

        if (
            this.dropBalls.length > 0 ||
            activeOrbsCount > 0 ||
            sessions.some(session => session && session.activeBalls > 0)
        ) {
            return;
        }

        const pendingSessions = sessions.filter(session => session && !session.isFinished);
        if (pendingSessions.length === 0) return;

        pendingSessions.forEach(session => {
            session.isFinished = true;
            const marbleIndex = Number.isInteger(session.marbleIndex) ? session.marbleIndex : this.activeMarbleIndex;
            const marbleDef = this.marbleQueue[marbleIndex] || session.marbleDef;
            if (!marbleDef) return;

            marbleDef.collected = clampSingleLayerCollectedSpecials([...session.collected]
                .filter(item => !(item && typeof item === 'object' && item.source === 'rune_slot')));

            // [Ver 12.0 统一 multicast 语义] multicast = 额外连射次数 (总发数 - 1)，0 = 单发不叫连射
            const extraMulticast = Math.max(0, Math.floor(Number(session.multicast) || 0));
            if (extraMulticast > 0) {
                const previousActive = this.activeMarbleIndex;
                this.activeMarbleIndex = marbleIndex;
                this.combat_playMulticastTransferEffect(1 + extraMulticast);
                this.activeMarbleIndex = previousActive;
            }

            const recipe = this.calc_compileCollectionToRecipe(marbleDef, session.collected, extraMulticast, session);
            recipe.finalHits = session.totalHits;
            recipe.multicast = extraMulticast;
            // [Ver 17.1] 超凡珠编译 + 单层特殊属性钳制（结算前最后一道闸）
            applyMarbleCompileContract(recipe, marbleDef);
            const infusedRounds = Array.isArray(session.infusions) ? session.infusions.slice(0, 2) : [];
            if (infusedRounds.length > 0) recipe.infusedRounds = infusedRounds.map(item => ({ ...item }));
            recipe._marbleIndex = marbleIndex;
            recipe._marbleType = marbleDef.type;
            recipe._marbleRarity = recipe.rarity || marbleDef.rarity || resolveMarbleTier(marbleDef);
            recipe._innateStacks = resolveMarbleInnateStacks(marbleDef);
            if (marbleDef.miracle) recipe._isMiracle = true;
            this.ammoQueue.push(recipe);

            marbleDef.multicast = extraMulticast;
            marbleDef.finalHits = session.totalHits;

            if (Array.isArray(this._gatheringCatcherSlots)) {
                const slotEntry = this._gatheringCatcherSlots.find(s => s && (s.session === session || s.marbleIndex === marbleIndex));
                if (slotEntry) {
                    slotEntry.recipe = recipe;
                    slotEntry.lockFlash = Math.max(slotEntry.lockFlash || 0, 0.65);
                }
            }
        });

        this.activeMarbleIndex = this.marbleQueue.length;
        if (typeof this.phase_pinballReleaseLocks === 'function') this.phase_pinballReleaseLocks();
        if (typeof this.phase_pinballCommitLedger === 'function') this.phase_pinballCommitLedger(sessions);
        this.ui_updateGatheringQueueUI();
        this.pegs.forEach(p => p.resetCooldown());
        this.workshop_finalizePresentation?.(sessions);
        this.currentSession = null;
        this.gatheringSessions = [];

        if (this.ammoQueue.length === 0) return;
        // [Ver 14.0 Item 8] 若所有弹珠已滚入底部 1/2/3 号黄铜槽并展示属性，先播放 ~420ms 钉板退场无缝切换试车台
        const isWorkshopSkip = this._workshopPlayback === 'skip';
        const hasVisualCatcherSlots = !!(
            this.ctx
            && !this._isTutorialRun
            && !isWorkshopSkip
            && Array.isArray(this._gatheringCatcherSlots)
            && this._gatheringCatcherSlots.some(Boolean)
        );
        if (hasVisualCatcherSlots) {
            const isFast = this._workshopPlayback === 'fast' || this._workshopRegrindFastForward;
            this._gatheringExitTransition = {
                active: true,
                holdMs: isFast ? 140 : 340,
                exitMs: isFast ? 180 : 420,
                elapsedMs: 0,
                settledCalled: false,
            };
            return;
        }
        // Settlement is a review step. Do not schedule an automatic phase
        // change: the player must confirm "装填并出战" after reading the actual
        // recipes produced by every marble.
        if (typeof this.workshop_markSettled === 'function') {
            this.workshop_markSettled();
        }
    },
    
// Gathering Phase Update
    /**
     * @method updateGathering
     * @description 收集阶段的游戏逻辑更新。
     * @param {number} [timeScale=1] - **重要参数** 时间缩放因子。
     */
    // @section:gathering_update_balls - 弹珠物理更新与碰撞处理
    phase_gathering_update(timeScale = 1) {
        if (this.workshopState?.status === 'launched' && this.workshopState?.physics) {
            this._workshopPhysicsFrame++;
            if (this._workshopUsesGuides) this.workshop_recordTrajectory();
        }
        // [修复] 确保 Canvas 状态干净
        this.ctx.save();
        this.ctx.globalAlpha = 1.0;
        this.ctx.globalCompositeOperation = 'source-over';
        this.ctx.shadowBlur = 0;
        this.ctx.shadowColor = 'transparent';

        // [Ver 14.0 Item 8] 步进底部 1/2/3 号槽位属性弹出与锁槽脉冲 + 钉板退场衔接过渡 (~420ms)
        const effTs = (Number(timeScale) || 1);
        const dtMs = Math.max(4, effTs * (1000 / 60));
        if (Array.isArray(this._gatheringCatcherSlots)) {
            for (const slotState of this._gatheringCatcherSlots) {
                if (!slotState) continue;
                if (slotState.revealProgress < 1) {
                    slotState.revealProgress = Math.min(1, (slotState.revealProgress || 0) + dtMs / 240);
                }
                if (slotState.lockFlash > 0) {
                    slotState.lockFlash = Math.max(0, slotState.lockFlash - dtMs / 360);
                }
                const db = slotState.ball;
                if (db) {
                    if (db._absorbFlash > 0) db._absorbFlash = Math.max(0, db._absorbFlash - 0.065 * effTs);
                    if (Array.isArray(db._chargeBurstRings) && db._chargeBurstRings.length > 0) {
                        for (let ri = db._chargeBurstRings.length - 1; ri >= 0; ri--) {
                            const ring = db._chargeBurstRings[ri];
                            ring.r += (ring.maxR - ring.r) * Math.min(1, 0.16 * effTs);
                            ring.life -= 0.042 * effTs;
                            if (ring.life <= 0) db._chargeBurstRings.splice(ri, 1);
                        }
                    }
                }
            }
        }
        let boardExitProgress = 0;
        const exitTrans = this._gatheringExitTransition;
        if (exitTrans?.active) {
            exitTrans.elapsedMs += dtMs;
            if (exitTrans.elapsedMs > exitTrans.holdMs) {
                boardExitProgress = Math.min(1, (exitTrans.elapsedMs - exitTrans.holdMs) / Math.max(1, exitTrans.exitMs));
            }
            if (exitTrans.elapsedMs >= exitTrans.holdMs + exitTrans.exitMs && !exitTrans.settledCalled) {
                exitTrans.settledCalled = true;
                exitTrans.active = false;
                this._showcaseFromPegboardExit = true;
                if (typeof this.workshop_markSettled === 'function') {
                    this.workshop_markSettled();
                }
            }
        }

        // [修复] 移除 DOM 依赖的检查。如果遗物界面打开，phase 应该已经被切换到 'relic'
        // 并且主循环 (sys_loop) 会根据 phase 决定是否调用此函数。
        // 额外的 DOM 检查可能导致状态不同步。

        const regrind = this.workshopState?.physics;
        const tilt = regrind ? this.workshop_simulationTilt() : this.boardTilt.current;

        // [v11.0-M1] 统一交由 sys_syncPegboard3DTilt() 单一管线驱动画布 3D 透视倾斜，清除旧的容器重复变换冲突
        const container = document.getElementById('game-container');
        if (container && container.style.transform) {
            container.style.transform = '';
            container.style.perspective = '';
        }
        // 模拟板子边缘受光不均
        const grad = this.ctx.createRadialGradient(
            this.width / 2 + (tilt.x * 100), // 光心随倾斜移动
            this.height / 2 + (tilt.y * 100),
            this.width * 0.2,
            this.width / 2,
            this.height / 2,
            this.width * 0.8
        );
        grad.addColorStop(0, 'rgba(30, 41, 59, 0)');
        grad.addColorStop(1, `rgba(2, 6, 23, ${0.3 + Math.abs(tilt.x) * 0.2})`); // 倾斜越大边缘越暗

        this.ctx.fillStyle = grad;
        this.ctx.fillRect(0, 0, this.width, this.height);

        // 钉板本体退场向上收折动画层（与底部 3 槽黄铜轨分离，保证平滑衔接试车台）
        if (boardExitProgress > 0) {
            const easeFold = boardExitProgress * boardExitProgress * (3 - 2 * boardExitProgress);
            this.ctx.globalAlpha = Math.max(0, 1 - easeFold * 1.15);
            this.ctx.translate(0, -easeFold * this.height * 0.52);
            this.ctx.scale(1, Math.max(0.25, 1 - easeFold * 0.36));
        }

        // [DEBUG] 确认渲染流程执行到此处

        // --- [新增] 绘制转盘 (在阴影和钉子之前) ---
        if (this.fortuneWheel.active) {
            this.fortuneWheel.update(timeScale);
            this.fortuneWheel.draw(this.ctx);
        }

        // --- [triangle 布局专属] 绘制底部侧边倍率转盘 ---
        if (this.triangleSideWheels && this.triangleSideWheels.length > 0) {
            for (const wheel of this.triangleSideWheels) {
                wheel.update(timeScale);
                wheel.draw(this.ctx);
            }
        }
        // 2.  计算动态光源位置
        // 假设光源在屏幕上方很远的地方。当板子向左倾斜 (tilt.x < 0) 时，
        // 阴影应该向左移动，或者说光源看起来像是在右边。
        // 这里的逻辑是：板子动，光不动 -> 相对运动
        const lightSourcePos = new Vec2(
            this.width / 2 - (tilt.x * 300), // X轴偏移：倾斜越大，光源相对位移越大
            -200 - (tilt.y * 100)            // Y轴偏移
        );
        const LIGHT_RADIUS = 150;
        const LIGHT_RADIUS_SQ = LIGHT_RADIUS * LIGHT_RADIUS;// 预计算平方，避免开根号
        // --- 绘制阴影 (传入动态光源) ---
        // DropBalls 发出的光
        this.dropBalls.forEach(ball => {
            if (!ball.active) return;
            this.pegs.forEach(p => {
                 // 这里是原有的小球光照阴影
                p.drawShadow(this.ctx, ball.pos, LIGHT_RADIUS);
            });
        });

        //  全局环境光阴影 (基于倾斜)
        // 让所有钉子都有一个基于板子倾斜的微弱基础阴影，增加立体感
        this.pegs.forEach(p => {
            // 我们利用 drawShadow 的逻辑，制造一个伪造的“太阳”
            p.drawShadow(this.ctx, lightSourcePos, 9999); // 半径很大，覆盖全屏
        });
        const lightSources = [...this.dropBalls];

        // --- 优化开始：只对范围内的钉子画阴影 ---
        lightSources.forEach(ball => {
            if (!ball.active) return;
            
            // 遍历所有钉子
            for (let i = 0; i < this.pegs.length; i++) {
                const p = this.pegs[i];
                // 简单的 AABB 预判或距离平方判断
                const dx = ball.pos.x - p.pos.x;
                // @section:gathering_update_slots - 槽位触发检测与属性收集
                const dy = ball.pos.y - p.pos.y;
                
                // 只有距离小于 LIGHT_RADIUS 时才绘制阴影
                // Math.abs 检查比乘法快，先做粗略筛选
                if (Math.abs(dx) < LIGHT_RADIUS && Math.abs(dy) < LIGHT_RADIUS) {
                    if ((dx*dx + dy*dy) < LIGHT_RADIUS_SQ) {
                        p.drawShadow(this.ctx, ball.pos, LIGHT_RADIUS);
                        p.calculateLight(ball.pos, LIGHT_RADIUS); // 光照计算也放这里
                    }
                }
            }
        });
        // 绘制钉子
        // [修复] 增加保底半径，防止 this.width 为 0 时钉子消失
        const pegRadius = Math.max(3.2, Math.min(5.6, CONFIG.physics.pegRadius || (this.width || 400) / 85));
        
        // [防御性检查] 如果钉子数组为空，尝试自动恢复
        if (this.pegs.length === 0) {
            console.warn("[DEBUG] 收集阶段钉子数组为空，尝试自动恢复...");
            this.phase_gathering_initPachinko();
        }

        drawBottomRewardZones(this.ctx, this.bottomRewardZones);

        this.pegs.forEach((p, idx) => { 
            p.update(); // 更新冷却和动画
            (this.pinboardReveal?.visualPeg(p) || p).draw(this.ctx, pegRadius);
            p.resetLight();
            
            // 调试日志：检查是否有槽位叠加在当前钉子上
            const hasSlot = this.specialSlots.some(s => s.pegIndex === idx);
            if (hasSlot && Math.random() < 0.01) {
                console.log(`[DEBUG] Rendering peg ${idx} with overlaid special slot at (${p.pos.x.toFixed(1)}, ${p.pos.y.toFixed(1)})`);
            }
        });

        
        lightSources.forEach(ball => {
            // 优化：只检查垂直距离接近的行，或者直接遍历所有 (钉子数量不多，直接遍历性能没问题)
            this.pegs.forEach(p => {
                // 简单的性能优化：如果Y轴距离太远就不用算平方根了
                if (Math.abs(ball.pos.y - p.pos.y) < LIGHT_RADIUS) {
                    p.calculateLight(ball.pos, LIGHT_RADIUS);
                }
            });
        });
        this.specialSlots = this.specialSlots.filter(s => !s.hit);
        // 绘制特殊槽位
        this.specialSlots.forEach(s => s.draw(this.ctx));
        this.pinboardReveal?.draw(this.ctx);

        // [v2 重构] 钉板编辑模式：在实时钉板上叠加可点击的虚框区域
        if (this._moduleEditorActive) {
            this.render_moduleEditorOverlay();

        }

        // --- [diamond 布局专属] 绘制裂变回响虚影钉子 ---
        if (this.ghostPegs && this.ghostPegs.length > 0) {
            for (let i = this.ghostPegs.length - 1; i >= 0; i--) {
                const gp = this.ghostPegs[i];
                gp.update(this.timeScale || 1);
                if (gp.active) {
                    gp.draw(this.ctx);
                } else {
                    this.ghostPegs.splice(i, 1);
                }
            }
        }

        // [修复] 结束收集阶段钉板渲染，恢复 Canvas 状态
        this.ctx.restore();

        // [Ver 14.0 Item 8] 绘制底部厚实黄铜锻铁接球漏斗、3 槽装填导轨与已入槽弹珠/属性标签
        const catcherLayout = typeof this.render_getGatheringCatcherLayout === 'function'
            ? this.render_getGatheringCatcherLayout()
            : null;
        if (catcherLayout && typeof this.render_drawGatheringCatcherRail === 'function') {
            this.render_drawGatheringCatcherRail(this.ctx, { exitProgress: boardExitProgress });
        }

        // --- 更新和绘制光柱 ---
        for (let i = this.collectionBeams.length - 1; i >= 0; i--) {
            const beam = this.collectionBeams[i];
            beam.update(timeScale);
            beam.draw(this.ctx);
            if (beam.life <= 0) {
                if (beam._pixi) { collectionBeam_pixiDestroy(beam._pixi); beam._pixi = null; }
                this.collectionBeams.splice(i, 1);
            }
        }
        // 更新和绘制下落的弹珠（[Ver 15.1] 修复 live workshopState.physics 误禁用接球轨：仅「跳过」模式绕过物理滚槽）
        const isWorkshopSkip = this._workshopPlayback === 'skip';
        const shouldUseCatcher = !!(
            catcherLayout
            && !isWorkshopSkip
        );
        if (typeof this.phase_pinballTick === 'function') this.phase_pinballTick(regrind ? 1 : this.timeScale);
        for (let i = this.dropBalls.length - 1; i >= 0; i--) {
            const ball = this.dropBalls[i];
            if (ball._catchState) {
                const catchScale = isWorkshopSkip ? 99 : (regrind ? 1 : this.timeScale);
                const catchResult = this._stepBallCatchRoll(ball, catchScale);
                ball.draw(this.ctx, tilt);
                if (catchResult === 'docked') {
                    const session = ball.session || this.currentSession;
                    this.dropBalls.splice(i, 1);
                    if (session) session.activeBalls = Math.max(0, (session.activeBalls || 1) - 1);
                    this.phase_gathering_attemptComplete();
                }
                continue;
            }

            // **重要参数** result: 'finished' (落出屏幕), {type: 'collected', ...}, {type: 'reward_zone', ...}, {type: 'slot', ...}, {action: 'split', ...}
            const _ballScale = regrind ? 1 : this.timeScale;
            let result = null;
            const _wd = typeof this.phase_pinballWatchdog === 'function'
                ? this.phase_pinballWatchdog(ball, _ballScale)
                : null;
            if (_wd === 'finished') {
                ball.active = false;
                result = 'finished';
            } else {
                result = ball.update(this.pegs, this.specialSlots, regrind?.width ?? this.width,
                    regrind?.height ?? this.height, _ballScale, tilt);
            }

            const session = ball.session || this.currentSession;
            const marbleIndex = session && Number.isInteger(session.marbleIndex)
                ? session.marbleIndex
                : this.activeMarbleIndex;
            const marbleDef = (this.marbleQueue && this.marbleQueue[marbleIndex]) || ball.def;
            let ballRemoved = false;

            // 1. 先完整结算当帧收获 / 底部奖励区 / 特殊槽位 / 分裂效果（绝不丢单！）
            if (result && result !== 'finished') {
                if (result.type === 'collected') {
                    // 弹珠收集到材料
                    // [Ver 17.1] 单层特殊属性（laser/overcharge/echo）严格 ≤1：
                    // 重复拾取不叠第 2 层，友好转化为 +1 damage 保底收益（绝不白捡）
                    let effectiveMaterial = result.material;
                    if (session) {
                        effectiveMaterial = pushCollectedWithSingleLayerClamp(session.collected, result.material);
                    }
                    // 这样 UI (renderRecipeCard) 才能读取到变化
                    if (marbleDef && Array.isArray(marbleDef.collected)) {
                        pushCollectedWithSingleLayerClamp(marbleDef.collected, effectiveMaterial);
                    }
                    this.phase_spawnBallChargeOrb(ball, ball.pos.x, ball.pos.y, ball.vel, effectiveMaterial, { session });
                    audio.playCollect();
                    this.ui_renderRecipeHUD();

                } else if (result.type === 'reward_zone') {
                    this.workshop_captureReward?.(ball, result.material);
                    this.phase_spawnBallChargeOrb(ball, ball.pos.x, ball.pos.y, ball.vel, result.material, { session });
                    audio.playCollect();
                    this.ui_renderRecipeHUD();

                } else if (result.type === 'slot') {
                    // 弹珠击中特殊槽位
                    if (result.slotType === 'recall') {
                        // 回溯槽位：将弹珠传送回顶部
                        ball.pos.y = 50;
                        ball.vel = new Vec2(0, 2);
                        showToast("回溯!");
                    } else if (result.slotType === 'multicast') {
                        // 多重发射槽位：增加多重发射次数
                        if (session && !session.multicastAdded.includes(i)) {
                            session.multicast++;
                            session.multicastAdded.push(i);
                            ball.triggerChargeBreakthrough?.(session.multicast, '#fbbf24');
                            this.combat_updateMulticastDisplay(1);
                            showToast("+连射!");
                        }
                    } else if (result.slotType === 'split' && ball.canTriggerSplitSlot) {
                        ball.canTriggerSplitSlot = false;
                        if ((typeof this.phase_canSpawnBalls === 'function' ? this.phase_canSpawnBalls(1) : 1) >= 1) {
                            // 分裂槽位：分裂弹珠
                            const newBall = new DropBall(ball.pos.x, ball.pos.y, ball.def, session);
                            newBall.vel = new Vec2(-ball.vel.x, ball.vel.y);
                            newBall.canTriggerSplitSlot = false;
                            this.dropBalls.push(newBall);
                            this.phase_pinballNoteExtraSpawn?.(1);
                            if (session) session.activeBalls++;
                            showToast("分裂!");
                        }
                    } else if (result.slotType === 'relic') {
                        // 调用遗物选择
                        this.ui_showRelicSelection();
                        this.dropBalls.splice(i, 1);
                        if (session) session.activeBalls = Math.max(0, (session.activeBalls || 1) - 1);
                        ballRemoved = true;
                    }
                } else if (result.action === 'split') {
                    // 处理 DropBall 内部触发的分裂（生球闸门：活球 ≤6 / 额外球 ≤3）
                    const _splitRoom = typeof this.phase_canSpawnBalls === 'function' ? this.phase_canSpawnBalls(1) : 1;
                    if (_splitRoom >= 1) {
                    const newBall1 = new DropBall(result.pos.x - 10, result.pos.y, result.def, session);
                    const newBall2 = new DropBall(result.pos.x + 10, result.pos.y, result.def, session);
                    newBall1.vel = new Vec2(-Math.abs(result.vel.x) - 2, result.vel.y);
                    newBall2.vel = new Vec2(Math.abs(result.vel.x) + 2, result.vel.y);
                    newBall1.canTriggerSplitSlot = false;
                    // @section:gathering_update_ui - 收集阶段 HUD 实时更新
                    newBall2.canTriggerSplitSlot = false;
                    this.dropBalls.push(newBall1, newBall2);
                    this.phase_pinballNoteExtraSpawn?.(1);
                    if (session) session.activeBalls += 1;
                    this.dropBalls.splice(i, 1);
                    ballRemoved = true;
                    showToast("分裂!");
                    }
                } else if (result.action === 'mirror_clone') {
                    // [镜像裂分] 处理镜像轴线钉子触发的弹珠复制
                    const originalBall = result.originalBall;
                    const cloneBall = new DropBall(result.mirrorX, result.pos.y, originalBall.def, session);
                    cloneBall.vel = new Vec2(result.vel.x, result.vel.y);
                    cloneBall._mirrorAxisCooldown = 60;
                    cloneBall.canTriggerSplitSlot = false;
                    cloneBall.isMirrorClone = true;
                    if ((typeof this.phase_canSpawnBalls === 'function' ? this.phase_canSpawnBalls(1) : 1) >= 1) {
                        this.dropBalls.push(cloneBall);
                        this.phase_pinballNoteExtraSpawn?.(1);
                        if (session) session.activeBalls++;
                    }
                    this.ui_renderRecipeHUD();

                } else if (result.action === 'rainbow_split') {
                    // 处理彩虹弹珠分裂（额度为 0 时属性照常给，本体恢复下落，绝不丢球）
                    const colors = ['bounce', 'pierce', 'scatter'];
                    if (marbleDef) {
                        colors.forEach(c => {
                            marbleDef.collected.push(c);
                        });
                    }
                    const _shardRoom = typeof this.phase_canSpawnBalls === 'function' ? this.phase_canSpawnBalls(3) : 3;
                    const _spawnCount = Math.min(colors.length, Math.max(0, _shardRoom));
                    for (let idx = 0; idx < _spawnCount; idx++) {
                        const c = colors[idx];
                        const shardDef = new MarbleDefinition(c);
                        const shard = new DropBall(result.pos.x + (idx - 1) * 20, result.pos.y, shardDef, session);
                        shard.vel = new Vec2((idx - 1) * 3, result.vel.y);
                        shard.isRainbowShard = true;
                        this.dropBalls.push(shard);
                        if (session) session.collected.push(c);
                    }
                    this.phase_pinballNoteExtraSpawn?.(_spawnCount);
                    if (_spawnCount > 0) {
                        if (session) session.activeBalls += _spawnCount - 1; // -1 (本体) + N (碎片)
                        this.dropBalls.splice(i, 1);
                        ballRemoved = true;
                        this.ui_renderRecipeHUD();
                        showToast("彩虹分裂!");
                    } else {
                        ball.active = true;
                        ball.vel.y = Math.max(2, Math.abs(ball.vel.y) * 0.5);
                    }
                }
            }

            // 2. 100% 强制物理接球截获：只要非「跳过」且不在底部奖励槽短暂充能中、尚未入槽，
            //    无论当帧 result 是 null、collected、reward_zone 还是 'finished'，
            //    只要触达接球线或落底就强制进入 _beginBallCatchRoll 物理滚槽动画（严禁直掉消失！）
            const inActiveRewardCapture = !!(ball._workshopCapture && ball._workshopCapture.remaining > 0);
            if (!ballRemoved && shouldUseCatcher && !inActiveRewardCapture && !ball._catchState) {
                const reachedCatcher = (result === 'finished')
                    || (ball.pos.y >= catcherLayout.catchTriggerY);
                if (reachedCatcher) {
                    ball.active = true;
                    this._beginBallCatchRoll(ball, catcherLayout);
                }
            }

            // 3. 仅在未启用物理接球器（借磨回放/快进跳过/无布局）时才直接 finish 移除
            if (!ballRemoved && result === 'finished' && !ball._catchState) {
                this.collectionBeams.push(new CollectionBeam(ball.pos.x, this.height));
                const activeCardIdx = marbleIndex + 1;
                const activeCard = document.querySelector?.(`#gathering-hud-mount .recipe-card:nth-child(${activeCardIdx})`);
                if (activeCard) {
                    activeCard.classList.remove('locked-anim');
                    void activeCard.offsetWidth;
                    activeCard.classList.add('locked-anim');
                }
                audio.playCollect();
                this.dropBalls.splice(i, 1);
                if (session) session.activeBalls = Math.max(0, (session.activeBalls || 1) - 1);
                ballRemoved = true;
                this.phase_gathering_attemptComplete();
            }

            if (ballRemoved) continue;

            // 4. 绘制弹珠（入槽阶段 ball.active 保持 true）
            ball.draw(this.ctx, tilt);

            // --- [新增] 绘制球体牵徕线（仅在研磨自由下落阶段绘制）---
            if (ball.active && !ball._catchState && Math.abs(tilt.x) > 0.05) {
                const tiltStrength = Math.abs(tilt.x); // 0 ~ 1
                const lineAlpha = tiltStrength * 0.6;  // 透明度随倾斜增强
                const lineWidth = 1 + tiltStrength * 2; // 线宽随倾斜增强
                const dashLen = 6;
                const gapLen = 8;

                this.ctx.save();
                this.ctx.globalAlpha = lineAlpha;
                this.ctx.lineWidth = lineWidth;
                this.ctx.setLineDash([dashLen, gapLen]);
                this.ctx.lineDashOffset = -(Date.now() / 80) % (dashLen + gapLen); // 动态流动效果

                let edgeX, gradStart;
                if (tilt.x < 0) {
                    edgeX = 0;
                    gradStart = this.ctx.createLinearGradient(ball.pos.x, ball.pos.y, edgeX, ball.pos.y);
                } else {
                    // @section:gathering_update_complete - 收集完成判断与结算触发
                    edgeX = this.width;
                    gradStart = this.ctx.createLinearGradient(ball.pos.x, ball.pos.y, edgeX, ball.pos.y);
                }

                gradStart.addColorStop(0, `rgba(139, 92, 246, ${lineAlpha})`);
                gradStart.addColorStop(0.5, `rgba(99, 102, 241, ${lineAlpha * 0.6})`);
                gradStart.addColorStop(1, 'rgba(99, 102, 241, 0)');

                this.ctx.strokeStyle = gradStart;
                this.ctx.shadowBlur = _sb(4 + tiltStrength * 6);
                this.ctx.shadowColor = 'rgba(139, 92, 246, 0.5)';

                this.ctx.beginPath();
                this.ctx.moveTo(ball.pos.x, ball.pos.y);
                this.ctx.lineTo(edgeX, ball.pos.y);
                this.ctx.stroke();

                this.ctx.restore();
            }
        } 
        
        // --- 更新和绘制能量球（[Ver 16.3] 独立物理计算轨迹飞向目标弹珠，零拉丝与零位置瞬移） ---
        for (let i = this.energyOrbs.length - 1; i >= 0; i--) {
            const orb = this.energyOrbs[i];
            let liveBall = null;
            if (orb._absorbMode === 'ball') {
                liveBall = this._resolveOrbTargetBall(orb);
                orb.updateIndependentIntercept(liveBall, timeScale);
            } else {
                orb.update(timeScale);
            }
            if (orb.active) {
                if (orb._absorbMode === 'ball') {
                    this._drawBallAbsorbOrbStream(this.ctx, orb, liveBall);
                } else {
                    orb.draw(this.ctx);
                }
            }
            if (!orb.active) {
                if (orb._pixi) { energyOrb_pixiDestroy(orb._pixi); orb._pixi = null; }
                this.energyOrbs.splice(i, 1);
            }
        }
        // [词条技能特效] 更新和绘制 AffixSkillVFX（研磨阶段）
        if (this.affixSkillVFXList) {
            for (let i = this.affixSkillVFXList.length - 1; i >= 0; i--) {
                const vfx = this.affixSkillVFXList[i];
                vfx.update(timeScale);
                vfx.draw(this.ctx);
                if (vfx.dead) {
                    if (vfx._pixi) { affixSkillVFX_pixiDestroy(vfx._pixi); vfx._pixi = null; }
                    this.affixSkillVFXList.splice(i, 1);
                }
            }
        }
        // 绘制粒子（两指针原地压缩，归还对象池；同步 particleCounts）
        {
            const arr = this.particles;
            const counts = this.particleCounts;
            const pool = this._particlePool;
            let w = 0;
            for (let r = 0; r < arr.length; r++) {
                const p = arr[r];
                if (!p) continue;
                p.update(this.timeScale);
                p.draw(this.ctx);
                // [PixiJS 迁移 · 阶段二] 同步 WebGL Sprite 属性
                if (p._pixiSprite) {
                    const sp = p._pixiSprite;
                    sp.x = p.pos.x;
                    sp.y = p.pos.y;
                    sp.alpha = p.mode === 'mist' ? Math.max(0, p.life * 0.5) : Math.max(0, p.life);
                    // [T2.7] wind_slash/line: 速度方向旋转 + 非均匀缩放 + 预彩色纹理不上 tint
                    if (p.mode === 'wind_slash') {
                        const speed = p.vel ? Math.hypot(p.vel.x, p.vel.y) : 0;
                        sp.rotation = speed > 0.1 ? Math.atan2(p.vel.y, p.vel.x) : 0;
                        const stretch = Math.min(3.0, 1.0 + speed * 0.1);
                        const baseScale = (p.size || 10) / 32;
                        sp.scale.set(baseScale * stretch, baseScale);
                    } else if (p.mode === 'line') {
                        const speed = p.vel ? Math.hypot(p.vel.x, p.vel.y) : 0;
                        sp.rotation = speed > 0.1 ? Math.atan2(p.vel.y, p.vel.x) : 0;
                        sp.scale.set(p.scale ? p.scale.x : 1, p.scale ? p.scale.y : 1);
                    } else {
                        const sz = (p.size || 4) * 2.5;
                        sp.scale.set(sz / 64, sz / 64);
                        sp.rotation = p.angle || 0;
                        sp.tint = pixiCssColor(p.color);
                    }
                }
                if (p.life > 0) {
                    if (w !== r) arr[w] = p;
                    w++;
                } else {
                    // [PixiJS 迁移] 释放 Sprite 回池
                    if (p._pixiSprite) {
                        pixiReleaseParticleSprite(p._pixiSprite);
                        p._pixiSprite = null;
                    }
                    // [PixiJS 迁移 · 阶段三] 特效对象使用 _pixi 而非 _pixiSprite
                    if (p._pixi) {
                        if (p instanceof LaserBeam) { laserBeam_pixiDestroy(p._pixi); }
                        else if (p instanceof SlashEffect) { slashEffect_pixiDestroy(p._pixi); }
                        else if (p instanceof PierceCutEffect) { pierceCutEffect_pixiDestroy(p._pixi); }
                        else if (p instanceof SwordScar) { swordScar_pixiDestroy(p._pixi); }
                        else if (p instanceof BladeStormVortex) { bladeStormVortex_pixiDestroy(p._pixi); }
                        p._pixi = null;
                    }
                    if (counts[p.mode] !== undefined && counts[p.mode] > 0) counts[p.mode]--;
                    if (pool.length < 200 && typeof p.reset === 'function') pool.push(p);
                }
            }
            arr.length = w;
        }
        // 更新和绘制 Shockwaves
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            let s = this.shockwaves[i];
            if (s) {
                s.update(timeScale);
                s.draw(this.ctx);
                if (s.alpha <= 0) {
                    if (s._pixi) { shockwave_pixiDestroy(s._pixi); s._pixi = null; }
                    this.shockwaves.splice(i, 1);
                }
            }
        }
        // [注意] 研磨阶段的 container 3D 变换已在函数头部设置，此处不再重复设置（避免覆盖主要的 3D 旋转特效）
        // 之前的代码已在头部设置了正确的 rotateX/rotateY 特效

        // --- [新增] 手机偏移提示强化：绘制边缘泛光 ---
        this.drawTiltVignette(this.ctx, this.boardTilt.current);

        // [v11.0-M1] 移除正态分布热力图与历史轨迹回放线，保持钉盘视觉极简专注
        if (typeof this.workshop_drawLaunchMarker === 'function') {
            if (this.workshopState?.status === 'launched') this.workshop_drawGuidedInlets?.(this.ctx);
            else if (this.workshopState?.status !== 'settled') this.workshop_drawLaunchMarker(this.ctx);
        }
        this.workshop_updatePresentation?.();

    },

    /**
     * [概率分析] 更新落点分布缓存
     * 在弹珠发射时调用，计算当前布局的落点概率分布
     *
     * @param {number} entryX - 弹珠入射 X 坐标
     */
    _updateDropDistribution(entryX) {
        const rows = this.currentRows || CONFIG.gameplay.rows;
        const cols = CONFIG.gameplay.cols || 10;
        const layout = this.currentLayout || 'default';
        const tiltBias = this.boardTilt ? this.boardTilt.current.x : 0;

        // 计算基础分布（基于当前布局和倾斜）
        const baseDistrib = calcDropDistribution(rows, cols, layout, tiltBias);

        // 根据入射位置修正分布
        this._dropDistribution = adjustDistributionForEntry(entryX, this.width, baseDistrib);

        // 生成热力图数据
        const boardBottomY = this.boardBottomY || (this.height * 0.7);
        this._heatmapData = generateHeatmapData(
            this._dropDistribution,
            this.width,
            boardBottomY,
            this.height,
            layout
        );
    },

    /**
     * [概率分析] 绘制落点热力图
     * 在钉盘底部显示概率分布可视化
     *
     * @param {CanvasRenderingContext2D} ctx
     */
    _drawDropHeatmap(ctx) {
        if (!this._heatmapData || this._heatmapData.length === 0) return;

        const layout = this.currentLayout || 'default';
        const hints = getAllLayoutHints();
        const hint = hints[layout] || hints.default;

        ctx.save();

        // 绘制分布柱状图
        for (const bar of this._heatmapData) {
            if (bar.height < 1) continue;

            // 渐变颜色：从底部向上渐变
            const grad = ctx.createLinearGradient(bar.x, bar.y + bar.height, bar.x, bar.y);
            grad.addColorStop(0, `${hint.color}00`);  // 底部透明
            grad.addColorStop(0.4, `${hint.color}${Math.round(bar.alpha * 0.6 * 255).toString(16).padStart(2, '0')}`);
            grad.addColorStop(1, `${hint.color}${Math.round(bar.alpha * 255).toString(16).padStart(2, '0')}`);

            ctx.fillStyle = grad;
            ctx.fillRect(bar.x, bar.y, bar.width, bar.height);

            // 高概率槽位添加光晕效果
            if (bar.alpha > 0.5) {
                ctx.shadowBlur = _sb(8);
                ctx.shadowColor = hint.color;
                ctx.fillStyle = `${hint.color}${Math.round(bar.alpha * 0.3 * 255).toString(16).padStart(2, '0')}`;
                ctx.fillRect(bar.x, bar.y, bar.width, 2);
                ctx.shadowBlur = 0;
            }
        }

        // 绘制布局分布特征标签
        const boardBottomY = this.boardBottomY || (this.height * 0.7);
        const labelY = boardBottomY + 8;
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = `${hint.color}99`;
        ctx.fillText(hint.hint, this.width / 2, labelY);

        ctx.restore();
    },

    /**
     * Returns whether an active enemy intersects the combat wall bounds.
     * Used by in-wall clear, perfect-clear, and projectile cleanup checks.
     *
     * @param {Object} e - Enemy object with pos/width/height fields.
     * @returns {boolean} Whether the enemy should count for clear checks.
     */
    phase_isEnemyClearable(e) {
        if (!e || !e.active) return false;
        if (typeof this.calc_isEnemyInsideCombatWalls === 'function') {
            return this.calc_isEnemyInsideCombatWalls(e);
        }
        const bounds = this.sys_getCombatBounds
            ? this.sys_getCombatBounds()
            : { left: 0, right: this.width || 0, top: 0, bottom: this.height || Infinity };
        const width = e.width || this.enemyWidth || 40;
        const height = e.height || ((e.gridRows || 1) * (this.enemyHeight || 40));
        const left = e.pos.x - width / 2;
        const right = e.pos.x + width / 2;
        const top = e.pos.y - height / 2;
        const bottom = e.pos.y + height / 2;
        return right > bounds.left + 1 &&
            left < bounds.right - 1 &&
            bottom > bounds.top + 1 &&
            top < bounds.bottom - 1;
    },
};
