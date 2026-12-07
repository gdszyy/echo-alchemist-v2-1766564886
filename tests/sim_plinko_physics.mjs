/**
 * tests/sim_plinko_physics.mjs — [Ver 13.0] 12 槽倍率熔炉 50,000 次纯 2D 刚体物理验算 + 精炼/拆珠/入库/演化全检
 *
 * 验证目标：
 *   1) 12 槽偶对称零中段盘面：[2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2]（中段 6 格恒定 0，严禁出现 ×4，外翼按天赋概率刷新 ×3）。
 *   2) 50,000 次纯 2D 刚体物理蒙特卡洛（无倾台 / 满左倾 / 满右倾 / 磁场Lv2 左·右，各 10,000 次）：
 *      - 0 卡球、0 穿透斜挡板；
 *      - 无倾台均值接近 5.50（偶对称），中段 6 零占主体，边缘大奖稀缺；
 *      - 满倾台最外 2 格大奖命中率严格 <= 22%，且 EV 提升处于 +12% ~ +35%。
 *   3) 伤害拆解语义与连射严格统一：非白板基础 1 伤不拆；纯白板取消保底 2 颗（1 伤拆 1 珠，2 伤拆 2 珠）。
 *   4) 替换页进熔炉提交时，未入选新弹自动存入 ammoVault（零蒸发、零重复）。
 *   5) 三段式演化节拍计划：零收益跳过 evolving；动态控速 0.26s / 0.15s / 0.095s + 0.28s 蓄力停顿 + 精准播报。
 *   6) 属性精炼（疾风 / 飞剑 / 棱镜超载）在 mag 与 vault 双路径完整生效。
 *
 * 运行方式：node tests/sim_plinko_physics.mjs
 */
import assert from 'node:assert/strict';

// 轻量无浏览器环境兼容
if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;

const {
    PLINKO_ROWS,
    PLINKO_BUCKETS,
    BASE_BUCKET_MULTIPLIERS,
    MAX_PLINKO_MULTIPLIER,
    PLINKO_PHYSICS_CONFIG,
    createPlinkoPhysicsLayout,
    computeBallTiltFactor,
    spawnPlinkoPhysicsBall,
    stepPlinkoPhysicsBall,
    simulatePlinkoBallPhysics,
    dissolveDonorToMarbles,
    finalizePlinkoFusion,
    buildPlinkoBoardConfig,
    calcPlinkoTier3Chance,
    commitPlinkoFusion,
} = await import('../src/plinko_fusion.js');
const {
    getExtraMulticast,
    getTotalShotCount,
    formatMulticastBadge,
    getAmmoReadabilityProfile,
    getAmmoSignalEntries,
} = await import('../src/utils/ammo_readability.js');
const { buildBulletCardModel } = await import('../src/ui/bullet_card.js');
const { computePlinkoEvolutionPlan } = await import('../src/ui/plinko_fusion_ui.js');
const {
    REFINEMENT_RECIPES,
    calcRefinementChance,
    getRefineRank,
    getEligibleRefinements,
    previewRefinement,
    applyRefinementToBullet,
} = await import('../src/combat/ammo_refinement.js');

const TRIALS = 10000;
const CANVAS_W = 350;
const CANVAS_H = 280;

