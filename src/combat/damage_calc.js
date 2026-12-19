/**
 * @file damage_calc.js
 * @description 伤害计算模块 —— 从 combat_system.js 拆分出的纯计算函数。
 *
 * 包含：
 *  - DDA（动态难度调整）期望伤害评估
 *  - 伤害记录与统计汇总
 *  - 闪电链触发逻辑（纯计算部分）
 *  - 色差特效触发（通过 EventBus 事件驱动，Task 3.2 已完成）
 *  - [词条 Hook] 7 个词条效果 Hook（Agent C 实现）
 *    - thunderstorm（雷暴之语）：提升闪电链伤害衰减系数
 *    - thunder_scatter（雷霆散射）：成功触发闪电链后额外触发一次（isExtraChain 防循环保护）
 *    - absolute_zero（绝对零度）：冰冻状态下伤害加深
 *    - elemental_fusion（元素聚变）：三元素共存时触发爆炸
 *
 * 使用方式：通过 window.DamageCalc 访问，或直接 import。
 * 所有方法均以 mixin 形式设计，需绑定到 Game 实例（this）上调用。
 */

import { CONFIG } from '../config.js';
import { LightningBolt } from '../entities.js';
import { audio } from '../audio.js';
import { eventBus, EVENT_TYPES } from '../event_bus.js';
import { computeBulletStarProfile } from '../ui/bullet_card.js';
import {
    MAX_BULLET_ATTR_LAYERS,
    PHYSICAL_ATTR_CAPS,
    SINGLE_LAYER_NUMERIC_SPECIALS,
    clampSingleLayerSpecials,
    computeAttrScalingProfile,
    getCondensedMultiplier,
    injectAttributeLayers,
    readSingleLayerSpecial,
    resolveBulletAttrPerks,
} from './attribute_scaling.js';

/**
 * [Ver 17.2] 解析用于「战斗效果」的子弹配方：优先使用显式传入的配方（含分阶强化字段），
 * 其次退回 `game._activeBulletRecipe`（combat_system 发射时挂载）。符文属性共鸣已取消。
 */
function resolvePerkRecipe(game, candidate = null) {
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        if (candidate._condensed || candidate._refinementMastery
            || candidate.lightning !== undefined || candidate.venom !== undefined
            || candidate.pyro !== undefined || candidate.cryo !== undefined
            || candidate.bounce !== undefined || candidate.pierce !== undefined) {
            return candidate;
        }
    }
    if (game && game._activeBulletRecipe && typeof game._activeBulletRecipe === 'object') {
        return game._activeBulletRecipe;
    }
    return null;
}

const SINGLE_LAYER_SPECIAL_SET = new Set(SINGLE_LAYER_NUMERIC_SPECIALS);

// ─────────────────────────────────────────────────────────────────────────────
// [v12.0] 防数值爆炸软上限、递减收益与慢动作严格门槛（纯计算工具，供实战与模拟器复用）
// ─────────────────────────────────────────────────────────────────────────────

function _readV12Funnel(override = null) {
    return override || (CONFIG && CONFIG.balance && CONFIG.balance.v12Funnel) || {};
}

function _readSoftCaps(override = null) {
    if (override) return override;
    return _readV12Funnel().softCaps || {};
}

/**
 * C¹ 连续对数软上限：value <= knee 时 100% 原值保留，超出部分按对数平滑递减。
 */
export function softCapLog(value, knee = 10, scale = 12) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    const k = Math.max(0, Number(knee) || 0);
    const s = Math.max(0.0001, Number(scale) || 1);
    if (v <= k) return v;
    return k + s * Math.log1p((v - k) / s);
}

/**
 * C¹ 连续双曲渐近软上限：value <= knee 时原值保留，超出部分渐近逼近 maxCap。
 */
export function softCapHyperbolic(value, knee = 0.6, maxCap = 1.5) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    const k = Math.max(0, Number(knee) || 0);
    const cap = Math.max(k + 0.0001, Number(maxCap) || (k + 1));
    if (v <= k) return v;
    const excess = v - k;
    const span = cap - k;
    return k + span * (excess / (excess + span));
}

/**
 * 计算应用 V12 伤害软上限后的单次基础伤害（<=12 原值，>12 平滑递减）
 */
export function calcEffectiveBaseDamage(rawDamage, softCapsOverride = null) {
    const sc = _readSoftCaps(softCapsOverride).damage || {};
    return softCapLog(rawDamage, sc.knee ?? 14, sc.scale ?? 14);
}

/**
 * 计算弹射逐次衰减倍率（前 freeBounces 次 100%，之后每次按 decayPerBounce 递减，保底 minRetention）
 */
export function calcBounceDamageMultiplier(bouncesUsed = 0, bounceDecayReduction = 0, softCapsOverride = null) {
    const used = Math.max(0, Math.floor(Number(bouncesUsed) || 0));
    const sc = _readSoftCaps(softCapsOverride).bounceDecay || {};
    const freeBounces = Math.max(0, Math.floor(sc.freeBounces ?? 2));
    if (used <= freeBounces) return 1.0;
    const baseDecay = Math.max(0, Math.min(0.8, sc.decayPerBounce ?? 0.14));
    const reduction = Math.max(0, Math.min(0.9, Number(bounceDecayReduction) || 0));
    const effectiveDecay = baseDecay * (1 - reduction);
    const minRetention = Math.max(0.1, Math.min(1, sc.minRetention ?? 0.35));
    return Math.max(minRetention, Math.pow(1 - effectiveDecay, used - freeBounces));
}

/**
 * 计算多维连乘（连射 × 散射 × 弹射/穿透）防爆压缩系数。
 * 遵循 Ver 12.0 multicast 语义：multicast = 额外连射次数（单发=0，总发数=1+multicast）。
 */
export function calcShotSynergyDampener(recipe = {}, softCapsOverride = null) {
    const c = _readSoftCaps(softCapsOverride).multiAxisCombo || {};
    const extraMulticast = Math.max(0, Math.floor(Number(recipe?.multicast) || 0));
    const scatter = Math.max(0, Number(recipe?.scatter) || 0);
    const bounce = Math.max(0, Number(recipe?.bounce) || 0);
    const pierce = Math.max(0, Number(recipe?.pierce) || 0);

    const rawMulticastMult = 1 + extraMulticast;
    const softMulticastMult = 1 + softCapLog(extraMulticast, c.multicastKnee ?? 2, c.multicastScale ?? 2.5);

    const rawScatterMult = 1 + 0.5 * scatter;
    const softScatterMult = 1 + 0.5 * softCapLog(scatter, c.scatterKnee ?? 3, c.scatterScale ?? 4.0);

    const rawKinematicHits = 1 + 0.55 * bounce + 0.45 * pierce;
    const softKinematicHits = 1
        + 0.55 * softCapLog(bounce, c.bounceKnee ?? 3, c.bounceScale ?? 4.0)
        + 0.45 * softCapLog(pierce, c.pierceKnee ?? 2, c.pierceScale ?? 3.0);

    const rawVolume = rawMulticastMult * rawScatterMult * rawKinematicHits;
    const softVolume = softMulticastMult * softScatterMult * softKinematicHits;
    const effectiveVolume = softCapLog(softVolume, c.totalMultKnee ?? 6.5, c.totalMultScale ?? 8.5);
    const minScale = Math.max(0.05, Math.min(1, c.minShotDamageScale ?? 0.14));
    const shotDamageScale = rawVolume <= 1
        ? 1.0
        : Math.max(minScale, Math.min(1.0, effectiveVolume / rawVolume));

    return {
        shotDamageScale,
        rawVolume,
        softVolume,
        effectiveVolume,
        softMulticastMult,
        softScatterMult,
        softKinematicHits,
    };
}

/**
 * 计算五大元素高叠层的平滑有效层数
 */
export function calcElementalSoftLayer(attr, rawLayers, softCapsOverride = null) {
    const val = Math.max(0, Number(rawLayers) || 0);
    if (val <= 0) return 0;
    const elems = _readSoftCaps(softCapsOverride).elements || {};
    const eCfg = elems[attr] || {};
    if (attr === 'lightning') {
        return softCapLog(val, eCfg.levelKnee ?? 5, eCfg.levelScale ?? 6);
    }
    if (attr === 'venom') {
        return softCapLog(val, eCfg.applyKnee ?? 6, eCfg.applyScale ?? 8);
    }
    return softCapLog(val, eCfg.layerKnee ?? 6, eCfg.layerScale ?? 8);
}

/**
 * 计算火焰附加燃烧伤害（对 pyro 层数与 enemyTemp 同时应用软上限，消除二次方爆炸）
 */
export function calcEffectivePyroBurnDamage(pyroLayers, enemyTemp, softCapsOverride = null) {
    const p = calcElementalSoftLayer('pyro', pyroLayers, softCapsOverride);
    if (p <= 0 || !Number.isFinite(enemyTemp) || enemyTemp <= 0) return 0;
    const pyroCfg = (_readSoftCaps(softCapsOverride).elements && _readSoftCaps(softCapsOverride).elements.pyro) || {};
    const effTemp = softCapLog(enemyTemp, pyroCfg.tempKnee ?? 220, pyroCfg.tempScale ?? 260);
    return (p * effTemp) / 200;
}

/**
 * 计算闪电链每跳伤害保持系数（修复旧版 level>=11 时 decayFactor>=1.0 指数爆炸缺陷）
 */
export function calcLightningChainDecay(level = 1, extraBonus = 0, softCapsOverride = null) {
    const lightCfg = (CONFIG && CONFIG.mechanics && CONFIG.mechanics.lightning) || {};
    const scLight = (_readSoftCaps(softCapsOverride).elements && _readSoftCaps(softCapsOverride).elements.lightning) || {};
    const effLevel = calcElementalSoftLayer('lightning', level, softCapsOverride);
    const base = lightCfg.damageDecayBase ?? 0.45;
    const perLevel = lightCfg.damageDecayPerLevel ?? 0.05;
    const maxBase = scLight.maxDecayFactor ?? lightCfg.maxDecayFactor ?? 0.82;
    const maxWithBonus = scLight.maxDecayFactorWithBonus ?? lightCfg.maxDecayFactorWithBonus ?? 0.88;
    const clampedBase = Math.min(maxBase, base + perLevel * effLevel);
    const bonus = Math.max(0, Number(extraBonus) || 0);
    return bonus > 0 ? Math.min(maxWithBonus, clampedBase + bonus) : clampedBase;
}

/**
 * 计算持续高频激光照射（1 + extraShots 次脉冲）的单脉冲伤害防爆缩放系数
 */
export function calcLaserContinuousTickScale(multicast = 0, softCapsOverride = null) {
    const extraShots = Math.max(0, Math.floor(Number(multicast) || 0));
    const totalPulses = 1 + extraShots;
    const scLaser = (_readSoftCaps(softCapsOverride).elements && _readSoftCaps(softCapsOverride).elements.laser) || {};
    const effectivePulses = 1 + softCapLog(extraShots, scLaser.multicastTickKnee ?? 2, scLaser.multicastTickScale ?? 2.5);
    const perPulseDamageScale = Math.min(1.0, effectivePulses / totalPulses);
    return { extraShots, totalPulses, effectivePulses, perPulseDamageScale };
}

