/**
 * tests/sim_v12_balance.mjs — Ver 12.0 数值平衡、概率漏斗与防爆软上限 20 回合蒙特卡洛模拟器
 *
 * 验证内容：
 *  1) 40 球物理摇奖漏斗配比（R1 开局 75–80% 白珠 + 2.5% 奇迹金珠，随回合/遗物平滑演进）
 *  2) 初期钉盘稀缺化 + 底部高阶奖励区延后解锁 + 稀缺珍贵同化（属性来源从抽珠平滑过渡到钉盘经营）
 *  3) 4 条构筑路线（普通玩家 / 积极同化 / 高倍率合成 / 元素专精）R1–R20 单发期望伤害 vs 敌人/Boss 血量
 *  4) 防数值爆炸软上限（对比旧版无软上限百倍崩坏 vs V12 软上限平滑曲线 + 闪电链衰减修补）
 *  5) 敌人血量曲线与大额伤害慢动作严格门槛（杜绝 R1 1–5 血纸片怪与低血误触慢动作）
 *
 * 运行方式：node tests/sim_v12_balance.mjs
 */
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import {
    softCapLog,
    softCapHyperbolic,
    calcEffectiveBaseDamage,
    calcBounceDamageMultiplier,
    calcShotSynergyDampener,
    calcElementalSoftLayer,
    calcEffectivePyroBurnDamage,
    calcLightningChainDecay,
    calcLaserContinuousTickScale,
    calcPlinkoFusionDampenedGain,
    calcV12HitDamage,
    calcRoundBaseEnemyHp,
    evaluateSlowMotionGate,
    estimateRecipeExpectedShotDamage,
} from '../src/combat/damage_calc.js';

const FUNNEL = CONFIG.balance.v12Funnel;
assert.ok(FUNNEL, 'CONFIG.balance.v12Funnel must exist');

// 确定性 PRNG（Mulberry32），保证每次运行结果可复现
function createRng(seed = 20261207) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ==================== 1. 40 球物理摇奖漏斗配比生成器（与 gacha_ceremony.js 同源规范） ====================

const ALL_RARITY_UNLOCKABLES = [
    'pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom',
    'laser', 'explosive', 'echo', 'resonance',
];

export function buildV12ChamberComposition(round = 1, unlockedSet = new Set(['white', 'bounce', 'damage'])) {
    const gc = FUNNEL.gachaChamber;
    const totalBalls = gc.totalBalls || 40;
    const lockedList = ALL_RARITY_UNLOCKABLES.filter(t => !unlockedSet.has(t));
    const miracleCount = lockedList.length > 0 ? (gc.miracleBallCount || 1) : 0;

    const minWhiteEntry = (gc.minWhiteByRound || []).find(e => round <= e.maxRound) || { minWhite: 20 };
    const minWhite = minWhiteEntry.minWhite;

    const tier = round <= 4 ? 'early' : (round <= 11 ? 'mid' : 'late');
    let bounceCount = gc.bounceQuotaByRound?.[tier] ?? gc.starterQuotas.bounce;
    let damageCount = gc.damageQuotaByRound?.[tier] ?? gc.starterQuotas.damage;

    const rcCfg = gc.unlockedCategoryQuotas.rareCore;
    const hsCfg = gc.unlockedCategoryQuotas.highSpecial;

    const unlockedRareCore = rcCfg.types.filter(t => unlockedSet.has(t));
    const unlockedHighSpecial = hsCfg.types.filter(t => unlockedSet.has(t));

    const rarePerType = round >= rcCfg.lateRoundThreshold ? rcCfg.lateCount : rcCfg.baseCount;
    const rareCap = round >= rcCfg.lateRoundThreshold ? rcCfg.totalCapLate : rcCfg.totalCapEarly;
    const highCap = round <= 7 ? hsCfg.totalCapEarly : (round <= 13 ? hsCfg.totalCapMid : hsCfg.totalCapLate);

    const counts = {};
    let rareTotal = 0;
    for (const t of unlockedRareCore) {
        const alloc = Math.min(rcCfg.maxPerType, rarePerType, Math.max(0, rareCap - rareTotal));
        if (alloc > 0) {
            counts[t] = alloc;
            rareTotal += alloc;
        }
    }
    let highTotal = 0;
    for (const t of unlockedHighSpecial) {
        const alloc = Math.min(hsCfg.maxPerType, hsCfg.baseCount, Math.max(0, highCap - highTotal));
        if (alloc > 0) {
            counts[t] = alloc;
            highTotal += alloc;
        }
    }

    // 校验白珠保底：若非白珠总计挤压白珠低于 minWhite，按优先级裁剪
    const calcNonWhite = () => miracleCount + bounceCount + damageCount
        + Object.values(counts).reduce((a, b) => a + b, 0);
    const maxNonWhite = totalBalls - minWhite;
    while (calcNonWhite() > maxNonWhite) {
        // 先裁 rareCore 中 >1 的项
        const overRare = unlockedRareCore.find(t => (counts[t] || 0) > 1);
        if (overRare) { counts[overRare]--; continue; }
        // 再裁 bounce/damage 至保底 3/2
        if (bounceCount > 3) { bounceCount--; continue; }
        if (damageCount > 2) { damageCount--; continue; }
        // 最后裁高阶/稀缺尾部
        const anyHigh = unlockedHighSpecial.find(t => (counts[t] || 0) > 0);
        if (anyHigh) { counts[anyHigh]--; continue; }
        const anyRare = unlockedRareCore.find(t => (counts[t] || 0) > 0);
        if (anyRare) { counts[anyRare]--; continue; }
        break;
    }

    const whiteCount = totalBalls - calcNonWhite();
    counts.bounce = bounceCount;
    counts.damage = damageCount;
    counts.white = whiteCount;
    if (miracleCount > 0) counts.miracle = miracleCount;

    return {
        totalBalls,
        whiteCount,
        whiteRatio: whiteCount / totalBalls,
        miracleCount,
        lockedList,
        counts,
    };
}