function createDeterministicRng(seed = 20261207) {
    let s = (Math.floor(Math.abs(Number(seed) || 1)) * 2654435761) >>> 0;
    if (s === 0) s = 0x9e3779b9;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function runScenario(label, { tilt = 0, magnetMaxBias = 0, seed = 1001, trials = TRIALS } = {}) {
    const board = {
        rows: PLINKO_ROWS,
        bucketCount: PLINKO_BUCKETS,
        buckets: [...BASE_BUCKET_MULTIPLIERS],
        magnetMaxBias,
    };
    const layout = createPlinkoPhysicsLayout(CANVAS_W, CANVAS_H, board);
    const rng = createDeterministicRng(seed);
    const counts = new Array(PLINKO_BUCKETS).fill(0);
    let totalMult = 0;
    let totalIndex = 0;
    let totalRailHits = 0;
    let totalPegHits = 0;
    let totalAge = 0;
    let stuckCount = 0;

    for (let i = 0; i < trials; i++) {
        const res = simulatePlinkoBallPhysics({ board, layout, tilt, rng });
        counts[res.bucket] += 1;
        totalMult += res.multiplier;
        totalIndex += res.bucket;
        totalRailHits += res.railHits;
        totalPegHits += res.pegHits;
        totalAge += res.age;
        if (res.age >= PLINKO_PHYSICS_CONFIG.maxBallAgeSec - 0.05) stuckCount += 1;
    }

    const probs = counts.map(c => c / trials);
    const meanBucket = totalIndex / trials;
    const ev = totalMult / trials;
    const center6Rate = (counts[3] + counts[4] + counts[5] + counts[6] + counts[7] + counts[8]) / trials;
    const leftOuter2Rate = (counts[0] + counts[1]) / trials;
    const rightOuter2Rate = (counts[10] + counts[11]) / trials;
    const allOuter4Rate = leftOuter2Rate + rightOuter2Rate;
    const extremeEdgeRate = (counts[0] + counts[11]) / trials;

    return {
        label,
        tilt,
        magnetMaxBias,
        trials,
        counts,
        probs,
        meanBucket,
        ev,
        center6Rate,
        leftOuter2Rate,
        rightOuter2Rate,
        allOuter4Rate,
        extremeEdgeRate,
        avgRailHits: totalRailHits / trials,
        avgPegHits: totalPegHits / trials,
        avgAge: totalAge / trials,
        stuckCount,
    };
}

function pct(v) {
    return `${(v * 100).toFixed(2)}%`;
}

function printTable(results, baseEv) {
    console.log('\n=== Ver 13.0 倍率熔炉 12 槽纯 2D 物理 50,000 次蒙特卡洛落点分布 ===');
    console.log(`基础盘面倍率 (12槽): [${BASE_BUCKET_MULTIPLIERS.map(m => `×${m}`).join(', ')}]`);
    console.log(`几何参数: W=${CANVAS_W}, H=${CANVAS_H}, Rows=${PLINKO_ROWS}, 斜挡板偏移=${PLINKO_PHYSICS_CONFIG.railOffsetRatio}×colSpacing, 中段倾台窗=Row ${PLINKO_PHYSICS_CONFIG.tiltZoneStartRow}~${PLINKO_PHYSICS_CONFIG.tiltZoneEndRow} (上限 ${PLINKO_PHYSICS_CONFIG.tiltMaxWindowSec}s), tiltBaseAccel=${PLINKO_PHYSICS_CONFIG.tiltBaseAccel}\n`);

    const header = ['场景', ...BASE_BUCKET_MULTIPLIERS.map((m, i) => `B${i}(×${m})`), '均值槽', 'EV', 'EV增益', '外侧2格(倾侧)', '中6零占比'];
    console.log(header.join(' | '));
    console.log(header.map(() => '---').join(' | '));

    for (const r of results) {
        const uplift = baseEv > 0 ? ((r.ev - baseEv) / baseEv) * 100 : 0;
        const sideOuter2 = r.tilt < 0 ? r.leftOuter2Rate : (r.tilt > 0 ? r.rightOuter2Rate : Math.max(r.leftOuter2Rate, r.rightOuter2Rate));
        const row = [
            r.label,
            ...r.probs.map(p => pct(p)),
            r.meanBucket.toFixed(2),
            r.ev.toFixed(4),
            r.tilt === 0 ? '基准' : `${uplift >= 0 ? '+' : ''}${uplift.toFixed(1)}%`,
            pct(sideOuter2),
            pct(r.center6Rate),
        ];
        console.log(row.join(' | '));
    }
    console.log('');
}

// 0. 盘面常量与 ×3 刷新率（严禁 ×4，中段 6 格恒定 0）
assert.equal(PLINKO_ROWS, 11, 'Ver 13.0 倍率台应为 11 行');
assert.equal(PLINKO_BUCKETS, 12, 'Ver 13.0 倍率台应为 12 槽偶对称');
assert.equal(MAX_PLINKO_MULTIPLIER, 3, 'Ver 13.0 倍率台严禁 ×4，上限应为 3');
assert.deepEqual(BASE_BUCKET_MULTIPLIERS, [2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2], '基础 12 槽盘面不匹配');
assert.equal(calcPlinkoTier3Chance({ slotWiden: 0 }), 0.10, '基础外翼升 ×3 概率应为 10%');
assert.ok(calcPlinkoTier3Chance({ slotWiden: 3 }) >= 0.45 && calcPlinkoTier3Chance({ slotWiden: 3 }) <= 0.55, '满级 slotWiden 外翼升 ×3 概率应在 45%-55%');

{
    const rng0 = createDeterministicRng(7771);
    const rng3 = createDeterministicRng(7773);
    let wing3HitsLv0 = 0;
    let wing3HitsLv3 = 0;
    const SAMPLES = 2000;
    for (let i = 0; i < SAMPLES; i++) {
        const b0 = buildPlinkoBoardConfig({ slotWiden: 0 }, i, rng0);
        const b3 = buildPlinkoBoardConfig({ slotWiden: 3 }, i, rng3);
        for (const b of [b0, b3]) {
            assert.equal(b.buckets.length, 12);
            for (let z = 3; z <= 8; z++) {
                assert.equal(b.buckets[z], 0, `中段 6 格索引 ${z} 必须恒定为 0`);
            }
            for (let k = 0; k < 12; k++) {
                assert.ok(b.buckets[k] <= 3, `严禁任何格出现 ×4（实际索引 ${k} = ${b.buckets[k]}）`);
            }
        }
        if (b0.buckets[0] === 3) wing3HitsLv0 += 1;
        if (b0.buckets[11] === 3) wing3HitsLv0 += 1;
        if (b3.buckets[0] === 3) wing3HitsLv3 += 1;
        if (b3.buckets[11] === 3) wing3HitsLv3 += 1;
    }
    const rateLv0 = wing3HitsLv0 / (SAMPLES * 2);
    const rateLv3 = wing3HitsLv3 / (SAMPLES * 2);
    assert.ok(rateLv0 >= 0.075 && rateLv0 <= 0.125, `Lv0 外翼 ×3 实测率应接近 10%，实际 ${pct(rateLv0)}`);
    assert.ok(rateLv3 >= 0.45 && rateLv3 <= 0.57, `Lv3 外翼 ×3 实测率应在 45%~57%，实际 ${pct(rateLv3)}`);
}

// 1. 跑 50,000 次纯 2D 物理掉落（无倾台 / 满左倾 / 满右倾 / 磁场 Lv2 左·右）
const t0 = Date.now();
const zeroRes = runScenario('tilt=0 (无倾台)', { tilt: 0, magnetMaxBias: 0, seed: 202601 });
const leftRes = runScenario('tilt=-1 (满左倾)', { tilt: -1, magnetMaxBias: 0, seed: 202602 });
const rightRes = runScenario('tilt=+1 (满右倾)', { tilt: +1, magnetMaxBias: 0, seed: 202603 });
const leftMagRes = runScenario('tilt=-1 (磁场Lv2)', { tilt: -1, magnetMaxBias: 0.08, seed: 202604 });
const rightMagRes = runScenario('tilt=+1 (磁场Lv2)', { tilt: +1, magnetMaxBias: 0.08, seed: 202605 });
const elapsedMs = Date.now() - t0;

printTable([zeroRes, leftRes, rightRes, leftMagRes, rightMagRes], zeroRes.ev);
console.log(`耗时: ${elapsedMs}ms (共 ${TRIALS * 5} 颗刚体弹珠完整步进)`);
console.log(`平均碰钉次数: zero=${zeroRes.avgPegHits.toFixed(1)}, left=${leftRes.avgPegHits.toFixed(1)}, right=${rightRes.avgPegHits.toFixed(1)} | 平均碰挡板: zero=${zeroRes.avgRailHits.toFixed(2)}, left=${leftRes.avgRailHits.toFixed(2)}, right=${rightRes.avgRailHits.toFixed(2)} | 超时卡球: ${zeroRes.stuckCount + leftRes.stuckCount + rightRes.stuckCount + leftMagRes.stuckCount + rightMagRes.stuckCount}`);

// 2. 检验倾台窗口单元测试与斜挡板防穿透
{
    const layout = createPlinkoPhysicsLayout(CANVAS_W, CANVAS_H, { rows: PLINKO_ROWS, bucketCount: PLINKO_BUCKETS });
    assert.equal(layout.pegs.length, 66, '11 行正三角钉阵应含 66 颗圆钉');
    const ball = spawnPlinkoPhysicsBall({ id: 0, key: 'pyro', weight: 1 }, layout, () => 0.5);
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '刚出漏斗顶部倾台力必须为 0');
    ball.y = layout.topY + 1.5 * layout.rowH;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '第 1.5 行倾台力必须为 0');
    ball.y = layout.topY + 4.8 * layout.rowH;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 1, '第 4.8 行中段倾台力应为 1');
    ball.tiltWindowElapsed = PLINKO_PHYSICS_CONFIG.tiltMaxWindowSec + 0.05;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '超过有效窗口时长后倾台力必须归 0');
    ball.tiltWindowElapsed = 0;
    ball.y = layout.topY + (PLINKO_PHYSICS_CONFIG.tiltZoneEndRow + 0.3) * layout.rowH;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '底部接近隔板时倾台力必须为 0');

    // 高速侧冲防越界
    const railTestBall = spawnPlinkoPhysicsBall({ id: 1, key: 'pyro', weight: 1 }, layout, () => 0.5);
    railTestBall.vx = 280;
    let escaped = false;
    let railBounces = 0;
    for (let f = 0; f < 300 && !railTestBall.landed; f++) {
        stepPlinkoPhysicsBall(railTestBall, 1 / 60, layout, 1, {
            board: { rows: PLINKO_ROWS, bucketCount: PLINKO_BUCKETS, magnetMaxBias: 0.08 },
            rng: () => 0.5,
            onRailHit: () => { railBounces += 1; },
        });
        for (const rail of [layout.rails.left, layout.rails.right]) {
            if (railTestBall.y >= rail.y1 && railTestBall.y <= rail.y2) {
                const signedDist = (railTestBall.x - rail.x1) * rail.nx + (railTestBall.y - rail.y1) * rail.ny;
                if (signedDist < 0) escaped = true;
            }
        }
    }
    assert.equal(escaped, false, '弹珠绝不可穿透两侧三角形物理斜导流挡板');
    assert.ok(railBounces >= 1, '横向冲向边缘的弹珠必须真实撞击斜导流挡板并折回');
}

