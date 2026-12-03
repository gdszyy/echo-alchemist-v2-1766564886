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

    // --- [遗物 Hook] 炼金弹带 (ammo_bandolier) ---
    // 额外弹药容量会显著提高每回合输出上限，因此用首发伤害税约束强度。
    if (isRoundOpeningShot && game.ownedRelics && game.ownedRelics.includes('ammo_bandolier')) {
        finalRecipe.damage = Math.max(1, Math.ceil((finalRecipe.damage || 1) * 0.85));
        finalRecipe._ammoBandolierPenalty = true;
    }

    // --- [遗物 Hook] 开幕齐射管 (opening_salvo) ---
    // 每回合首发子弹获得爆发加成，鼓励玩家把最强弹珠排在队首。
    if (isRoundOpeningShot && game.ownedRelics && game.ownedRelics.includes('opening_salvo')) {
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

    // --- [属性共鸣] 超载共鸣：注入 baseOverchargeBonus，并按 costReduction 削减 bounce/pierce ---
    if ((finalRecipe.overcharge || 0) > 0) {
        const ocRes = game.activeElementResonances && game.activeElementResonances['overcharge'];
        const ocResParams = ocRes ? ocRes.params : null;
        if (ocResParams) {
            finalRecipe.overcharge = (finalRecipe.overcharge || 0) + (ocResParams.baseOverchargeBonus || 0);
        }
        // costReduction: 0 = 完全削减50%, 1.0 = 不削减
        const costReduction = ocResParams ? Math.min(1.0, Math.max(0, ocResParams.costReduction || 0)) : 0;
        // 削减系数 = 0.5 + 0.5 * costReduction（默认无共鸣时削减一半，共鸣后逐步还原）
        const keepRatio = 0.5 + 0.5 * costReduction;
        if ((finalRecipe.bounce || 0) > 0) {
            finalRecipe.bounce = Math.floor((finalRecipe.bounce || 0) * keepRatio);
        }
        if ((finalRecipe.pierce || 0) > 0) {
            finalRecipe.pierce = Math.floor((finalRecipe.pierce || 0) * keepRatio);
        }
    }

    // --- [属性共鸣] 毒素共鸣：注入 baseVenomBonus（基础毒素属性加成） ---
    if ((finalRecipe.venom || 0) > 0) {
        const venomRes = game.activeElementResonances && game.activeElementResonances['venom'];
        const venomResParams = venomRes ? venomRes.params : null;
        if (venomResParams) {
            finalRecipe.venom = (finalRecipe.venom || 0) + (venomResParams.baseVenomBonus || 0);
        }
    }

    // --- [遗物 Hook] 雷暴线圈 (thunder_coil) ---
    // 将连射火力改造成闪电链保底次数；不增加 lightning 层数，避免膨胀闪电伤害/温度。
    if (game.ownedRelics && game.ownedRelics.includes('thunder_coil')) {
        const convertedMulticast = finalRecipe.multicast || 0;
        if (convertedMulticast > 0) {
            finalRecipe.multicast = 0;
            finalRecipe._guaranteedLightningChains = (finalRecipe._guaranteedLightningChains || 0) + convertedMulticast;
            finalRecipe._thunderCoilConverted = convertedMulticast;
        }
    }

    // --- [绝境之刃] 距离失败线越近，伤害加成越高 ---
    if (game.ownedRelics && game.ownedRelics.includes('desperation_blade')) {
        const desperationMult = game._calcDesperationMult();
        if (desperationMult > 1.0) {
            finalRecipe.damage = Math.ceil((finalRecipe.damage || 1) * desperationMult);
            finalRecipe._desperationMult = desperationMult; // 保存之前以供调试
        }
    }

    // --- [遗物 Hook] 属性协议 (attribute_protocol) ---
    // 弹药配方含 4 种以上不同属性时，每颗子弹基础伤害 + 该子弹自身属性种类数
    if (game.ownedRelics && game.ownedRelics.includes('attribute_protocol')) {
        // 统计 ammoQueue 中所有属性种类合集
        const queueKinds = new Set();
        const ATTR_KEYS = ['cryo','pyro','lightning','laser','overcharge','wind','bounce','pierce','scatter','flying_sword'];
        for (const r of (remaining || [])) {
            for (const k of ATTR_KEYS) if (r && r[k] && r[k] > 0) queueKinds.add(k);
        }
        if (queueKinds.size >= 4) {
            let selfKinds = 0;
            for (const k of ATTR_KEYS) if (finalRecipe[k] && finalRecipe[k] > 0) selfKinds++;
            if (selfKinds > 0) {
                finalRecipe.damage = (finalRecipe.damage || 0) + selfKinds;
                finalRecipe._attributeProtocolBonus = selfKinds;
            }
        }
    }

    // --- [遗物 Hook] 贪婪轮盘 (greedy_wheel) ---
    // 1. multicast 折算为伤害（每层 +damage * 0.5），随后清零
    // 2. 标记 burstQueue 项进入“汇聚 -> 判定 -> 成功续射 / 失败震动”的概率链
    if (game.ownedRelics && game.ownedRelics.includes('greedy_wheel')) {
        const layers = finalRecipe.multicast || 0;
        if (layers > 0) {
            const baseDmg = finalRecipe.damage || 1;
            finalRecipe.damage = Math.ceil(baseDmg + baseDmg * 0.5 * layers);
            finalRecipe.multicast = 0;
        }
        finalRecipe._greedyWheelEnabled = true;
        finalRecipe._greedyWheelChance = CONFIG.gameplay.greedyWheelChance ?? 0.75;
    }

    // --- [遗物 Hook] 混沌契约 (chaos_pact) ---
    // 永久子弹伤害 ×2（chaosPactDamageMult 由 ui_selectRelic 在拾取时设置）
    if (game.chaosPactDamageMult && game.chaosPactDamageMult > 1) {
        finalRecipe.damage = Math.ceil((finalRecipe.damage || 1) * game.chaosPactDamageMult);
    }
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