function draw3FromChamber(comp, rng) {
    const bag = [];
    for (const [type, cnt] of Object.entries(comp.counts)) {
        for (let i = 0; i < cnt; i++) bag.push(type);
    }
    const picked = [];
    for (let k = 0; k < 3 && bag.length > 0; k++) {
        const idx = Math.floor(rng() * bag.length);
        const [raw] = bag.splice(idx, 1);
        if (raw === 'miracle') {
            const mType = comp.lockedList[Math.floor(rng() * comp.lockedList.length)] || 'pyro';
            picked.push({ type: mType, miracle: true });
        } else {
            picked.push({ type: raw, miracle: false });
        }
    }
    return picked;
}

// ==================== 2. 钉盘状态与稀缺同化模拟 ====================

function createStarterBoard(rng) {
    const sp = FUNNEL.starterPinboard;
    const totalPegs = 48; // 首行 5 个模块槽典型圆钉总数
    const pegs = [];
    let bounceCnt = sp.guaranteedCounts.bounce;
    let damageCnt = sp.guaranteedCounts.damage;

    for (let i = 0; i < bounceCnt; i++) pegs.push({ type: 'bounce', level: 1, source: 'starter' });
    for (let i = 0; i < damageCnt; i++) pegs.push({ type: 'damage', level: 1, source: 'starter' });

    while (pegs.length < totalPegs) {
        const roll = rng();
        if (bounceCnt < sp.maxInitialCounts.bounce && roll < sp.extraRandomChances.bounce) {
            pegs.push({ type: 'bounce', level: 1, source: 'starter' });
            bounceCnt++;
        } else if (damageCnt < sp.maxInitialCounts.damage
            && roll < sp.extraRandomChances.bounce + sp.extraRandomChances.damage) {
            pegs.push({ type: 'damage', level: 1, source: 'starter' });
            damageCnt++;
        } else {
            pegs.push({ type: 'normal', level: 1, source: 'white' });
        }
    }
    return pegs;
}

function simulateMarbleDropOnBoard(marble, board, round, rng, opts = {}) {
    const asmCfg = FUNNEL.assimilation;
    const recipe = {
        damage: CONFIG.gameplay.baseDamage || 1,
        bounce: 0,
        pierce: 0,
        scatter: 0,
        multicast: 0,
        pyro: 0,
        cryo: 0,
        lightning: 0,
        venom: 0,
        laser: 0,
        echo: 0,
        explosive: false,
        isLaser: false,
        _fusionTier: 0,
    };

    // 弹珠本体属性注入（与 game_phase.js:1672-1674 同步）
    const mType = marble.type;
    if (mType === 'damage') recipe.damage += 1;
    else if (mType === 'laser') { recipe.laser += 1; recipe.isLaser = true; }
    else if (mType === 'explosive') recipe.explosive = true;
    else if (mType !== 'white' && mType !== 'resonance') {
        recipe[mType] = (recipe[mType] || 0) + 1;
    }

    // 模拟单球落盘碰撞 9–13 颗钉子（第二行解锁后 13–17 颗）
    const hits = (opts.secondRowUnlocked ? 13 : 9) + Math.floor(rng() * 5);
    let orbs = 0;
    let assimilatedThisBall = 0;
    let roundAssimilated = opts.roundAssimilated || 0;
    const attrPegCount = board.filter(p => p.type !== 'normal').length;
    const satRatio = attrPegCount / Math.max(1, board.length);
    const satMult = satRatio > asmCfg.boardSaturationStartRatio
        ? Math.max(
            asmCfg.boardSaturationMinMult,
            1 - (satRatio - asmCfg.boardSaturationStartRatio) * 1.4
        )
        : 1.0;

    let attrsFromBoard = 0;
    let attrsFromCultivated = 0; // 来自自然同化 + 符文灌注的经营钉产出
    const attrFromBall = (mType !== 'white' ? 1 : 0);

    for (let h = 0; h < hits; h++) {
        const peg = board[Math.floor(rng() * board.length)];
        orbs += 1 + (peg.type === 'normal' && rng() < CONFIG.balance.normalPegSecondEnergChancey ? 1 : 0);

        if (peg.type !== 'normal') {
            attrsFromBoard += peg.level || 1;
            if (peg.source === 'assimilated' || peg.source === 'rune') {
                attrsFromCultivated += peg.level || 1;
            }
            if (peg.type === 'damage') recipe.damage += peg.level || 1;
            else if (peg.type === 'explosive') recipe.explosive = true;
            else if (peg.type === 'laser') { recipe.laser += peg.level || 1; recipe.isLaser = true; }
            else recipe[peg.type] = (recipe[peg.type] || 0) + (peg.level || 1);
        } else if (
            !asmCfg.forbiddenBallTypes.includes(mType)
            && assimilatedThisBall < asmCfg.maxPerBallDrop
            && roundAssimilated < asmCfg.maxPerRound
        ) {
            let chance = CONFIG.gameplay.assimilationChance[mType] ?? asmCfg.baseChanceDefault;
            if (opts.hasAffinityRelic?.(mType)) chance *= asmCfg.relicBoostMult;
            chance *= Math.pow(asmCfg.perRoundDecayFactor, roundAssimilated);
            chance *= satMult;
            chance = Math.min(asmCfg.maxEffectiveChance, chance);
            if (rng() < chance) {
                peg.type = mType;
                peg.level = 1;
                peg.source = 'assimilated';
                assimilatedThisBall++;
                roundAssimilated++;
            }
        }
    }

    // 充能连射（每 15 颗能量球 +1 额外连射，递增阈值 +8）+ 连射槽（约 22% 命中）
    if (orbs >= CONFIG.gameplay.initTriggerThreshold) {
        recipe.multicast += 1;
        if (orbs >= CONFIG.gameplay.initTriggerThreshold + CONFIG.gameplay.nextTriggerThresholdIncrease) {
            recipe.multicast += 1;
        }
    }
    if (rng() < 0.20) recipe.multicast += 1;

    // 底部高阶奖励槽（严格受 bottomRewardGates 延后回合门槛约束）
    const bg = FUNNEL.bottomRewardGates;
    const gateEntry = bg.zoneChanceByRound.find(e => round <= e.maxRound) || { chance: 0, maxCount: 0 };
    if (round >= bg.minZoneRound && gateEntry.chance > 0 && rng() < gateEntry.chance * 0.25) {
        const eligible = Object.entries(bg.unlockRoundByType)
            .filter(([, minR]) => round >= minR)
            .map(([t]) => t);
        if (eligible.length > 0) {
            const bonus = eligible[Math.floor(rng() * eligible.length)];
            if (bonus === 'explosive') recipe.explosive = true;
            else if (bonus === 'laser') { recipe.laser += 1; recipe.isLaser = true; }
        }
    }

    return { recipe, assimilatedThisBall, roundAssimilated, attrFromBall, attrsFromBoard, attrsFromCultivated };
}