// 3. 检验 Ver 13.0 伤害拆解语义 + 连射语义
{
    const singleRecipe = { damage: 4, pyro: 2, multicast: 0 };
    assert.equal(getExtraMulticast(singleRecipe), 0);
    assert.equal(getTotalShotCount(singleRecipe), 1);
    assert.equal(formatMulticastBadge(singleRecipe, 'short'), '');
    assert.equal(formatMulticastBadge(singleRecipe, 'full'), '');
    assert.equal(getAmmoSignalEntries(singleRecipe).some(e => e.key === 'multicast' || e.key === 'damage'), false);
    const singleCard = buildBulletCardModel(singleRecipe, 0);
    assert.equal(singleCard.statsBadge, '伤4');

    const twoShotRecipe = { damage: 4, pyro: 1, multicast: 1 };
    assert.equal(getExtraMulticast(twoShotRecipe), 1);
    assert.equal(getTotalShotCount(twoShotRecipe), 2);
    assert.equal(formatMulticastBadge(twoShotRecipe, 'short'), '×2');
    assert.equal(getAmmoReadabilityProfile(twoShotRecipe).multicastCount, 2);

    // Ver 13.0 伤害拆解：非纯白板 damage=1 不拆伤害珠；仅 extraDmg = damage - 1 拆伤害珠
    const nonBlankBaseDmg = dissolveDonorToMarbles({ damage: 1, pyro: 1, multicast: 0 });
    assert.equal(nonBlankBaseDmg.length, 1, '非白板 {dmg:1, pyro:1} 仅拆 1 颗火珠，不得补伤害珠');
    assert.equal(nonBlankBaseDmg.filter(m => m.key === 'damage').length, 0);

    const nonBlankExtraDmg = dissolveDonorToMarbles({ damage: 3, pyro: 2, multicast: 0 });
    assert.equal(nonBlankExtraDmg.filter(m => m.key === 'pyro').length, 2);
    assert.equal(nonBlankExtraDmg.filter(m => m.key === 'damage').length, 2, '非白板 dmg=3 拆出 3-1=2 颗伤害珠');

    // Ver 13.0 伤害拆解：纯白板取消保底 2 颗膨胀
    const blankDmg1 = dissolveDonorToMarbles({ damage: 1 });
    assert.equal(blankDmg1.length, 1, '纯白板 damage===1 仅拆 1 颗伤害珠（取消保底 2 颗）');
    assert.equal(blankDmg1[0].key, 'damage');

    const blankDmg2 = dissolveDonorToMarbles({ damage: 2 });
    assert.equal(blankDmg2.length, 2, '纯白板 damage===2 精确拆 2 颗伤害珠');
    assert.equal(blankDmg2.filter(m => m.key === 'damage').length, 2);

    const blankDmg9 = dissolveDonorToMarbles({ damage: 9 });
    assert.equal(blankDmg9.length, 6, '纯白板伤害拆珠上限 6 颗');

    // 连射拆珠与精炼防套利（wind / flying_sword 不进入拆珠列表）
    assert.equal(dissolveDonorToMarbles({ damage: 1, pyro: 2, multicast: 0 }).filter(m => m.key === 'multicast').length, 0);
    assert.equal(dissolveDonorToMarbles({ damage: 1, pyro: 2, multicast: true }).filter(m => m.key === 'multicast').length, 0);
    assert.equal(dissolveDonorToMarbles({ damage: 1, pyro: 1, multicast: 1 }).filter(m => m.key === 'multicast').length, 1);
    assert.equal(dissolveDonorToMarbles({ damage: 1, multicast: 2 }).filter(m => m.key === 'multicast').length, 2);
    const refinedDonorMarbles = dissolveDonorToMarbles({ damage: 2, bounce: 2, wind: 2, flying_sword: 1 });
    assert.equal(refinedDonorMarbles.filter(m => m.key === 'wind' || m.key === 'flying_sword').length, 0, '精炼形态 wind/flying_sword 不得拆成倍率珠套利');

    const board = buildPlinkoBoardConfig({}, 7);
    const fused = finalizePlinkoFusion({
        primaryRecipe: { damage: 2, pyro: 1, multicast: 0 },
        donorRecipe: { damage: 1, pyro: 2, multicast: 0 },
        board,
        marbles: dissolveDonorToMarbles({ damage: 1, pyro: 2, multicast: 0 }),
        drops: [{ id: 0, key: 'pyro', weight: 1, bucket: 0, multiplier: 2, gain: 2 }],
    });
    assert.equal(fused.product.multicast, 0);
    assert.equal(fused.product.pyro, 3);
}