/**
 * 计算倍率熔炉高阶合成的递减增益（T1 100%，T2 85%，T3 70%，高存量平滑收敛，单次封顶）
 */
export function calcPlinkoFusionDampenedGain(attrKey, existingLayers = 0, rawGain = 0, targetTier = 1, softCapsOverride = null) {
    const gain = Math.max(0, Number(rawGain) || 0);
    if (gain <= 0) return 0;
    const pf = _readSoftCaps(softCapsOverride).plinkoFusion || {};
    const tierArr = Array.isArray(pf.tierRetention) ? pf.tierRetention : [1.0, 0.92, 0.78, 0.62];
    const tierIdx = Math.max(0, Math.min(tierArr.length - 1, Math.floor(Number(targetTier) || 0)));
    const tierMult = tierArr[tierIdx] ?? 1.0;
    const knee = attrKey === 'damage' ? (pf.existingDamageKnee ?? 10) : (pf.existingAttrKnee ?? 6);
    const excessExisting = Math.max(0, (Number(existingLayers) || 0) - knee);
    const decayPerLayer = pf.existingDecayPerLayer ?? 0.08;
    const minEff = pf.minExistingEfficiency ?? 0.45;
    const existingMult = Math.max(minEff, 1 / (1 + excessExisting * decayPerLayer));
    const cap = Math.max(1, Math.floor(pf.maxSingleAttrGainPerFusion ?? 6));
    return Math.min(cap, Math.max(1, Math.round(gain * tierMult * existingMult)));
}

export const PLINKO_ATTR_TO_STAR_DIM = Object.freeze({
    damage: 'firepower',
    multicast: 'firepower',
    bounce: 'ballistics',
    pierce: 'ballistics',
    scatter: 'ballistics',
    laser: 'ballistics',
    pyro: 'elements',
    cryo: 'elements',
    lightning: 'elements',
    venom: 'elements',
});

/**
 * [Ver 16.0] 按三维星级（0..5★）计算属性转换效率：星级越高效率越低，严格单调递减
 */
export function getStarConversionEfficiency(exactStars = 0) {
    const s = Math.max(0, Number(exactStars) || 0);
    if (s <= 1.0) return 1.0;
    if (s <= 2.0) return Math.round((1.0 - (s - 1.0) * 0.48) * 1000) / 1000;
    if (s <= 3.0) return Math.round((0.52 - (s - 2.0) * 0.28) * 1000) / 1000;
    if (s <= 4.0) return Math.round((0.24 - (s - 3.0) * 0.13) * 1000) / 1000;
    if (s <= 5.0) return Math.round((0.11 - (s - 4.0) * 0.06) * 1000) / 1000;
    return 0.03;
}

/**
 * [Ver 16.0] 读取主弹当前三维星级与对应转换效率
 */
export function getRecipeStarEfficiencies(recipe = {}, round = 1) {
    const profile = computeBulletStarProfile(recipe || {}, { round: Math.max(1, Number(round) || 1) });
    const fpStars = profile?.firepower?.exactStars ?? 0;
    const balStars = profile?.ballistics?.exactStars ?? 0;
    const elStars = profile?.elements?.exactStars ?? 0;
    return {
        firepower: { exactStars: fpStars, efficiency: getStarConversionEfficiency(fpStars) },
        ballistics: { exactStars: balStars, efficiency: getStarConversionEfficiency(balStars) },
        elements: { exactStars: elStars, efficiency: getStarConversionEfficiency(elStars) },
    };
}

/**
 * [Ver 16.0] 增量步进星级缩放转换：不限制投料数量与熔炼次数，逐点按当前三维实时星级计算效率
 */
export function calcStarScaledPlinkoGains(primaryRecipe = {}, rawGains = {}, options = {}) {
    const round = Math.max(1, Math.floor(Number(options.round) || 1));
    const simRecipe = { ...(primaryRecipe || {}) };
    simRecipe.damage = Math.max(1, Number(simRecipe.damage) || 1);
    simRecipe.multicast = typeof simRecipe.multicast === 'number'
        ? Math.max(0, Math.floor(simRecipe.multicast))
        : (simRecipe.multicast ? 1 : 0);
    // [Ver 17.2] 深拷贝注入/溢层/专精账本，避免模拟过程污染主弹
    simRecipe._attrInjectProgress = { ...((primaryRecipe && primaryRecipe._attrInjectProgress) || {}) };
    simRecipe._attrOverflow = { ...((primaryRecipe && primaryRecipe._attrOverflow) || {}) };
    simRecipe._condensed = { ...((primaryRecipe && primaryRecipe._condensed) || {}) };
    simRecipe._refinementMastery = { ...((primaryRecipe && primaryRecipe._refinementMastery) || {}) };
    // [Ver 17.1] 单层特殊属性：laser / overcharge / echo 永远不得累加到第 2 层
    clampSingleLayerSpecials(simRecipe);

    const dimensionEfficienciesBefore = getRecipeStarEfficiencies(simRecipe, round);
    const queues = [];
    for (const [key, val] of Object.entries(rawGains || {})) {
        const count = options.targetTier == null
            ? Math.max(0, Math.floor(Number(val) || 0))
            : calcPlinkoFusionDampenedGain(key, simRecipe[key], val, options.targetTier, options.softCaps);
        if (count > 0) queues.push({ key, remaining: count });
    }

    const steps = [];
    let hasMore = true;
    while (hasMore) {
        hasMore = false;
        for (const q of queues) {
            if (q.remaining > 0) {
                steps.push(q.key);
                q.remaining -= 1;
                if (q.remaining > 0) hasMore = true;
            }
        }
    }

    const maxSingleAttrGain = Math.max(1, Number(_readSoftCaps(options?.softCaps)?.plinkoFusion?.maxSingleAttrGainPerFusion) || 6);
    const bucket = {};
    const effectiveGains = {};
    for (const stepAttr of steps) {
        // [Ver 17.1] 单层特殊属性已满（=1）时，溢出的激光/超载/回响珠友好转化为 +1 伤害，避免白捡
        const singleCapped = SINGLE_LAYER_SPECIAL_SET.has(stepAttr)
            && (readSingleLayerSpecial(simRecipe, stepAttr) >= 1 || (effectiveGains[stepAttr] || 0) >= 1);
        const attr = singleCapped ? 'damage' : stepAttr;
        if ((effectiveGains[attr] || 0) >= maxSingleAttrGain) continue;
        const dimKey = PLINKO_ATTR_TO_STAR_DIM[attr] || 'firepower';
        const profile = computeBulletStarProfile(simRecipe, { round });
        const exactStars = profile?.[dimKey]?.exactStars ?? 0;
        const eff = getStarConversionEfficiency(exactStars);
        bucket[attr] = (bucket[attr] || 0) + eff;
        if (bucket[attr] >= 1) {
            const remainingCap = Math.max(0, maxSingleAttrGain - (effectiveGains[attr] || 0));
            const granted = Math.min(remainingCap, Math.floor(bucket[attr]));
            if (granted <= 0) continue;
            bucket[attr] -= granted;
            // [Ver 17.2] 走 50 层阶梯注入：1/2/3/5 点升 1 层，余数进 _attrInjectProgress，满 50 层进 _attrOverflow
            const injected = injectAttributeLayers(simRecipe, attr, granted);
            if (injected.addedLayers > 0) {
                effectiveGains[attr] = (effectiveGains[attr] || 0) + injected.addedLayers;
            }
        }
    }

    for (const q of queues) {
        if ((effectiveGains[q.key] || 0) > 0) continue;
        if (SINGLE_LAYER_SPECIAL_SET.has(q.key) && (Number(simRecipe[q.key]) || 0) >= 1) continue;
        const dimKey = PLINKO_ATTR_TO_STAR_DIM[q.key] || 'firepower';
        const profile = computeBulletStarProfile(simRecipe, { round });
        const exactStars = profile?.[dimKey]?.exactStars ?? 0;
        if (exactStars < 4.95 || (bucket[q.key] || 0) >= 0.30 || (rawGains[q.key] || 0) >= 2) {
            const injected = injectAttributeLayers(simRecipe, q.key, 1);
            if (injected.addedLayers > 0) effectiveGains[q.key] = 1;
        }
    }

    clampSingleLayerSpecials(simRecipe);
    const dimensionEfficienciesAfter = getRecipeStarEfficiencies(simRecipe, round);
    return {
        effectiveGains,
        dimensionEfficienciesBefore,
        dimensionEfficienciesAfter,
        injectProgress: { ...(simRecipe._attrInjectProgress || {}) },
        overflowGains: { ...(simRecipe._attrOverflow || {}) },
    };
}

/**
 * 统一入口：应用 V12 软上限计算单次命中最终基础伤害（供 combat_system / 模拟器调用）
 */
export function calcV12HitDamage(rawDamage, recipe = {}, options = {}) {
    const dmg = Math.max(0, Number(rawDamage) || 0);
    if (dmg <= 0) return 0;
    const softCaps = options.softCaps || null;
    const r = recipe && typeof recipe === 'object' ? recipe : {};
    const scaling = computeAttrScalingProfile(r);

    let out = calcEffectiveBaseDamage(dmg, softCaps);
    // [Ver 17.2] 精炼专精不再提供纯数值倍率（getCondensedMultiplier 恒为 1），保留调用以示兼容
    out *= Math.max(1, getCondensedMultiplier(r, 'damage'));
    if (options.bouncesUsed > 0) {
        const perks = scaling.perks || resolveBulletAttrPerks(r);
        const decayReduction = Math.max(
            Math.max(0, Number(options.bounceDecayReduction) || 0),
            Math.max(0, Number(perks.bounce?.bounceDecayReduction) || 0)
        );
        out *= calcBounceDamageMultiplier(options.bouncesUsed, decayReduction, softCaps);
        out *= 1 + Math.max(0, Number(perks.bounce?.bounceDmgBonus) || 0);
    }

    // 百层缩放：先按「物理封顶后」的层数计算连乘防爆，再补回「溢层化能」倍率，
    // 避免 100 层散射/弹跳被 DDA 防爆公式压成 0.18 罚乘。
    const physical = {
        ...r,
        scatter: Math.min(Math.max(0, Number(r.scatter) || 0), PHYSICAL_ATTR_CAPS.scatterCopies * 5),
        multicast: Math.min(Math.max(0, Number(r.multicast) || 0), PHYSICAL_ATTR_CAPS.multicastShots - 1),
        pierce: Math.min(Math.max(0, Number(r.pierce) || 0), PHYSICAL_ATTR_CAPS.pierce),
        bounce: Math.min(Math.max(0, Number(r.bounce) || 0), PHYSICAL_ATTR_CAPS.bounce),
    };
    const { shotDamageScale } = calcShotSynergyDampener(physical, softCaps);
    out *= shotDamageScale;
    out *= Math.max(1, Number(scaling.scatter?.damageMult) || 1);
    out *= Math.max(1, Number(scaling.multicast?.damageMult) || 1);
    out *= Math.max(1, Number(scaling.pierce?.damageMult) || 1);
    out *= Math.max(1, Number(scaling.bounce?.damageMult) || 1);

    // [Ver 17.2] 分阶专属强化：穿透/散射/弹跳的伤害词条（符文共鸣已取消）
    const perks = scaling.perks || resolveBulletAttrPerks(r);
    if ((Number(r.pierce) || 0) > 0) out *= 1 + Math.max(0, Number(perks.pierce?.pierceDmgBonus) || 0);
    if ((Number(r.scatter) || 0) > 0) out *= Math.max(1, Number(perks.scatter?.scatterMultiplier) || 1);

    if (scaling.specials?.laser?.active && options.isContinuousLaserTick) {
        out *= calcLaserContinuousTickScale(physical.multicast, softCaps).perPulseDamageScale;
    }
    return Math.max(dmg >= 1 ? 1 : dmg, out);
}

