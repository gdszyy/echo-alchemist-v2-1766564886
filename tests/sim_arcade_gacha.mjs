/**
 * tests/sim_arcade_gacha.mjs — Ver 13.0 游艺厅三段式物理筛选抽奖机 30,000 局蒙特卡洛验算脚本
 *
 * 覆盖：
 *  1) getArcadeGachaCandidateCount(game)：基础 10 / 扩容 Lv1=15 / Lv2=20 / 遗物加成
 *  2) N = 10 / 15 / 20 各跑 10,000 局真实 2D 刚体物理仿真（共 30,000 局）：
 *     - 水车 6 死格封堵恒成立（trapped <= 6, survivors >= N - 6, survivors + trapped === N）
 *     - 死格占位后的物理顶滑分流真实触发（waterwheelDeflectedCount > 0）
 *     - 第 3 层 5 行 8 槽终审钉盘通过率稳定在 42%–58%
 *     - 基础 N=10 最终均值在 2.0–3.2 颗，且 N=10 < N=15 < N=20 单调平滑扩容
 *     - 0 颗出货时「🔥 炼金余烬补偿」赠送 1 枚纯净白胚珠，杜绝软锁
 *     - 全程 0 卡死、0 越界
 *  3) 工坊变数量出货（1–8 颗）与 >3 枚欧皇溢出自动存入 ammoVault 无丢失验算
 *
 * 运行方式：node tests/sim_arcade_gacha.mjs
 */
import assert from 'node:assert/strict';