// 4. 检验替换页进合成时，未参合新弹自动存入 ammoVault（Bug 修复）
{
    const mk = (id, attrs) => ({ damage: 2, ...attrs, _workshopOrigin: { id, type: 'white', runeSlots: [] } });
    const n0 = mk('n0', { pyro: 2 });
    const n1 = mk('n1', { cryo: 3 });
    const n2 = mk('n2', { lightning: 4 });
    const c0 = mk('c0', { bounce: 2 });
    const c1 = mk('c1', { pierce: 2 });
    const c2 = mk('c2', { venom: 3 });
    const owner = {
        active: true,
        newRecipes: [n0, n1, n2],
        chargedRecipes: [c0, c1, c2],
        selectedIndices: [0, 3, 4], // 选中 n0, c0, c1；未选中 n1, n2, c2
    };
    const mockGame = {
        phase: 'selection',
        round: 3,
        ammoVault: [],
        replaceAmmoContext: owner,
        ammoQueue: [n0, n1, n2],
        _chargedAmmoQueue: [c0, c1, c2],
    };
    const mockContext = {
        owner,
        comparing: true,
        standalone: false,
        slots: [
            { recipe: n0, oldIndex: -1 },
            { recipe: c0, oldIndex: 0 },
            { recipe: c1, oldIndex: 1 },
        ],
    };
    const sim = {
        product: mk('fusion:n0:c0', { pyro: 2, bounce: 2 }),
        refundedFragments: 0,
        critBonusSp: 0,
    };
    const status = commitPlinkoFusion(mockGame, mockContext, { source: 'mag', index: 0 }, { source: 'mag', index: 1 }, sim);
    assert.equal(status, 'ok');
    assert.equal(mockGame.ammoVault.length, 3, '未参合的 3 枚候选弹（n1, n2, c2）必须自动存入 ammoVault');
    const vaultedIds = new Set(mockGame.ammoVault.map(r => r._workshopOrigin?.id));
    assert.ok(vaultedIds.has('n1') && vaultedIds.has('n2') && vaultedIds.has('c2'), 'n1/n2/c2 均应完好保存在弹药库存中');
    assert.equal(mockGame.replaceAmmoContext._plinkoBenchedVaulted, true, '应标记 _plinkoBenchedVaulted 防止重复入库');
}