/**
 * 计算指定回合的基准普通敌人血量（与 spawn_system.js + openingEnemyHpCaps 口径一致）
 */
export function calcRoundBaseEnemyHp(round = 1, balanceOverride = null) {
    const b = balanceOverride || (CONFIG && CONFIG.balance) || {};
    const r = Math.max(1, Math.floor(Number(round) || 1));
    const cap = b.openingEnemyHpCaps && b.openingEnemyHpCaps[r];
    if (Number.isFinite(cap) && cap > 0) return Math.floor(cap);
    const baseHp = b.enemyBaseHp ?? 17;
    const perRound = b.enemyHpPerRound ?? 4.3;
    const exp = b.hpExponent ?? 1.088;
    const expFactor = Math.pow(exp, Math.max(0, r - 5));
    return Math.max(1, Math.floor((baseHp + r * perRound) * expFactor));
}

/**
 * [Ver 16.0] 100 关战役分段缓坡基础血量：
 * - standard_20f 与 R1–R20 逐位恒等 calcRoundBaseEnemyHp
 * - campaign_100f / endless_101+ 从 R21 起分段平滑递减指数（保持单调递增、消除 344× 剪刀差）
 */
export function calcCampaignRoundBaseEnemyHp(round = 1, campaignMode = 'standard_20f', balanceOverride = null) {
    const r = Math.max(1, Math.floor(Number(round) || 1));
    if (campaignMode !== 'campaign_100f' && campaignMode !== 'endless_101+') {
        return calcRoundBaseEnemyHp(r, balanceOverride);
    }
    if (r <= 20) return calcRoundBaseEnemyHp(r, balanceOverride);

    const b = balanceOverride || (CONFIG && CONFIG.balance) || {};
    const baseHp = b.enemyBaseHp ?? 17;
    const perRound = b.enemyHpPerRound ?? 4.3;
    // Piecewise continuous exponent compounding from R20 upward
    // R20 基准提高后，分段放缓，保留百层战役的终点血量预算。
    const brackets = [
        { from: 21, to: 40, exp: 1.039 },
        { from: 41, to: 60, exp: 1.032 },
        { from: 61, to: 80, exp: 1.026 },
        { from: 81, to: 100, exp: 1.022 },
        { from: 101, to: 99999, exp: 1.025 },
    ];
    let expFactor = Math.pow(b.hpExponent ?? 1.088, 15); // R20 = 5 + 15 rounds
    for (const seg of brackets) {
        if (r < seg.from) break;
        const steps = Math.min(r, seg.to) - seg.from + 1;
        expFactor *= Math.pow(seg.exp, Math.max(0, steps));
    }
    return Math.max(1, Math.floor((baseHp + r * perRound) * expFactor));
}

// ═══════════════════════════════════════════════════════════════════════════
// [v15.4] CBL（Compound Burst Layer）五层复利 · 纯函数
//
// 唯一事实源：CONFIG.balance.v154Compound（节点表、capMax、Upc、安全阀）。
// 本文件不重复硬编码任何 cap / 血量 / Boss 倍数数值；公式与
// docs/design/v154/03_combat_1m_calc.mjs 逐位一致（parity 由
// tests/validate_v154_compound_burst.mjs 断言）。
//
// 约定：
//  - `depth` 为回合深度 d（用于对数爬坡与节点插值），`tau` ∈ {0,1,2,3} 为构筑档。
//  - 任何输入为 NaN / ±Infinity / 负数 / 字符串 / 对象时退化为恒等（层倍率 1、H=1、伤害安全值），
//    绝不让非有限值流进 enemy.takeDamage。
//  - `enabled=false` 时全部退化为 V15.3 行为：层倍率 ≡ 1、HP_c ≡ calcRoundBaseEnemyHp、
//    Boss 倍数 ≡ CONFIG.balance.v154Compound.boss.mult。
//  - 唯一层算子：硬钳 `M = min(max(1, U), cap(d), Upc(d))`（03 B-2/B-3，唯一 SSOT）。
// ═══════════════════════════════════════════════════════════════════════════

/** 参与复利的四层（vuln 走破绽专用函数） */
const COMPOUND_MULT_LAYER_KEYS = Object.freeze(['pin', 'cat', 'rxn', 'od']);
/** 层键兼容别名（仅解析用，UI 不得自定义第三个名字） */
const COMPOUND_LAYER_ALIASES = Object.freeze({ pinboard: 'pin', skillCatalyst: 'cat' });

function _compoundConfig(configOverride = null) {
    const cfg = configOverride && typeof configOverride === 'object'
        ? configOverride
        : (CONFIG && CONFIG.balance && CONFIG.balance.v154Compound);
    return cfg && typeof cfg === 'object' ? cfg : null;
}

function _compoundNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function _compoundLayerKey(key) {
    const k = typeof key === 'string' ? key : '';
    return COMPOUND_LAYER_ALIASES[k] || k;
}

function _compoundEnabled(cfg) {
    return !!cfg && cfg.enabled !== false;
}

/** τ 量化到 0..3（非有限 → 0） */
function _compoundTauIndex(tau) {
    return Math.max(0, Math.min(3, Math.floor(_compoundNum(tau, 0))));
}

/**
 * 节点对数线性插值：knots = [[x, v0, v1, ...], ...]（x 升序），取第 col 列。
 * x 低于首节点 → 首值；高于末节点 → 末值。
 */
function _compoundInterpLogLinear(knots, x, col, fallback = 1) {
    if (!Array.isArray(knots) || knots.length === 0) return fallback;
    const xAt = (row) => _compoundNum(Array.isArray(row) ? row[0] : NaN, NaN);
    const vAt = (row) => Math.max(1e-9, _compoundNum(Array.isArray(row) ? row[col] : NaN, fallback));
    const first = knots[0];
    const last = knots[knots.length - 1];
    if (x <= xAt(first)) return vAt(first);
    if (x >= xAt(last)) return vAt(last);
    for (let i = 1; i < knots.length; i++) {
        const x1 = xAt(knots[i]);
        if (!(x1 > xAt(knots[i - 1]))) continue;
        if (x <= x1) {
            const x0 = xAt(knots[i - 1]);
            const t = (x - x0) / (x1 - x0);
            const a = vAt(knots[i - 1]);
            const b = vAt(knots[i]);
            return Math.exp(Math.log(a) * (1 - t) + Math.log(b) * t);
        }
    }
    return vAt(last);
}

/**
 * 深度爬坡 s(d)：d ≤ gateStartDepth ⇒ 0（全层 1.00）；之后对数爬坡 ^rampPow，末端软上限收敛。
 * @returns {number} s ∈ [0, ~1]，有限且 ≥0
 */
export function calcCompoundDepthRamp(depth = 1, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    if (!_compoundEnabled(cfg)) return 0;
    const d = _compoundNum(depth, 1);
    const gate = _compoundNum(cfg.gateStartDepth, 0);
    if (d <= gate) return 0;
    const rho = Math.max(1e-6, _compoundNum(cfg.rampRho, 20));
    const ref = Math.max(gate + 1e-6, _compoundNum(cfg.rampRefDepth, 100));
    const raw = Math.log1p((d - gate) / rho) / Math.log1p((ref - gate) / rho);
    const ramp = Math.pow(softCapHyperbolic(raw, 1.0, _compoundNum(cfg.endlessSoftCap, 1.25)), _compoundNum(cfg.rampPow, 1.5));
    return Number.isFinite(ramp) && ramp > 0 ? ramp : 0;
}

/**
 * 层爬坡上限 cap_k(d) = 1 + (capMax_k − 1)·s(d)。d ≤ 5 恒 1。
 */
export function calcCompoundLayerCap(key, depth = 1, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const k = _compoundLayerKey(key);
    const layer = cfg && cfg.layers && cfg.layers[k];
    const capMax = _compoundNum(layer && layer.capMax, 1);
    if (!(capMax > 1)) return 1;
    const cap = 1 + (capMax - 1) * calcCompoundDepthRamp(depth, cfg);
    return Number.isFinite(cap) && cap >= 1 ? cap : 1;
}

/**
 * 生产方硬上限 Upc_k(d)（只降不升，全部来自 01/02/03 的实测供给曲线）：
 *  - pin：01 §5.3 p95 曲线（节点间对数线性）
 *  - cat：02 §4.4 深度参考阶梯
 *  - rxn：1 + perStep × maxSteps
 *  - od ：1 + perResonance × resonanceCap
 *  - vuln：地板 × (1 + perMatchedAttr × 2)
 */
export function calcCompoundUpc(key, depth = 1, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const k = _compoundLayerKey(key);
    const layer = cfg && cfg.layers && cfg.layers[k];
    if (!layer) return 1;
    const d = Math.max(1, _compoundNum(depth, 1));
    let out = 1;
    if (k === 'pin') {
        out = _compoundInterpLogLinear(layer.upcKnots, d, 1, 1);
    } else if (k === 'cat') {
        const steps = Array.isArray(layer.upcSteps) ? layer.upcSteps : [];
        for (const step of steps) {
            const maxDepth = Array.isArray(step) ? step[0] : null;
            if (maxDepth === null || maxDepth === undefined || d <= _compoundNum(maxDepth, Infinity)) {
                out = _compoundNum(Array.isArray(step) ? step[1] : NaN, 1);
                break;
            }
        }
    } else if (k === 'rxn') {
        out = 1 + _compoundNum(layer.perStep, 0) * Math.max(0, _compoundNum(layer.maxSteps, 0));
    } else if (k === 'od') {
        out = 1 + _compoundNum(layer.perResonance, 0) * Math.max(0, _compoundNum(layer.resonanceCap, 0));
    } else if (k === 'vuln') {
        out = _compoundNum(layer.floor, 1) * (1 + _compoundNum(layer.perMatchedAttr, 0) * 2);
    }
    return Number.isFinite(out) && out >= 1 ? out : 1;
}

/**
 * 有效上限 effCap_k(d) = min(cap_k(d), Upc_k(d))。
 */
export function calcCompoundEffectiveCap(key, depth = 1, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const k = _compoundLayerKey(key);
    if (!cfg || !cfg.layers || !cfg.layers[k]) return 1;
    const eff = Math.min(calcCompoundLayerCap(k, depth, cfg), calcCompoundUpc(k, depth, cfg));
    return Number.isFinite(eff) && eff >= 1 ? eff : 1;
}