// ==================== 3. 倍率熔炉模拟（含 V12 防爆递减增益） ====================

function simulatePlinkoFuse(primary, donor, rng, { skilledTilt = false, applyV12SoftCap = true } = {}) {
    const out = { ...primary };
    const nextTier = Math.min(3, (primary._fusionTier || 0) + 1);
    const attrKeys = ['pyro', 'cryo', 'lightning', 'venom', 'bounce', 'pierce', 'scatter', 'laser', 'multicast'];
    // 基础 Plinko 分布（经斜挡板 + 中段倾台窗口约束后）：
    // 无倾台 EV ≈ 0.42；技巧满倾台 EV ≈ 0.56（+33%）
    const rollBucketMult = () => {
        const r = rng();
        if (!skilledTilt) {
            if (r < 0.68) return 0;
            if (r < 0.88) return 1;
            if (r < 0.97) return 2;
            return 3;
        }
        if (r < 0.56) return 0;
        if (r < 0.80) return 1;
        if (r < 0.94) return 2;
        if (r < 0.985) return 3;
        return 4;
    };

    const rawGains = {};
    for (const k of attrKeys) {
        const layers = Math.max(0, Math.floor(donor[k] || 0));
        for (let i = 0; i < layers; i++) {
            const m = rollBucketMult();
            if (m > 0) rawGains[k] = (rawGains[k] || 0) + m;
        }
    }
    const extraDmg = Math.max(0, Math.floor((donor.damage || 1) - 1));
    const dmgMarbles = Math.max(2, Math.min(6, extraDmg));
    for (let i = 0; i < dmgMarbles; i++) {
        const m = rollBucketMult();
        if (m > 0) rawGains.damage = (rawGains.damage || 0) + m;
    }

    for (const [k, rawGain] of Object.entries(rawGains)) {
        const existing = Number(out[k]) || 0;
        const gain = applyV12SoftCap
            ? calcPlinkoFusionDampenedGain(k, existing, rawGain, nextTier)
            : rawGain;
        out[k] = existing + gain;
        if (k === 'laser' && out[k] > 0) out.isLaser = true;
    }
    out._fusionTier = nextTier;
    return out;
}

