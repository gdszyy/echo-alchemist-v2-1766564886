import {
    hasRelic, countRelic, calcAttributeProtocolBonus, calcActiveRunewordRelicDamageMult,
    applyElementInjectorOpeningBoost, strongestAttribute, shotAttributeCount
} from '../relic_passives.js';
import { CONFIG } from '../config.js';

// Shared by firing and the loading mechanism. Only the caller-owned recipe is changed.
export function applyFiringModifiers(game, finalRecipe, remaining, isRoundOpeningShot) {
    // ==================== [v2 重构] 符文属性附加路径已移除 ====================
    // 旧版本：activeRunewordStats 和 calcRuneBaseStats 会把 pyro/cryo/bounce/...
    // 直接叠加到 finalRecipe，使得"装备符文 = 子弹被动加属性"。
    // v2 改为"符文融合钉板"机制：玩家在模块编辑器消耗符文，把对应元素
    // 注入到钉板上的随机普通钉子，弹珠在采集阶段碰到该钉子才获得元素。
    // 入口：rune_system.fuseRuneIntoBoard / phase_gathering_initPachinko 末尾。
    //
    // 保留 runeword 的非属性效果（mutation unlock / skill unlock）：这些走
    // activeRunewordEffects，不在此处理。
    // @section:fire_trajectory_calc - 弹道计算与散射角度

    // --- [炼金火药管] 平坦伤害加成 ---
    if (game.flatDamageBonus && game.flatDamageBonus > 0) {
        finalRecipe.damage = (finalRecipe.damage || 0) + game.flatDamageBonus;
    }

    if (isRoundOpeningShot && hasRelic(game, 'element_injector')) {
        applyElementInjectorOpeningBoost(finalRecipe, remaining);
    }
    // Previews also use this path. Only a committed shot spends the boost.
    if (game._potionNextShotAttrBoost > 0 && hasRelic(game, 'relic_sage_apothecary')) {
        const key = strongestAttribute(finalRecipe) || 'pyro';
        finalRecipe[key] = (finalRecipe[key] || 0) + game._potionNextShotAttrBoost;
    }
    if (finalRecipe.laser > 0 && (finalRecipe._elementInjectorInfused || game._potionNextShotAttrBoost > 0)) {
        finalRecipe.isLaser = true;
    }

    // --- [遗物 Hook] 开幕齐射管 (opening_salvo) ---
    // 每回合首发子弹获得爆发加成，鼓励玩家把最强弹珠排在队首。
    if (isRoundOpeningShot && hasRelic(game, 'opening_salvo')) {
        finalRecipe.damage = Math.ceil((finalRecipe.damage || 1) * 1.25);
        if (finalRecipe.type !== 'flying_sword' && !finalRecipe.wind) {
            finalRecipe.multicast = (finalRecipe.multicast || 0) + 2;
        }
        finalRecipe._openingSalvo = true;
    }

    // --- [符文词条-A] 核心战斗发射流拦截逻辑 ---
    if (game.activeRunewordEffects) {

        // 1. 嗜血初锋 (bloodthirst_growth)
        // 读取本局击杀累计数，将 damagePerKill * killCount 加到 flatDamageBonus
        // 同时将冰霜（cryo）和火焰（pyro）属性层数乘以 (1 - elementPenalty)
        const bloodthirstFx = game.activeRunewordEffects['bloodthirst_growth'];
        if (bloodthirstFx) {
            const { damagePerKill, elementPenalty } = bloodthirstFx.params;
            const killCount = game.runewordKillCount || 0;
            if (killCount > 0 && damagePerKill > 0) {
                // 三角阈值：每击杀 1, 2, 3, 4... 个敌人才 +damagePerKill 伤害
                // 累计阈值 1, 3, 6, 10, 15... bonus = floor((-1 + sqrt(1+8N))/2)
                const bonusTier = Math.floor((-1 + Math.sqrt(1 + 8 * killCount)) / 2);
                if (bonusTier > 0) {
                    finalRecipe.damage = (finalRecipe.damage || 0) + damagePerKill * bonusTier;
                }
            }
            if (elementPenalty > 0) {
                if (finalRecipe.cryo > 0) {
                    finalRecipe.cryo = Math.max(0, Math.floor(finalRecipe.cryo * (1 - elementPenalty)));
                }
                if (finalRecipe.pyro > 0) {
                    finalRecipe.pyro = Math.max(0, Math.floor(finalRecipe.pyro * (1 - elementPenalty)));
                }
            }
        }

        // 2. 散射矩阵 (multicast_to_scatter)
        // 将 finalRecipe.multicast 全部转移到 finalRecipe.scatter
        // 将 finalRecipe.damage 乘以 (1 - damagePenalty)
        // 将 _scatterAngleMultiplier = angleMultiplier 写入配方
        const scatterMatrixFx = game.activeRunewordEffects['multicast_to_scatter'];
        if (scatterMatrixFx) {
            const { damagePenalty, angleMultiplier } = scatterMatrixFx.params;
            const multicastToTransfer = finalRecipe.multicast || 0;
            if (multicastToTransfer > 0) {
                finalRecipe.scatter = (finalRecipe.scatter || 0) + multicastToTransfer;
                finalRecipe.multicast = 0;
            }
            if (damagePenalty > 0) {
                finalRecipe.damage = Math.ceil((finalRecipe.damage || 1) * (1 - damagePenalty));
            }
            finalRecipe._scatterAngleMultiplier = angleMultiplier;
        }

        // 3. 专注射击 (focused_fire)
        // 将 finalRecipe.bounce 和 finalRecipe.multicast 累加到 finalRecipe.damage（每层 +1 伤害），然后清零
        // 将 critChance 和 critDamage 写入 finalRecipe._critChance 和 finalRecipe._critDamage
        const focusedFireFx = game.activeRunewordEffects['focused_fire'];
        if (focusedFireFx) {
            const { critChance, critDamage } = focusedFireFx.params;
            const bounceLayers = finalRecipe.bounce || 0;
            const multicastLayers = finalRecipe.multicast || 0;
            if (bounceLayers > 0 || multicastLayers > 0) {
                finalRecipe.damage = (finalRecipe.damage || 0) + bounceLayers + multicastLayers;
                finalRecipe.bounce = 0;
                finalRecipe.multicast = 0;
            }
            finalRecipe._critChance = critChance;
            finalRecipe._critDamage = critDamage;
        }

        // 4. 质量坍缩 (mass_collapse)
        // 仅清零 finalRecipe.scatter（连射层数保留）
        // 设置 finalRecipe.explosive = true
        // @section:fire_projectile_spawn - 子弹实体生成与属性注入
        // 将 _explosionRadiusMult = baseRadiusRatio + layersCleared * radiusBonusPerLayer 写入配方
        const massCollapseFx = game.activeRunewordEffects['mass_collapse'];
        if (massCollapseFx) {
            const { baseRadiusRatio, radiusBonusPerLayer } = massCollapseFx.params;
            const layersCleared = (finalRecipe.scatter || 0);
            finalRecipe.scatter = 0;
            finalRecipe.explosive = true;
            finalRecipe._explosionRadiusMult = baseRadiusRatio + layersCleared * radiusBonusPerLayer;
        }

        // 5. 动能衰变 (kinetic_decay)
        // 将 initialBonus 和 decayPerHit 写入 finalRecipe._kineticDecayBonus 和 finalRecipe._kineticDecayRate
        const kineticDecayFx = game.activeRunewordEffects['kinetic_decay'];
        if (kineticDecayFx) {
            const { initialBonus, decayPerHit } = kineticDecayFx.params;
            finalRecipe._kineticDecayBonus = initialBonus;
            finalRecipe._kineticDecayRate = decayPerHit;
        }

        // 6. 回响射击 (echo_shot)
        // 将 triggerChance 写入 finalRecipe._echoShotChance
        const echoShotFx = game.activeRunewordEffects['echo_shot'];
        if (echoShotFx) {
            const { triggerChance } = echoShotFx.params;
            finalRecipe._echoShotChance = triggerChance;
        }

        // 7. 化弹为剑 (bullet_to_sword)
        // 将子弹替换为一把子飞剑，连射次数转化为子飞剑攻击次数
        const toxicBloomFx = game.activeRunewordEffects['toxic_bloom'];
        if (toxicBloomFx) {
            const { radius, spreadStacks, bonusStacks } = toxicBloomFx.params;
            finalRecipe._toxicBloom = { radius, spreadStacks, bonusStacks };
        }

        const overloadCoreFx = game.activeRunewordEffects['overload_core'];
        if (overloadCoreFx) {
            const { radiusBonus, damageMult } = overloadCoreFx.params;
            finalRecipe._overloadRadiusBonus = radiusBonus || 0;
            finalRecipe._overloadDamageMult = damageMult || 0;
        }

        const echoChamberFx = game.activeRunewordEffects['echo_chamber'];
        if (echoChamberFx) {
            const { chanceBonus, inheritBonus } = echoChamberFx.params;
            finalRecipe._echoChamberChanceBonus = chanceBonus || 0;
            finalRecipe._echoChamberInheritBonus = inheritBonus || 0;
        }

        const bulletToSwordFx = game.activeRunewordEffects['bullet_to_sword'];
        if (bulletToSwordFx) {
            const swordLevel = Math.max(1, Math.min(3, Math.floor(bulletToSwordFx.params.swordLevel || 1)));
            finalRecipe._replaceWithSonSword = true;
            finalRecipe._sonSwordLevel = swordLevel;
            // 保留 multicast 数值供 SonSword 构造函数读取（maxAttacks = multicast + 1），
            // 但下方的 burstQueue 多次发射会通过 _replaceWithSonSword 标记跳过。
        }
    }
    // --- [符文词条-A] 拦截逻辑结束 ---

    // --- [Ver 17.2] 符文属性共鸣已取消 ---
    // 超载 / 毒素等非加层效果改由子弹自身的分阶专属强化（resolveBulletAttrPerks）与
    // 精炼专精词条（resolveBulletRefinementAffixes）提供，发射管线不再读写 activeElementResonances，
    // 也不再通过共鸣向配方加任何属性层数。

    // --- [遗物 Hook] 雷暴线圈 (thunder_coil) ---
    if (hasRelic(game, 'thunder_coil')) {
        const convertedMulticast = finalRecipe.multicast || 0;
        if (convertedMulticast > 0) {
            finalRecipe.multicast = 0;
            finalRecipe._guaranteedLightningChains = (finalRecipe._guaranteedLightningChains || 0) + convertedMulticast;
            finalRecipe._thunderCoilConverted = convertedMulticast;
            finalRecipe._thunderCoilDmgBonus = convertedMulticast * 0.25;
            finalRecipe.lightning = (finalRecipe.lightning || 0) + convertedMulticast;
        }
    }

    // --- [绝境之刃] 距离失败线越近，伤害加成越高 ---
    if (hasRelic(game, 'desperation_blade')) {
        const desperationMult = game._calcDesperationMult?.() ?? 1;
        if (desperationMult > 1.0) {
            finalRecipe.damage = Math.ceil((finalRecipe.damage || 1) * desperationMult);
            finalRecipe._desperationMult = desperationMult; // 保存之前以供调试
        }
    }

    // --- [遗物 Hook] 贪婪轮盘 (greedy_wheel) ---
    // 1. multicast 折算为伤害（每层 +damage * 0.5），随后清零
    // 2. 标记 burstQueue 项进入“汇聚 -> 判定 -> 成功续射 / 失败震动”的概率链
    if (hasRelic(game, 'greedy_wheel')) {
        const layers = finalRecipe.multicast || 0;
        if (layers > 0) {
            const baseDmg = finalRecipe.damage || 1;
            finalRecipe.damage = Math.ceil(baseDmg + baseDmg * 0.5 * layers);
            finalRecipe.multicast = 0;
        }
        finalRecipe._greedyWheelEnabled = true;
        finalRecipe._greedyWheelChance = CONFIG.gameplay.greedyWheelChance ?? 0.70;
    }

    // --- [遗物 Hook] 混沌契约 (chaos_pact) ---
    // 永久子弹伤害 ×2（chaosPactDamageMult 由 ui_selectRelic 在拾取时设置）
    if (game.chaosPactDamageMult && game.chaosPactDamageMult > 1) {
        finalRecipe.damage = Math.ceil((finalRecipe.damage || 1) * game.chaosPactDamageMult);
    }
    if (!game.ownedRelics?.length) return;

    let mult = calcActiveRunewordRelicDamageMult(game);
    if (hasRelic(game, 'attribute_protocol')) {
        const protocol = calcAttributeProtocolBonus(game, finalRecipe, remaining);
        mult *= protocol.mult;
        if (protocol.selfKinds) finalRecipe._attributeProtocolBonus = protocol.selfKinds;
    }
    if (hasRelic(game, 'prism_shard')) {
        const kinds = shotAttributeCount(finalRecipe);
        mult *= kinds >= 4 ? 1.40 : kinds >= 2 ? 1.25 : 1;
    }
    if (hasRelic(game, 'tactical_kit_damage')) mult *= 1.12;
    mult *= 1 + 0.10 * countRelic(game, 'alchemist_powder_tube');
    if (game.round != null) {
        if (game._skillCastDamageBuffRound === game.round && hasRelic(game, 'rune_resonance_core')) mult *= 1.20;
        if (game._potionCastDamageBuffRound === game.round && hasRelic(game, 'relic_sage_apothecary')) mult *= 1.35;
    }
    if (mult > 1) finalRecipe.damage = (finalRecipe.damage || 0) * mult;
}

export function applyBeamModifiers(game, finalRecipe) {
    // [照射词条] 穿透/反弹层数仅在照射词条激活时转化为多重施法
    if ((finalRecipe.isLaser || finalRecipe.laser > 0) && game.activeRunewordEffects && game.activeRunewordEffects['irradiation']) {
        finalRecipe.multicast = (finalRecipe.multicast || 0) + (finalRecipe.pierce || 0) + (finalRecipe.bounce || 0);
        finalRecipe.pierce = 0;
        finalRecipe.bounce = 0;
    }
    // [照射词条] 在词条消耗 multicast 之前，保存原始连射次数到 recipe._originalMulticast
    // 为什么：照射状态机需要知道原始连射次数来计算 totalDuration，
    // 但 focused_fire/mass_collapse/multicast_to_scatter 等词条会将 multicast 清零，
    // 导致 recipe.multicast=0 传入状态机时 totalDuration 计算错误。
    finalRecipe._originalMulticast = game.currentSession ? (game.currentSession.multicast || 0) : (finalRecipe.multicast || 0);
    // [词条 Hook] 化弹为剑：取消连射，连射次数将作为子飞剑攻击次数
}
