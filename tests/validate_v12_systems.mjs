/**
 * tests/validate_v12_systems.mjs — Echo Alchemist Ver 12.0 全链路集成与回归验收套件
 *
 * 覆盖全部 8 项 Ver 12.0 核心需求（静态契约 + 真实无头运行时逻辑双验证）：
 *  #1a 物理摇奖机 40 球真实概率漏斗（CONFIG.balance.v12Funnel.gachaChamber 单一事实源）
 *  #1b 初期钉盘稀缺化 + 底部高阶槽延后解锁 + 稀缺珍贵同化回归与永久落盘
 *  #2  激光连射改为单道高能持续高频照射（0.38s+0.08s×extra 封顶 0.80s，65–85ms 脉冲）
 *  #3  倍率熔炉两侧物理斜挡板 + 中段倾台生效窗口（Row 2~7.5 & <=0.65s）+ 高阶递减增益
 *  #4  连射（multicast）五处语义 100% 统一：首射=0、连射属性=总发数-1
 *  #5  防数值爆炸软上限（CONFIG → damage_calc → 实战 combat_damageEnemy 全链路对齐）
 *  #6  大额伤害慢动作严格下限（单次实伤下限 + 目标 maxHp>=10 + >=2.2s 冷却 + 破绽豁免 + 离战清理）
 *  #7  子弹炼成实弹预演完全复用真实战斗内核（Projectile + mainProjectileRecipe/scatterCopies + Enemy + 持续激光）
 *  #8  渐进式功能披露与资源触发式非阻塞教学（空资源隐藏、获资源披露与防重）
 *
 * 运行方式：node tests/validate_v12_systems.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readText(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// ── Node 无头安全垫片（支持真实导入全部业务与渲染模块） ──
const noop = () => {};
const mockCtx = new Proxy({}, {
    get(_target, prop) {
        if (prop === 'measureText') return (t) => ({ width: String(t ?? '').length * 7 });
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
            return () => ({ addColorStop: noop });
        }
        return noop;
    },
});
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
        addEventListener: noop,
        removeEventListener: noop,
    };
}
if (typeof globalThis.OffscreenCanvas === 'undefined') {
    globalThis.OffscreenCanvas = class {
        constructor(w = 32, h = 32) { this.width = w; this.height = h; }
        getContext() { return mockCtx; }
    };
}
if (typeof globalThis.HTMLCanvasElement === 'undefined') {
    globalThis.HTMLCanvasElement = class {};
}
if (typeof globalThis.Image === 'undefined') {
    globalThis.Image = class {};
}

// 导入全部 Ver 12.0 核心模块
const { CONFIG } = await import('../src/config.js');
const {
    calcEffectiveBaseDamage,
    calcBounceDamageMultiplier,
    calcShotSynergyDampener,
    calcElementalSoftLayer,
    calcEffectivePyroBurnDamage,
    calcLightningChainDecay,
    calcLaserContinuousTickScale,
    calcPlinkoFusionDampenedGain,
    calcRoundBaseEnemyHp,
    evaluateSlowMotionGate,
    DamageCalc,
} = await import('../src/combat/damage_calc.js');
const {
    MIRACLE_UNLOCK_CHANCE,
    resolveRelicMarblePools,
    computeChamberDistribution,
    formatChamberDistributionSummary,
    buildPhysicalChamberBalls,
    rollRelicGatedMarbles,
} = await import('../src/ui/gacha_ceremony.js');
const {
    isHighTierSlotUnlocked,
    filterAllowedSpecialSlots,
    getAllowedBottomRewardTypes,
    seedScarceStarterPinboard,
    buildBottomRewardZones,
    game_phase,
} = await import('../src/game_phase.js');
const { Peg, DropBall, MarbleDefinition } = await import('../src/entities.js');
const { Enemy } = await import('../src/entities/enemy.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { LaserBeam } = await import('../src/effects/particles.js');
const { Vec2 } = await import('../src/utils/math_utils.js');
const {
    getExtraMulticast,
    getTotalShotCount,
    formatMulticastBadge,
    getAmmoSignalEntries,
    getAmmoReadabilityProfile,
    MULTICAST_RULE_EXPLAINER,
} = await import('../src/utils/ammo_readability.js');
const { buildBulletCardModel, renderBulletCardHtml } = await import('../src/ui/bullet_card.js');
const {
    PLINKO_ROWS,
    PLINKO_BUCKETS,
    buildPlinkoBoardConfig,
    dissolveDonorToMarbles,
    finalizePlinkoFusion,
    createPlinkoPhysicsLayout,
    computeBallTiltFactor,
    spawnPlinkoPhysicsBall,
    stepPlinkoPhysicsBall,
} = await import('../src/plinko_fusion.js');
const { combat_system } = await import('../src/combat_system.js');
const { CollisionSystem } = await import('../src/combat/collision.js');
const { game_system } = await import('../src/game_system.js');
const { createShowcaseCombatSandbox, ShowcaseCombatSandbox } = await import('../src/ui/bullet_showcase.js');
const {
    DISCLOSURE_KEYS,
    shouldShowAmmoVault,
    shouldShowPlinkoFusion,
    shouldShowPinboardEdit,
    shouldShowRuneInfusion,
    getFeatureDisclosureState,
    triggerFeatureTip,
    hasSeenFeatureTip,
    resetFeatureTips,
} = await import('../src/ui/progressive_disclosure.js');

const passes = [];
const failures = [];

function verify(req, label, fn) {
    try {
        fn();
        passes.push(`[PASS][${req}] ${label}`);
    } catch (err) {
        failures.push(`[FAIL][${req}] ${label} — ${err?.message || err}`);
    }
}

// ============================================================================
// 1. 需求 #1a：40 球物理摇奖漏斗 + CONFIG.balance.v12Funnel.gachaChamber 单一事实源
// ============================================================================
verify('Req#1a', 'CONFIG.balance.v12Funnel.gachaChamber 结构完整且被 gacha_ceremony 真实读取', () => {
    const gc = CONFIG?.balance?.v12Funnel?.gachaChamber;
    assert.ok(gc, '缺少 CONFIG.balance.v12Funnel.gachaChamber');
    assert.equal(gc.totalBalls, 40);
    assert.equal(gc.miracleBallCount, 1);
    assert.equal(MIRACLE_UNLOCK_CHANCE, 0.025);

    const gachaSrc = readText('src/ui/gacha_ceremony.js');
    assert.ok(gachaSrc.includes('CONFIG?.balance?.v12Funnel?.gachaChamber'), 'gacha_ceremony.js 未消费 v12Funnel.gachaChamber');

    // 验证 R1 初始球舱配比（白占大头 >= 70%，少量弹/伤，1 颗奇迹金珠）
    const r1Game = { round: 1, ownedRelics: [], unlockedWeights: { ...CONFIG.probabilities } };
    const pools = resolveRelicMarblePools(r1Game);
    assert.deepEqual(pools.unlockedList.sort(), ['bounce', 'damage', 'white'], '默认 CONFIG.probabilities 不应被误判为全属性解锁');
    assert.ok(pools.lockedList.length >= 6, '未解锁稀有属性池应非空');

    const distR1 = computeChamberDistribution(r1Game);
    assert.equal(distR1.totalBalls, 40);
    assert.equal(distR1.miracleCount, 1);
    assert.equal(distR1.counts.bounce, gc.starterQuotas.bounce);
    assert.equal(distR1.counts.damage, gc.starterQuotas.damage);
    assert.ok(distR1.counts.white >= 28 && distR1.counts.white <= 34, `R1 白珠异常: ${distR1.counts.white}`);

    const summary = formatChamberDistributionSummary(distR1);
    assert.ok(summary.includes(`白${distR1.counts.white}`) && summary.includes('✦1'), `顶栏配比文案异常: ${summary}`);

    const ballsR1 = buildPhysicalChamberBalls(r1Game, 72, distR1);
    assert.equal(ballsR1.length, 40);
    assert.equal(ballsR1.filter(b => b.miracle).length, 1);
    assert.equal(ballsR1.filter(b => b.type === 'white' && !b.miracle).length, distR1.counts.white);

    // 动态修改 CONFIG.balance.v12Funnel.gachaChamber 验证非硬编码
    const origBounce = gc.starterQuotas.bounce;
    try {
        gc.starterQuotas.bounce = 4;
        const distMut = computeChamberDistribution(r1Game);
        assert.equal(distMut.counts.bounce, 4, 'gacha_ceremony 未动态读取 starterQuotas.bounce');
        assert.equal(distMut.counts.white, distR1.counts.white + 1);
    } finally {
        gc.starterQuotas.bounce = origBounce;
    }

    // R6 含多遗物解锁（含高阶激光）：白珠保底 >=25、高阶<=1、无头抽取兼容
    const r6Game = { round: 6, ownedRelics: [], unlockedMarbles: ['pierce', 'pyro', 'cryo', 'laser'] };
    const distR6 = computeChamberDistribution(r6Game);
    assert.equal(distR6.totalBalls, 40);
    assert.ok(distR6.counts.white >= 25, `R6 白珠低于保底: ${distR6.counts.white}`);
    assert.ok((distR6.counts.laser || 0) <= 1, `R6 激光超限: ${distR6.counts.laser}`);
    const rolled = rollRelicGatedMarbles(r6Game, 3, () => 0.5);
    assert.equal(rolled.length, 3);
});

// ============================================================================
// 2. 需求 #1b：初期钉盘稀缺化 + 底部高阶槽延后解锁 + 稀缺珍贵同化与永久落盘
// ============================================================================
verify('Req#1b', '初期钉盘稀缺生成 & 底部高阶特殊槽延后解锁（消费 v12Funnel）', () => {
    const starterCfg = CONFIG.balance.v12Funnel.starterPinboard;
    assert.ok(starterCfg && CONFIG.balance.v12Funnel.bottomRewardGates);

    // 构造 60 颗钉子测试稀缺开局种子
    const pegs = [];
    const layout = [{ id: 'slot0', pegStates: {} }];
    for (let i = 0; i < 60; i++) {
        const p = new Peg(40 + (i % 10) * 30, 120 + Math.floor(i / 10) * 30, i % 3 === 0 ? 'pyro' : 'pierce');
        p.moduleSlotIdx = 0;
        p.modulePegIdx = i;
        pegs.push(p);
    }
    const mockGame = {
        round: 1,
        pinboardStarterSeeded: false,
        _runStateRestoreActive: false,
        pegs,
        currentModuleLayout: layout,
    };
    const res = seedScarceStarterPinboard(mockGame, () => 0.001);
    assert.equal(res.seeded, true);
    assert.equal(mockGame.pinboardStarterSeeded, true);

    const byType = {};
    for (const p of pegs) byType[p.type] = (byType[p.type] || 0) + 1;
    assert.ok((byType.bounce || 0) >= starterCfg.guaranteedCounts.bounce && (byType.bounce || 0) <= starterCfg.maxInitialCounts.bounce);
    assert.ok((byType.damage || 0) >= starterCfg.guaranteedCounts.damage && (byType.damage || 0) <= starterCfg.maxInitialCounts.damage);
    for (const forbidden of starterCfg.forbiddenStarterTypes) {
        assert.equal(byType[forbidden] || 0, 0, `开局钉盘严禁白送 ${forbidden} 钉`);
    }

    // 底部高阶槽与特殊槽延后解锁
    const r1 = { round: 1, ownedRelics: [] };
    const r2 = { round: 2, ownedRelics: [] };
    const r4 = { round: 4, ownedRelics: [] };
    const r6 = { round: 6, ownedRelics: [] };

    assert.deepEqual(filterAllowedSpecialSlots(r1, ['multicast', 'recall', 'split', 'wheel', 'giant']), ['multicast']);
    assert.deepEqual(filterAllowedSpecialSlots(r2, ['multicast', 'recall', 'split', 'wheel', 'giant']), ['multicast']);
    assert.equal(isHighTierSlotUnlocked(r1, 'laser'), false);
    assert.equal(isHighTierSlotUnlocked(r1, 'explosive'), false);
    assert.deepEqual(getAllowedBottomRewardTypes(r1), []);
    const r1Bottom = buildBottomRewardZones(r1, 420, 375, 667);
    assert.deepEqual(r1Bottom.zones, []);
    assert.deepEqual(r1Bottom.barriers, []);
    assert.ok(getAllowedBottomRewardTypes(r4).includes('explosive'));
    assert.equal(getAllowedBottomRewardTypes(r4).includes('laser'), false);
    assert.ok(getAllowedBottomRewardTypes(r6).includes('laser'));
});

verify('Req#1b', '稀缺珍贵同化机制回归：低概率 + 单珠上限1 + 单回合上限2 + 永久落盘 + 禁同化白/激光珠', () => {
    const assimCfg = CONFIG.balance.v12Funnel.assimilation;
    assert.equal(assimCfg.enabled, true);
    assert.equal(assimCfg.maxPerBallDrop, 1);
    assert.equal(assimCfg.maxPerRound, 2);

    const layout = [{ id: 'slot0', pegStates: {} }];
    const pegs = [];
    for (let i = 0; i < 20; i++) {
        const p = new Peg(50 + i * 12, 200, 'normal');
        p.moduleSlotIdx = 0;
        p.modulePegIdx = i;
        pegs.push(p);
    }

    const recorded = [];
    const game = {
        round: 2,
        pegs,
        shockwaves: [],
        currentModuleLayout: layout,
        roundAssimilationCount: 0,
        runAssimilationCount: 0,
        _ignorePersistedDisclosureTips: true,
        spawn_createAssimilationPulse: noop,
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
        phase_recordPegAssimilation: function (peg, attrType, meta) {
            recorded.push({ peg, attrType, meta });
            return game_phase.phase_recordPegAssimilation.call(this, peg, attrType, meta);
        },
    };
    const origGlobalGame = globalThis.game;
    globalThis.game = game;
    try {
        // 1) 白珠与激光珠绝不可同化普通白钉
        const whiteBall = new DropBall(100, 100, new MarbleDefinition('white'), { collected: [], multicast: 0, totalHits: 0 });
        whiteBall._physicsRandom = () => 0.0001;
        whiteBall.handlePegInteraction(pegs[0], game);
        assert.equal(pegs[0].type, 'normal', '白珠不应同化白钉');

        const laserBall = new DropBall(100, 100, new MarbleDefinition('laser'), { collected: [], multicast: 0, totalHits: 0 });
        laserBall._physicsRandom = () => 0.0001;
        laserBall.handlePegInteraction(pegs[0], game);
        assert.equal(pegs[0].type, 'normal', '激光珠不应同化白钉');

        // 2) 第一颗火焰珠连撞 3 颗白钉：受 maxPerBallDrop=1 限制，仅同化 1 颗并永久落盘
        const pyroBall1 = new DropBall(100, 100, new MarbleDefinition('pyro'), { collected: [], multicast: 0, totalHits: 0 });
        pyroBall1._physicsRandom = () => 0.0001;
        pyroBall1.handlePegInteraction(pegs[0], game);
        pyroBall1.handlePegInteraction(pegs[1], game);
        pyroBall1.handlePegInteraction(pegs[2], game);
        assert.equal(pegs[0].type, 'pyro');
        assert.ok(pegs[0].assimilationPulseTimer > 0, '同化后应激活光环脉冲计时');
        assert.equal(pegs[1].type, 'normal', '单颗弹珠单次下落最多同化 1 颗白钉');
        assert.equal(pegs[2].type, 'normal');
        assert.equal(game.roundAssimilationCount, 1);
        assert.equal(layout[0].pegStates['0']?.type, 'pyro', '同化结果必须永久写入 currentModuleLayout.pegStates');
        assert.equal(hasSeenFeatureTip(game, DISCLOSURE_KEYS.PEG_ASSIMILATION), true, '首次同化应触发机制引导卡');

        // 3) 第二、三颗冰霜珠测试单回合上限 maxPerRound=2
        const cryoBall2 = new DropBall(100, 100, new MarbleDefinition('cryo'), { collected: [], multicast: 0, totalHits: 0 });
        cryoBall2._physicsRandom = () => 0.0001;
        cryoBall2.handlePegInteraction(pegs[1], game);
        assert.equal(pegs[1].type, 'cryo');
        assert.equal(game.roundAssimilationCount, 2);

        const cryoBall3 = new DropBall(100, 100, new MarbleDefinition('cryo'), { collected: [], multicast: 0, totalHits: 0 });
        cryoBall3._physicsRandom = () => 0.0001;
        cryoBall3.handlePegInteraction(pegs[2], game);
        assert.equal(pegs[2].type, 'normal', '达到单回合自然同化上限 2 后应拦截第 3 颗');
        assert.equal(recorded.length, 2);
    } finally {
        globalThis.game = origGlobalGame;
    }
});

// ============================================================================
// 3. 需求 #2：激光连射改为单道高能持续高频照射
// ============================================================================
verify('Req#2', '激光连射合并为单道持续高频照射（0.38s+0.08s×extra, 65-85ms, 精确 1+extra 次脉冲）', () => {
    const makeLaserHost = () => {
        const host = {
            width: 375,
            height: 667,
            phase: 'combat',
            round: 4,
            isShowcaseSandbox: true,
            suppressCombatEffects: false,
            activeRunewordEffects: {},
            activeElementResonances: {},
            ownedRelics: [],
            ammoQueue: [],
            burstQueue: [],
            enemies: [],
            particles: [],
            laserBeams: [],
            shotDamageMap: new Map(),
            shotDamageHistory: [],
            shotIdCounter: 0,
            roundDamage: 0,
            currentShotDamage: 0,
            currentShotDamageByAttr: {},
            _continuousLaserFiring: false,
            _continuousLaserState: null,
            _laserFadeOutFrames: 0,
            isVisualEffectActive: false,
            ui_renderRecipeHUD: noop,
            ui_updateRoundDamage: noop,
            ui_updateDamageStats: noop,
            triggerScreenShake: noop,
            triggerScreenShakeAdvanced: noop,
            spawn_createFloatingText: noop,
            spawn_createParticle: noop,
            spawn_createShockwave: noop,
            spawn_createImpactBlast: noop,
            spawn_pushParticleWithLimit(item) {
                if (item instanceof LaserBeam || Array.isArray(item?.segments)) this.laserBeams.push(item);
                else this.particles.push(item);
                return true;
            },
            combat_triggerBigDamageSlowMo: () => false,
            combat_triggerChromaticAberration: noop,
            combat_checkBossPhaseChange: noop,
            combat_skillCharge_awardFirstShotBonus: noop,
            combat_finalizeEnemyKill: noop,
            sys_getCombatBounds() { return { left: 0, right: 375 }; },
            combat_reportDamage: noop,
            combat_recordDamage(amount, attr, src, sid) {
                this.roundDamage += amount;
                if (sid != null && this.shotDamageMap.has(sid)) {
                    this.shotDamageMap.get(sid).total += amount;
                }
            },
            combat_calcContinuousLaserPlan: combat_system.combat_calcContinuousLaserPlan,
            combat_fireNextShot: combat_system.combat_fireNextShot,
            combat_laser_fire: combat_system.combat_laser_fire,
            combat_continuousLaser_update: combat_system.combat_continuousLaser_update,
            combat_damageEnemy: combat_system.combat_damageEnemy,
            combat_getHitFeedbackLabel: () => null,
            combat_getBossVulnerabilityProfile: combat_system.combat_getBossVulnerabilityProfile,
            combat_applyBossVulnerability: combat_system.combat_applyBossVulnerability,
            combat_updateBossVulnerabilityProgress: combat_system.combat_updateBossVulnerabilityProgress,
            _laser_blendRefractionColor: combat_system._laser_blendRefractionColor,
            combat_laser_castRay: CollisionSystem.combat_laser_castRay,
            combat_laser_processPenetration: CollisionSystem.combat_laser_processPenetration,
        };
        return host;
    };

    const host = makeLaserHost();
    const plan0 = host.combat_calcContinuousLaserPlan({ isLaser: true, laser: 1, multicast: 0 });
    assert.equal(plan0.isContinuous, false);
    assert.equal(plan0.totalHits, 1);

    const plan3 = host.combat_calcContinuousLaserPlan({ isLaser: true, laser: 1, multicast: 3 });
    assert.equal(plan3.isContinuous, true);
    assert.equal(plan3.totalHits, 4);
    assert.ok(Math.abs(plan3.durationSec - 0.62) < 1e-6, `durationSec=${plan3.durationSec}`);
    assert.ok(plan3.pulseIntervalMs >= 65 && plan3.pulseIntervalMs <= 85, `pulseIntervalMs=${plan3.pulseIntervalMs}`);

    const plan10 = host.combat_calcContinuousLaserPlan({ isLaser: true, laser: 1, multicast: 10 });
    assert.ok(Math.abs(plan10.durationSec - 0.80) < 1e-6, `超大连射持续时长应封顶 0.80s, got ${plan10.durationSec}`);
    assert.ok(plan10.perPulseDamageScale < 1, '高连射激光应启用单脉冲防爆缩放');

    // 验证 burstQueue 仅入队 1 发主激光，绝不拆成多次间隔发射
    host.ammoQueue = [{ damage: 10, isLaser: true, laser: 1, multicast: 2 }];
    host.combat_fireNextShot(new Vec2(0, -12));
    assert.equal(host.burstQueue.length, 1, '激光连射严禁拆入多条 burstQueue');
    assert.equal(host.burstQueue[0].recipe.isLaser, true);

    // 运行完整持续高频照射（multicast=2 -> 精确 3 次脉冲命中同一敌人）
    const target = new Enemy(187, 220, 46, 46, 200, 200, 'normal', [], host);
    host.enemies = [target];
    const shot = host.burstQueue.shift();
    host.combat_laser_fire(187, 520, shot.vel, shot.recipe, shot.shotId);
    assert.equal(host._continuousLaserFiring, true);
    assert.ok(host.laserBeams.length >= 1 && host.laserBeams[0]._baseInitialWidth > 0, '光束应记录 _baseInitialWidth 用于脉动');

    let guard = 0;
    while ((host._continuousLaserFiring || host._laserFadeOutFrames > 0) && guard < 180) {
        host.combat_continuousLaser_update(1.0);
        guard++;
    }
    assert.equal(host._continuousLaserFiring, false);
    assert.equal(200 - target.hp, 30, `multicast=2 激光 10伤 应精确造成 3×10=30 伤害，实际=${200 - target.hp}`);
    assert.equal(host.shotDamageHistory.length, 1, '持续照射结束应统一冲刷 shotDamageHistory');
    assert.equal(host.shotDamageHistory[0].total, 30);
});

// ============================================================================
// 4. 需求 #3：倍率熔炉两侧斜挡板 + 中段倾台生效窗口 + 高阶递减增益
// ============================================================================
verify('Req#3', 'Plinko 两侧物理斜挡板防外逃 + 中段倾台窗口（Row 2~7.5 & <=0.65s）+ 熔炉防爆递减', () => {
    const board = buildPlinkoBoardConfig({ slotWiden: 0, slagSalvage: 0, magnetBias: 0, essenceClone: 0, critOverload: 0 }, 42);
    assert.equal(board.rows, PLINKO_ROWS);
    assert.equal(board.bucketCount, PLINKO_BUCKETS);

    const layout = createPlinkoPhysicsLayout(350, 280, board);
    assert.ok(layout.rails?.left && layout.rails?.right, '缺少两侧物理斜挡板几何');
    assert.ok(layout.tiltZone && layout.tiltZone.yEnd > layout.tiltZone.yStart, '中段倾台窗口上下界异常');

    // 验证倾台因子：顶部=0、中段>0、底部=0、超时=0
    const topBall = { y: layout.tiltZone.yStart - 8, tiltWindowElapsed: 0 };
    const midBall = { y: (layout.tiltZone.yStart + layout.tiltZone.yEnd) * 0.5, tiltWindowElapsed: 0.12 };
    const botBall = { y: layout.tiltZone.yEnd + 8, tiltWindowElapsed: 0.12 };
    const expiredBall = { y: (layout.tiltZone.yStart + layout.tiltZone.yEnd) * 0.5, tiltWindowElapsed: 0.90 };
    assert.equal(computeBallTiltFactor(topBall, layout).factor, 0, '顶部刚出漏斗倾台力必须为 0');
    assert.ok(computeBallTiltFactor(midBall, layout).factor > 0.5, '中段钉阵倾台力应生效');
    assert.equal(computeBallTiltFactor(botBall, layout).factor, 0, '底部接近分槽隔板倾台力必须归 0');
    assert.equal(computeBallTiltFactor(expiredBall, layout).factor, 0, '超过有效窗口时长后倾台力必须归 0');

    // 高速撞向斜挡板压力测试：不得穿透挡板逃出三角形外翼
    const ball = spawnPlinkoPhysicsBall({ key: 'pyro', weight: 1 }, layout, () => 0.5);
    ball.vx = 520;
    let railHitCount = 0;
    for (let step = 0; step < 360 && !ball.landed; step++) {
        stepPlinkoPhysicsBall(ball, 1 / 60, layout, 1.0, {
            rng: () => 0.5,
            onRailHit: () => { railHitCount++; },
        });
    }
    assert.equal(ball.landed, true, '斜挡板压力测试弹珠应正常落槽不卡死');
    assert.ok(railHitCount >= 1 || (ball.railHits || 0) >= 1, '高速侧冲弹珠应被斜挡板物理拦截反弹');
    assert.ok(ball.bucket >= 0 && ball.bucket < PLINKO_BUCKETS);

    // 验证熔炉防爆递减（高存量 T3 合成增益显著压缩且封顶 <= 8）
    const dampened = calcPlinkoFusionDampenedGain('pyro', 12, 16, 3);
    assert.ok(dampened <= 8 && dampened < 16, `T3 高存量熔炉增益未受软上限压缩: ${dampened}`);
});

// ============================================================================
// 5. 需求 #4：连射（multicast）五处语义 100% 统一（首射=0、连射属性=总发数-1）
// ============================================================================
verify('Req#4', 'multicast 五处链路 100% 统一：产出→展示→拆珠→实发/激光→预演', () => {
    assert.ok(MULTICAST_RULE_EXPLAINER.includes('普通单发不算连射'), '缺少连射规则说明文案');

    // (1) ammo_readability 权威语义
    const single = { damage: 6, bounce: 1, multicast: 0 };
    const dirtyBool = { damage: 6, multicast: true };
    const triple = { damage: 6, multicast: 2 };
    const windLocked = { damage: 6, wind: 2, multicast: 3 };

    assert.equal(getExtraMulticast(single), 0);
    assert.equal(getTotalShotCount(single), 1);
    assert.equal(formatMulticastBadge(single), '');
    assert.equal(getExtraMulticast(dirtyBool), 0, '布尔脏值 multicast:true 绝不可当作 1 层连射');
    assert.equal(getAmmoSignalEntries(single).some(e => e.key === 'multicast' || e.key === 'damage'), false);

    assert.equal(getExtraMulticast(triple), 2);
    assert.equal(getTotalShotCount(triple), 3);
    assert.equal(formatMulticastBadge(triple, 'short'), '×3');
    assert.equal(formatMulticastBadge(triple, 'full'), '连射+2 (3连发)');
    assert.equal(getTotalShotCount(windLocked), 1);
    assert.equal(formatMulticastBadge(windLocked), '');
    assert.equal(getAmmoReadabilityProfile(single).multicastCount, 1);
    assert.equal(getAmmoReadabilityProfile(triple).multicastCount, 3);

    // (2) bullet_card 展示
    const mSingle = buildBulletCardModel(single, 0);
    assert.equal(mSingle.hits, 1);
    assert.equal(mSingle.statsBadge, '伤6');
    const htmlSingle = renderBulletCardHtml(single);
    assert.equal(/×1|连射/.test(htmlSingle), false, `单发弹卡不应含 ×1/连射: ${htmlSingle}`);

    const mTriple = buildBulletCardModel(triple, 0);
    assert.equal(mTriple.hits, 3);
    assert.equal(mTriple.statsBadge, '伤6 ×3');

    // (3) Plinko 拆珠与合成：单发拆 0 颗连射珠，multicast=2 拆 2 颗
    const singleMarbles = dissolveDonorToMarbles(single);
    assert.equal(singleMarbles.filter(m => m.key === 'multicast').length, 0, '单发副弹严禁拆出连射珠');
    const boolMarbles = dissolveDonorToMarbles(dirtyBool);
    assert.equal(boolMarbles.filter(m => m.key === 'multicast').length, 0, '布尔脏值副弹严禁拆出连射珠');
    const tripleMarbles = dissolveDonorToMarbles(triple);
    assert.equal(tripleMarbles.filter(m => m.key === 'multicast').length, 2, 'multicast=2 副弹应精确拆出 2 颗连射珠');

    const board = buildPlinkoBoardConfig({}, 1);
    const fusionRes = finalizePlinkoFusion({
        primaryRecipe: single,
        donorRecipe: single,
        board,
        drops: singleMarbles.map(marble => ({ marble, bucket: 0, multiplier: 1, gain: 1 })),
        round: 3,
    });
    assert.equal(fusionRes.product.multicast, 0, '双单发合成产物 multicast 应仍为 0');

    // (4) 源码契约：game_phase / ui_system / combat_system(风蝶阵) 对齐
    const gamePhaseSrc = readText('src/game_phase.js');
    assert.ok(!gamePhaseSrc.includes('calc_compileCollectionToRecipe(marbleDef, session.collected, session.multicast > 0)'), 'game_phase.js 不得再向 calc_compileCollectionToRecipe 传 boolean');
    const uiSystemSrc = readText('src/ui_system.js');
    assert.ok(!uiSystemSrc.includes("label: 'x' + recipe.multicast"), 'ui_system.js 不得将 extraMulticast 显示成 x1');
    const combatSrc = readText('src/combat_system.js');
    assert.ok(!combatSrc.includes('const multicast = bulletConfig.multicast || 1;'), 'combat_system.js 风蝶阵不得把 multicast=0 兜底成 1');
});

// ============================================================================
// 6. 需求 #5：防数值爆炸软上限全链路对齐（CONFIG → damage_calc → 实战 combat_damageEnemy）
// ============================================================================
verify('Req#5', '软上限公式与实战 combat_damageEnemy 一致（低层原值保留，极限叠层强收敛）', () => {
    // 早期低数值 100% 恒等
    assert.equal(calcEffectiveBaseDamage(5), 5);
    assert.equal(calcEffectiveBaseDamage(12), 12);
    assert.ok(calcEffectiveBaseDamage(30) < 26, `dmg=30 应对数压缩, got ${calcEffectiveBaseDamage(30)}`);
    assert.equal(calcBounceDamageMultiplier(2), 1.0);
    assert.ok(calcBounceDamageMultiplier(6) < 0.65 && calcBounceDamageMultiplier(6) >= 0.35);
    assert.ok(calcLightningChainDecay(20, 0) <= 0.82);
    assert.ok(calcElementalSoftLayer('venom', 6) === 6 && calcElementalSoftLayer('venom', 16) < 13);
    assert.ok(calcEffectivePyroBurnDamage(14, 600) < (14 * 600) / 200);

    // 验证实战 combat_damageEnemy 真正接通 V12 软上限（防止理论模型与实战脱节）
    const makeCombatHost = () => ({
        phase: 'combat',
        round: 15,
        isShowcaseSandbox: true,
        suppressCombatEffects: true,
        enemies: [],
        ownedRelics: [],
        activeRunewordEffects: {},
        activeElementResonances: {},
        shotDamageMap: new Map(),
        roundDamage: 0,
        currentShotDamage: 0,
        currentShotDamageByAttr: {},
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
        spawn_createShockwave: noop,
        spawn_createImpactBlast: noop,
        spawn_pushParticleWithLimit: noop,
        triggerScreenShake: noop,
        combat_reportDamage: noop,
        combat_recordDamage: noop,
        combat_triggerChromaticAberration: noop,
        combat_triggerBigDamageSlowMo: () => false,
        combat_getHitFeedbackLabel: () => null,
        combat_getBossVulnerabilityProfile: combat_system.combat_getBossVulnerabilityProfile,
        combat_applyBossVulnerability: combat_system.combat_applyBossVulnerability,
        combat_updateBossVulnerabilityProgress: combat_system.combat_updateBossVulnerabilityProgress,
        combat_damageEnemy: combat_system.combat_damageEnemy,
    });

    const host = makeCombatHost();
    // 1) 早期普通子弹（dmg=5）在实战中 100% 保留原值
    const earlyEnemy = new Enemy(100, 100, 40, 40, 100, 100, 'normal', [], host);
    host.enemies = [earlyEnemy];
    host.combat_damageEnemy(earlyEnemy, { config: { damage: 5, bounce: 1, pierce: 0, scatter: 0, multicast: 0 }, pos: new Vec2(100, 100), isCopy: false, bouncesLeft: 1, piercesLeft: 0 });
    assert.equal(100 - earlyEnemy.hp, 5, `早期 5 伤应精确保留为 5，实际=${100 - earlyEnemy.hp}`);

    // 2) 极限叠层弹（dmg=30, multicast=5, scatter=10, bounce=12, pierce=8, venom=16）在实战中被软上限收敛
    const lateEnemy = new Enemy(100, 100, 40, 40, 500, 500, 'normal', [], host);
    host.enemies = [lateEnemy];
    const extremeConfig = { damage: 30, multicast: 5, scatter: 10, bounce: 12, pierce: 8, venom: 16 };
    host.combat_damageEnemy(lateEnemy, { config: extremeConfig, pos: new Vec2(100, 100), isCopy: false, bouncesLeft: 12, piercesLeft: 8 });
    const actualExtremeHit = 500 - lateEnemy.hp;
    const expectedBase = calcEffectiveBaseDamage(30) * calcShotSynergyDampener(extremeConfig).shotDamageScale;
    assert.ok(actualExtremeHit < 15, `实战 combat_damageEnemy 未接入 V12 软上限：极限弹单次裸伤=${actualExtremeHit}（预期收敛至 ~${expectedBase.toFixed(1)}）`);
    assert.ok(lateEnemy.venomStacks <= Math.ceil(calcElementalSoftLayer('venom', 16)) + 1, `高叠层 venom 未应用软上限: ${lateEnemy.venomStacks}`);
});

// ============================================================================
// 7. 需求 #6：大额伤害慢动作严格下限与清理
// ============================================================================
verify('Req#6', '慢动作严格执行绝对伤害下限 + 目标 maxHp>=10 + >=2.2s 冷却 + 破绽豁免 + 离战清理', () => {
    const smCfg = CONFIG.balance.v12Funnel.slowMotion;
    assert.equal(smCfg.minAbsoluteDamage, 12);
    assert.equal(smCfg.minTargetMaxHp, 10);
    assert.ok(smCfg.cooldownMs >= 2200);
    assert.ok(calcRoundBaseEnemyHp(1) >= 5, 'R1 敌人血量不应再是 1 血纸片');

    // 直接通过 game_system.combat_triggerBigDamageSlowMo 验证全部边界
    const makeSlowMoHost = (round = 1) => ({
        phase: 'combat',
        round,
        suppressCombatEffects: false,
        isShowcaseSandbox: false,
        slowMotionTimer: 0,
        isSlowMotion: false,
        timeScale: 1.0,
        baseTimeScale: 1.0,
        _lastBigSlowMoAt: 0,
        _burstDamageSamples: [],
        _lastDamageContext: null,
        _slowMotionLabel: '',
        enemies: [],
        triggerScreenShake: noop,
        combat_triggerBigDamageSlowMo: game_system.combat_triggerBigDamageSlowMo,
        combat_clearSlowMotion: game_system.combat_clearSlowMotion,
    });

    const g1 = makeSlowMoHost(1);
    assert.equal(g1.combat_triggerBigDamageSlowMo(3, 'damage', null, { targetMaxHp: 20, singleHitDamage: 3, now: 5000 }), false, '3 伤严禁触发慢动作');
    assert.equal(g1.combat_triggerBigDamageSlowMo(5, 'damage', null, { targetMaxHp: 20, singleHitDamage: 5, now: 5100 }), false, '5 伤严禁触发慢动作');
    assert.equal(g1.combat_triggerBigDamageSlowMo(18, 'damage', null, { targetMaxHp: 5, singleHitDamage: 18, now: 5200 }), false, 'maxHp=5 杂兵严禁触发慢动作');
    assert.equal(g1.combat_triggerBigDamageSlowMo(18, 'damage', null, { targetMaxHp: 9, singleHitDamage: 18, now: 5300 }), false, 'maxHp=9 杂兵严禁触发慢动作');
    // 模拟 3 伤连打累计 18 爆发伤：单次实伤仍为 3 < 12，必须拦截
    g1._lastDamageContext = { singleHitDamage: 3, targetMaxHp: 20, at: 5400 };
    assert.equal(g1.combat_triggerBigDamageSlowMo(18, 'damage', null, { now: 5400 }), false, '低伤多段累计 18 严禁误触慢动作');

    // R3 合法重击（14 伤 / 15 血）放行，且随后 <2.2s 冷却拦截，>=2.2s 破绽击破放行
    const g3 = makeSlowMoHost(3);
    assert.equal(g3.combat_triggerBigDamageSlowMo(14, 'damage', null, { targetMaxHp: 15, singleHitDamage: 14, now: 10000 }), true, 'R3 14伤/15血应允许触发慢动作');
    assert.equal(g3.isSlowMotion, true);
    assert.equal(g3.combat_triggerBigDamageSlowMo(30, 'damage', null, { targetMaxHp: 40, singleHitDamage: 30, now: 11500 }), false, '1.5s 冷却内必须拦截');
    assert.equal(g3.combat_triggerBigDamageSlowMo(0, 'break', '💥 破绽击破！', { targetMaxHp: 80, isBossBreak: true, now: 12300 }), true, '>=2.2s 后首领破绽击破应放行');

    g3.combat_clearSlowMotion();
    assert.equal(g3.isSlowMotion, false);
    assert.equal(g3.slowMotionTimer, 0);
    assert.equal(g3._slowMotionLabel, '');

    // evaluateSlowMotionGate 直接校验
    assert.equal(evaluateSlowMotionGate({ damage: 11, targetMaxHp: 20, round: 1, now: 5000, lastSlowMoAt: 0 }).allowed, false);
    assert.equal(evaluateSlowMotionGate({ damage: 16, targetMaxHp: 20, round: 6, now: 5000, lastSlowMoAt: 0 }).allowed, false, 'R6 基准血量 29×0.65=19，16 伤应拦截');
    assert.equal(evaluateSlowMotionGate({ damage: 20, targetMaxHp: 29, round: 6, now: 5000, lastSlowMoAt: 0 }).allowed, true);
});

// ============================================================================
// 8. 需求 #7：子弹炼成实弹预演完全复用真实战斗发射机制（零污染真实 game）
// ============================================================================
verify('Req#7', 'bullet_showcase.js 复用真实 Projectile/Enemy/scatterCopies/持续激光且零污染 realGame', () => {
    const showcaseSrc = readText('src/ui/bullet_showcase.js');
    for (const token of ['new Projectile(', 'new Enemy(', 'mainProjectileRecipe(', 'scatterCopies(', 'combat_laser_fire', 'combat_continuousLaser_update', 'pxDrawProjectile', 'drawPixelLaser', 'normalizeDamageFloatDisplay']) {
        assert.ok(showcaseSrc.includes(token), `bullet_showcase.js 缺少真实内核复用: ${token}`);
    }

    // 用 Proxy 捕获任何对 realGame 的非法写入
    const mutations = [];
    const realGameTarget = {
        round: 4,
        flatDamageBonus: 1,
        chaosPactDamageMult: 1,
        ownedRelics: [],
        activeRunewordEffects: {},
        activeElementResonances: {},
        perfQualityLevel: 'high',
        projectiles: [],
        enemies: [],
    };
    const realGameProxy = new Proxy(realGameTarget, {
        set(_t, prop) {
            mutations.push(String(prop));
            return true;
        },
    });

    const sandbox = createShowcaseCombatSandbox(realGameProxy, { width: 375, height: 667 });
    assert.ok(sandbox instanceof ShowcaseCombatSandbox);
    assert.equal(sandbox.enemies.length, 3);
    assert.ok(sandbox.enemies.every(e => e instanceof Enemy), '预演靶标必须是真实 Enemy 实例');

    // (1) 实体散射+弹射+火焰+连射配方
    sandbox.fireRecipe({ damage: 8, scatter: 2, bounce: 2, pyro: 2, multicast: 1 }, 1);
    assert.equal(sandbox.burstQueue.length, 2, 'multicast=1 实体弹预演应入队 2 发');
    let sawRealProjectile = false;
    for (let f = 0; f < 140; f++) {
        sandbox.step(1, 1 / 60);
        if (sandbox.projectiles.some(p => p instanceof Projectile)) sawRealProjectile = true;
    }
    assert.equal(sawRealProjectile, true, '预演必须生成真实 Projectile 实例');
    assert.ok(sandbox.roundDamage > 0, `预演实弹应产生真实伤害，实际=${sandbox.roundDamage}`);
    assert.ok(sandbox.floatNums.length > 0 || sandbox.roundDamage > 0);
    for (const fn of sandbox.floatNums) {
        assert.equal(/火焰伤害|冰霜伤害|🔥|❄️/.test(fn.text), false, `预演飘字应经 normalizeDamageFloatDisplay 剥离前缀: ${fn.text}`);
    }

    // (2) 激光连射预演：走单道持续高频照射而非拆成多发
    sandbox.clearActiveVolley();
    sandbox.roundDamage = 0;
    sandbox.fireRecipe({ damage: 10, isLaser: true, laser: 2, bounce: 1, multicast: 2 }, 1);
    assert.equal(sandbox.burstQueue.length, 1, '预演激光连射应合并为 1 条持续照射任务');
    let sawRealBeam = false;
    for (let f = 0; f < 90; f++) {
        sandbox.step(1, 1 / 60);
        if (sandbox.laserBeams.some(b => b instanceof LaserBeam)) sawRealBeam = true;
    }
    assert.equal(sawRealBeam, true, '预演激光必须生成真实 LaserBeam 实例');
    assert.ok(sandbox.roundDamage >= 20, `预演持续激光应造成多脉冲伤害，实际=${sandbox.roundDamage}`);

    sandbox.dispose();
    assert.equal(mutations.length, 0, `实弹预演严禁污染 realGame，发现写入: ${mutations.join(', ')}`);
});

// ============================================================================
// 9. 需求 #8：渐进式功能披露与资源触发式教学
// ============================================================================
verify('Req#8', '渐进式功能披露：无前置资源隐藏、获资源立即披露并防重（含浮层编辑入口一致）', () => {
    const emptyRun = {
        round: 1,
        ammoVault: [],
        ammoQueue: [{ damage: 1, multicast: 0 }, { damage: 1, multicast: 0 }, { damage: 1, multicast: 0 }],
        ownedModuleComponents: [],
        runeInventory: [],
        pinboardCleaners: 0,
        pinboardPacks: [],
        runAssimilationCount: 0,
        _ignorePersistedDisclosureTips: true,
    };
    const s0 = getFeatureDisclosureState(emptyRun, { canFuse: true });
    assert.equal(s0.ammoVault, false, '空库存不应显示弹药库');
    assert.equal(s0.plinkoFusion, false, '无库存且无 2 枚含属性子弹不应显示熔炉');
    assert.equal(s0.pinboardEdit, false, '无模块/符文/清洗剂/包不应显示编辑钉板');
    assert.equal(s0.runeInfusion, false, '无符文不应显示符文灌注');

    // 获得 1 枚库存子弹 -> 弹药库 & 熔炉立即披露
    emptyRun.ammoVault.push({ damage: 3, bounce: 1 });
    assert.equal(shouldShowAmmoVault(emptyRun), true);
    assert.equal(shouldShowPlinkoFusion(emptyRun, { canFuse: true }), true);

    // 清空库存但弹匣有 2 枚含属性弹 -> 熔炉披露、弹药库隐藏
    emptyRun.ammoVault = [];
    emptyRun.ammoQueue = [{ damage: 3, pyro: 1 }, { damage: 2, bounce: 1 }, { damage: 1 }];
    assert.equal(shouldShowAmmoVault(emptyRun), false);
    assert.equal(shouldShowPlinkoFusion(emptyRun, { canFuse: true }), true);

    // 获得 1 枚符文 -> 编辑钉板 & 符文灌注同时披露
    emptyRun.runeInventory.push({ id: 'rune_pyro_1', level: 1 });
    assert.equal(shouldShowPinboardEdit(emptyRun), true);
    assert.equal(shouldShowRuneInfusion(emptyRun), true);

    // 首次引导卡触发与去重
    resetFeatureTips(emptyRun);
    assert.equal(triggerFeatureTip(emptyRun, DISCLOSURE_KEYS.AMMO_VAULT), true);
    assert.equal(triggerFeatureTip(emptyRun, DISCLOSURE_KEYS.AMMO_VAULT), false, '同一特性说明不得重复弹出');
    assert.equal(hasSeenFeatureTip(emptyRun, DISCLOSURE_KEYS.AMMO_VAULT), true);

    // 验证 ui_system.js 的浮层编辑入口也遵守 shouldShowPinboardEdit 隐藏条件
    const uiSrc = readText('src/ui_system.js');
    const entryStart = uiSrc.indexOf('ui_showModuleEditorEntry()');
    const entryBlock = uiSrc.slice(entryStart, entryStart + 1000);
    assert.ok(
        entryBlock.includes('if (!hasEditResources)') || entryBlock.includes('if (!shouldShowPinboardEdit(this))'),
        'ui_showModuleEditorEntry 应在无前置资源时隐藏 #module-editor-entry-layer，与工坊 HUD 渐进披露保持一致'
    );
});

console.log(passes.join('\n'));
if (failures.length > 0) {
    console.error('\n' + failures.join('\n'));
    console.error(`\nVER 12.0 SYSTEM VALIDATION FAILED: ${failures.length} failure(s), ${passes.length} passed.`);
    process.exit(1);
}
console.log(`\nALL ${passes.length} VER 12.0 END-TO-END SYSTEM CHECKS PASSED.`);