/**
 * 唯一层算子（硬钳）：M_k = min(max(1, U_k), effCap_k(d))。
 * @param {string} key - 'pin' | 'cat' | 'rxn' | 'od'（别名兼容）
 * @param {number} depth - 回合深度
 * @param {number} upstreamMult - 上游字段 U_k（如 game.pinboardResonanceSnapshot）
 * @returns {number} 有限且 ≥1 的层倍率
 */
export function calcCompoundLayerMult(key, depth = 1, upstreamMult = 1, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const k = _compoundLayerKey(key);
    if (!_compoundEnabled(cfg) || !COMPOUND_MULT_LAYER_KEYS.includes(k)) return 1;
    const u = _compoundNum(upstreamMult, 1);
    if (!(u > 1)) return 1;
    const out = Math.min(u, calcCompoundEffectiveCap(k, _compoundNum(depth, 1), cfg));
    return Number.isFinite(out) && out >= 1 ? out : 1;
}

/**
 * 破绽层（替换既有 exposedDamageMult，不叠乘）：未暴露 = 1；
 * 暴露 = max(floor, min(cap_vuln(d), floor·(1 + perMatchedAttr·m)))，m ∈ {0,1,2}。
 */
export function calcCompoundVulnMult(depth = 1, exposed = false, matchedAttrs = 0, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const layer = cfg && cfg.layers && cfg.layers.vuln;
    const floor = _compoundNum(layer && layer.floor, 1.25);
    if (exposed !== true) return 1;
    if (!_compoundEnabled(cfg)) return floor;
    const m = Math.max(0, Math.min(2, _compoundNum(matchedAttrs, 0)));
    const upc = floor * (1 + _compoundNum(layer.perMatchedAttr, 0) * m);
    const out = Math.max(floor, Math.min(calcCompoundLayerCap('vuln', _compoundNum(depth, 1), cfg), upc));
    return Number.isFinite(out) && out >= 1 ? out : floor;
}

/**
 * 构筑档血量系数 H(d, τ)：τ0 恒 1（与 V15.3 逐位相同，永不比旧版更难）；τ1–τ3 节点对数线性。
 */
export function calcCompoundHpScale(depth = 1, tau = 3, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    if (!_compoundEnabled(cfg)) return 1;
    const dd = _compoundNum(depth, 1);
    if (dd <= _compoundNum(cfg.gateStartDepth, 0)) return 1;
    const t = _compoundTauIndex(tau);
    if (t === 0) return 1;
    const out = _compoundInterpLogLinear(cfg.hpKnots, dd, t + 1, 1);
    return Number.isFinite(out) && out > 0 ? out : 1;
}

/**
 * 复合回合血量 HP_c(d, τ) = floor(calcRoundBaseEnemyHp(d) · H(d, τ))，安全阀 hpCeilAbs。
 * calcRoundBaseEnemyHp 保持原样（V15.3 基线不动）。
 */
export function calcCompoundRoundEnemyHp(depth = 1, tau = 3, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const dd = Math.max(1, Math.floor(_compoundNum(depth, 1)));
    const base = calcRoundBaseEnemyHp(dd);
    if (!cfg) return base;
    const hp = Math.floor(base * calcCompoundHpScale(dd, tau, cfg));
    const ceil = _compoundNum(cfg.hpCeilAbs, 1e12);
    return Math.max(1, Math.min(ceil, Number.isFinite(hp) ? hp : base));
}

/**
 * 首领倍率按深度与构筑档查表，未启用复利时保留旧倍率。
 */
export function calcCompoundBossMult(depth = 1, tau = 3, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const boss = cfg && cfg.boss;
    const legacy = _compoundNum(boss && boss.mult, 1);
    if (!_compoundEnabled(cfg) || !boss) return legacy;
    const dd = _compoundNum(depth, 1);
    const t = _compoundTauIndex(tau);
    if (dd <= _compoundNum(cfg.gateStartDepth, 0)) return legacy;
    const out = _compoundInterpLogLinear(boss.multKnots, dd, t + 1, legacy);
    return Number.isFinite(out) && out > 0 ? out : legacy;
}

/** 兼容 03 B.9 的命名别名 `calcBossHpMult(d,τ)` */
export function calcBossHpMult(depth = 1, tau = 3, configOverride = null) {
    return calcCompoundBossMult(depth, tau, configOverride);
}

/** Boss 血量 = BM(d,τ) × HP_c(d,τ) */
export function calcCompoundBossHp(depth = 1, tau = 3, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    return calcCompoundBossMult(depth, tau, cfg) * calcCompoundRoundEnemyHp(depth, tau, cfg);
}

// 固定首领生命值。仅在入场时用上一匣单体火力校准一次，换弹和破绽的收益不会被实时抵消。
// 不用清场总伤替代单体火力，否则群攻流会被重复惩罚。
export function calcBossVolleyScale(round, hp, previousMagazine) {
    const boss = CONFIG.balance.v154Compound.boss;
    let volley = 0;
    for (const shot of previousMagazine || []) {
        if (shot && !shot._isMirrorPhantom && !shot._workshopTemporary) {
            volley += estimateRecipeExpectedShotDamage(shot, { targetsInWave: 1 });
        }
    }
    if (!Number.isFinite(volley) || volley <= 0 || !(hp > 0)) return 1;
    const min = round === 5 ? boss.openingMinVolleys : boss.minVolleys;
    const effectiveHp = Math.max(min * volley, Math.min(hp, boss.maxVolleys * volley));
    return Math.max(0.2, Math.min(3, hp / effectiveHp));
}

/**
 * 单发安全阀 clampHit = round(min(hitCeilAbs, hitCeilMult · HP_c(d,τ), max(0, x)))。
 * 非有限输入 → 0；不做单发 1M 承诺。
 */
export function clampCompoundHit(x, depth = 1, tau = 3, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const v = _compoundNum(x, 0);
    if (!cfg) return Math.round(Math.max(0, v));
    const hp = calcCompoundRoundEnemyHp(depth, tau, cfg);
    const cap = Math.min(_compoundNum(cfg.hitCeilAbs, 1e12), _compoundNum(cfg.hitCeilMult, 40) * hp);
    return Math.round(Math.min(cap, Math.max(0, v)));
}

/**
 * 层填充率（§B.2.5「层填充率几何均值」）：fill_k = (M_k − 1) / (cap_k − 1)，四层取几何均值。
 * @param {object} multMap - { pin, cat, rxn, od } 实际层倍率
 * @param {object|null} caps - 可选的 cap 覆盖（缺省按 depth 现算）
 * @returns {number} fill ∈ [0, 1]
 */
export function calcCompoundFill(multMap, caps = null, depth = 1, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    let logSum = 0;
    let count = 0;
    for (const k of COMPOUND_MULT_LAYER_KEYS) {
        const cap = Math.max(1, _compoundNum(caps && caps[k] != null ? caps[k] : calcCompoundLayerCap(k, depth, cfg), 1));
        if (!(cap > 1)) continue;
        const m = _compoundNum(multMap && multMap[k], 1);
        const fill = Math.max(0, Math.min(1, (Math.min(Math.max(m, 1), cap) - 1) / (cap - 1)));
        if (fill <= 0) return 0;          // 几何均值：任一维为 0 → 0
        logSum += Math.log(fill);
        count += 1;
    }
    if (count === 0) return 0;
    const fill = Math.exp(logSum / count);
    return Number.isFinite(fill) ? Math.max(0, Math.min(1, fill)) : 0;
}

/**
 * 填充率 → 构筑档 τ（量化 + 每波最多变 tierStepPerWave 档；降档需连续 tierDowngradeWaves 波，由调用方记账）。
 */
export function calcCompoundTau(fill, prevTau = 0, configOverride = null) {
    const cfg = _compoundConfig(configOverride);
    const tiers = cfg && Array.isArray(cfg.buildTiers) ? cfg.buildTiers : null;
    if (!tiers || tiers.length === 0) return 0;
    const f = Math.max(0, Math.min(1, _compoundNum(fill, 0)));
    let want = tiers.length - 1;
    for (let i = 0; i < tiers.length; i++) {
        const maxFill = _compoundNum(tiers[i] && tiers[i].maxFill, 1.01);
        if (f < maxFill) { want = i; break; }
    }
    const prev = _compoundTauIndex(prevTau);
    const step = Math.max(0, Math.floor(_compoundNum(cfg.tierStepPerWave, 1)));
    return Math.max(prev - step, Math.min(prev + step, want));
}

/**
 * 评估当前伤害事件是否满足 Ver 12.0 慢动作触发门槛（供 combat_system / game_system / damage_calc 共用）
 *
 * [v15.4] 新增 `hpScale`：传入 calcCompoundHpScale(d, τ) 让慢动作门槛与复合血量同步上调，
 * 默认 1 → 旧路径逐位不变（validate_v151_scoring_scale 6/6 保持）。
 */