// 旧版无软上限单发伤害估算（用于对照组，量化 V12 防爆效果）
function estimateLegacyUncappedShotDamage(recipe = {}, targetsInWave = 4) {
    const baseDmg = Math.max(1, Number(recipe.damage) || 1);
    const mult = 1 + Math.max(0, Math.floor(recipe.multicast || 0));
    const scatter = Math.max(0, Number(recipe.scatter) || 0);
    const bounce = Math.max(0, Number(recipe.bounce) || 0);
    const pierce = Math.max(0, Number(recipe.pierce) || 0);
    const projMult = 1 + Math.floor(scatter / 2) * 0.5 + (scatter % 2) * 0.25;
    let direct = baseDmg * mult * projMult * (1 + bounce * 0.72 + pierce * 0.6);
    if (recipe.isLaser) {
        direct = baseDmg * mult * Math.min(targetsInWave, 2.5) * (1 + bounce * 0.5);
    }
    let elem = 0;
    if ((recipe.pyro || 0) > 0) {
        const estTemp = recipe.pyro * 0.5 * mult * (1 + bounce) * 10;
        elem += ((recipe.pyro * estTemp) / 200) * mult * (1 + bounce * 0.5);
    }
    if ((recipe.lightning || 0) > 0) {
        // 旧版 bug：level>=11 时 decay >= 1.0
        const decay = 0.45 + 0.05 * recipe.lightning;
        const jumps = Math.min(25, Math.floor(2 + recipe.lightning * 0.8));
        let sum = 0;
        let cur = baseDmg;
        for (let j = 0; j < jumps; j++) {
            cur *= decay;
            sum += cur;
        }
        elem += sum * mult;
    }
    if ((recipe.venom || 0) > 0) {
        elem += recipe.venom * mult * 2.5;
    }
    return direct + elem;
}

// Boss 血量计算（严格对齐 spawn_system.js:2651-2719）
function calcBossHp(round, isBigBoss, recentRoundDmg) {
    const b = CONFIG.balance;
    const f = b.bossHpFormula;
    const r = round;
    const expFactor = Math.pow(b.hpExponent || 1.09, Math.max(0, r - 5));
    const rawBossMult = isBigBoss ? f.bigBossMult : f.miniBossMult;
    const expectedTurns = isBigBoss ? f.bigBossKillRounds : f.miniBossKillRounds;
    const dynamicHP = recentRoundDmg * expectedTurns;
    const t = Math.max(0, Math.min(1, (r - f.earlyRound) / (f.lateRound - f.earlyRound)));
    const effDynW = f.earlyDynamicWeight + (f.dynamicWeight - f.earlyDynamicWeight) * t;
    const effTplW = 1 - effDynW;
    const effFloor = f.earlyFloorMultiplier + (f.floorMultiplier - f.earlyFloorMultiplier) * t;

    let effMult = rawBossMult;
    if (t < 1 && recentRoundDmg > 0) {
        const unitHP = (b.enemyBaseHp + r * b.enemyHpPerRound) * expFactor;
        const implied = (recentRoundDmg * expectedTurns) / unitHP;
        const multRatio = Math.max(f.bossMultGradientMin, Math.min(1.0, implied / rawBossMult));
        effMult = rawBossMult * (multRatio + (1.0 - multRatio) * t);
    }
    const adjTpl = (b.enemyBaseHp + r * b.enemyHpPerRound) * expFactor * effMult;
    const mixedHP = adjTpl * effTplW + dynamicHP * effDynW;
    const playerBoundCap = recentRoundDmg > 0 ? Math.max(60, recentRoundDmg * expectedTurns * 1.25) : Infinity;
    const floorHP = Math.min(adjTpl * effFloor, playerBoundCap);
    return Math.max(40, Math.floor(Math.min(Math.max(floorHP, mixedHP), Math.max(adjTpl * 1.2, playerBoundCap))));
}

// ==================== 4. 四条路线 20 回合蒙特卡洛模拟引擎 ====================

const ROUTES = {
    casual_normal: {
        label: '普通玩家',
        unlockSchedule: { 3: 'pyro', 6: 'pierce', 10: 'cryo', 14: 'scatter' },
        runeInterval: 3,
        runePool: ['damage', 'bounce', 'pyro', 'pierce'],
        fuseRounds: new Set([6, 11, 16]),
        skilledTilt: false,
        secondRowRound: 10,
        affinityRelics: () => false,
        flatDmgByRound: r => (r >= 5 ? 1 : 0) + (r >= 13 ? 1 : 0),
    },
    active_assimilation: {
        label: '积极同化',
        unlockSchedule: { 2: 'bounce', 4: 'pyro', 7: 'pierce', 10: 'cryo', 13: 'venom' },
        runeInterval: 2,
        runePool: ['bounce', 'damage', 'pyro', 'pierce', 'cryo'],
        fuseRounds: new Set([5, 9, 14, 18]),
        skilledTilt: false,
        secondRowRound: 6,
        affinityRelics: type => ['bounce', 'damage', 'pyro', 'pierce', 'cryo'].includes(type),
        flatDmgByRound: r => (r >= 4 ? 1 : 0) + (r >= 10 ? 2 : 0),
    },
    high_plinko_fusion: {
        label: '高倍率合成',
        unlockSchedule: { 2: 'pierce', 4: 'scatter', 6: 'pyro', 9: 'lightning', 12: 'laser' },
        runeInterval: 2,
        runePool: ['damage', 'pierce', 'scatter', 'bounce', 'pyro'],
        fuseRounds: new Set([3, 5, 7, 9, 11, 13, 15, 17, 19]),
        skilledTilt: true,
        secondRowRound: 7,
        affinityRelics: type => ['damage', 'pierce', 'scatter'].includes(type),
        flatDmgByRound: r => (r >= 4 ? 2 : 0) + (r >= 11 ? 2 : 0),
    },
    elemental_specialist: {
        label: '元素专精',
        unlockSchedule: { 2: 'pyro', 4: 'cryo', 6: 'lightning', 8: 'venom', 10: 'laser' },
        runeInterval: 2,
        runePool: ['pyro', 'cryo', 'lightning', 'venom', 'laser'],
        fuseRounds: new Set([4, 7, 10, 13, 16, 19]),
        skilledTilt: true,
        secondRowRound: 7,
        affinityRelics: type => ['pyro', 'cryo', 'lightning', 'venom'].includes(type),
        flatDmgByRound: r => (r >= 5 ? 1 : 0) + (r >= 12 ? 2 : 0),
    },
};