// 5. 检验三段式演化计划（零收益跳过 + 动态节拍 0.26s / 0.15s / 0.095s + 0.28s 蓄力停顿 + 精准播报）
{
    const zeroPlan = computePlinkoEvolutionPlan({ gains: {} });
    assert.equal(zeroPlan.skipEvolution, true, '增益 <= 0 必须跳过 evolving 演出');
    assert.equal(zeroPlan.orbCount, 0);

    const smallPlan = computePlinkoEvolutionPlan({ gains: { damage: 1, pyro: 1, cryo: 1 } });
    assert.equal(smallPlan.skipEvolution, false);
    assert.equal(smallPlan.orbCount, 3);
    assert.equal(smallPlan.perOrbInterval, 0.26, '<=4 颗应使用 0.26s/颗');
    assert.equal(smallPlan.holdPauseSec, 0.28, '齐聚蓄力停顿应为 0.28s');
    const callouts = smallPlan.orbs.map(o => o.callout);
    assert.ok(callouts.includes('「增伤！」') && callouts.includes('「火！」') && callouts.includes('「冰！」'));

    const midPlan = computePlinkoEvolutionPlan({ gains: { bounce: 4, pierce: 3 } });
    assert.equal(midPlan.orbCount, 7);
    assert.equal(midPlan.perOrbInterval, 0.15, '5..10 颗应使用 0.15s/颗');
    assert.ok(midPlan.orbs.some(o => o.callout === '「弹射！」') && midPlan.orbs.some(o => o.callout === '「穿透！」'));

    const largePlan = computePlinkoEvolutionPlan({ gains: { pyro: 6, cryo: 6 } });
    assert.equal(largePlan.orbCount, 12);
    assert.equal(largePlan.perOrbInterval, 0.095, '11+ 颗应使用 0.095s/颗');
}

