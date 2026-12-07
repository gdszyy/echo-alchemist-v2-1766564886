/**
 * tests/validate_v151_fever.mjs — Ver 15.1 炼金熔炉 Fever 狂热系统全链路无头验收
 *
 * 严格对齐玩家需求：
 *  1. 落空（命中 ×0 槽）：persistentFever += 1（每次熔炉结束不清空）且 temporaryFever += 1；
 *  2. 临时 Fever 按 0.5 / 1 口径衰减（给定初始 temporary=4，走 3 步后为 2.5，最低归 0，持久值永不衰减）；
 *  3. persistentFever + temporaryFever >= 10 触发 Fever；
 *  4. Fever 期间所有槽倍率 >= ×1（×0 槽全部抬至 ×1，其余槽不降）；
 *  5. 加成槽（bonus cursor）从左到右往返巡游，每次 tick 对停靠槽 +1，单槽封顶 ×4、单次 Fever 累计总加成封顶 +24；
 *  6. Fever 结束后持久/临时双清零；未触发 Fever 的熔炉结束仅清临时值、保留持久值；新局归零；
 *  7. 50,000 次蒙特卡洛验算：触发率落在合理区间、零 NaN / 负值、上限零突破、巡游分布统计；
 *  8. 音效方法与 UI/CSS 门禁契约验证（含 data-pf="fever-meter" / data-pf="fever-cursor" 与 375×667 防溢出规则）。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createSeededRng(seed = 151001) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

const pf = await import('../src/plinko_fusion.js');
const { audio } = await import('../src/audio.js');

const {
    BASE_BUCKET_MULTIPLIERS,
    PLINKO_BUCKETS,
    PLINKO_FEVER_THRESHOLD,
    PLINKO_FEVER_TEMP_DECAY_PER_STEP,
    PLINKO_FEVER_TEMP_DECAY_STEP_WEIGHT,
    PLINKO_FEVER_MIN_BUCKET_MULT,
    PLINKO_FEVER_SLOT_CAP,
    PLINKO_FEVER_TOTAL_BONUS_CAP,
    PLINKO_MUTATION_PITY_THRESHOLD,
    createPlinkoFeverState,
    ensurePlinkoFeverState,
    decayPlinkoTemporaryFever,
    recordPlinkoFeverDrop,
    recordPlinkoFeverMiss,
    applyPlinkoFeverFloor,
    applyPlinkoFeverToBoard,
    tickPlinkoFeverCursor,
    endPlinkoFever,
    finishPlinkoForgeSession,
    simulatePlinkoFusion,
    applyPlinkoMutationPity,
    updatePlinkoMutationPity,
    ensurePlinkoMutationPity,
} = pf;

// ── 1. 常量与单次落空 / 连续落空触发语义 ──
{
    assert.equal(PLINKO_FEVER_THRESHOLD, 10, 'Fever 阈值必须为 10');
    assert.equal(PLINKO_FEVER_TEMP_DECAY_PER_STEP, 0.5, '临时衰减分子必须为 0.5');
    assert.equal(PLINKO_FEVER_TEMP_DECAY_STEP_WEIGHT, 1, '临时衰减步进权重必须为 1');
    assert.equal(PLINKO_FEVER_MIN_BUCKET_MULT, 1, 'Fever 保底倍率必须为 1');
    assert.equal(PLINKO_FEVER_SLOT_CAP, 4, 'Fever 单槽封顶必须为 ×4');
    assert.equal(PLINKO_FEVER_TOTAL_BONUS_CAP, 24, 'Fever 单次总加成封顶必须为 +24');

    // (a) 落空 1 次 -> persistent +1、temporary +1、total = 2、未触发
    const s0 = createPlinkoFeverState();
    const s1 = recordPlinkoFeverMiss(s0);
    assert.equal(s1.persistentFever, 1, '落空 1 次 persistentFever 应为 1');
    assert.equal(s1.temporaryFever, 1, '落空 1 次 temporaryFever 应为 1');
    assert.equal(s1.totalFever, 2, '落空 1 次总 Fever 应为 2');
    assert.equal(s1.active, false, '总值 2 不应触发 Fever');

    // (b) 命中 ×1 / ×2 槽不增加 Fever 且不清空持久 Fever
    const sHit = recordPlinkoFeverDrop(s1, 2, { decaySteps: 0 });
    assert.equal(sHit.persistentFever, 1, '命中高倍槽不得清空持久 Fever');
    assert.equal(sHit.temporaryFever, 1, '无衰减步进时临时 Fever 保持 1');

    // (c) 场景 A：无衰减连续落空（每空 +1 持久 +1 临时 = +2/空），第 5 次累积到 10 触发
    let sRapid = createPlinkoFeverState();
    let rapidTriggerAt = -1;
    for (let i = 1; i <= 10; i++) {
        sRapid = recordPlinkoFeverMiss(sRapid, { decaySteps: 0 });
        if (sRapid.justTriggered && rapidTriggerAt < 0) rapidTriggerAt = i;
    }
    assert.equal(rapidTriggerAt, 5, `无衰减连空应在第 5 次达到 5+5=10 触发，实测第 ${rapidTriggerAt} 次`);
    assert.equal(sRapid.active, true);

    // (d) 场景 B：0.5/1 步进衰减连续落空（第 6 次 6+3.5=9.5 未触发，第 7 次 7+4.0=11.0 触发）
    let sStepped = createPlinkoFeverState();
    let steppedTriggerAt = -1;
    for (let i = 1; i <= 10; i++) {
        sStepped = recordPlinkoFeverMiss(sStepped, { decaySteps: 1 });
        if (i === 6) {
            assert.equal(sStepped.persistentFever, 6);
            assert.equal(sStepped.temporaryFever, 3.5);
            assert.equal(sStepped.totalFever, 9.5);
            assert.equal(sStepped.active, false, '第 6 次步进落空总值 9.5 尚未达 10');
        }
        if (sStepped.justTriggered && steppedTriggerAt < 0) steppedTriggerAt = i;
    }
    assert.equal(steppedTriggerAt, 7, `0.5/1 步进连空应在第 7 次达到 7+4=11 触发，实测第 ${steppedTriggerAt} 次`);

    // (e) 场景 C：跨熔炉每次单次落空（临时值于熔炉结束归 0，持久值跨熔炉保留）
    //     第 1~8 次各带走持久 1..8，第 9 次持久 9 + 临时 1 = 10 触发；若仅算纯持久（临时完全衰减为 0），第 10 次持久=10 必触发
    let sCross = createPlinkoFeverState();
    let crossTriggerAt = -1;
    for (let session = 1; session <= 10; session++) {
        sCross = recordPlinkoFeverMiss(sCross, { decaySteps: 0 });
        if (sCross.justTriggered && crossTriggerAt < 0) crossTriggerAt = session;
        if (!sCross.active) {
            sCross = finishPlinkoForgeSession(sCross);
            assert.equal(sCross.persistentFever, session, `第 ${session} 轮结束持久值必须保留为 ${session}`);
            assert.equal(sCross.temporaryFever, 0, '非 Fever 熔炉结束临时值应归 0');
        }
    }
    assert.equal(crossTriggerAt, 9, `跨炉单空第 9 次应以 9+1=10 触发，实测第 ${crossTriggerAt} 次`);

    // 纯持久 10 点（临时值已全部衰减为 0）同样在第 10 点精准激活
    let sPure = createPlinkoFeverState();
    for (let i = 1; i <= 10; i++) {
        sPure = recordPlinkoFeverMiss(sPure, { decaySteps: 0 });
        if (i < 10) {
            // 模拟该次落空后经过 2 步把临时值完全衰减至 0（仅检验持久轨到第 10 次触发）
            sPure = createPlinkoFeverState({
                persistentFever: sPure.persistentFever,
                temporaryFever: 0,
                active: sPure.persistentFever >= PLINKO_FEVER_THRESHOLD,
            });
            assert.equal(sPure.active, false, `纯持久 ${i} (<10) 时不应提前触发`);
        }
    }
    assert.equal(sPure.persistentFever, 10);
    assert.equal(sPure.active, true, '连续 10 次落空（纯持久满 10）必须在第 10 次触发 Fever');

    ok('1/8 双通道落空累加（+1持久/+1临时）与连空触发边界（5次速冲 / 7次步进 / 9次跨炉 / 10次纯持久保底）验证通过');
}

// ── 2. 临时值 0.5 / 1 衰减校验 ──
{
    assert.equal(decayPlinkoTemporaryFever(4, 3), 2.5, '初始 temporary=4 走 3 步（0.5/1）必须精确为 2.5');
    assert.equal(decayPlinkoTemporaryFever(1, 5), 0, '衰减不得产出负数，最低归 0');
    assert.equal(decayPlinkoTemporaryFever(NaN, 2), 0, '非法 NaN 输入必须安全归一化为 0');

    const st = createPlinkoFeverState({ persistentFever: 3, temporaryFever: 4, active: false });
    const after3 = decayPlinkoTemporaryFever(st, 3);
    assert.equal(after3.temporaryFever, 2.5, '状态对象 temporary=4 走 3 步必须为 2.5');
    assert.equal(after3.persistentFever, 3, '衰减绝对不能扣减 persistentFever');
    assert.equal(after3.totalFever, 5.5, 'totalFever 必须同步更新为 3 + 2.5 = 5.5');

    // 逐 1 步走 3 次与一次走 3 步严格等价（连续一致性）
    let stepped = st;
    for (let k = 0; k < 3; k++) stepped = decayPlinkoTemporaryFever(stepped, 1);
    assert.equal(stepped.temporaryFever, 2.5, '分步 3×1 与一次性 steps=3 必须完全一致');

    // 实时 dt 拆分（30 帧 × 0.1s = 3.0s）同样严格为 2.5
    let dtState = st;
    for (let f = 0; f < 30; f++) dtState = decayPlinkoTemporaryFever(dtState, 0.1);
    assert.equal(dtState.temporaryFever, 2.5, '实时 dt=0.1s × 30 帧与无头 3 步必须严格一致 (2.5)');

    // Fever 激活中暂停衰减
    const activeState = createPlinkoFeverState({ persistentFever: 6, temporaryFever: 4, active: true });
    const afterActiveDecay = decayPlinkoTemporaryFever(activeState, 5);
    assert.equal(afterActiveDecay.temporaryFever, 4, 'Fever 激活期间应暂停临时值衰减');

    ok('2/8 临时值 0.5/1 衰减（4 → 3步 → 2.5、无头/实时一致性、非负守卫、持久不衰减）验证通过');
}

// ── 3. Fever 全槽保底 ≥ ×1（×0 抬升至 ×1，高倍不降） ──
{
    const base = [3, 2, 1, 0, 0, 0, 0, 0, 0, 1, 2, 3];
    const baseSnapshot = [...base];
    const floored = applyPlinkoFeverFloor(base);
    assert.deepEqual(base, baseSnapshot, '纯函数不得修改入参 base 数组');
    assert.deepEqual(floored, [3, 2, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3], '×0 槽必须全部抬升至 ×1，其余槽保持不变');
    assert.ok(floored.every((m) => m >= 1), '所有槽位倍率必须 >= 1');

    const activeState = createPlinkoFeverState({ persistentFever: 10, active: true });
    const fb = applyPlinkoFeverToBoard(BASE_BUCKET_MULTIPLIERS, activeState);
    assert.equal(fb.active, true);
    assert.equal(fb.buckets.length, PLINKO_BUCKETS);
    assert.ok(fb.buckets.every((m) => m >= 1), 'Fever 盘面所有 12 槽倍率必须 >= 1');
    assert.deepEqual(fb.liftedIndices, [3, 4, 5, 6, 7, 8], '中段 6 个 ×0 槽必须全部记录在 liftedIndices');
    assert.equal(fb.buckets[0], 2, '原 ×2 外翼槽不得下降');
    assert.equal(fb.buckets[11], 2, '原 ×2 外翼槽不得下降');

    ok('3/8 Fever 全槽保底 ≥×1（中段 6 零抬升至 ×1，原高倍槽零降级，入参不可变）验证通过');
}

// ── 4. 加成槽往返巡游、两端覆盖、单槽封顶 ×4、总加成封顶 +24 ──
const cursorSweepStats = { miniVisited: [], fullVisited12: [], roundTrip23: [], capFinalBuckets: [], totalBonusAt50: 0 };
{
    // (a) 6 槽小盘 10 次 tick：覆盖两端 (0 与 5) 并完成反向往返
    const miniBase = [2, 0, 0, 0, 0, 2];
    let miniState = createPlinkoFeverState({ persistentFever: 10, active: true, bucketCount: miniBase.length });
    for (let t = 0; t < 10; t++) {
        miniState = tickPlinkoFeverCursor(miniState, miniBase);
        cursorSweepStats.miniVisited.push(miniState.cursorIndex);
    }
    assert.ok(cursorSweepStats.miniVisited.includes(0), '10 次 tick 必须覆盖左端 0');
    assert.ok(cursorSweepStats.miniVisited.includes(5), '10 次 tick 必须覆盖右端 5');
    assert.deepEqual(
        cursorSweepStats.miniVisited,
        [0, 1, 2, 3, 4, 5, 4, 3, 2, 1],
        '6 槽 10 次 tick 必须严格往返 0→5→1（无端点重复连击）'
    );

    // (b) 标准 12 槽盘面往返巡游 + 单槽封顶 ×4 + 总加成封顶 +24
    const stdBase = [...BASE_BUCKET_MULTIPLIERS]; // [2,1,1,0,0,0,0,0,0,1,1,2]
    let fullState = createPlinkoFeverState({ persistentFever: 10, active: true, bucketCount: PLINKO_BUCKETS });
    for (let t = 0; t < 23; t++) {
        fullState = tickPlinkoFeverCursor(fullState, stdBase);
        if (t < 12) cursorSweepStats.fullVisited12.push(fullState.cursorIndex);
        cursorSweepStats.roundTrip23.push(fullState.cursorIndex);
    }
    assert.deepEqual(
        cursorSweepStats.fullVisited12,
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        '12 槽前 12 次 tick 必须从左到右覆盖 0..11 全部槽位（含两端）'
    );
    assert.deepEqual(
        cursorSweepStats.roundTrip23,
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
        '23 次 tick 必须完成完整 0→11→0 往返摆动'
    );

    // 继续推进至 60 次 tick 验证单槽封顶 ×4 与总加成封顶 +24 绝不突破
    for (let t = 23; t < 60; t++) {
        fullState = tickPlinkoFeverCursor(fullState, stdBase);
        const boardNow = applyPlinkoFeverToBoard(stdBase, fullState);
        for (let i = 0; i < boardNow.buckets.length; i++) {
            assert.ok(boardNow.buckets[i] >= 1 && boardNow.buckets[i] <= PLINKO_FEVER_SLOT_CAP,
                `第 ${t + 1} 次 tick 槽 ${i} 倍率 ${boardNow.buckets[i]} 越界 [1, ${PLINKO_FEVER_SLOT_CAP}]`);
        }
        assert.ok(fullState.totalBonusApplied <= PLINKO_FEVER_TOTAL_BONUS_CAP,
            `总加成 ${fullState.totalBonusApplied} 不得超过上限 ${PLINKO_FEVER_TOTAL_BONUS_CAP}`);
    }
    const finalBoard = applyPlinkoFeverToBoard(stdBase, fullState);
    cursorSweepStats.capFinalBuckets = finalBoard.buckets;
    cursorSweepStats.totalBonusAt50 = fullState.totalBonusApplied;
    assert.equal(fullState.totalBonusApplied, PLINKO_FEVER_TOTAL_BONUS_CAP, '充分巡游后总加成应精准停在封顶 24');
    assert.equal(finalBoard.buckets[0], PLINKO_FEVER_SLOT_CAP, '左翼槽应封顶在 ×4');
    assert.ok(finalBoard.buckets.every((m) => m <= PLINKO_FEVER_SLOT_CAP), '全盘任何槽不得超过 ×4');

    // (c) 额外校验单槽封顶优先触发（放宽总加成上限至 99，验证全部槽在 ×4 处精确锁顶并回报 cappedReason='slot_cap'）
    const mutatedBase = [3, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 3];
    let slotCapState = createPlinkoFeverState({ persistentFever: 10, active: true, bucketCount: 12 });
    let sawSlotCapReason = false;
    for (let t = 0; t < 48; t++) {
        slotCapState = tickPlinkoFeverCursor(slotCapState, mutatedBase, { totalBonusCap: 99 });
        if (slotCapState.lastTickEvent?.cappedReason === 'slot_cap') sawSlotCapReason = true;
    }
    const cappedBoard = applyPlinkoFeverToBoard(mutatedBase, slotCapState);
    assert.ok(sawSlotCapReason, '游标访问已达 ×4 的槽位时必须触发 slot_cap 保护');
    assert.ok(cappedBoard.buckets.every((m) => m === PLINKO_FEVER_SLOT_CAP), '单槽封顶保护下所有槽最终应精确停在 ×4');

    ok(`4/8 加成槽往返巡游（6槽10tick覆盖两端 / 12槽23tick完整往返 / 单槽×4封顶 / 总加成+${PLINKO_FEVER_TOTAL_BONUS_CAP}封顶）验证通过`);
}

// ── 5. 生命周期：跨熔炉持久保留、Fever 结束清零、末珠顺延防浪费、新局归零 ──
{
    // (a) 显式 endPlinkoFever 清零双通道
    const active = createPlinkoFeverState({ persistentFever: 7, temporaryFever: 3.5, active: true, totalBonusApplied: 12 });
    const ended = endPlinkoFever(active);
    assert.equal(ended.persistentFever, 0);
    assert.equal(ended.temporaryFever, 0);
    assert.equal(ended.totalFever, 0);
    assert.equal(ended.active, false);
    assert.equal(ended.totalBonusApplied, 0);

    // (b) finishPlinkoForgeSession 三态分支
    const nonFeverEnd = finishPlinkoForgeSession(createPlinkoFeverState({ persistentFever: 4, temporaryFever: 2.5, active: false }));
    assert.equal(nonFeverEnd.persistentFever, 4, '未触发 Fever 时结束熔炉必须保留 persistentFever');
    assert.equal(nonFeverEnd.temporaryFever, 0, '未触发 Fever 时结束熔炉临时值归 0');
    assert.equal(nonFeverEnd.active, false);

    const lastBallFever = finishPlinkoForgeSession(createPlinkoFeverState({ persistentFever: 9, temporaryFever: 1, active: true, feverDropsResolved: 0 }));
    assert.equal(lastBallFever.active, true, '末珠刚触发 Fever（0 颗享受）时必须顺延至下次熔炉');

    const enjoyedFeverEnd = finishPlinkoForgeSession(createPlinkoFeverState({ persistentFever: 8, temporaryFever: 2, active: true, feverDropsResolved: 3, totalBonusApplied: 10 }));
    assert.equal(enjoyedFeverEnd.active, false, '享受过 Fever 后熔炉结束必须关闭 Fever');
    assert.equal(enjoyedFeverEnd.persistentFever, 0, 'Fever 结束后持久值归零');
    assert.equal(enjoyedFeverEnd.temporaryFever, 0, 'Fever 结束后临时值归零');

    // (c) ensurePlinkoFeverState 整局保留 & 新局 epoch 切换归零
    const mockGame = { _runLifecycleEpoch: 1 };
    const gFever1 = ensurePlinkoFeverState(mockGame);
    assert.equal(gFever1.persistentFever, 0);
    mockGame.plinkoFever = createPlinkoFeverState({ persistentFever: 6, temporaryFever: 0 });
    const gFeverSameRun = ensurePlinkoFeverState(mockGame);
    assert.equal(gFeverSameRun.persistentFever, 6, '同局内切场景/再次打开熔炉必须保留 persistentFever');
    assert.equal(ensurePlinkoMutationPity(mockGame), 6, '兼容函数 ensurePlinkoMutationPity 必须同步返回 6');

    mockGame._runLifecycleEpoch = 2;
    const gFeverNewRun = ensurePlinkoFeverState(mockGame);
    assert.equal(gFeverNewRun.persistentFever, 0, '新局 (_runLifecycleEpoch 变化) 必须归零 persistentFever');
    assert.equal(gFeverNewRun.active, false);

    ok('5/8 Fever 生命周期（非 Fever 持久保留 / Fever 后双清零 / 末珠顺延 / 新局归零）验证通过');
}

// ── 6. 50,000 次蒙特卡洛验算（真实跨熔炉持久累积 + 0.5/1 衰减 + 巡游分布 + 零 NaN/负值） ──
const MC_SESSIONS = 50000;
const mcReport = {
    sessions: MC_SESSIONS,
    totalMarbles: 0,
    sessionsWithFeverTrigger: 0,
    sessionsWithFeverActive: 0,
    feverTriggerCount: 0,
    feverMarblesCount: 0,
    nonFeverZeroCount: 0,
    feverZeroCount: 0,
    maxSlotMultSeen: 0,
    maxTotalBonusSeen: 0,
    nonFeverMultSum: 0,
    nonFeverCount: 0,
    feverMultSum: 0,
    cursorVisitDist: new Array(PLINKO_BUCKETS).fill(0),
    cursorBonusDist: new Array(PLINKO_BUCKETS).fill(0),
};
{
    const rng = createSeededRng(2026151);
    const primary = { damage: 3, pyro: 1 };
    // 典型单副弹拆解 5 颗属性珠（damage:3 -> 2 伤珠 + pyro:2 + cryo:1 = 5 珠）
    const donor = { damage: 3, pyro: 2, cryo: 1 };
    let carryFever = createPlinkoFeverState({ bucketCount: PLINKO_BUCKETS });

    for (let s = 0; s < MC_SESSIONS; s++) {
        // 每 15 轮模拟新开一局（避免无限同局偏差，同时充分覆盖跨熔炉累积与 Fever 重置）
        if (s > 0 && s % 15 === 0) {
            carryFever = createPlinkoFeverState({ bucketCount: PLINKO_BUCKETS });
        }
        const sim = simulatePlinkoFusion({
            primaryRecipe: primary,
            donorRecipe: donor,
            talents: { slotWiden: s % 4 },
            bias: (rng() - 0.5) * 1.4,
            seed: s + 1,
            rng,
            feverState: carryFever,
            decayStepsPerDrop: 1,
            cursorTicksPerFeverDrop: 2,
        });

        assert.ok(sim.feverFinalState, '模拟结果必须包含 feverFinalState');
        const ff = sim.feverFinalState;
        assert.ok(Number.isFinite(ff.persistentFever) && ff.persistentFever >= 0, 'persistentFever 不得为 NaN 或负值');
        assert.ok(Number.isFinite(ff.temporaryFever) && ff.temporaryFever >= 0, 'temporaryFever 不得为 NaN 或负值');
        assert.ok(Number.isFinite(ff.totalFever) && ff.totalFever >= 0, 'totalFever 不得为 NaN 或负值');
        assert.ok(sim.feverPeakBonus <= PLINKO_FEVER_TOTAL_BONUS_CAP, `总加成 ${sim.feverPeakBonus} 超上限`);
        if (sim.feverPeakBonus > mcReport.maxTotalBonusSeen) mcReport.maxTotalBonusSeen = sim.feverPeakBonus;

        if (sim.feverTriggerCount > 0) {
            mcReport.sessionsWithFeverTrigger += 1;
            mcReport.feverTriggerCount += sim.feverTriggerCount;
        }
        if (sim.feverTriggerCount > 0 || sim.feverDropsCount > 0) {
            mcReport.sessionsWithFeverActive += 1;
        }

        for (const d of sim.drops) {
            mcReport.totalMarbles += 1;
            assert.ok(Number.isFinite(d.multiplier) && d.multiplier >= 0, '倍率不得为 NaN 或负值');
            if (d.multiplier > mcReport.maxSlotMultSeen) mcReport.maxSlotMultSeen = d.multiplier;
            if (d.feverActiveBefore) {
                mcReport.feverMarblesCount += 1;
                mcReport.feverMultSum += d.multiplier;
                if (d.multiplier <= 0) mcReport.feverZeroCount += 1;
                assert.ok(d.multiplier >= 1 && d.multiplier <= PLINKO_FEVER_SLOT_CAP,
                    `Fever 落珠倍率 ${d.multiplier} 必须落在 [1, ${PLINKO_FEVER_SLOT_CAP}]`);
                if (d.cursorIndex >= 0 && d.cursorIndex < PLINKO_BUCKETS) {
                    mcReport.cursorVisitDist[d.cursorIndex] += 1;
                }
            } else {
                mcReport.nonFeverCount += 1;
                mcReport.nonFeverMultSum += d.multiplier;
                if (d.multiplier <= 0) mcReport.nonFeverZeroCount += 1;
            }
        }

        carryFever = ff;
    }

    // 独立统计完整 23-tick 往返（0→11→0）与 34-tick（含二次抵右端）每槽 +1 分布
    let distState = createPlinkoFeverState({ persistentFever: 10, active: true, bucketCount: PLINKO_BUCKETS });
    for (let t = 0; t < 23; t++) {
        distState = tickPlinkoFeverCursor(distState, BASE_BUCKET_MULTIPLIERS);
        if (distState.lastTickEvent?.applied) {
            mcReport.cursorBonusDist[distState.lastTickEvent.slotIndex] += 1;
        }
    }
    // 同步统计随机批量（3~12 珠）多炉实测中 12 槽获得 +1 加成的真实分布
    const batchBonusPerSlot = new Array(PLINKO_BUCKETS).fill(0);
    const rngBatch = createSeededRng(2026152);
    let bCarry = createPlinkoFeverState({ bucketCount: PLINKO_BUCKETS });
    const donorsPool = [
        { damage: 3, pyro: 2, cryo: 1 },
        { damage: 4, pyro: 3, cryo: 2, bounce: 1 },
        { damage: 5, pyro: 3, cryo: 3, lightning: 2, pierce: 1 },
    ];
    for (let b = 0; b < 3000; b++) {
        if (b > 0 && b % 12 === 0) bCarry = createPlinkoFeverState({ bucketCount: PLINKO_BUCKETS });
        const simB = simulatePlinkoFusion({
            primaryRecipe: primary,
            donorRecipes: [donorsPool[b % donorsPool.length], donorsPool[(b + 1) % donorsPool.length]],
            talents: { slotWiden: b % 4 },
            bias: (rngBatch() - 0.5) * 1.2,
            seed: b + 50001,
            rng: rngBatch,
            feverState: bCarry,
            decayStepsPerDrop: 1,
            cursorTicksPerFeverDrop: 2,
        });
        // 直接累加本炉 Fever 游标对全部 12 槽精确施加的 +1 次数（零近似误差）
        if (Array.isArray(simB.feverSlotBonuses)) {
            for (let idx = 0; idx < PLINKO_BUCKETS; idx++) {
                batchBonusPerSlot[idx] += simB.feverSlotBonuses[idx] || 0;
            }
        }
        bCarry = simB.feverFinalState;
    }

    const triggerRate = mcReport.sessionsWithFeverTrigger / MC_SESSIONS;
    const activeRate = mcReport.sessionsWithFeverActive / MC_SESSIONS;
    const nonFeverEv = mcReport.nonFeverMultSum / Math.max(1, mcReport.nonFeverCount);
    const feverEv = mcReport.feverMultSum / Math.max(1, mcReport.feverMarblesCount);

    assert.equal(mcReport.feverZeroCount, 0, 'Fever 期间绝对不允许任何弹珠落入 ×0 槽');
    assert.ok(mcReport.maxSlotMultSeen <= PLINKO_FEVER_SLOT_CAP, `实测最高槽倍率 ${mcReport.maxSlotMultSeen} 超过封顶 ×4`);
    assert.ok(mcReport.maxTotalBonusSeen <= PLINKO_FEVER_TOTAL_BONUS_CAP, `实测最高总加成 ${mcReport.maxTotalBonusSeen} 超过封顶 +24`);
    // 合理触发率区间：典型 5 珠熔炉（15 轮一局跨炉累积），触发率落在 [20%, 60%]
    assert.ok(
        triggerRate >= 0.20 && triggerRate <= 0.60,
        `50,000 局蒙特卡洛 Fever 触发率应落在 [20%, 60%] 合理区间，实测 ${(triggerRate * 100).toFixed(2)}%`
    );
    assert.ok(feverEv > nonFeverEv * 2.5, `Fever 期望倍率 (${feverEv.toFixed(3)}) 必须显著高于非 Fever (${nonFeverEv.toFixed(3)})`);
    assert.ok(batchBonusPerSlot.every((c) => c > 0), `多珠熔炉巡游必须覆盖全部 12 个槽位，实测 [${batchBonusPerSlot.join(', ')}]`);

    console.log(
        `[MC-50K] sessions=${MC_SESSIONS}, marbles=${mcReport.totalMarbles}, ` +
        `triggerRate=${(triggerRate * 100).toFixed(2)}%, activeSessionRate=${(activeRate * 100).toFixed(2)}%, ` +
        `feverMarbles=${mcReport.feverMarblesCount} (${((mcReport.feverMarblesCount / mcReport.totalMarbles) * 100).toFixed(2)}%), ` +
        `nonFeverEV=${nonFeverEv.toFixed(3)}, feverEV=${feverEv.toFixed(3)}, ` +
        `maxMult=×${mcReport.maxSlotMultSeen}, maxBonus=+${mcReport.maxTotalBonusSeen}, feverZeroHits=${mcReport.feverZeroCount}`
    );
    console.log(`[MC-50K] 23-tick 完整往返每槽 +1 分布: [${mcReport.cursorBonusDist.join(', ')}]`);
    console.log(`[MC-50K] 3000 炉多珠实战巡游 12 槽命中分布: [${batchBonusPerSlot.join(', ')}]`);
    ok(`6/8 50,000 次蒙特卡洛验算通过（触发率 ${(triggerRate * 100).toFixed(2)}%，Fever EV ×${feverEv.toFixed(2)} vs 常规 ×${nonFeverEv.toFixed(2)}，0 NaN / 0 负值 / 0 零倍漏网）`);
}

// ── 7. 音频方法无头可调用校验 ──
{
    for (const fn of ['playPlinkoFeverStart', 'playPlinkoFeverTick', 'playPlinkoFeverBonus']) {
        assert.equal(typeof audio[fn], 'function', `src/audio.js 必须导出 ${fn} 方法`);
    }
    audio.playPlinkoFeverStart();
    audio.playPlinkoFeverTick(0, 12);
    audio.playPlinkoFeverTick(11, 12);
    audio.playPlinkoFeverBonus(5, 3, 12);
    audio.playPlinkoFeverBonus(0, 4, 12);
    ok('7/8 暗黑炼金 Fever 三联音效方法（Start / Tick / Bonus）存在且无头静默安全调用');
}

// ── 8. UI / CSS 契约与 375×667 零溢出零遮挡守卫 ──
{
    const uiSrc = readText('src/ui/plinko_fusion_ui.js');
    const cssSrc = readText('src/styles/plinko_fusion.css');
    const coreSrc = readText('src/plinko_fusion.js');

    assert.ok(uiSrc.includes('data-pf="fever-meter"'), 'plinko_fusion_ui.js 必须渲染 data-pf="fever-meter"');
    assert.ok(uiSrc.includes('data-pf="fever-cursor"'), 'plinko_fusion_ui.js 必须渲染 data-pf="fever-cursor"');
    assert.ok(uiSrc.includes('data-pf="fever-fill-persistent"'), 'plinko_fusion_ui.js 必须区分实心持久层');
    assert.ok(uiSrc.includes('data-pf="fever-fill-temp"'), 'plinko_fusion_ui.js 必须区分半透明临时叠加层');
    assert.ok(uiSrc.includes('playPlinkoFeverStart') && uiSrc.includes('playPlinkoFeverTick') && uiSrc.includes('playPlinkoFeverBonus'),
        'plinko_fusion_ui.js 必须联动三联 Fever 音效');
    assert.ok(uiSrc.includes('data-pf="pity-chip"'), 'plinko_fusion_ui.js 需保留 data-pf="pity-chip" 兼容门禁位');

    assert.ok(cssSrc.includes('.pf-fever-meter') && cssSrc.includes('.pf-fever-fill-persistent') && cssSrc.includes('.pf-fever-fill-temp'),
        'plinko_fusion.css 必须包含双通道 Fever 进度条样式');
    assert.ok(cssSrc.includes('.pf-fever-cursor-badge') && cssSrc.includes('@keyframes pfFeverPulse'),
        'plinko_fusion.css 必须包含加成游标与金紫脉冲样式');
    const meterRule = cssSrc.match(/^\.pf-fever-meter\s*\{[\s\S]*?\}/m);
    assert.ok(meterRule && /max-width:\s*100%/.test(meterRule[0]) && /overflow:\s*hidden/.test(meterRule[0]),
        '.pf-fever-meter 必须具备 max-width:100% 与 overflow:hidden 防 375×667 横向溢出');
    const smallScreenIdx = cssSrc.indexOf('@media (max-height: 700px)');
    assert.ok(smallScreenIdx >= 0 && cssSrc.slice(smallScreenIdx, smallScreenIdx + 600).includes('.pf-fever-meter'),
        '375×667 小屏媒体查询必须压缩 .pf-fever-meter 高度确保零遮挡现有槽位');

    // 确认兼容别名完好，无 dangling import
    assert.equal(typeof applyPlinkoMutationPity, 'function');
    assert.equal(typeof updatePlinkoMutationPity, 'function');
    assert.equal(typeof ensurePlinkoMutationPity, 'function');
    assert.ok(coreSrc.includes('@deprecated'), '旧 pity 别名必须清晰标注 deprecated');

    ok('8/8 UI / CSS 契约（data-pf="fever-meter" / "fever-cursor" / 375×667 防溢出防遮挡 / 兼容别名）验证通过');
}

console.log(`\nALL ${passed}/8 VER 15.1 PLINKO FEVER CHECKS PASSED.`);