function runSimulation(routeKey, trials = 250) {
    const route = ROUTES[routeKey];
    const rng = createRng(10007 + routeKey.length * 997);
    const statsByRound = Array.from({ length: 20 }, () => ({
        shotDmgSum: 0,
        legacyDmgSum: 0,
        enemyHpSum: 0,
        bossHpSum: 0,
        assimilatedPegsSum: 0,
        runePegsSum: 0,
        boardAttrShareSum: 0,
        chamberWhiteRatioSum: 0,
    }));

    for (let t = 0; t < trials; t++) {
        const board = createStarterBoard(rng);
        const unlocked = new Set(['white', 'bounce', 'damage']);
        let magazine = [];
        const vault = [];
        const recentRoundDmgs = [];

        for (let r = 1; r <= 20; r++) {
            if (route.unlockSchedule[r]) unlocked.add(route.unlockSchedule[r]);
            const secondRowUnlocked = r >= route.secondRowRound;
            if (r === route.secondRowRound) {
                for (let k = 0; k < 24; k++) board.push({ type: 'normal', level: 1, source: 'row2' });
            }

            // 符文定向灌注白钉
            if (r >= 2 && r % route.runeInterval === 0) {
                const whitePegs = board.filter(p => p.type === 'normal');
                if (whitePegs.length > 0) {
                    const pickPeg = whitePegs[Math.floor(rng() * whitePegs.length)];
                    const runeAttr = route.runePool[Math.floor(rng() * route.runePool.length)];
                    pickPeg.type = runeAttr;
                    pickPeg.level = r >= 12 ? 2 : 1;
                    pickPeg.source = 'rune';
                }
            }

            // 40 球摇奖抽取 3 颗弹珠 + 落盘研磨
            const comp = buildV12ChamberComposition(r, unlocked);
            const drawn = draw3FromChamber(comp, rng);
            let roundAssimilated = 0;
            let totalFromBall = 0;
            let totalFromBoard = 0;
            let totalFromCultivated = 0;
            const freshRecipes = [];

            for (const marble of drawn) {
                const drop = simulateMarbleDropOnBoard(marble, board, r, rng, {
                    secondRowUnlocked,
                    roundAssimilated,
                    hasAffinityRelic: route.affinityRelics,
                });
                roundAssimilated = drop.roundAssimilated;
                totalFromBall += drop.attrFromBall;
                totalFromBoard += drop.attrsFromBoard;
                totalFromCultivated += drop.attrsFromCultivated;
                freshRecipes.push(drop.recipe);
            }

            // 弹匣与库存管理：保留最强的 3 枚出战，其余入库供熔炉拆解
            const allCandidates = [...magazine, ...freshRecipes]
                .sort((a, b) => estimateRecipeExpectedShotDamage(b) - estimateRecipeExpectedShotDamage(a));
            magazine = allCandidates.slice(0, 3);
            for (const extra of allCandidates.slice(3)) {
                vault.push(extra);
                if (vault.length > 18) vault.shift();
            }

            // 倍率熔炉合成
            if (route.fuseRounds.has(r) && vault.length > 0 && magazine.length > 0) {
                // 选择最强的库存副弹拆珠注入主力主弹（或次主力弹）
                vault.sort((a, b) => estimateRecipeExpectedShotDamage(b) - estimateRecipeExpectedShotDamage(a));
                const donor = vault.shift();
                const targetIdx = (magazine[0]._fusionTier || 0) >= 3 && magazine[1] ? 1 : 0;
                magazine[targetIdx] = simulatePlinkoFuse(magazine[targetIdx], donor, rng, {
                    skilledTilt: route.skilledTilt,
                    applyV12SoftCap: true,
                });
            }

            // 计算本回合弹匣单发期望伤害（含温和平坦遗物加成）
            const flatBonus = route.flatDmgByRound(r);
            let shotSum = 0;
            let legacySum = 0;
            for (const rec of magazine) {
                const effectiveRec = flatBonus > 0 ? { ...rec, damage: (rec.damage || 1) + flatBonus } : rec;
                shotSum += estimateRecipeExpectedShotDamage(effectiveRec, { targetsInWave: 4 });
                legacySum += estimateLegacyUncappedShotDamage(effectiveRec, 4);
            }
            const avgShotDmg = shotSum / Math.max(1, magazine.length);
            const avgLegacyDmg = legacySum / Math.max(1, magazine.length);
            const roundTotalDmg = avgShotDmg * 3;
            recentRoundDmgs.push(roundTotalDmg);
            if (recentRoundDmgs.length > 3) recentRoundDmgs.shift();
            const recentAvg = recentRoundDmgs.reduce((a, b) => a + b, 0) / recentRoundDmgs.length;

            const enemyHp = calcRoundBaseEnemyHp(r);
            const isBossRound = r % 5 === 0;
            const bossHp = isBossRound ? calcBossHp(r, r >= 20, recentAvg) : 0;

            const s = statsByRound[r - 1];
            s.shotDmgSum += avgShotDmg;
            s.legacyDmgSum += avgLegacyDmg;
            s.enemyHpSum += enemyHp;
            s.bossHpSum += bossHp;
            s.assimilatedPegsSum += board.filter(p => p.source === 'assimilated').length;
            s.runePegsSum += board.filter(p => p.source === 'rune').length;
            s.boardAttrShareSum += (totalFromBall + totalFromBoard) > 0
                ? totalFromCultivated / (totalFromBall + totalFromBoard)
                : 0;
            s.chamberWhiteRatioSum += comp.whiteRatio;
        }
    }

    return statsByRound.map((s, idx) => {
        const round = idx + 1;
        const shotDmg = s.shotDmgSum / trials;
        const legacyDmg = s.legacyDmgSum / trials;
        const enemyHp = s.enemyHpSum / trials;
        const bossHp = s.bossHpSum / trials;
        return {
            round,
            shotDmg,
            legacyDmg,
            enemyHp,
            bossHp,
            shotsPerEnemy: enemyHp / Math.max(0.01, shotDmg),
            bossKillTurns: bossHp > 0 ? bossHp / Math.max(0.01, shotDmg * 3) : 0,
            assimilatedPegs: s.assimilatedPegsSum / trials,
            runePegs: s.runePegsSum / trials,
            boardAttrShare: s.boardAttrShareSum / trials,
            chamberWhiteRatio: s.chamberWhiteRatioSum / trials,
        };
    });
}

