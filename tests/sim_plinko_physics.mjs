/**
 * tests/sim_plinko_physics.mjs — [Ver 12.0] 倍率熔炉纯 2D 刚体物理 10,000 次蒙特卡洛验算
 *
 * 验证目标：
 *   1) 无倾台（tilt=0）10,000 次呈自然钟形分布（中间高、对称、边缘大奖稀缺）。
 *   2) 全程满左倾（tilt=-1）与全程满右倾（tilt=+1）各 10,000 次：
 *      - 在两侧三角形斜导流挡板 + 内壁折返齿 + 中段限时倾台窗口（2.0~7.5 行）约束下，
 *        绝不会顺边缘外淌次次拿大奖（最外侧两格大奖合计命中率严格 <= 22%）；
 *      - 倾台仍能带来正向技巧收益：EV 较无倾台提升严格处于 +12% ~ +35% 区间！
 *   3) 同步校验连射（multicast）拆珠权威语义：单发（multicast=0）绝不拆出连射珠。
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
    PLINKO_PHYSICS_CONFIG,
    createPlinkoPhysicsLayout,
    computeBallTiltFactor,
    spawnPlinkoPhysicsBall,
    stepPlinkoPhysicsBall,
    simulatePlinkoBallPhysics,
    dissolveDonorToMarbles,
    finalizePlinkoFusion,
    buildPlinkoBoardConfig,
} = await import('../src/plinko_fusion.js');
const {
    getExtraMulticast,
    getTotalShotCount,
    formatMulticastBadge,
    getAmmoReadabilityProfile,
    getAmmoSignalEntries,
} = await import('../src/utils/ammo_readability.js');
const { buildBulletCardModel } = await import('../src/ui/bullet_card.js');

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
    const center5Rate = (counts[3] + counts[4] + counts[5] + counts[6] + counts[7]) / trials;
    const leftOuter2Rate = (counts[0] + counts[1]) / trials;
    const rightOuter2Rate = (counts[9] + counts[10]) / trials;
    const allOuter4Rate = leftOuter2Rate + rightOuter2Rate;
    const extremeEdgeRate = (counts[0] + counts[10]) / trials;

    return {
        label,
        tilt,
        magnetMaxBias,
        trials,
        counts,
        probs,
        meanBucket,
        ev,
        center5Rate,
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
    console.log('\n=== Ver 12.0 倍率熔炉纯 2D 物理 10,000 次蒙特卡洛落点分布 ===');
    console.log(`基础盘面倍率: [${BASE_BUCKET_MULTIPLIERS.map(m => `×${m}`).join(', ')}]`);
    console.log(`几何参数: W=${CANVAS_W}, H=${CANVAS_H}, 斜挡板偏移=${PLINKO_PHYSICS_CONFIG.railOffsetRatio}×colSpacing, 中段倾台窗=Row ${PLINKO_PHYSICS_CONFIG.tiltZoneStartRow}~${PLINKO_PHYSICS_CONFIG.tiltZoneEndRow} (上限 ${PLINKO_PHYSICS_CONFIG.tiltMaxWindowSec}s), tiltBaseAccel=${PLINKO_PHYSICS_CONFIG.tiltBaseAccel}\n`);

    const header = ['场景', ...BASE_BUCKET_MULTIPLIERS.map((m, i) => `B${i}(×${m})`), '均值槽', 'EV', 'EV增益', '外侧2格(倾侧)', '四外翼合计'];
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
            pct(r.allOuter4Rate),
        ];
        console.log(row.join(' | '));
    }
    console.log('');
}

// 1. 跑 10,000 次无倾台 / 满左倾 / 满右倾（基础无磁场天赋）
const t0 = Date.now();
const zeroRes = runScenario('tilt=0 (无倾台)', { tilt: 0, magnetMaxBias: 0, seed: 202601 });
const leftRes = runScenario('tilt=-1 (满左倾)', { tilt: -1, magnetMaxBias: 0, seed: 202602 });
const rightRes = runScenario('tilt=+1 (满右倾)', { tilt: +1, magnetMaxBias: 0, seed: 202603 });
// 额外验证满级磁场天赋 Lv2 (+8%) 也不外淌失控
const leftMagRes = runScenario('tilt=-1 (磁场Lv2)', { tilt: -1, magnetMaxBias: 0.08, seed: 202604 });
const rightMagRes = runScenario('tilt=+1 (磁场Lv2)', { tilt: +1, magnetMaxBias: 0.08, seed: 202605 });
const elapsedMs = Date.now() - t0;

printTable([zeroRes, leftRes, rightRes, leftMagRes, rightMagRes], zeroRes.ev);
console.log(`耗时: ${elapsedMs}ms (共 ${TRIALS * 5} 颗刚体弹珠完整步进)`);
console.log(`平均碰钉次数: zero=${zeroRes.avgPegHits.toFixed(1)}, left=${leftRes.avgPegHits.toFixed(1)}, right=${rightRes.avgPegHits.toFixed(1)} | 平均碰挡板: zero=${zeroRes.avgRailHits.toFixed(2)}, left=${leftRes.avgRailHits.toFixed(2)}, right=${rightRes.avgRailHits.toFixed(2)} | 超时卡球: ${zeroRes.stuckCount + leftRes.stuckCount + rightRes.stuckCount}`);

// 2. 检验倾台窗口单元测试（顶部与底部必须衰减为 0，中段 > 0，超时必须归 0）
{
    const layout = createPlinkoPhysicsLayout(CANVAS_W, CANVAS_H, { rows: PLINKO_ROWS, bucketCount: PLINKO_BUCKETS });
    const ball = spawnPlinkoPhysicsBall({ id: 0, key: 'pyro', weight: 1 }, layout, () => 0.5);
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '刚出漏斗顶部倾台力必须为 0');
    ball.y = layout.topY + 1.5 * layout.rowH;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '第 1.5 行倾台力必须为 0');
    ball.y = layout.topY + 4.5 * layout.rowH;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 1, '第 4.5 行中段倾台力应为 1');
    ball.tiltWindowElapsed = PLINKO_PHYSICS_CONFIG.tiltMaxWindowSec + 0.05;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '超过有效窗口时长后倾台力必须归 0');
    ball.tiltWindowElapsed = 0;
    ball.y = layout.topY + 8.0 * layout.rowH;
    assert.equal(computeBallTiltFactor(ball, layout).factor, 0, '第 8.0 行底部接近隔板时倾台力必须为 0');

    // 2.5 检验两侧三角形斜导流挡板防外淌：即使给极强向外横向初速度，弹珠也绝不逃出斜挡板外侧
    const railTestBall = spawnPlinkoPhysicsBall({ id: 1, key: 'pyro', weight: 1 }, layout, () => 0.5);
    railTestBall.vx = 280; // 强行向右侧空槽冲刺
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

// 3. 检验连射（multicast）全链路语义 + 熔炉拆珠/防爆软上限
{
    const singleRecipe = { damage: 4, pyro: 2, multicast: 0 };
    assert.equal(getExtraMulticast(singleRecipe), 0, '单发子弹 extraMulticast === 0');
    assert.equal(getTotalShotCount(singleRecipe), 1, '单发子弹 totalShots === 1');
    assert.equal(formatMulticastBadge(singleRecipe, 'short'), '', '单发子弹绝不显示 ×1');
    assert.equal(formatMulticastBadge(singleRecipe, 'full'), '', '单发子弹绝不显示连射标签');
    assert.equal(getAmmoSignalEntries(singleRecipe).some(e => e.key === 'multicast' || e.key === 'damage'), false, 'entries 不含 damage/multicast');
    const singleCard = buildBulletCardModel(singleRecipe, 0);
    assert.equal(singleCard.extraMulticast, 0);
    assert.equal(singleCard.hits, 1);
    assert.equal(singleCard.statsBadge, '伤4', '单发弹药卡 statsBadge 绝不带 ×1');

    const twoShotRecipe = { damage: 4, pyro: 1, multicast: 1 };
    assert.equal(getExtraMulticast(twoShotRecipe), 1);
    assert.equal(getTotalShotCount(twoShotRecipe), 2);
    assert.equal(formatMulticastBadge(twoShotRecipe, 'short'), '×2');
    assert.equal(formatMulticastBadge(twoShotRecipe, 'full'), '连射+1 (2连发)');
    assert.equal(getAmmoReadabilityProfile(twoShotRecipe).multicastCount, 2);
    const twoCard = buildBulletCardModel(twoShotRecipe, 0);
    assert.equal(twoCard.statsBadge, '伤4 ×2');

    const singleShotMarbles = dissolveDonorToMarbles({ damage: 1, pyro: 2, multicast: 0 });
    assert.equal(singleShotMarbles.filter(m => m.key === 'multicast').length, 0, '单发子弹(multicast=0)绝不拆出连射珠');
    const legacyBoolMarbles = dissolveDonorToMarbles({ damage: 1, pyro: 2, multicast: true });
    assert.equal(legacyBoolMarbles.filter(m => m.key === 'multicast').length, 0, '非法 boolean multicast 绝不拆出连射珠');
    const twoShotMarbles = dissolveDonorToMarbles({ damage: 1, pyro: 1, multicast: 1 });
    assert.equal(twoShotMarbles.filter(m => m.key === 'multicast').length, 1, '2连发(multicast=1)精确拆出 1 颗连射珠');
    const threeShotMarbles = dissolveDonorToMarbles({ damage: 1, multicast: 2 });
    assert.equal(threeShotMarbles.filter(m => m.key === 'multicast').length, 2, '3连发(multicast=2)精确拆出 2 颗连射珠');

    // 验证 finalizePlinkoFusion 单发保留 multicast=0 且接入 V12 防爆软上限
    const board = buildPlinkoBoardConfig({}, 7);
    const fused = finalizePlinkoFusion({
        primaryRecipe: { damage: 2, pyro: 1, multicast: 0 },
        donorRecipe: { damage: 1, pyro: 2, multicast: 0 },
        board,
        marbles: singleShotMarbles,
        drops: [{ id: 0, key: 'pyro', weight: 1, bucket: 1, multiplier: 2, gain: 2 }],
    });
    assert.equal(fused.product.multicast, 0, '无连射增益的单发主弹合成后 multicast 严格保持 0');
    assert.equal(fused.product.pyro, 3, 'T1 低层合成不误扣正常增益');
}

// 4. 硬指标断言
const leftUplift = (leftRes.ev - zeroRes.ev) / zeroRes.ev;
const rightUplift = (rightRes.ev - zeroRes.ev) / zeroRes.ev;

// (a) 零卡球
assert.equal(zeroRes.stuckCount + leftRes.stuckCount + rightRes.stuckCount, 0, '物理挡板与折返齿不得造成任何卡球超时');

// (b) tilt=0 自然钟形分布：中心 5 槽占主体、均值接近 5.0、中间槽高于边缘槽、边缘大奖稀缺
assert.ok(Math.abs(zeroRes.meanBucket - 5.0) < 0.15, `tilt=0 均值应接近 5.0，实际 ${zeroRes.meanBucket.toFixed(3)}`);
assert.ok(zeroRes.center5Rate >= 0.65, `tilt=0 中间 5 槽占比应 >= 65%，实际 ${pct(zeroRes.center5Rate)}`);
assert.ok(zeroRes.probs[5] > zeroRes.probs[2] && zeroRes.probs[5] > zeroRes.probs[8], 'tilt=0 中心槽 B5 必须显著高于翼槽 B2/B8');
assert.ok(zeroRes.probs[2] > zeroRes.probs[0] && zeroRes.probs[8] > zeroRes.probs[10], 'tilt=0 翼槽 B2/B8 必须高于极边槽 B0/B10');
assert.ok(zeroRes.allOuter4Rate <= 0.15, `tilt=0 边缘大奖应稀缺 (<=15%)，实际 ${pct(zeroRes.allOuter4Rate)}`);

// (c) 全程满倾台防外淌：最外侧两格大奖合计 <= 22%，且两侧全部四格大奖合计 <= 22%
assert.ok(leftRes.meanBucket < 4.75, `满左倾均值应明显左移 (<4.75)，实际 ${leftRes.meanBucket.toFixed(3)}`);
assert.ok(rightRes.meanBucket > 5.25, `满右倾均值应明显右移 (>5.25)，实际 ${rightRes.meanBucket.toFixed(3)}`);
assert.ok(leftRes.leftOuter2Rate <= 0.22, `满左倾最外侧两格(B0+B1)命中率超标: ${pct(leftRes.leftOuter2Rate)} > 22%`);
assert.ok(rightRes.rightOuter2Rate <= 0.22, `满右倾最外侧两格(B9+B10)命中率超标: ${pct(rightRes.rightOuter2Rate)} > 22%`);
assert.ok(leftRes.allOuter4Rate <= 0.22, `满左倾四外翼合计命中率超标: ${pct(leftRes.allOuter4Rate)} > 22%`);
assert.ok(rightRes.allOuter4Rate <= 0.22, `满右倾四外翼合计命中率超标: ${pct(rightRes.allOuter4Rate)} > 22%`);
assert.ok(leftMagRes.leftOuter2Rate <= 0.22, `磁场Lv2 满左倾最外侧两格命中率超标: ${pct(leftMagRes.leftOuter2Rate)} > 22%`);
assert.ok(rightMagRes.rightOuter2Rate <= 0.22, `磁场Lv2 满右倾最外侧两格命中率超标: ${pct(rightMagRes.rightOuter2Rate)} > 22%`);

// (d) 倾台技巧收益 EV 提升处于 +12% ~ +35%
assert.ok(leftUplift >= 0.12 && leftUplift <= 0.35, `满左倾 EV 提升需在 +12%~+35%，实际 ${(leftUplift * 100).toFixed(2)}%`);
assert.ok(rightUplift >= 0.12 && rightUplift <= 0.35, `满右倾 EV 提升需在 +12%~+35%，实际 ${(rightUplift * 100).toFixed(2)}%`);

console.log('✅ ALL VER 12.0 PLINKO 10,000-TRIAL PHYSICS & MULTICAST ASSERTIONS PASSED!');