// 6. 检验 Ver 13.1 属性精炼系统（8 大独立超凡概率淬火 + 不锁连射 + mag/vault 双路径）
{
    assert.equal(Object.keys(REFINEMENT_RECIPES).length, 8, 'Ver 13.1 应定义 8 大独立超凡形态');
    assert.ok(REFINEMENT_RECIPES.wind && REFINEMENT_RECIPES.sword && REFINEMENT_RECIPES.cluster && REFINEMENT_RECIPES.prism);

    // 疾风精炼（Ⅰ: 3→12 +10%/层，耗 2 保底 2，绝不覆写原生 recipe.wind）
    assert.equal(previewRefinement({ damage: 3, bounce: 2 }, 'wind'), null);
    assert.ok(Math.abs(calcRefinementChance({ damage: 4, bounce: 3 }, 'wind') - 0.10) < 1e-4);
    assert.ok(Math.abs(calcRefinementChance({ damage: 4, bounce: 12 }, 'wind') - 1.00) < 1e-4);
    const windPrev = previewRefinement({ damage: 4, bounce: 6, multicast: 1 }, 'wind');
    assert.ok(windPrev && windPrev.ok);
    assert.equal(windPrev.after.bounce, 4, '疾风 Ⅰ 消耗 2 弹射，保底保留 >=2 层');
    assert.equal(getRefineRank(windPrev.after, 'wind'), 1);
    assert.equal(windPrev.after.wind, undefined, 'P0-1: 精炼不得覆写原生 recipe.wind 锁连射');
    assert.equal(windPrev.after.damage, 4, '原伤害完整保留');
    assert.equal(windPrev.after.multicast, 1, '带连射子弹精炼保持 multicast 零损失');

    // 飞剑 & 集束星雨精炼（Ⅰ: 2→8 +15%/层，耗 1 保底 1）
    assert.equal(previewRefinement({ damage: 3, pierce: 1 }, 'sword'), null);
    const swordPrev = previewRefinement({ damage: 5, pierce: 4 }, 'sword');
    assert.ok(swordPrev && swordPrev.ok);
    assert.equal(swordPrev.after.pierce, 3, '飞剑 Ⅰ 消耗 1 穿透，保留 3 层 (>=1)');
    assert.equal(getRefineRank(swordPrev.after, 'sword'), 1);
    assert.notEqual(swordPrev.after.type, 'flying_sword', 'P0-1: 飞剑精炼不得覆写原生 type=flying_sword');

    // 棱镜反应核精炼（Ⅰ: 4→12 +10%/层，仅限 >=2 元素，绝不吃散射）
    assert.equal(previewRefinement({ damage: 2, pyro: 16 }, 'prism'), null, '单一元素不满足棱镜精炼（需 >= 2 种元素）');
    assert.equal(previewRefinement({ damage: 2, scatter: 12 }, 'prism'), null, '纯散射严禁触发棱镜精炼');
    const prismPrev = previewRefinement({ damage: 3, pyro: 6, cryo: 6 }, 'prism');
    assert.ok(prismPrev && prismPrev.ok);
    assert.equal(prismPrev.consumed.pyro + prismPrev.consumed.cryo, 2, '棱镜 Ⅰ 应精确按比例回收 2 层元素');
    assert.ok(prismPrev.after.pyro >= 1 && prismPrev.after.cryo >= 1, '各在场元素精炼后至少留 1 层');
    assert.equal(getRefineRank(prismPrev.after, 'prism'), 1);

    // mag & vault 双向 applyRefinementToBullet（验证 100% 满额成功）
    const refineGame = {
        phase: 'combat',
        round: 8,
        runRefineCount: 0,
        firstRefineTicket: false,
        ammoQueue: [{ damage: 4, bounce: 12 }, { damage: 2, pyro: 1 }],
        ammoVault: [{ damage: 5, pierce: 8 }],
        workshopRun: { baseMagazine: [{ damage: 4, bounce: 12 }, { damage: 2, pyro: 1 }] },
    };
    assert.equal(getEligibleRefinements(refineGame.ammoQueue[0]).some(r => r.formKey === 'wind'), true);
    const magRes = applyRefinementToBullet(refineGame, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.0 });
    assert.equal(magRes.ok && magRes.succeeded, true);
    assert.equal(getRefineRank(refineGame.ammoQueue[0], 'wind'), 1);
    assert.equal(refineGame.ammoQueue[0].bounce, 10);
    assert.equal(getRefineRank(refineGame.workshopRun.baseMagazine[0], 'wind'), 1);

    const vaultRes = applyRefinementToBullet(refineGame, { source: 'vault', index: 0 }, 'sword', { rng: () => 0.0 });
    assert.equal(vaultRes.ok && vaultRes.succeeded, true);
    assert.equal(getRefineRank(refineGame.ammoVault[0], 'sword'), 1);
    assert.equal(refineGame.ammoVault[0].pierce, 7);
}