// ==================== 5. 执行全量模拟与断言门禁 ====================

console.log('=========================================================================');
console.log('  Echo Alchemist Ver 12.0 — 20 回合数值平衡与概率漏斗蒙特卡洛验算');
console.log('=========================================================================\n');

// --- A. 摇奖 40 球物理配比验证 ---
const r1Comp = buildV12ChamberComposition(1, new Set(['white', 'bounce', 'damage']));
const r6Comp = buildV12ChamberComposition(6, new Set(['white', 'bounce', 'damage', 'pyro', 'pierce', 'cryo', 'laser']));
const r16Comp = buildV12ChamberComposition(16, new Set(['white', 'bounce', 'damage', ...ALL_RARITY_UNLOCKABLES]));

console.log('【1. 40 球物理摇奖漏斗配比】');
console.log(`  R1  (初始池): 总=${r1Comp.totalBalls} | 白=${r1Comp.whiteCount} (${(r1Comp.whiteRatio * 100).toFixed(1)}%) · 弹=${r1Comp.counts.bounce} · 伤=${r1Comp.counts.damage} · ✦奇迹=${r1Comp.miracleCount}`);
console.log(`  R6  (4解锁) : 总=${r6Comp.totalBalls} | 白=${r6Comp.whiteCount} (${(r6Comp.whiteRatio * 100).toFixed(1)}%) · 弹=${r6Comp.counts.bounce} · 伤=${r6Comp.counts.damage} · 火=${r6Comp.counts.pyro} 穿=${r6Comp.counts.pierce} 冰=${r6Comp.counts.cryo} 激=${r6Comp.counts.laser} · ✦=${r6Comp.miracleCount}`);
console.log(`  R16 (全解锁): 总=${r16Comp.totalBalls} | 白=${r16Comp.whiteCount} (${(r16Comp.whiteRatio * 100).toFixed(1)}%) · 弹=${r16Comp.counts.bounce} · 伤=${r16Comp.counts.damage} · ✦=${r16Comp.miracleCount}\n`);

assert.equal(r1Comp.totalBalls, 40, 'Chamber must contain 40 balls');
assert.ok(r1Comp.whiteCount >= 30 && r1Comp.whiteCount <= 32, `R1 white balls must be 30–32, got ${r1Comp.whiteCount}`);
assert.ok(r1Comp.counts.bounce >= 4 && r1Comp.counts.bounce <= 5, `R1 bounce balls must be 4–5, got ${r1Comp.counts.bounce}`);
assert.ok(r1Comp.counts.damage >= 2 && r1Comp.counts.damage <= 3, `R1 damage balls must be 2–3, got ${r1Comp.counts.damage}`);
assert.equal(r1Comp.miracleCount, 1, 'R1 must have exactly 1 sealed miracle ball (2.5%)');
assert.ok(r6Comp.counts.laser <= 1, 'High-tier laser ball must be capped at 1');
assert.ok(r16Comp.whiteCount >= 20, `Even at full unlock, white balls must stay >= 20 (50%), got ${r16Comp.whiteCount}`);

// --- B. 初期钉盘稀缺 & 同化配置门禁 ---
const sp = FUNNEL.starterPinboard;
assert.ok(sp.guaranteedCounts.bounce >= 2 && sp.maxInitialCounts.bounce <= 3, 'Starter bounce pegs must be 2–3');
assert.ok(sp.guaranteedCounts.damage >= 1 && sp.maxInitialCounts.damage <= 2, 'Starter damage pegs must be 1–2');
assert.equal(sp.maxInitialCounts.pierce, 0, 'Starter pinboard must not grant free pierce pegs');
assert.equal(FUNNEL.bottomRewardGates.minZoneRound, 4, 'Bottom high-tier zones must unlock at R4+');
assert.equal(FUNNEL.bottomRewardGates.unlockRoundByType.laser, 6, 'Bottom laser zone must unlock at R6+');
assert.equal(FUNNEL.assimilation.maxPerBallDrop, 1, 'Each marble drop assimilates at most 1 white peg');
for (const [attr, ch] of Object.entries(CONFIG.gameplay.assimilationChance)) {
    assert.ok(ch >= 0.08 && ch <= 0.12, `Assimilation chance for ${attr} must be in [0.08, 0.12], got ${ch}`);
}