export function evaluateSlowMotionGate({
    damage = 0,
    burstDamage = null,
    targetMaxHp = null,
    round = 1,
    now = (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    lastSlowMoAt = 0,
    isBreakOrSpecial = false,
    isBurstWindow = false,
    refineFormationBypass = false,
    options = null,
    configOverride = null,
    // [v15.4] 复合血量系数：门槛与 HP_c(d,τ) 同步上调；默认 1 → 旧路径逐位不变
    hpScale = 1,
} = {}) {
    const smCfg = configOverride
        || (_readV12Funnel().slowMotion)
        || (CONFIG && CONFIG.mechanics && CONFIG.mechanics.slow_motion)
        || {};
    const minAbsoluteDamage = Math.max(1, Number(smCfg.minAbsoluteDamage ?? smCfg.minThreshold ?? 12));
    const minTargetMaxHp = Math.max(1, Number(smCfg.minTargetMaxHp ?? 10));
    const cooldownMs = Math.max(0, Number(smCfg.cooldownMs ?? 2200));
    const baseRoundHp = calcRoundBaseEnemyHp(round);
    const hpScaleValue = Number(hpScale);
    const effectiveHpScale = Number.isFinite(hpScaleValue) && hpScaleValue > 0 ? hpScaleValue : 1;
    const roundBaseHp = effectiveHpScale === 1
        ? baseRoundHp
        : Math.max(1, Math.round(baseRoundHp * effectiveHpScale));
    const ratio = isBurstWindow
        ? Number(smCfg.burstRoundHpRatio ?? 1.45)
        : Number(smCfg.minRoundHpRatio ?? 0.65);
    const minDamageThreshold = Math.max(minAbsoluteDamage, Math.round(roundBaseHp * ratio));

    // [Ver 13.1] 精炼首成阵 / Ⅲ 阶爆发 / 满阶高光独立放行开关（跳过普通 12 伤/血量占比门槛与普通 2200ms 冷却）
    if (refineFormationBypass === true || options?.refineFormationBypass === true) {
        return {
            allowed: true,
            reason: 'refine_formation_bypass',
            bypassCooldown: true,
            consumeNormalCooldown: false,
            minDamageThreshold,
            minTargetMaxHp,
            cooldownMs,
            roundBaseHp,
        };
    }

    if (isBreakOrSpecial && smCfg.allowBossBreakBypass !== false) {
        return {
            allowed: true,
            reason: 'boss_break_bypass',
            minDamageThreshold,
            minTargetMaxHp,
            cooldownMs,
            roundBaseHp,
        };
    }

    const effectiveDamage = isBurstWindow
        ? Number(burstDamage !== null && burstDamage !== undefined ? burstDamage : damage)
        : Number(damage);

    if (!Number.isFinite(effectiveDamage) || effectiveDamage < minDamageThreshold) {
        return {
            allowed: false,
            reason: 'below_damage_floor',
            minDamageThreshold,
            minTargetMaxHp,
            cooldownMs,
            roundBaseHp,
        };
    }

    if (targetMaxHp !== null && targetMaxHp !== undefined && Number(targetMaxHp) < minTargetMaxHp) {
        return {
            allowed: false,
            reason: 'low_hp_target',
            minDamageThreshold,
            minTargetMaxHp,
            cooldownMs,
            roundBaseHp,
        };
    }

    if ((now - (Number(lastSlowMoAt) || 0)) < cooldownMs) {
        return {
            allowed: false,
            reason: 'cooldown',
            minDamageThreshold,
            minTargetMaxHp,
            cooldownMs,
            roundBaseHp,
        };
    }

    return {
        allowed: true,
        reason: 'ok',
        minDamageThreshold,
        minTargetMaxHp,
        cooldownMs,
        roundBaseHp,
    };
}

/**
 * 估算单发弹药配方在 V12 软上限下的综合期望伤害（用于 DDA 与 20 回合平衡模拟器）
 */
export function estimateRecipeExpectedShotDamage(recipe = {}, context = {}) {
    if (!recipe) return 0;
    const softCaps = context.softCaps || null;
    const targetsInWave = Math.max(1, Number(context.targetsInWave) || 4);
    const avgEnemyTemp = Number(context.avgEnemyTemp) || 0;
    // [Ver 17.1] 百层缩放：DDA 必须看到「物理封顶 + 溢层化能 + 浓缩倍率」，否则玩家变强只会被暗中刷血
    const scaling = computeAttrScalingProfile(recipe);
    const baseDmg = calcEffectiveBaseDamage(Math.max(1, Number(recipe.damage) || 1), softCaps)
        * Math.max(1, Number(scaling.damage?.damageMult) || 1);
    const extraMulticast = Math.max(0, Math.floor(Number(scaling.multicast?.actualExtraShots) || 0));
    const scatter = Math.max(0, Number(scaling.scatter?.raw) || 0);
    const bounce = Math.max(0, Math.floor(Number(scaling.bounce?.effectiveBounces) || 0));
    const pierce = Math.max(0, Math.floor(Number(scaling.pierce?.effectivePierces) || 0));
    const isLaser = !!scaling.specials?.laser?.active;
    const { shotDamageScale } = calcShotSynergyDampener({
        ...recipe,
        multicast: extraMulticast,
        scatter: Math.min(PHYSICAL_ATTR_CAPS.scatterCopies * 5, scatter),
        bounce,
        pierce,
    }, softCaps);
    const perks = scaling.perks || resolveBulletAttrPerks(recipe);

    let directExpected = 0;
    if (isLaser) {
        const { totalPulses, perPulseDamageScale } = calcLaserContinuousTickScale(extraMulticast, softCaps);
        // 激光为单层特殊属性：层数严格 1，宽度/线伤由 damage + 浓缩阶提供
        const laserLayers = calcElementalSoftLayer('laser', 1, softCaps);
        const lineTargets = Math.min(targetsInWave, 1.8 + 0.35 * Math.min(4, pierce) + 0.15 * laserLayers);
        const maxRefractions = (_readSoftCaps(softCaps).elements?.laser?.maxRefractions) ?? 14;
        const refChance = Math.min(0.8, 0.30 + 0.05 * bounce);
        const expectedRefractions = Math.min(maxRefractions, bounce * refChance * 0.85);
        const refractionMult = 1 + expectedRefractions * 0.65;
        directExpected = baseDmg * shotDamageScale * totalPulses * perPulseDamageScale * lineTargets * refractionMult
            * Math.max(1, Number(scaling.bounce?.damageMult) || 1)
            * Math.max(1, Number(scaling.pierce?.damageMult) || 1);
    } else {
        // 主弹 + 散射副弹（20%/层：每 5 层 1 枚满副弹 + 最多 1 枚偏副弹）
        // [Ver 17.2] 副弹按真实伤害缩放折算并保留 50% 命中折扣：满副弹 0.9、
        // 偏副弹 partialScale（0.56 + 0.34 × share）——与 getScatterScale / spawn_system 同源。
        // 不能沿用 17.1「半伤副弹 = 0.25」的旧权重，否则 20%/层 的散射收益会被低估一半以上。
        const scatterChildScale = 0.5 * (
            scaling.scatter.full * 0.9
            + (scaling.scatter.partialCount ? (scaling.scatter.partialScale || 0.7) : 0)
        );
        const projMult = (1 + scatterChildScale)
            * Math.max(1, Number(scaling.scatter?.damageMult) || 1)
            * Math.max(1, Number(perks.scatter?.scatterMultiplier) || 1);
        // 分阶弹射/穿透增伤与 live combat_system 同源（只作用于对应命中的追加段）
        const bounceDmgBonus = Math.max(0, Number(perks.bounce?.bounceDmgBonus) || 0);
        const pierceDmgBonus = Math.max(0, Number(perks.pierce?.pierceDmgBonus) || 0);
        let bounceHitsSum = 1.0;
        const effectiveBounces = Math.min(bounce, 12);
        for (let b = 1; b <= effectiveBounces; b++) {
            bounceHitsSum += calcBounceDamageMultiplier(b, context.bounceDecayReduction || 0, softCaps) * 0.72 * (1 + bounceDmgBonus);
        }
        let pierceHitsSum = 0;
        const effectivePierces = Math.min(pierce, targetsInWave);
        for (let p = 1; p <= effectivePierces; p++) {
            pierceHitsSum += Math.max(0.15, Math.pow(0.65, p)) * 0.85 * (1 + pierceDmgBonus);
        }
        directExpected = baseDmg * shotDamageScale * (1 + extraMulticast) * projMult * (bounceHitsSum + pierceHitsSum)
            * Math.max(1, Number(scaling.multicast?.damageMult) || 1)
            * Math.max(1, Number(scaling.bounce?.damageMult) || 1)
            * Math.max(1, Number(scaling.pierce?.damageMult) || 1);
    }

    // 元素附加收益（均应用 V12 软上限）
    let elementalBonus = 0;
    const hitEvents = Math.max(1, (1 + extraMulticast) * (1 + 0.45 * bounce + 0.4 * pierce + 0.25 * Math.min(PHYSICAL_ATTR_CAPS.scatterCopies * 5, scatter)));
    if ((recipe.pyro || 0) > 0) {
        const effPyro = calcElementalSoftLayer('pyro', recipe.pyro, softCaps);
        const estTemp = avgEnemyTemp + effPyro * (CONFIG?.balance?.pyroAmount ?? 0.5) * Math.min(12, hitEvents) * 8;
        const burnPerHit = calcEffectivePyroBurnDamage(recipe.pyro, Math.max(35, estTemp), softCaps);
        elementalBonus += burnPerHit * Math.min(6, hitEvents * 0.55) * Math.max(1, Number(scaling.elements?.pyro?.damageMult) || 1)
            * Math.max(1, Number(perks.pyro?.pyroMultiplier) || 1);
    }
    if ((recipe.cryo || 0) > 0) {
        const effCryo = calcElementalSoftLayer('cryo', recipe.cryo, softCaps);
        // 冰霜控场 + 低温增伤折算
        elementalBonus += directExpected * Math.min(0.28, effCryo * 0.035) * Math.max(1, Number(scaling.elements?.cryo?.damageMult) || 1)
            * Math.max(1, Number(perks.cryo?.cryoMultiplier) || 1);
    }
    if ((recipe.lightning || 0) > 0) {
        const decay = calcLightningChainDecay(recipe.lightning, context.lightningDecayBonus || 0, softCaps);
        const chainProb = Math.min(0.85, (CONFIG?.mechanics?.lightning?.baseChainChance ?? 0.15) + 0.06 * calcElementalSoftLayer('lightning', recipe.lightning, softCaps) + Math.max(0, Number(perks.lightning?.chainChanceBonus) || 0));
        const expectedJumps = Math.min(6, (chainProb / Math.max(0.18, 1 - chainProb * 0.65)) * (targetsInWave > 1 ? 1 : 0));
        const chainSum = expectedJumps > 0 ? (decay * (1 - Math.pow(decay, expectedJumps)) / Math.max(0.1, 1 - decay)) : 0;
        elementalBonus += baseDmg * shotDamageScale * chainSum * Math.min(4, hitEvents * 0.45) * Math.max(1, Number(scaling.elements?.lightning?.damageMult) || 1)
            * Math.max(1, Number(perks.lightning?.lightningMultiplier) || 1);
    }
    if ((recipe.venom || 0) > 0) {
        const appliedPerHit = calcElementalSoftLayer('venom', recipe.venom, softCaps);
        const totalStacks = appliedPerHit * Math.min(5, hitEvents * 0.5);
        const venomCfg = (CONFIG && CONFIG.mechanics && CONFIG.mechanics.venom) || {};
        const lin = venomCfg.linearStacks ?? 30;
        const sqrtScale = venomCfg.overflowSqrtScale ?? 6;
        const effStacks = totalStacks <= lin ? totalStacks : lin + Math.sqrt(totalStacks - lin) * sqrtScale;
        elementalBonus += effStacks * (venomCfg.dotPerStack ?? 0.8) * 1.6 * Math.max(1, Number(scaling.elements?.venom?.damageMult) || 1)
            * Math.max(1, Number(perks.venom?.dotMultiplier) || 1);
    }
    if (recipe.explosive) {
        const splashTargets = Math.min(2.2, Math.max(0, targetsInWave - 1) * 0.55);
        elementalBonus += baseDmg * shotDamageScale * 0.5 * splashTargets * Math.min(4, (1 + extraMulticast) * (1 + 0.25 * bounce));
    }
    if ((recipe.echo || 0) > 0) {
        const effEcho = softCapLog(recipe.echo, 3, 4);
        elementalBonus += directExpected * Math.min(0.32, effEcho * 0.065);
    }

    // [Ver 13.1] 计入 recipe._refine?.forms 8 大超凡形态合理预期收益（封顶 min(damage, 12)，防对 DDA/平衡模拟器隐身）
    let refineBonus = 0;
    const refineForms = recipe._refine && typeof recipe._refine.forms === 'object' ? recipe._refine.forms : null;
    if (refineForms) {
        const cappedDmg = Math.min(12, Math.max(1, Number(recipe.damage) || 1));
        const extraTargets = Math.max(0, targetsInWave - 1);
        const readRank = (key) => {
            const r = Number(refineForms[key]?.rank);
            return Number.isFinite(r) && r > 0 ? Math.min(3, Math.floor(r)) : 0;
        };

        let rawRefineBonus = 0;
        const windRank = readRank('wind');
        if (windRank > 0) {
            rawRefineBonus += cappedDmg * (0.95 * windRank) * Math.min(2.2, 1 + 0.30 * extraTargets);
        }
        const swordRank = readRank('sword');
        if (swordRank > 0) {
            rawRefineBonus += cappedDmg * (0.85 * swordRank + (swordRank >= 3 ? 0.5 : 0)) * Math.min(2.0, 1 + 0.25 * extraTargets);
        }
        const clusterRank = readRank('cluster');
        if (clusterRank > 0) {
            const clusterMult = clusterRank === 1 ? 1.05 : (clusterRank === 2 ? 1.65 : 2.85);
            rawRefineBonus += cappedDmg * clusterMult;
        }
        const solarRank = readRank('solar');
        if (solarRank > 0) {
            rawRefineBonus += cappedDmg * (0.75 * solarRank) * Math.min(2.0, 1 + 0.25 * extraTargets);
        }
        const permafrostRank = readRank('permafrost');
        if (permafrostRank > 0) {
            rawRefineBonus += cappedDmg * (0.65 * permafrostRank) * Math.min(1.8, 1 + 0.20 * extraTargets);
        }
        const teslaRank = readRank('tesla');
        if (teslaRank > 0) {
            rawRefineBonus += cappedDmg * (0.80 * teslaRank) * Math.min(2.2, 1 + 0.30 * extraTargets);
        }
        const plagueRank = readRank('plague');
        if (plagueRank > 0) {
            rawRefineBonus += cappedDmg * (0.75 * plagueRank) * Math.min(2.2, 1 + 0.30 * extraTargets);
        }
        const prismRank = readRank('prism');
        if (prismRank > 0) {
            rawRefineBonus += cappedDmg * (0.90 * prismRank) * Math.min(2.2, 1 + 0.30 * extraTargets);
        }

        if (rawRefineBonus > 0) {
            // 多精炼叠加时温和软收敛，避免多形态并列引起 DDA 血量失真
            refineBonus = softCapLog(rawRefineBonus, cappedDmg * 4.5, cappedDmg * 5.0);
        }
    }

    return directExpected + elementalBonus + refineBonus;
}

/**
 * @namespace DamageCalc
 * @description 伤害计算 mixin，挂载到 Game 实例上使用。
 */
export const DamageCalc = {

    // 暴露给 Game / combat_system 的 V12 防爆与慢动作评估 mixin 入口
    combat_calcV12HitDamage(rawDamage, recipe, options = {}) {
        return calcV12HitDamage(rawDamage, recipe, options);
    },

    combat_evaluateSlowMotionGate(params = {}) {
        return evaluateSlowMotionGate({
            round: this.round || 1,
            lastSlowMoAt: this._lastBigSlowMoAt || 0,
            ...params,
        });
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 1. DDA 评估
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_calculatePlayerExpectedDamage
     * @description 计算玩家当前弹药队列的平均预期伤害 (DDA 核心算法，[v12.0] 对齐防爆软上限与 multicast 语义)。
     *   使用修剪均值 + 离群值过滤，避免极端弹药扭曲评估结果。
     * @returns {number} 平均预期伤害评分
     */
    combat_calculatePlayerExpectedDamage() {
        if (!Array.isArray(this.ammoQueue) || this.ammoQueue.length === 0) return 0;
        const activeCount = Array.isArray(this.enemies)
            ? Math.max(1, this.enemies.filter(e => e && e.active).length)
            : 4;
        // 1. 使用 V12 软上限公式计算每一发弹药的单发期望评分，避免高连乘弹药误导 DDA 拉爆血量
        const scores = this.ammoQueue.map(recipe =>
            estimateRecipeExpectedShotDamage(recipe, { targetsInWave: activeCount })
        );
        // 如果样本太少 (<3)，直接算平均值，不进行统计学剔除
        if (scores.length < 3) {
            return scores.reduce((a, b) => a + b, 0) / scores.length;
        }
        // 2. 排序并去除最高/最低值 (Trimmed Mean)
        scores.sort((a, b) => a - b);
        // 去掉第一个(最低)和最后一个(最高)
        const trimmedScores = scores.slice(1, scores.length - 1);
        // 3. 计算方差和标准差 (Variance Method)
        const n = trimmedScores.length;
        if (n === 0) return 0; // 防止切空
        const mean = trimmedScores.reduce((a, b) => a + b, 0) / n;
        const variance = trimmedScores.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / n;
        const stdDev = Math.sqrt(variance);
        // 4. 剔除离群值 (排除落在 Mean ± 1.5倍标准差 之外的数值)
        // 1.5倍标准差通常能涵盖大多数正常波动，排除极端运气值
        const filteredScores = trimmedScores.filter(val => Math.abs(val - mean) <= (stdDev * 1.5 || 1)); // ||1 防止标准差为0
        // 5. 计算最终平均值
        if (filteredScores.length === 0) return mean; // 如果全被剔除了(极其罕见)，返回修剪后的平均值

        const finalAverage = filteredScores.reduce((a, b) => a + b, 0) / filteredScores.length;

        return finalAverage;
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 2. 伤害记录与统计汇总
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_reportDamage
     * @description 汇报伤害（供敌人受伤时调用），累加到帧伤害累加器。
     * @param {number} amount - 伤害量
     */
    combat_reportDamage(amount) {
        this.frameDamageAccumulator += amount;
    },

    /**
     * @method combat_recordDamage
     * @description 记录本回合造成的伤害，更新实时统计和子弹历史统计。
     * @param {number} amount - 伤害量
     * @param {string} attrType - 属性类型（'damage'/'pyro'/'cryo'/'lightning'等）
     * @param {string} sourceType - 来源类型（'main'/'scatter'/'flying_sword'/'wind'）
     * @param {number|null} shotId - 子弹ID（用于按发统计）
     */
    combat_recordDamage(amount, attrType = 'damage', sourceType = 'main', shotId = null) {
        if (amount <= 0) return;
        this.roundDamage += amount;
        if (this.phase === 'combat' && !this.trainingGround?.active) {
            this.runDamageTotal = (this.runDamageTotal || 0) + amount;
        }
        this.currentShotDamage += amount;
        // --- 1. 更新实时显示的统计 (Game 实例级) ---
        if (!this.currentShotDamageByAttr[attrType]) {
            this.currentShotDamageByAttr[attrType] = {};
        }
        if (!this.currentShotDamageByAttr[attrType][sourceType]) {
            this.currentShotDamageByAttr[attrType][sourceType] = 0;
        }
        this.currentShotDamageByAttr[attrType][sourceType] += amount;
        // --- 2. 更新子弹历史统计 (Shot ID 级) ---
        if (shotId !== null && this.shotDamageMap.has(shotId)) {
            const shotStats = this.shotDamageMap.get(shotId);
            shotStats.total += amount;

            if (!shotStats.byAttr[attrType]) {
                shotStats.byAttr[attrType] = {};
            }
            if (!shotStats.byAttr[attrType][sourceType]) {
                shotStats.byAttr[attrType][sourceType] = 0;
            }
            shotStats.byAttr[attrType][sourceType] += amount;
        }
        // --- 3. 滑窗 DPS 采样：记录命中时间戳，剔除过期样本，重算 DPS ---
        const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const windowMs = this._dpsWindowMs || 3000;
        if (!this._damageRecentSamples) this._damageRecentSamples = [];
        this._damageRecentSamples.push({ t: now, amount });
        const cutoff = now - windowMs;
        // 由于 push 是单调递增 t，可以用 shift 高效剔除
        while (this._damageRecentSamples.length > 0 && this._damageRecentSamples[0].t < cutoff) {
            this._damageRecentSamples.shift();
        }
        let windowSum = 0;
        for (let i = 0; i < this._damageRecentSamples.length; i++) windowSum += this._damageRecentSamples[i].amount;
        this._dps = windowSum / (windowMs / 1000);

        // --- 4. [v12.0] 大额伤害子弹时间慢动作（严格执行绝对伤害下限 + 目标血量下限 + >=2.2s 冷却）---
        this.frameDamageAccumulator = (this.frameDamageAccumulator || 0) + amount;
        if (this.phase === 'combat' && !this.suppressCombatEffects && !this.trainingGround?.active) {
            const smCfg = _readV12Funnel().slowMotion || CONFIG.mechanics?.slow_motion || {};
            const burstWindowMs = smCfg.burstWindowMs || 220;
            if (!this._burstDamageSamples) this._burstDamageSamples = [];
            this._burstDamageSamples.push({ t: now, amount });
            const burstCutoff = now - burstWindowMs;
            while (this._burstDamageSamples.length > 0 && this._burstDamageSamples[0].t < burstCutoff) {
                this._burstDamageSamples.shift();
            }
            let burstSum = 0;
            for (let i = 0; i < this._burstDamageSamples.length; i++) burstSum += this._burstDamageSamples[i].amount;

            const activeList = (this.enemies || []).filter(e => e && e.active && e.maxHp > 0);
            const highestActiveMaxHp = activeList.length > 0
                ? activeList.reduce((m, e) => Math.max(m, e.maxHp || 0), 0)
                : 0;
            const gate = evaluateSlowMotionGate({
                damage: amount,
                burstDamage: burstSum,
                targetMaxHp: highestActiveMaxHp,
                round: this.round || 1,
                now,
                lastSlowMoAt: this._lastBigSlowMoAt || 0,
                isBurstWindow: true,
                configOverride: smCfg,
            });
            this.slowMotionThreshold = gate.minDamageThreshold;

            if (gate.allowed && typeof this.combat_triggerBigDamageSlowMo === 'function') {
                this._burstDamageSamples.length = 0;
                this.combat_triggerBigDamageSlowMo(burstSum, attrType);
            }
        }

        this.ui_updateRoundDamage();
        // 实时刷新伤害统计面板（rAF 节流，仅在面板可见且查看当前回合时实际重建 DOM）
        if (typeof this.ui_scheduleDamageStatsRefresh === 'function') {
            this.ui_scheduleDamageStatsRefresh();
        }
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 3. 闪电 + 毒素联动
    // ─────────────────────────────────────────────────────────────────────────

    combat_lightningVenom_createProcKey(shotId = null) {
        if (shotId !== null && typeof shotId !== 'undefined') return `shot:${shotId}`;
        this._lightningVenomProcCounter = (this._lightningVenomProcCounter || 0) + 1;
        return `adhoc:${this._lightningVenomProcCounter}`;
    },

    combat_lightningVenom_trigger(enemy, shotId = null, chainDepth = 0, procKey = null, perkRecipe = null) {
        if (!enemy || !enemy.active || (enemy.venomStacks || 0) <= 0) return null;

        const key = procKey || this.combat_lightningVenom_createProcKey(shotId);
        if (enemy._lightningVenomProcKey === key) return { triggered: false, key };
        enemy._lightningVenomProcKey = key;

        const venomCfg = (CONFIG.mechanics && CONFIG.mechanics.venom) || {};
        const baseRatio = Math.max(0, venomCfg.lightningProcRatio ?? 0.35);
        if (baseRatio <= 0) return { triggered: false, key };
        const falloff = Math.max(0, Math.min(1, venomCfg.lightningProcChainFalloff ?? 0.85));
        const minRatio = Math.max(0, venomCfg.lightningProcMinRatio ?? 0.20);
        const ratio = Math.max(minRatio, baseRatio * Math.pow(falloff, Math.max(0, chainDepth || 0)));
        if (ratio <= 0) return { triggered: false, key };

        const venomStacks = Math.max(0, enemy.venomStacks || 0);
        const effectiveStacks = typeof this.phase_calcVenomEffectiveStacks === 'function'
            ? this.phase_calcVenomEffectiveStacks(venomStacks)
            : (() => {
                const linearStacks = Math.max(0, Math.floor(venomCfg.linearStacks ?? 30));
                const overflowSqrtScale = Math.max(0, venomCfg.overflowSqrtScale ?? 6);
                return venomStacks <= linearStacks
                    ? venomStacks
                    : linearStacks + Math.sqrt(venomStacks - linearStacks) * overflowSqrtScale;
            })();
        // [Ver 17.2] 取消符文属性共鸣：毒伤倍率/穿盾改读子弹自身的分阶专属强化
        const perkSource = resolvePerkRecipe(this, perkRecipe);
        const venomPerks = perkSource ? resolveBulletAttrPerks(perkSource).venom : null;
        const dotMultiplier = venomPerks ? Math.max(1, Number(venomPerks.dotMultiplier) || 1) : 1.0;
        const ignoreShield = venomPerks ? !!venomPerks.ignoreShield : false;
        let procDmg = effectiveStacks * (venomCfg.dotPerStack || 0.8) * dotMultiplier * ratio;
        if (ignoreShield && enemy.affixes && enemy.affixes.includes('shield')) procDmg *= 2;

        const dmg = Math.max(1, Math.ceil(procDmg));
        const result = enemy.takeDamage(dmg, null, true);
        const hpDamage = result ? (result.hpDamage ?? result.actualDamage ?? 0) : 0;
        if (hpDamage > 0 && typeof this.combat_recordDamage === 'function') {
            this.combat_recordDamage(hpDamage, 'venom', 'main', shotId);
        }
        if (hpDamage > 0 && typeof this.spawn_createFloatingText === 'function') {
            this.spawn_createFloatingText(enemy.pos.x, enemy.pos.y - 38, `⚡☠️${Math.ceil(hpDamage)}`, '#a7f3d0', 12);
        }

        return { triggered: true, key, damage: dmg, hpDamage, killed: !!(result && result.killed) };
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 4. 闪电链触发（纯计算 + 递归）
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_lightning_triggerChain
     * @description 触发连锁闪电效果（修复单体报错版）。
     *   使用距离加权随机选择目标，并递归触发连锁，最多 100 次。
     *
     *   [词条 Hook] 已注入以下词条效果：
     *   - thunderstorm（雷暴之语）：提升 decayFactor，减少伤害衰减
     *   - thunder_scatter（雷霆散射）：成功触发后，按概率额外触发一次闪电链（isExtraChain=false 时才触发，防止无限循环）
     *
     * @param {Enemy} sourceEnemy - 闪电来源敌人
     * @param {number} dmg - 当前段伤害
     * @param {Array} history - 已命中敌人历史（防止来回跳）
     * @param {number} level - 闪电属性层数（影响衰减和概率）
     * @param {number|null} shotId - 子弹ID
     * @param {number} chainChanceBonus - 共鸣概率加成
     * @param {boolean} isExtraChain - 是否为 thunder_scatter 触发的额外链（额外链不再触发 thunder_scatter，防止无限循环）
     * @param {object|null} chainGuaranteeState - 可选配方状态；_guaranteedLightningChains 会让前 N 次概率判定必定成功
     * @param {string|null} lightningVenomProcKey - 同一射击内限制闪毒对同一目标只触发一次的键
     * @returns {boolean} 是否成功触发了闪电链
     */
    combat_lightning_triggerChain(sourceEnemy, dmg, history, level = 1, shotId = null, chainChanceBonus = 0, isExtraChain = false, chainGuaranteeState = null, lightningVenomProcKey = null) {
        const random = this.combatRandom || Math.random;
        const schedule = this.combatSchedule || setTimeout;
        // [修复1] 安全检查
        if (!sourceEnemy || !sourceEnemy.pos) return false;
        // [修复2] 容错处理
        history = history || [];
        const procKey = lightningVenomProcKey || this.combat_lightningVenom_createProcKey(shotId);
        // 查找范围内的所有有效敌人 (取消 !history.includes(e) 限制，允许重复命中)
        const RANGE = 150;
        let targets = this.enemies.filter(e =>
            e.active &&
            e !== sourceEnemy &&
            sourceEnemy.pos.dist(e.pos) < RANGE
        );
        // 如果没有有效目标
        if (targets.length === 0) return false;
        // --- 核心逻辑：距离越近概率越高，且降低跳回来源的概率 ---
        // 获取上一个来源敌人 (history 的最后一个元素)
        const lastSource = history.length > 0 ? history[history.length - 1] : null;
        let totalWeight = 0;
        const weightedTargets = targets.map(t => {
            const dist = sourceEnemy.pos.dist(t.pos);
            let weight = 1 / (Math.pow(dist, 2) + 1); // 基础权重：距离平方反比

            // [优化] 如果目标是上一个来源敌人，权重减半，防止来回跳
            if (lastSource && t === lastSource) {
                weight *= 0.5;
            }

            totalWeight += weight;
            return { target: t, weight: weight, dist: dist };
        });
        // 随机选择一个目标
        let randomValue = random() * totalWeight;
        let selected = null;
        for (const wt of weightedTargets) {
            randomValue -= wt.weight;
            if (randomValue <= 0) {
                selected = wt.target;
                break;
            }
        }
        if (!selected) selected = targets[0];
        // 判定连锁概率
        const lightCfg = CONFIG.mechanics.lightning;
        // [Ver 17.2] 基础连锁概率 + 调用方加成 + 子弹闪电分阶强化（符文共鸣已取消）
        const chainPerkSource = resolvePerkRecipe(this, chainGuaranteeState);
        const chainPerkBonus = chainPerkSource
            ? Math.max(0, Number(resolveBulletAttrPerks(chainPerkSource).lightning?.chainChanceBonus) || 0)
            : 0;
        let p = lightCfg.baseChainChance + chainChanceBonus + chainPerkBonus;
        if (selected.temp < 0) p = Math.min(lightCfg.maxChainChance, p + Math.abs(selected.temp) * lightCfg.tempChainMult);
        const hasGuaranteedChain = !!(chainGuaranteeState && chainGuaranteeState._guaranteedLightningChains > 0);

        if (hasGuaranteedChain || random() < p) {
            if (hasGuaranteedChain) {
                chainGuaranteeState._guaranteedLightningChains = Math.max(0, chainGuaranteeState._guaranteedLightningChains - 1);
            }
            // [优化] 增加基础延迟，放慢连锁节奏，提升视觉快感
            const chainCount = history.length;
            // 基础延迟从 150ms 增加到 250ms，且减速曲线更平缓
            const delay = Math.max(lightCfg.chainDelayMin, lightCfg.chainDelayBase - chainCount * lightCfg.chainDelayDecay);
            schedule(() => {
                if (!selected.active) return;
                // 视觉效果：闪电链
                // [自适应性能] 闪电特效数量上限
                if (!this.suppressCombatEffects && this.lightningBolts.length < CONFIG.performance[this.perfQualityLevel || 'high'].lightningLimit) {
                    this.lightningBolts.push(new LightningBolt(sourceEnemy.pos.x, sourceEnemy.pos.y, selected.pos.x, selected.pos.y));
                }
                if (!this.suppressCombatEffects) audio.playLightning();

                for (let i = 0; i < 5; i++) {
                    this.spawn_createParticle(selected.pos.x, selected.pos.y, '#c084fc', 'spark');
                }

                // ─────────────────────────────────────────────────────────────
                // [v12.0 软上限 + 词条 Hook] 雷暴之语（thunderstorm）与雷霆共鸣
                // 修复旧版 level >= 11 时 decayFactor >= 1.0 导致 100 跳指数爆炸的问题：
                // 对闪电层数做平滑对数软上限，并强制保持系数封顶（基础 <=0.82，含词条/共鸣 <=0.88）。
                // ─────────────────────────────────────────────────────────────
                const thunderstormEffect = this.activeRunewordEffects && this.activeRunewordEffects['thunderstorm'];
                // [Ver 17.2] 取消符文属性共鸣：连锁衰减减免改读子弹自身分阶强化
                const _perkSource = resolvePerkRecipe(this, chainGuaranteeState);
                const _lightningPerks = _perkSource ? resolveBulletAttrPerks(_perkSource).lightning : null;
                const _extraDecayBonus = (thunderstormEffect ? (thunderstormEffect.params.decayBonus || 0) : 0)
                    + (_lightningPerks ? Math.max(0, Number(_lightningPerks.chainDecayReduction) || 0) : 0);
                const decayFactor = calcLightningChainDecay(level, _extraDecayBonus);

                const nextDmg = Math.max(1, Math.floor(dmg * decayFactor));
                // 伤害与状态：提升温度 (公式：有效闪电层数 + 连锁次数/3)
                const chainCountInner = history.length;
                const effLightLevel = calcElementalSoftLayer('lightning', level);
                selected.applyTemp(effLightLevel + chainCountInner / 3);

                // [词条 Hook] 元素聚变（elemental_fusion）
                // 标记该敌人本回合被闪电命中（用于元素聚变的三元素判断）
                selected._lightningHitThisRound = true;

                const result = selected.takeDamage(dmg);
                const hpDamage = result.hpDamage ?? result.actualDamage ?? 0;
                this.combat_recordDamage(hpDamage, 'lightning', 'main', shotId);

                if (!result.killed && hpDamage > 0 && typeof this.combat_lightningVenom_trigger === 'function') {
                    const chainDepth = Math.max(1, history.length + 1);
                    const venomProc = this.combat_lightningVenom_trigger(selected, shotId, chainDepth, procKey);
                    if (venomProc && venomProc.killed) {
                        if (typeof this.spawn_addScore === 'function') this.spawn_addScore(selected.maxHp, selected);
                        if (typeof this._triggerDeathFX === 'function') {
                            this._triggerDeathFX(selected, shotId, { cause: 'venom' });
                        }
                    }
                }

                // [修复] 闪电链伤害飘字：与主命中路径一致，受 showDamageNumbers 开关控制，使用雷属性紫色 #c084fc
                if (this.showDamageNumbers && hpDamage > 0 && typeof this.spawn_createFloatingText === 'function') {
                    this.spawn_createFloatingText(selected.pos.x, selected.pos.y, `-${Math.ceil(hpDamage)}`, '#c084fc');
                }

                if (result.killed) this.spawn_addScore(selected.maxHp);

                // ─────────────────────────────────────────────────────────────
                // [词条 Hook] 元素聚变（elemental_fusion）
                // 效果：当敌人同时承受火、冰、雷三种状态时，引发元素聚变爆炸
                // 判断条件：
                //   - 火：enemy.temp > 34（达到燃烧阈值）
                //   - 冰：enemy.temp < -34（达到冰冻阈值）
                //   - 雷：enemy._lightningHitThisRound === true
                // 注意：火和冰的 temp 互斥，但闪电命中后会提升 temp，
                //       所以实际触发条件是：_lightningHitThisRound && (temp > 34 || temp < -34)
                //       即：闪电命中 + 火状态，或 闪电命中 + 冰状态（但冰会被闪电的温度提升抵消）
                //       更合理的判断：_lightningHitThisRound && _pyroHitThisRound && _cryoHitThisRound
                // ─────────────────────────────────────────────────────────────
                this.combat_runeword_elementalFusion_check(selected, dmg, shotId);

                // 递归（[v12.0] 限制最大连锁跳跃次数，默认 16，防止高密波次卡顿与数值爆炸）
                history.push(selected);
                const maxChainJumps = (_readSoftCaps().elements?.lightning?.maxChainJumps)
                    ?? lightCfg.maxChainJumps
                    ?? 16;
                if (selected.active && history.length < maxChainJumps) {
                    this.combat_lightning_triggerChain(selected, nextDmg, history, level, shotId, 0, false, chainGuaranteeState, procKey);
                }

                // ─────────────────────────────────────────────────────────────
                // [词条 Hook] 雷霆散射（thunder_scatter）
                // 效果：每次成功触发闪电链时，有概率额外释放一条同属性闪电链
                // 概率：extraChains 次额外触发（每次独立判定 50% 概率）
                // 防循环：isExtraChain=true 时跳过，确保额外链不会再次触发 thunder_scatter
                // ─────────────────────────────────────────────────────────────
                const thunderScatterEffect = this.activeRunewordEffects && this.activeRunewordEffects['thunder_scatter'];
                if (thunderScatterEffect && selected.active && !isExtraChain) {
                    const extraChains = Math.floor(thunderScatterEffect.params.extraChains || 0);
                    for (let i = 0; i < extraChains; i++) {
                        // 每次额外触发有 50% 概率实际触发，防止过于强力
                        if (random() < 0.5) {
                            // 额外闪电链使用相同的 level，但独立的 history
                            // isExtraChain=true：额外链不会再次触发 thunder_scatter，防止无限循环
                            const extraHistory = [...history];
                            this.combat_lightning_triggerChain(selected, nextDmg, extraHistory, level, shotId, 0, true, chainGuaranteeState, procKey);
                        }
                    }
                }
            }, delay);

            return true;
        }
        return false;
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 5. 色差特效触发（通过 EventBus 事件，由 ui_system.js 监听并操作 DOM）
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_triggerChromaticAberration
     * @description 根据伤害大小触发 CRT 色差效果，限制触发频率（每 100ms 最多一次）。
     * @param {number} damage - 造成的伤害
     */
    combat_triggerChromaticAberration(damage) {
        // 频率限制：每100ms最多触发一次
        const now = Date.now();
        if (!this._lastChromaticTime) this._lastChromaticTime = 0;
        if (now - this._lastChromaticTime < 100) return;
        // 根据伤害大小决定效果强度
        let effectClass = '';
        if (damage >= 50) {
            effectClass = 'chromatic-heavy';
        } else if (damage >= 20) {
            effectClass = 'chromatic-medium';
        } else if (damage >= 5) {
            effectClass = 'chromatic-light';
        } else {
            return; // 伤害太小，不触发
        }
        this._lastChromaticTime = now;
        // [Task 3.2] 改为 EventBus 事件，由 ui_system.js 监听并操作 CRT overlay DOM
        eventBus.emit(EVENT_TYPES.UI_CHROMATIC_ABERRATION, { effectClass, duration: 500 });
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 6. [词条 Hook] 绝对零度（absolute_zero）辅助方法
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_runeword_absoluteZero_calcAmp
     * @description [词条 Hook] 绝对零度（absolute_zero）
     *   计算敌人当前的伤害加深系数。
     *
     *   效果：敌人处于冰冻状态时（temp <= -34），每次受到物理伤害，
     *         令该敌人本回合受到的所有伤害加深。
     *   实现：维护 enemy._absoluteZeroHitCount 计数器，
     *         每次命中时累加，伤害加深 = hitCount * damageAmp。
     *
     * @param {Enemy} enemy - 目标敌人
     * @returns {number} 伤害加深系数（0 表示不加深）
     */
    combat_runeword_absoluteZero_calcAmp(enemy) {
        const effect = this.activeRunewordEffects && this.activeRunewordEffects['absolute_zero'];
        if (!effect) return 0;

        // 判断敌人是否处于冰冻状态（temp <= -34 或已被标记为本回合冰冻）
        const isFrozen = enemy.temp <= -34 || enemy.isFrozenCurrentTurn;
        if (!isFrozen) return 0;

        // 累加命中计数
        if (!enemy._absoluteZeroHitCount) enemy._absoluteZeroHitCount = 0;
        enemy._absoluteZeroHitCount++;

        // 计算伤害加深系数：[v12.0] 对高频冰冻易伤叠层引入双曲软上限（<=60% 原值，渐近封顶 150%）
        const damageAmp = effect.params.damageAmp || 0;
        const rawAmp = enemy._absoluteZeroHitCount * damageAmp;
        const cryoSc = (_readSoftCaps().elements && _readSoftCaps().elements.cryo) || {};
        return softCapHyperbolic(rawAmp, cryoSc.absoluteZeroAmpKnee ?? 0.60, cryoSc.absoluteZeroAmpCap ?? 1.50);
    },

    // ─────────────────────────────────────────────────────────────────────────
    // 7. [词条 Hook] 元素聚变（elemental_fusion）触发检查
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @method combat_runeword_elementalFusion_check
     * @description [词条 Hook] 元素聚变（elemental_fusion）
     *   当敌人同时承受火、冰、雷三种状态时，引发元素聚变爆炸。
     *
     *   触发条件：
     *   - 火状态：enemy._pyroHitThisRound === true（本回合被火属性命中）
     *   - 冰状态：enemy._cryoHitThisRound === true（本回合被冰属性命中）
     *   - 雷状态：enemy._lightningHitThisRound === true（本回合被闪电命中）
     *
     *   爆炸伤害：enemy.maxHp * trueDamageRatio（真实伤害，无视护盾）
     *
     * @param {Enemy} enemy - 目标敌人
     * @param {number} baseDmg - 触发伤害（用于计算爆炸伤害）
     * @param {number|null} shotId - 子弹ID
     */
    combat_runeword_elementalFusion_check(enemy, baseDmg, shotId) {
        const effect = this.activeRunewordEffects && this.activeRunewordEffects['elemental_fusion'];
        if (!effect) return;
        if (!enemy || !enemy.active) return;

        // 检查三元素状态是否同时存在
        const hasPyro = !!enemy._pyroHitThisRound;
        const hasCryo = !!enemy._cryoHitThisRound;
        const hasLightning = !!enemy._lightningHitThisRound;

        // [技能系统迭代] 棱光炮技能的 _forceFusion 标记强制触发元素聚变
        const isForceFusion = !!(enemy._forceFusionThisRound);
        if (!isForceFusion && (!hasPyro || !hasCryo || !hasLightning)) return;

        // 防止同一帧多次触发（冷却 500ms）
        const now = Date.now();
        if (enemy._elementalFusionLastTrigger && now - enemy._elementalFusionLastTrigger < 500) return;
        enemy._elementalFusionLastTrigger = now;

        // 计算聚变爆炸伤害（基于敌人最大血量的百分比）
        const trueDamageRatio = effect.params.trueDamageRatio || 0.10;
        const fusionDmg = Math.max(1, Math.floor(enemy.maxHp * trueDamageRatio));

        // ═══════════════════════════════════════════════════════
        // 视觉特效：三色元素聚变爆炸（大幅加强版）
        // ═══════════════════════════════════════════════════════
        const ex = enemy.pos.x, ey = enemy.pos.y;

        // 1. 三重冲击波（火/冰/雷 三色，半径递增）
        this.spawn_createShockwave(ex, ey, '#f97316'); // 橙色火焰冲击波（最内层）
        this.spawn_createShockwave(ex, ey, '#06b6d4'); // 青色冰霜冲击波（中层）
        this.spawn_createShockwave(ex, ey, '#f0abfc'); // 紫粉色聚变冲击波（最外层）

        // 2. 三属性粒子爆发（大幅增量：每色 16 颗，共 48 颗）
        for (let i = 0; i < 16; i++) this.spawn_createParticle(ex, ey, '#f97316', 'spark');  // 火焰火花
        for (let i = 0; i < 16; i++) this.spawn_createParticle(ex, ey, '#06b6d4', 'shard');  // 冰晶碎片
        for (let i = 0; i < 16; i++) this.spawn_createParticle(ex, ey, '#c084fc', 'spark');  // 雷电火花

        // 3. 额外的白色核心爆发（聚变核心闪光）
        for (let i = 0; i < 10; i++) this.spawn_createParticle(ex, ey, '#ffffff', 'spark');

        // 4. 烟雾残留（三色混合，增加厚重感）
        for (let i = 0; i < 6; i++) this.spawn_createParticle(ex, ey, '#fde68a', 'mist');  // 暖色烟雾
        for (let i = 0; i < 6; i++) this.spawn_createParticle(ex, ey, '#a5f3fc', 'mist');  // 冷色烟雾

        // 5. 敌人超强震动（hitTimer=40，震动幅度 20px，远超普通暴击的 14px）
        enemy.hitTimer = Math.max(enemy.hitTimer, 40);

        // 6. 全局屏幕震动
        if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(18);

        // 7. 全屏紫色闪光（通过 EventBus 触发 UI 层）
        if (!this.suppressCombatEffects && typeof eventBus !== 'undefined' && typeof EVENT_TYPES !== 'undefined') {
            eventBus.emit(EVENT_TYPES.UI_FLASH_EFFECT, { color: '#f0abfc', alpha: 0.25, duration: 350 });
            eventBus.emit(EVENT_TYPES.UI_CHROMATIC_ABERRATION, { effectClass: 'chromatic-heavy', duration: 600 });
        }

        if (!this.suppressCombatEffects) audio.playExplosion && audio.playExplosion();

        // 造成真实伤害（直接调用 takeDamage，不经过护盾）
        const fusionResult = enemy.takeDamage(fusionDmg, null, true);
        const fusionHpDamage = fusionResult.hpDamage ?? fusionResult.actualDamage ?? 0;
        this.combat_recordDamage(fusionHpDamage, 'lightning', 'main', shotId);

        // 8. 超大浮动文字（字号 28px，三行：标题 + 伤害数值）
        this.spawn_createFloatingText(ex, ey - 60, `⚗️ 元素聚变`, '#f0abfc', 22);
        this.spawn_createFloatingText(ex, ey - 30, `${Math.ceil(fusionHpDamage)}`, '#ffffff', 28);

        if (fusionResult.killed) this.spawn_addScore(enemy.maxHp);

        // 重置三元素状态标记（聚变后需要重新积累）
        enemy._pyroHitThisRound = false;
        enemy._cryoHitThisRound = false;
        enemy._lightningHitThisRound = false;
        enemy._forceFusionThisRound = false; // [技能系统迭代] 重置棱光炮强制聚变标记
    },

};

// 暴露到全局，供非模块化脚本访问（兼容 Node ESM 无 window 单测环境）
if (typeof window !== 'undefined') {
    window.DamageCalc = DamageCalc;
}