// 7. 50,000 次纯 2D 物理硬指标断言
const leftUplift = (leftRes.ev - zeroRes.ev) / zeroRes.ev;
const rightUplift = (rightRes.ev - zeroRes.ev) / zeroRes.ev;

// (a) 零卡球
assert.equal(
    zeroRes.stuckCount + leftRes.stuckCount + rightRes.stuckCount + leftMagRes.stuckCount + rightMagRes.stuckCount,
    0,
    '物理挡板与折返齿不得造成任何卡球超时'
);

// (b) tilt=0 自然偶对称钟形分布：均值接近 5.50、中段 6 零占主体、中心双槽高于翼槽高于极边槽
assert.ok(Math.abs(zeroRes.meanBucket - 5.5) < 0.15, `tilt=0 均值应接近 5.50，实际 ${zeroRes.meanBucket.toFixed(3)}`);
assert.ok(zeroRes.center6Rate >= 0.72, `tilt=0 中间 6 零槽占比应 >= 72%，实际 ${pct(zeroRes.center6Rate)}`);
assert.ok(zeroRes.probs[5] > zeroRes.probs[2] && zeroRes.probs[6] > zeroRes.probs[9], 'tilt=0 中心槽 B5/B6 必须显著高于翼槽 B2/B9');
assert.ok(zeroRes.probs[2] > zeroRes.probs[0] && zeroRes.probs[9] > zeroRes.probs[11], 'tilt=0 翼槽 B2/B9 必须高于极边槽 B0/B11');
assert.ok(zeroRes.allOuter4Rate <= 0.15, `tilt=0 边缘大奖应稀缺 (<=15%)，实际 ${pct(zeroRes.allOuter4Rate)}`);