// --- C. 极端叠层防爆压力测试（对比无软上限百倍崩坏 vs V12 软上限） ---
const hyperRecipe = {
    damage: 30, bounce: 12, pierce: 8, scatter: 10, multicast: 5,
    pyro: 14, cryo: 8, lightning: 14, venom: 12,
};
const legacyHyper = estimateLegacyUncappedShotDamage(hyperRecipe, 4);
const v12Hyper = estimateRecipeExpectedShotDamage(hyperRecipe, { targetsInWave: 4 });
const r15Hp = calcRoundBaseEnemyHp(15);
const lightningDecayLv20 = calcLightningChainDecay(20, 0);
const lightningDecayLv20Res = calcLightningChainDecay(20, 0.35);

console.log('【2. 极端叠层防爆软上限压力测试】');
console.log(`  极端叠层弹 (dmg30/弹12/穿8/散10/连5/火14/雷14/毒12):`);
console.log(`    旧版无软上限单发期望: ${legacyHyper.toFixed(0)} (${(legacyHyper / r15Hp).toFixed(1)}× R15 敌人血量 → 严重崩坏!)`);
console.log(`    V12 防爆软上限单发期望: ${v12Hyper.toFixed(1)} (${(v12Hyper / r15Hp).toFixed(2)}× R15 敌人血量 → 强力可控!)`);
console.log(`    闪电 Lv20 单跳保持系数: 基础=${lightningDecayLv20.toFixed(3)} (<=0.82), 含词条共鸣=${lightningDecayLv20Res.toFixed(3)} (<=0.88)\n`);

assert.ok(legacyHyper > v12Hyper * 5, 'V12 soft-cap must compress hyper-stacked explosions dramatically');
assert.ok(v12Hyper / r15Hp < 12, `Even extreme hyper-stacked bullet must stay < 12x R15 enemy HP, got ${(v12Hyper / r15Hp).toFixed(2)}x`);
assert.ok(lightningDecayLv20 <= 0.82, `Lightning base decay at Lv20 must be <= 0.82, got ${lightningDecayLv20}`);
assert.ok(lightningDecayLv20Res <= 0.88, `Lightning boosted decay at Lv20 must be <= 0.88, got ${lightningDecayLv20Res}`);

// --- D. 慢动作门槛门禁验证 ---
const smR1LowDmg = evaluateSlowMotionGate({ damage: 3, targetMaxHp: 5, round: 1, now: 5000, lastSlowMoAt: 0 });
const smR1HighDmgLowHp = evaluateSlowMotionGate({ damage: 18, targetMaxHp: 5, round: 1, now: 5000, lastSlowMoAt: 0 });
const smR2LowHp = evaluateSlowMotionGate({ damage: 15, targetMaxHp: 8, round: 2, now: 5000, lastSlowMoAt: 0 });
const smR3Valid = evaluateSlowMotionGate({ damage: 14, targetMaxHp: 12, round: 3, now: 5000, lastSlowMoAt: 0 });
const smCooldownBlocked = evaluateSlowMotionGate({ damage: 40, targetMaxHp: 50, round: 8, now: 6500, lastSlowMoAt: 5000 });
const smBossBreak = evaluateSlowMotionGate({ damage: 0, targetMaxHp: 180, round: 5, now: 5100, lastSlowMoAt: 5000, isBreakOrSpecial: true });

assert.equal(smR1LowDmg.allowed, false, 'R1 3-dmg must never trigger slow-mo');
assert.equal(smR1HighDmgLowHp.allowed, false, 'Target maxHp < 10 must never trigger normal slow-mo');
assert.equal(smR2LowHp.allowed, false, 'R2 target maxHp=8 (<10) must never trigger normal slow-mo');
assert.equal(smR3Valid.allowed, true, 'R3 14-dmg against 12-HP target must allow slow-mo');
assert.equal(smCooldownBlocked.allowed, false, 'Slow-mo within 2.2s cooldown must be blocked');
assert.equal(smBossBreak.allowed, true, 'Boss break slow-mo must bypass normal damage gate');

console.log('【3. 慢动作与低血门槛验证】');
console.log(`  R1 3伤/5血=${smR1LowDmg.allowed}(${smR1LowDmg.reason}) | R1 18伤/5血=${smR1HighDmgLowHp.allowed}(${smR1HighDmgLowHp.reason}) | R3 14伤/12血=${smR3Valid.allowed} | 冷却1.5s=${smCooldownBlocked.allowed}(${smCooldownBlocked.reason}) | 破绽=${smBossBreak.allowed}\n`);

// --- E. 运行 4 条路线 20 回合蒙特卡洛 ---
const TRIALS = 250;
const results = {};
for (const key of Object.keys(ROUTES)) {
    results[key] = runSimulation(key, TRIALS);
}