// ── Node 无头垫片 ──
const noop = () => {};
const mockCtx = new Proxy({}, {
    get(_target, prop) {
        if (prop === 'measureText') return (t) => ({ width: String(t ?? '').length * 10 });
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

const {
    MIRACLE_UNLOCK_CHANCE,
    ARCADE_WATERWHEEL_SLOTS,
    ARCADE_SEALED_SLOTS,
    ARCADE_PINBOARD_SLOTS,
    computeChamberDistribution,
    getArcadeGachaCandidateCount,
    simulateArcadeGachaRun,
} = await import('../src/ui/gacha_ceremony.js');
const { workshop_system } = await import('../src/ui/workshop_hud.js');
const { workshop_regrind_hud } = await import('../src/ui/workshop_regrind_hud.js');
const { CONFIG } = await import('../src/config.js');

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ============================================================================
// 1. 候选池容量扩容函数断言（10 / 15 / 20）
// ============================================================================
assert.equal(MIRACLE_UNLOCK_CHANCE, 0.025);
assert.equal(ARCADE_WATERWHEEL_SLOTS, 12);
assert.equal(ARCADE_SEALED_SLOTS, 6);
assert.equal(ARCADE_PINBOARD_SLOTS, 8);
assert.equal(getArcadeGachaCandidateCount({ round: 1 }), 10, '基础候选数应为 10');
assert.equal(getArcadeGachaCandidateCount({ round: 1, saveData: { upgrades: { gacha_pool_expand: 1 } } }), 15, 'Lv1 扩容应为 15');
assert.equal(getArcadeGachaCandidateCount({ round: 1, saveData: { upgrades: { gacha_pool_expand: 2 } } }), 20, 'Lv2 扩容应为 20');
assert.equal(getArcadeGachaCandidateCount({ round: 1, saveData: { upgrades: { gacha_pool_expand: 4 } } }), 20, '超高扩容应封顶 20');
assert.equal(getArcadeGachaCandidateCount({ round: 1, ownedRelics: ['gacha_pool_expand'] }), 15, '遗物扩容应平滑 +5');

// ============================================================================
// 2. 30,000 局蒙特卡洛纯物理仿真（N = 10 / 15 / 20 各 10,000 局）
// ============================================================================
const TRIALS_PER_TIER = 10000;
const TIERS = [
    { label: 'N=10 (基础开局)', expandLv: 0, expectedN: 10, seed: 20261310 },
    { label: 'N=15 (Lv1扩容)', expandLv: 1, expectedN: 15, seed: 20261315 },
    { label: 'N=20 (Lv2扩容)', expandLv: 2, expectedN: 20, seed: 20261320 },
];

const tierReports = [];

for (const tier of TIERS) {
    const t0 = Date.now();
    const rng = mulberry32(tier.seed);
    const mockGame = {
        round: 1,
        ownedRelics: [],
        unlockedWeights: { ...CONFIG.probabilities },
        saveData: { upgrades: { gacha_pool_expand: tier.expandLv } },
    };
    const chamberPlan = computeChamberDistribution(mockGame);
    assert.equal(getArcadeGachaCandidateCount(mockGame), tier.expectedN);

    let totalSurvivors = 0;
    let totalTrapped = 0;
    let totalDeflected = 0;
    let totalPinWins = 0;
    let totalPinMisses = 0;
    let totalFinalDelivered = 0;
    let emberCount = 0;
    let minSurvivors = Infinity;
    let maxTrapped = 0;
    let maxFinal = 0;
    let minFinal = Infinity;
    let stuckTotal = 0;
    let oobTotal = 0;
    let miracleCandidateRuns = 0;
    let miracleDeliveredRuns = 0;
    let whiteCandidates = 0;
    let totalCandidates = 0;
    const rawWinHist = new Map();

    for (let i = 0; i < TRIALS_PER_TIER; i++) {
        const res = simulateArcadeGachaRun(mockGame, { chamberPlan, rng });

        // 硬性不变量：水车死格封堵恒成立 + 0 卡死 + 0 越界
        assert.equal(res.candidateCount, tier.expectedN);
        assert.equal(res.stuckCount, 0, `${tier.label} 第 ${i} 局出现卡死弹珠: ${res.stuckCount}`);
        assert.equal(res.outOfBoundsCount, 0, `${tier.label} 第 ${i} 局出现越界: ${res.outOfBoundsCount}`);
        assert.ok(res.sealedLockedCount <= 6, `死格封堵数超 6: ${res.sealedLockedCount}`);
        assert.ok(res.waterwheelTrapped.length <= 6, `水车截留数超 6: ${res.waterwheelTrapped.length}`);
        assert.ok(
            res.waterwheelSurvivors.length >= tier.expectedN - 6,
            `${tier.label} 水车存活 ${res.waterwheelSurvivors.length} < N-6 (${tier.expectedN - 6})`
        );
        assert.equal(
            res.waterwheelSurvivors.length + res.waterwheelTrapped.length,
            tier.expectedN,
            `${tier.label} 水车守恒破坏`
        );
        assert.equal(
            res.pinboardWins.length + res.pinboardMisses.length,
            res.waterwheelSurvivors.length,
            `${tier.label} 钉盘守恒破坏`
        );

        // 0 颗余烬补偿硬断言
        if (res.pinboardWins.length === 0) {
            assert.equal(res.emberCompensation, true, '0 颗落槽时必须触发炼金余烬补偿');
            assert.equal(res.finalMarbles.length, 1, '余烬补偿应精确赠送 1 枚白胚珠');
            assert.equal(res.finalMarbles[0].type, 'white');
            assert.equal(res.finalMarbles[0].emberCompensation, true);
            emberCount++;
        } else {
            assert.equal(res.emberCompensation, false);
            assert.equal(res.finalMarbles.length, res.pinboardWins.length);
        }

        totalSurvivors += res.waterwheelSurvivors.length;
        totalTrapped += res.waterwheelTrapped.length;
        totalDeflected += res.waterwheelDeflectedCount;
        totalPinWins += res.pinboardWins.length;
        totalPinMisses += res.pinboardMisses.length;
        totalFinalDelivered += res.finalMarbles.length;
        minSurvivors = Math.min(minSurvivors, res.waterwheelSurvivors.length);
        maxTrapped = Math.max(maxTrapped, res.waterwheelTrapped.length);
        maxFinal = Math.max(maxFinal, res.finalMarbles.length);
        minFinal = Math.min(minFinal, res.finalMarbles.length);
        stuckTotal += res.stuckCount;
        oobTotal += res.outOfBoundsCount;
        if (res.miracleInCandidates) miracleCandidateRuns++;
        if (res.miracleDelivered) miracleDeliveredRuns++;
        for (const c of res.candidates) {
            totalCandidates++;
            if (c.type === 'white' && !c.miracle) whiteCandidates++;
        }
        const rw = res.pinboardWins.length;
        rawWinHist.set(rw, (rawWinHist.get(rw) || 0) + 1);
    }

    const avgSurvivors = totalSurvivors / TRIALS_PER_TIER;
    const avgTrapped = totalTrapped / TRIALS_PER_TIER;
    const avgDeflected = totalDeflected / TRIALS_PER_TIER;
    const pinPassRate = totalPinWins / Math.max(1, totalSurvivors);
    const avgFinal = totalFinalDelivered / TRIALS_PER_TIER;
    const emberRate = emberCount / TRIALS_PER_TIER;
    const whiteRate = whiteCandidates / Math.max(1, totalCandidates);
    const miraclePerBall = miracleDeliveredRuns / Math.max(1, totalPinWins);
    const elapsedMs = Date.now() - t0;

    // 分布门禁断言
    assert.ok(avgDeflected > 0.2, `${tier.label} 物理死格顶滑次数过低: ${avgDeflected}`);
    assert.ok(
        pinPassRate >= 0.42 && pinPassRate <= 0.58,
        `${tier.label} 终审钉盘通过率 ${(pinPassRate * 100).toFixed(2)}% 超出 [42%, 58%]`
    );
    assert.ok(whiteRate >= 0.70 && whiteRate <= 0.85, `${tier.label} R1 白珠占比异常: ${(whiteRate * 100).toFixed(2)}%`);
    assert.ok(minFinal >= 1, `${tier.label} 最终出货不应出现 0 颗（余烬防软锁失效）`);

    if (tier.expectedN === 10) {
        assert.ok(avgSurvivors >= 4.7 && avgSurvivors <= 6.2, `N=10 水车存活均值异常: ${avgSurvivors.toFixed(3)}`);
        assert.ok(avgFinal >= 2.0 && avgFinal <= 3.2, `N=10 最终出货均值 ${avgFinal.toFixed(3)} 超出 [2.0, 3.2]`);
        assert.ok(emberCount >= 1, 'N=10 跑 10,000 局应至少触发并实测验证 1 次 0 颗余烬补偿');
    }

    const report = {
        label: tier.label,
        N: tier.expectedN,
        trials: TRIALS_PER_TIER,
        minSurvivors,
        maxTrapped,
        avgSurvivors,
        avgTrapped,
        avgDeflected,
        pinPassRate,
        avgFinal,
        emberCount,
        emberRate,
        minFinal,
        maxFinal,
        whiteRate,
        miracleCandidateRuns,
        miracleDeliveredRuns,
        miraclePerBall,
        stuckTotal,
        oobTotal,
        elapsedMs,
        rawWinHist,
    };
    tierReports.push(report);

    console.log(
        `[PASS] ${tier.label} (${TRIALS_PER_TIER}局, ${elapsedMs}ms): `
        + `水车存活=${avgSurvivors.toFixed(2)} (min=${minSurvivors}, 截留<= ${maxTrapped}, 顶滑=${avgDeflected.toFixed(2)}/局) | `
        + `钉盘通过=${(pinPassRate * 100).toFixed(2)}% | `
        + `最终出货=${avgFinal.toFixed(3)} 颗 (范围 ${minFinal}..${maxFinal}) | `
        + `余烬保底=${emberCount}次 (${(emberRate * 100).toFixed(2)}%) | `
        + `白珠=${(whiteRate * 100).toFixed(1)}% | 奇迹出货=${miracleDeliveredRuns}次 (单珠${(miraclePerBall * 100).toFixed(2)}%) | `
        + `卡死=${stuckTotal} 越界=${oobTotal}`
    );
}

// 扩容单调递增校验
assert.ok(
    tierReports[0].avgFinal < tierReports[1].avgFinal && tierReports[1].avgFinal < tierReports[2].avgFinal,
    `扩容出货应严格递增: ${tierReports.map(r => r.avgFinal.toFixed(2)).join(' < ')}`
);

// ============================================================================
// 3. 工坊变数量出货（1–8 颗）+ 欧皇 >3 枚自动存库衔接校验
// ============================================================================
{
    // 3a. workshop_regrind_hud 8 颗投放入口标注零越界/零 undefined
    const drawnTexts = [];
    const ctx = {
        save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
        stroke() {}, fill() {},
        measureText(t) { return { width: String(t).length * 12 }; },
        fillText(t) { drawnTexts.push(String(t)); },
    };
    const inletGame = {
        width: 375,
        workshopState: { status: 'ready', launchX: 187.5, marbleTypes: Array(8).fill('white') },
        _workshopUsesGuides: true,
        workshop_regrindLaunches: () => ({}),
    };
    assert.equal(workshop_regrind_hud.workshop_drawGuidedInlets.call(inletGame, ctx), true);
    const joined = drawnTexts.join('');
    for (const sym of ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧']) {
        assert.ok(joined.includes(sym), `工坊 8 珠入口缺少序号 ${sym}: ${joined}`);
    }
    assert.ok(!joined.includes('undefined'), `工坊 8 珠入口含 undefined: ${joined}`);

    // 3b. 单轮研磨产出 5 枚新弹（无旧弹）：自动保留最优 3 枚装入 ammoQueue，其余 2 枚存入 ammoVault（零丢失）
    const combatStarted = { count: 0 };
    const overflowGame = {
        round: 1,
        ammoQueue: [],
        ammoVault: [],
        marbleQueue: Array.from({ length: 5 }, (_, i) => ({ type: i === 0 ? 'pyro' : 'white' })),
        workshopState: {
            active: true,
            status: 'settled',
            packageId: 'arcade-overflow-test',
            marbleTypes: ['pyro', 'white', 'cryo', 'bounce', 'white'],
            recipes: [
                { damage: 6, pyro: 3, _marbleType: 'pyro', _marbleIndex: 0 },
                { damage: 1, _marbleType: 'white', _marbleIndex: 1 },
                { damage: 5, cryo: 3, _marbleType: 'cryo', _marbleIndex: 2 },
                { damage: 4, bounce: 2, _marbleType: 'bounce', _marbleIndex: 3 },
                { damage: 1, _marbleType: 'white', _marbleIndex: 4 },
            ],
            chargedRecipes: [],
        },
        workshop_hideHud: noop,
        workshop_finishPackOverlay: noop,
        workshop_resolvePotionBeforeCombat: () => true,
        phase_startCombatPhase() { combatStarted.count += 1; },
    };
    assert.equal(workshop_system.workshop_confirmEmplace.call(overflowGame), true);
    assert.equal(combatStarted.count, 1);
    assert.equal(overflowGame.ammoQueue.length, 3, '出战弹匣应装入最优 3 枚');
    assert.equal(overflowGame.ammoVault.length, 2, '多出的 2 枚新弹必须自动存入 ammoVault');
    assert.ok(overflowGame.ammoQueue.some(r => r.pyro === 3) && overflowGame.ammoQueue.some(r => r.cryo === 3) && overflowGame.ammoQueue.some(r => r.bounce === 2), '应优先保留最强 3 枚出战');

    // 3c. 单轮研磨产出 5 枚新弹（有旧弹）：全部 5 枚完整交由替换对比界面，不提前截断
    const replaceCalled = { count: 0 };
    const replaceGame = {
        round: 3,
        ammoQueue: [],
        ammoVault: [],
        marbleQueue: Array.from({ length: 5 }, () => ({ type: 'white' })),
        workshopState: {
            active: true,
            status: 'settled',
            packageId: 'arcade-replace-test',
            marbleTypes: ['pyro', 'white', 'cryo', 'bounce', 'damage'],
            recipes: [
                { damage: 5, pyro: 2, _marbleType: 'pyro', _marbleIndex: 0 },
                { damage: 2, _marbleType: 'white', _marbleIndex: 1 },
                { damage: 4, cryo: 2, _marbleType: 'cryo', _marbleIndex: 2 },
                { damage: 3, bounce: 2, _marbleType: 'bounce', _marbleIndex: 3 },
                { damage: 4, _marbleType: 'damage', _marbleIndex: 4 },
            ],
            chargedRecipes: [
                { damage: 5, _marbleType: 'white' },
                { damage: 5, _marbleType: 'bounce' },
                { damage: 5, _marbleType: 'pyro' },
            ],
        },
        workshop_hideHud: noop,
        workshop_resolvePotionBeforeCombat: () => true,
        sys_initReplaceAmmoPhase() { replaceCalled.count += 1; },
    };
    assert.equal(workshop_system.workshop_confirmEmplace.call(replaceGame), true);
    assert.equal(replaceCalled.count, 1);
    assert.equal(replaceGame.ammoQueue.length, 5, '有旧弹时全部 5 枚新弹应完整进入替换对比界面');
    console.log('[PASS] 工坊变数量出货（1–8 颗）与 >3 枚自动存库衔接验算通过');
}

console.log('\nALL ARCADE GACHA 30,000-RUN MONTE CARLO & WORKSHOP INTEGRATION CHECKS PASSED.');