// (c) 全程满倾台防外淌：最外 2 格大奖合计 <= 22%，且四外翼合计 <= 22%
assert.ok(leftRes.meanBucket < 5.20, `满左倾均值应明显左移 (<5.20)，实际 ${leftRes.meanBucket.toFixed(3)}`);
assert.ok(rightRes.meanBucket > 5.80, `满右倾均值应明显右移 (>5.80)，实际 ${rightRes.meanBucket.toFixed(3)}`);
assert.ok(leftRes.leftOuter2Rate <= 0.22, `满左倾最外侧两格(B0+B1)命中率超标: ${pct(leftRes.leftOuter2Rate)} > 22%`);
assert.ok(rightRes.rightOuter2Rate <= 0.22, `满右倾最外侧两格(B10+B11)命中率超标: ${pct(rightRes.rightOuter2Rate)} > 22%`);
assert.ok(leftRes.allOuter4Rate <= 0.22, `满左倾四外翼合计命中率超标: ${pct(leftRes.allOuter4Rate)} > 22%`);
assert.ok(rightRes.allOuter4Rate <= 0.22, `满右倾四外翼合计命中率超标: ${pct(rightRes.allOuter4Rate)} > 22%`);
assert.ok(leftMagRes.leftOuter2Rate <= 0.22, `磁场Lv2 满左倾最外侧两格命中率超标: ${pct(leftMagRes.leftOuter2Rate)} > 22%`);
assert.ok(rightMagRes.rightOuter2Rate <= 0.22, `磁场Lv2 满右倾最外侧两格命中率超标: ${pct(rightMagRes.rightOuter2Rate)} > 22%`);

// (d) 倾台技巧收益 EV 提升处于 +12% ~ +35%
assert.ok(leftUplift >= 0.12 && leftUplift <= 0.35, `满左倾 EV 提升需在 +12%~+35%，实际 ${(leftUplift * 100).toFixed(2)}%`);
assert.ok(rightUplift >= 0.12 && rightUplift <= 0.35, `满右倾 EV 提升需在 +12%~+35%，实际 ${(rightUplift * 100).toFixed(2)}%`);

console.log('✅ ALL VER 13.0 PLINKO 50,000-TRIAL 12-SLOT PHYSICS, REFINEMENT, VAULT ARCHIVE & EVOLUTION ASSERTIONS PASSED!');