const checkpoints = [1, 2, 3, 5, 8, 10, 12, 15, 18, 20];
console.log(`【4. 四条路线 R1–R20 单发期望伤害 / 击杀发数 / Boss 回合数（每路线 ${TRIALS} 局均值）】`);
console.log('回合 | 普敌HP | 普通玩家(伤/发数) | 积极同化(伤/发数) | 高倍合成(伤/发数) | 元素专精(伤/发数) | 最高/普通比 | BossHP(普通/合成回合)');
console.log('-----+--------+-------------------+-------------------+-------------------+-------------------+-------------+-----------------------');

for (const r of checkpoints) {
    const n = results.casual_normal[r - 1];
    const a = results.active_assimilation[r - 1];
    const p = results.high_plinko_fusion[r - 1];
    const e = results.elemental_specialist[r - 1];
    const maxDmg = Math.max(a.shotDmg, p.shotDmg, e.shotDmg);
    const ratio = maxDmg / Math.max(0.01, n.shotDmg);
    const bossCol = r % 5 === 0
        ? `${Math.round(n.bossHp)} (${n.bossKillTurns.toFixed(1)}T / ${p.bossKillTurns.toFixed(1)}T)`
        : '—';
    console.log(
        `R${String(r).padEnd(3)} | ${String(Math.round(n.enemyHp)).padStart(6)} | `
        + `${n.shotDmg.toFixed(1).padStart(6)} / ${n.shotsPerEnemy.toFixed(2)}发    | `
        + `${a.shotDmg.toFixed(1).padStart(6)} / ${a.shotsPerEnemy.toFixed(2)}发    | `
        + `${p.shotDmg.toFixed(1).padStart(6)} / ${p.shotsPerEnemy.toFixed(2)}发    | `
        + `${e.shotDmg.toFixed(1).padStart(6)} / ${e.shotsPerEnemy.toFixed(2)}发    | `
        + `${ratio.toFixed(2).padStart(6)}×     | ${bossCol}`
    );
}

console.log('\n【5. 同化与属性来源平滑过渡（积极同化路线）】');
for (const r of [1, 5, 10, 15, 20]) {
    const a = results.active_assimilation[r - 1];
    console.log(
        `  R${String(r).padEnd(2)}: 摇奖白珠=${(a.chamberWhiteRatio * 100).toFixed(1)}% | `
        + `自然同化钉=${a.assimilatedPegs.toFixed(1)} | 符文灌注钉=${a.runePegs.toFixed(1)} | `
        + `同化+符文经营钉产出占比=${(a.boardAttrShare * 100).toFixed(1)}%`
    );
}

// --- F. 全曲线健康度自动断言 ---
const r1Normal = results.casual_normal[0];
assert.ok(r1Normal.enemyHp >= 5, `R1 enemy HP must be >= 5 (no 1-HP paper), got ${r1Normal.enemyHp}`);
assert.ok(
    r1Normal.shotsPerEnemy >= 0.7 && r1Normal.shotsPerEnemy <= 2.4,
    `R1 casual shots-to-kill should feel crisp [0.7, 2.4], got ${r1Normal.shotsPerEnemy.toFixed(2)}`
);

for (let r = 1; r <= 20; r++) {
    const n = results.casual_normal[r - 1];
    const p = results.high_plinko_fusion[r - 1];
    const e = results.elemental_specialist[r - 1];
    const ratioP = p.shotDmg / Math.max(0.01, n.shotDmg);
    const ratioE = e.shotDmg / Math.max(0.01, n.shotDmg);
    assert.ok(ratioP <= 4.5, `R${r} high-plinko ratio exploded (${ratioP.toFixed(2)}x > 4.5x)`);
    assert.ok(ratioE <= 4.0, `R${r} elemental ratio exploded (${ratioE.toFixed(2)}x > 4.0x)`);
    // 防刮痧：各路线普通怪击杀发数不崩坏
    assert.ok(n.shotsPerEnemy <= 4.5, `R${r} casual route became bullet-sponge (${n.shotsPerEnemy.toFixed(2)} shots/enemy)`);
    if (r % 5 === 0) {
        assert.ok(n.bossKillTurns >= 1.2 && n.bossKillTurns <= 5.0, `R${r} casual boss turns out of bounds: ${n.bossKillTurns.toFixed(2)}`);
        assert.ok(p.bossKillTurns >= 1.0 && p.bossKillTurns <= 4.5, `R${r} plinko boss turns out of bounds: ${p.bossKillTurns.toFixed(2)}`);
    }
}

// 验证属性来源随回合从「抽珠」平滑过渡到「钉盘经营」
const asmR1 = results.active_assimilation[0];
const asmR15 = results.active_assimilation[14];
assert.ok(
    asmR15.boardAttrShare > asmR1.boardAttrShare + 0.10,
    `Board attribute share should grow significantly from R1 (${(asmR1.boardAttrShare * 100).toFixed(1)}%) to R15 (${(asmR15.boardAttrShare * 100).toFixed(1)}%)`
);
assert.ok(
    asmR15.assimilatedPegs >= 1.5 && asmR15.assimilatedPegs <= 14,
    `R15 natural assimilated pegs should stay precious & meaningful [1.5, 14], got ${asmR15.assimilatedPegs.toFixed(1)}`
);

console.log('\nPASS: ALL VER 12.0 BALANCE, FUNNEL, SOFT-CAP & SLOW-MOTION GATES VERIFIED.');
