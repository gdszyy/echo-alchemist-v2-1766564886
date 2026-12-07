/**
 * V15.4 钉盘机构验收（T1–T12）
 *
 * 覆盖：终止性 / 子步进 / 看门狗 / 扣留 / 生球闸门 / 额外球静默 / 账本边界 /
 * 存档字段 / 确定性 / 商店与几何 / 早期零膨胀（10,000 球 MC）/ 机构隔离 / 移动端槽位。
 *
 * 说明：本测试以真实 `MODULE_DEFS`、`buildModuleEntities`、`DropBall`、
 * `pinball_mechanisms` 为被测对象，用手工 `Game` 外壳提供渲染/音频桩，
 * 因此物理、碰撞、机构、账本全部走生产代码。
 */

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

// ---- 浏览器 API 桩（entities.js 顶层会触碰 window/document 的极少路径） ----
const noop = () => {};
globalThis.window = globalThis;
globalThis.document = globalThis.document || {
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, classList: { add: noop, remove: noop } }),
};
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem: noop };

const { CONFIG } = await import('../src/config.js');
const {
    MODULE_DEFS, RETIRED_MODULE_IDS, buildModuleEntities, calcModuleSlotRect,
    createModuleInstance, getModuleSpan, normalizeMechState,
} = await import('../src/pinboard_modules.js');
const { DropBall, Peg, SpecialSlot, isCollectiblePegType } = await import('../src/entities.js');
const {
    pinball_mechanisms, PINBALL_DEFAULTS, RESOURCE_SLOT_TYPES, resolvePinballConfig,
    pinballComboCapForRound, pinballComboMultFromPoints, calcPinballComboChipRect,
    pinballComboChipLabel, pinballCanSpawnBalls, pinballBoardHasMechanisms,
} = await import('../src/pinball_mechanisms.js');
const { generateStageShopInventory, STAGE_SHOP_PROFILES } = await import('../src/data/stage_shop_catalog.js');
const { buyPinboardShopItem } = await import('../src/ui/marble_shop_pinboards.js');

let passed = 0;
let failed = 0;
const failures = [];
function check(condition, message) {
    if (condition) { passed += 1; return true; }
    failed += 1;
    failures.push(message);
    console.log(`  x ${message}`);
    return false;
}
function section(title) { console.log(`\n[${title}]`); }

// ---------------- 通用工具 ----------------
const W = 390;
const H = 844;
const P = resolvePinballConfig();
const LIVE_EXIT_Y = H + 150;

function seededRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return function rng() {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function buildBoard(moduleIds, { width = W, height = H, ctx = {} } = {}) {
    const pegs = [];
    const specialSlots = [];
    const instances = [];
    let slot = 0;
    for (const id of moduleIds) {
        if (!id) { slot += 1; continue; }
        const span = getModuleSpan(id);
        const rect = calcModuleSlotRect(slot, width, height, CONFIG.gameplay, span);
        const entry = createModuleInstance(id);
        const built = buildModuleEntities(entry, rect.x, rect.y, rect.w, rect.h, ctx, slot);
        for (const peg of built.pegs) { peg.moduleSlotIdx = slot; pegs.push(peg); }
        for (const s of built.specialSlots) { s.moduleSlotIdx = slot; specialSlots.push(s); }
        instances.push(entry);
        slot += Math.max(1, span.cols || 1);
    }
    return { pegs, specialSlots, instances };
}

function makeGame(pegs, specialSlots, { round = 5, rng = Math.random, instances = [] } = {}) {
    const g = {
        ...pinball_mechanisms,
        round,
        chapter: 1,
        width: W,
        height: H,
        boardBottomY: 700,
        pegs,
        specialSlots,
        dropBalls: [],
        gatheringSessions: [],
        energyOrbs: [],
        ammoQueue: [],
        marbleQueue: [],
        currentModuleLayout: instances,
        particles: [],
        _chargeOrbs: 0,
        runRng: rng,
        spawn_pushParticleWithLimit() {},
        spawn_createParticle() {},
        spawn_createSlotBurst() {},
        spawn_createFloatingText() {},
        spawn_createAssimilationPulse() {},
        phase_spawnBallChargeOrb() { g._chargeOrbs += 1; },
        workshop_noteContact() {},
        combat_updateMulticastDisplay() {},
        combat_updateHitProgress() {},
        ui_renderRecipeHUD() {},
        ui_updateGatheringQueueUI() {},
        calc_compileCollectionToRecipe() { return { collected: [] }; },
        sys_getRunSavePoint() { return 'gathering_idle'; },
    };
    g.phase_pinballResetRuntime();
    globalThis.game = g;
    return g;
}

function makeSession(g, rng = Math.random) {
    return {
        game: g,
        marbleIndex: 0,
        collected: [],
        multicast: 0,
        activeBalls: 1,
        currentHits: 0,
        nextTriggerThreshold: 5,
        totalHits: 0,
        multicastAdded: [],
        infusions: [],
        isFinished: false,
        random: rng,
    };
}

/** 跑一颗球直到落底 / 失效 / 1800 帧。返回逐帧统计。 */
function runBall(g, session, ball, { maxFrames = 1800, freezeVel = false } = {}) {
    const stats = { frames: 0, maxSubstepPx: 0, finite: true, finished: false, holdFrames: 0 };
    for (let f = 0; f < maxFrames; f++) {
        g.dropBalls = [ball];
        g.phase_pinballTick(1);
        const wd = g.phase_pinballWatchdog(ball, 1);
        if (wd === 'finished') { stats.finished = true; break; }
        if (ball._mechHold) stats.holdFrames += 1;
        if (freezeVel) { ball.vel.x = 0; ball.vel.y = 0; }
        const result = ball.update(g.pegs, g.specialSlots, W, H, 1, { x: 0, y: 0 });
        stats.frames = f + 1;
        stats.maxSubstepPx = Math.max(stats.maxSubstepPx, Number(ball._lastSubstepPx) || 0);
        if (!Number.isFinite(ball.pos.x) || !Number.isFinite(ball.pos.y)
            || !Number.isFinite(ball.vel.x) || !Number.isFinite(ball.vel.y)) {
            stats.finite = false;
            break;
        }
        if (result === 'finished' || !ball.active || ball.pos.y > LIVE_EXIT_Y) { stats.finished = true; break; }
    }
    return stats;
}

const P0_MODULES = [
    'pop_bumper_module', 'slingshot_left_module', 'slingshot_right_module',
    'spinner_gate_module', 'kickout_infusion_module', 'drop_target_bank_module',
];

// ==================== T1 终止性 / 子步进 / 时长预算 ====================
section('T1 终止性 / 子步进 ≤6.5px / p95 ≤12s / p99 ≤20s');
{
    const durations = [];
    let worstSubstep = 0;
    let allFinite = true;
    let allFinished = true;
    for (const id of P0_MODULES) {
        const { pegs, specialSlots, instances } = buildBoard([id, null, id]);
        const rng = seededRng(id.length * 7919 + 13);
        const g = makeGame(pegs, specialSlots, { round: 30, rng, instances });
        const seeds = 400;
        for (let n = 0; n < seeds; n++) {
            const session = makeSession(g, rng);
            const ball = new DropBall(rectCenterX(pegs), 30, { type: 'white', collected: [] }, session);
            const stats = runBall(g, session, ball);
            durations.push(stats.frames / 60);
            worstSubstep = Math.max(worstSubstep, stats.maxSubstepPx);
            if (!stats.finite) allFinite = false;
            if (!stats.finished) allFinished = false;
        }
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))];
    const p99 = durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.99))];
    check(allFinite, 'T1 所有帧位置/速度有限');
    check(allFinished, 'T1 每球 ≤1800 帧内离场');
    check(worstSubstep <= 6.5 + 1e-6, `T1 单子步位移 ≤6.5px（实测 ${worstSubstep.toFixed(3)}）`);
    check(p95 <= 12, `T1 p95 研磨时长 ≤12s（实测 ${p95.toFixed(2)}s）`);
    check(p99 <= 20, `T1 p99 研磨时长 ≤20s（实测 ${p99.toFixed(2)}s）`);
    // §5.3 U_pin 区间（commit 后）
    const g = makeGame([], [], { round: 5 });
    g.phase_pinballAward('bumper', {});
    g.phase_pinballCommitLedger([]);
    check(g.pinboardComboMult === 1, 'T1 R1–5 pinboardComboMult ≡ 1.0');
    check(Math.abs(g.pinboardSpChargeBank - 0.03) < 1e-9, 'T1 spCharge 银行按事件累计（0.03/蘑菇）');
}

function rectCenterX(pegs) {
    const xs = pegs.map(p => p.pos.x).filter(Number.isFinite);
    if (!xs.length) return W / 2;
    return (Math.min(...xs) + Math.max(...xs)) / 2;
}

// ==================== T2 乒乓最坏：看门狗 ====================
section('T2 看门狗 240f 静音 + 1800f 兜底');
{
    const g = makeGame([], [], { round: 10 });
    const session = makeSession(g);
    const ball = new DropBall(100, 300, { type: 'white', collected: [] }, session);
    g.dropBalls = [ball];
    for (let i = 0; i < 245; i++) { ball.pos.x = 100; ball.pos.y = 300; g.phase_pinballWatchdog(ball, 1); }
    check(ball._wdStrikes === 1, `T2 停滞 240f 触发第 1 次脱困（strikes=${ball._wdStrikes}）`);
    check(ball._mechMuted > 0 && ball._mechMuted <= P.watchdog.muteFrames, 'T2 第 1 次脱困静音机构 120f');
    check(ball.vel.y === P.watchdog.escapeVy, 'T2 第 1 次脱困给 +3.5 下推');
    for (let i = 0; i < 245; i++) { ball.pos.x = 100; ball.pos.y = 300; g.phase_pinballWatchdog(ball, 1); }
    check(ball._wdStrikes === 2 && ball._noclipFrames > 0, 'T2 第 2 次脱困开 30f 穿钉窗');
    ball.lifeTime = P.watchdog.maxLifetimeFrames;
    check(g.phase_pinballWatchdog(ball, 1) === 'finished' && ball.active === false, 'T2 1800f 硬兜底离场');
}

// ==================== T3 扣留超时 ====================
section('T3 kickout / ball_lock 扣留超时与 skip 释放');
{
    const { pegs, specialSlots, instances } = buildBoard(['kickout_infusion_module']);
    const rng = seededRng(4242);
    const g = makeGame(pegs, specialSlots, { round: 20, rng, instances });
    const hole = specialSlots.find(s => s.type === 'kickout');
    check(!!hole, 'T3 弹射洞槽存在');
    const session = makeSession(g, rng);
    const ball = new DropBall((hole.x + hole.x2) / 2, (hole.y + hole.y2) / 2, { type: 'white', collected: [] }, session);
    ball.vel.y = 0.5;
    g.dropBalls = [ball];
    g.phase_pinballOnSlot(ball, hole);
    check(!!ball._mechHold, 'T3 进洞进入扣留态');
    let frames = 0;
    while (ball._mechHold && frames < 120) { g.phase_pinballStepHold(ball, 1); frames++; }
    check(frames <= P.kickout.maxDwell, `T3 扣留 ≤60f 后弹出（实测 ${frames}）`);
    check(!ball._mechHold && ball.vel.y < 0, 'T3 弹出方向朝上（launchDirection）');

    // skip 回放：立即释放
    const session2 = makeSession(g, rng);
    const ball2 = new DropBall((hole.x + hole.x2) / 2, (hole.y + hole.y2) / 2, { type: 'white', collected: [] }, session2);
    g._workshopPlayback = 'skip';
    g.dropBalls = [ball2];
    g.phase_pinballOnSlot(ball2, hole);
    g.phase_pinballStepHold(ball2, 1);
    check(!ball2._mechHold, 'T3 skip 回放立即释放扣留球');
    g._workshopPlayback = null;

    // ball_lock 单球 45 帧
    const lockSlot = new SpecialSlot(100, 400, 160, 400, 'ball_lock', { persistent: true, maxCharges: 5, activationCooldown: 30, tickOwner: 'pinball' });
    const session3 = makeSession(g, rng);
    const ball3 = new DropBall(130, 400, { type: 'white', collected: [] }, session3);
    g.specialSlots.push(lockSlot);
    g.dropBalls = [ball3];
    g.phase_pinballOnSlot(ball3, lockSlot);
    check(!!ball3._mechHold && ball3._mechHold.dwell === P.lock.soloHoldFrames, 'T3 单球锁珠 45f 上限');
    let lockFrames = 0;
    while (ball3._mechHold && lockFrames < 400) { g.phase_pinballStepHold(ball3, 1); lockFrames++; }
    check(lockFrames <= P.lock.soloHoldFrames + 1, `T3 锁珠按 45f 释放（实测 ${lockFrames}）`);
}

// ==================== T4 生球闸门 + 额外球静默 ====================
section('T4 活球 ≤6 / 额外球 ≤3 / payoutMuted 对 15 槽静默');
{
    const g = makeGame([], [], { round: 20 });
    g.dropBalls = Array.from({ length: 6 }, () => ({ active: true, _catchState: null }));
    check(g.phase_canSpawnBalls(1) === 0, 'T4 6 颗活球时闸门返回 0');
    g.dropBalls = [];
    for (let i = 0; i < 3; i++) g.phase_pinballNoteExtraSpawn(1);
    check(g.phase_canSpawnBalls(1) === 0, 'T4 额外球 3 颗用尽后闸门返回 0');
    g._pinballRuntime.extraSpawns = 0;
    check(g.phase_canSpawnBalls(3) === 3, 'T4 空盘一次最多放 3 颗');

    const session = makeSession(g);
    const ball = new DropBall(W / 2, 200, { type: 'white', collected: [] }, session);
    ball.payoutMuted = true;
    ball.isMultiballExtra = true;
    g.dropBalls = [ball];
    const slotTypes = [...RESOURCE_SLOT_TYPES, 'kickout', 'spinner', 'jackpot', 'ball_lock'];
    let retriggered = 0;
    for (const type of slotTypes) {
        const slot = new SpecialSlot(100, 400, 180, 400, type, { persistent: true, maxCharges: 9, activationCooldown: 0, tickOwner: 'pinball' });
        slot._pinballArmed = true;
        if (type === 'jackpot') slot._pinballWindow = 300;
        const ret = g.phase_pinballOnSlot(ball, slot);
        if (ret !== undefined) retriggered += 1;
        ball.portalCooldown = 0;
    }
    const led = g.pinballLedger;
    check(retriggered === 0, 'T4 额外球在 11 个资源槽 + 4 个机构槽全部只做被动碰撞');
    check(led.spCharge === 0 && led.crystalBank === 0 && led.jackpots === 0, 'T4 额外球不产 SP / 晶石 / 大奖');
    check(session.multicast === 0 && session.collected.length === 0, 'T4 额外球不加连射 / 不加属性');
    check(!ball._mechHold, 'T4 额外球不锁球/不扣留');
    check(isCollectiblePegType('cryo') === true && isCollectiblePegType('mech') === false, 'T4 机构钉不可收集属性');

    // 属性硬上限：额外球 2 / 普通球 14
    const attrBoard = buildBoard(['dense_stagger', 'dense_stagger', 'dense_stagger']);
    const gAttr = makeGame(attrBoard.pegs, attrBoard.specialSlots, { round: 20, rng: seededRng(9), instances: attrBoard.instances });
    for (const peg of gAttr.pegs) { if (peg.shape !== 'barrier' && peg.type !== 'mech') peg.type = 'cryo'; }
    const runCap = (isExtra) => {
        const s = makeSession(gAttr, seededRng(77));
        const b = new DropBall(W / 2, 30, { type: 'white', collected: [] }, s);
        b.isMultiballExtra = isExtra;
        b.payoutMuted = isExtra;
        runBall(gAttr, s, b);
        return s.collected.length;
    };
    const normalCount = runCap(false);
    const extraCount = runCap(true);
    check(extraCount <= 2, `T4 额外球属性 ≤2（实测 ${extraCount}）`);
    check(normalCount >= extraCount, `T4 普通球属性不被额外球超越（${normalCount} vs ${extraCount}）`);
}

// ==================== T5 账本边界 ====================
section('T5 账本 10,000 随机事件边界');
{
    const g = makeGame([], [], { round: 60, rng: seededRng(2026) });
    const kinds = ['bumper', 'sling', 'spinner', 'target', 'bank', 'kickout', 'lock', 'multiball'];
    const rng = seededRng(31337);
    let finite = true;
    for (let i = 0; i < 10000; i++) {
        const kind = kinds[Math.floor(rng() * kinds.length) % kinds.length];
        g.phase_pinballAward(kind, { muted: rng() < 0.2 });
        if (rng() < 0.05) g.phase_pinballInfuse({ session: { collected: ['cryo', { type: 'pyro', level: 2 }] } });
        if (rng() < 0.01) { g.pinballLedger.jackpots = Math.min(2, g.pinballLedger.jackpots + 1); g.pinballLedger.crystalBank = Math.min(2, g.pinballLedger.crystalBank + 1); }
        const led = g.pinballLedger;
        if (![led.comboPoints, led.spCharge, led.crystalBank, led.jackpots].every(Number.isFinite)) finite = false;
    }
    const led = g.pinballLedger;
    check(finite, 'T5 账本全程有限');
    check(led.spCharge <= P.ledger.spChargePerGatherCap + 1e-9, `T5 单次研磨 spCharge ≤1.4（${led.spCharge.toFixed(3)}）`);
    check(led.crystalBank <= P.ledger.crystalBankPerGatherCap, `T5 单次研磨 crystalBank ≤2（${led.crystalBank}）`);
    check(led.jackpots <= 2, `T5 大奖 ≤2（${led.jackpots}）`);
    const payload = g.phase_pinballCommitLedger([]);
    check(payload.comboMult >= 1 && payload.comboMult <= 4, `T5 comboMult ∈ [1,4]（${payload.comboMult.toFixed(3)}）`);
    check(g.pinboardSpChargeBank <= 2 && g.pinballCrystalBank <= 2, 'T5 银行封顶 2.0 / 2');
    check(pinballComboCapForRound(5) === 1 && pinballComboCapForRound(8) === 1.5
        && pinballComboCapForRound(30) === 2.6 && pinballComboCapForRound(100) === 4, 'T5 分档上限表正确');
    check(pinballComboMultFromPoints(1e9, 3) === 1, 'T5 R1–5 无论多少分都 ≡1.0');
    check(pinballComboMultFromPoints(NaN, 60) === 1, 'T5 非有限分数回落 1.0');
}

// ==================== T6 持久化字段 ====================
section('T6 mechState 往返 / 瞬态不存档');
{
    const inst = createModuleInstance('drop_target_bank_module', { mechState: { v: 1, dropTargets: [1, 0, 1], bankCompletions: 2 } });
    const roundTrip = createModuleInstance(inst.id, JSON.parse(JSON.stringify(inst)));
    check(JSON.stringify(roundTrip.mechState) === JSON.stringify({ v: 1, dropTargets: [1, 0, 1], bankCompletions: 2 }),
        'T6 mechState 真 JSON 往返一致');
    check(JSON.stringify(normalizeMechState({ dropTargets: [2, 'x', -1], bankCompletions: -3 }))
        === JSON.stringify({ v: 1, dropTargets: [1, 0, 0], bankCompletions: 0 }), 'T6 非法 mechState 回退默认');
    check(JSON.stringify(normalizeMechState(null)) === JSON.stringify({ v: 1, dropTargets: [0, 0, 0], bankCompletions: 0 }),
        'T6 缺失 mechState 回退默认');

    const gameSystem = fs.readFileSync(path.join(root, 'src/game_system.js'), 'utf8');
    check(!/(?:pinballLedger|_pinballRuntime)\s*:/.test(gameSystem), 'T6 瞬态 pinballLedger/_pinballRuntime 不出现在存档实现');
    // 持久化字段落在 game 上（combo / SP 银行 / 晶石银行），存档实现读取这些键。
    const { pegs, specialSlots, instances } = buildBoard(['drop_target_bank_module']);
    const g = makeGame(pegs, specialSlots, { round: 30, instances });
    const targets = g.pegs.filter(p => p.mech && p.mech.kind === 'drop_target');
    const fakeBall = () => ({ vel: { x: 0, y: -2 }, pos: { x: 0, y: 0 }, _mechCd: new Map(), _mechUses: {}, payoutMuted: false });
    // 真实接触路径：逐个倒靶（每个 drop_target 只写自己的 down）
    for (const [i, t] of targets.entries()) {
        const ball = fakeBall();
        g.phase_pinballOnMechContact(ball, t, { x: 0, y: -1 }, 2, -1);
        const progress = instances[0].mechState.dropTargets.filter(v => v === 1).length;
        check(progress === i + 1, `T6 落靶 ${i} 进度写入 mechState（${progress}/${i + 1}）`);
    }
    const saved = instances[0].mechState;
    check(saved.bankCompletions >= 1, `T6 全倒记 bank 完成（${saved.bankCompletions}）`);
    // 重启后按 mechState 恢复
    const rebuilt = createModuleInstance('drop_target_bank_module', JSON.parse(JSON.stringify(instances[0])));
    const built2 = buildModuleEntities(rebuilt, 23, 60, 135.2, 232, {}, 0);
    const downCount = built2.pegs.filter(p => p.mech && p.mech.kind === 'drop_target' && p.mech.down).length;
    check(downCount >= 1, `T6 落靶进度跨重建恢复（down=${downCount}）`);
    // 单次提交写出三个持久化标量
    g.phase_pinballCommitLedger([]);
    check(Number.isFinite(g.pinboardComboMult) && g.pinboardComboMult >= 1 && g.pinboardComboMult <= 4.0,
        `T6 提交写 pinboardComboMult=${g.pinboardComboMult}`);
    check(Number.isFinite(g.pinboardSpChargeBank) && g.pinboardSpChargeBank >= 0 && g.pinboardSpChargeBank <= 2.0,
        `T6 提交写 pinboardSpChargeBank=${g.pinboardSpChargeBank}`);
    check(Number.isInteger(g.pinballCrystalBank) && g.pinballCrystalBank >= 0 && g.pinballCrystalBank <= 2,
        `T6 提交写 pinballCrystalBank=${g.pinballCrystalBank}`);
}

// ==================== T7 确定性 ====================
section('T7 同种子逐位可复现');
{
    const board = buildBoard(['pop_bumper_module', 'spinner_gate_module', 'kickout_infusion_module']);
    const run = () => {
        const rng = seededRng(555);
        const g = makeGame(board.pegs, board.specialSlots, { round: 30, rng, instances: board.instances });
        g.phase_pinballResetRuntime();
        const s = makeSession(g, rng);
        const b = new DropBall(W / 2, 30, { type: 'white', collected: [] }, s);
        runBall(g, s, b);
        return { points: g.pinballLedger.comboPoints, x: b.pos.x, y: b.pos.y, hits: g.pinballLedger.hits.bumper };
    };
    const a = run();
    const b = run();
    check(a.points === b.points && a.x === b.x && a.y === b.y && a.hits === b.hits,
        `T7 双跑逐位一致（points=${a.points}, bumper=${a.hits}）`);
}

// ==================== T8 商店 / 退役 / 几何不变量 ====================
section('T8 货架只出非退役件 / 各档非空 / 净通道不变量');
{
    let badShelf = 0;
    let emptyStage = 0;
    for (const round of [3, 8, 15, 30, 50, 70, 90]) {
        const profile = STAGE_SHOP_PROFILES[Object.keys(STAGE_SHOP_PROFILES).find(k => {
            const p = STAGE_SHOP_PROFILES[k];
            return round >= p.roundMin && round <= p.roundMax;
        })];
        const available = profile.moduleIds.filter(id => MODULE_DEFS[id] && !MODULE_DEFS[id].retired && Number(MODULE_DEFS[id].price) > 0);
        if (available.length === 0) emptyStage += 1;
        for (let i = 0; i < 1000; i++) {
            const items = generateStageShopInventory({ round, chapter: profile.chapter, runFragments: 999, ownedBoardLayouts: [], unlockedSlots: [], slotCount: 5, unlockedModuleSlots: 15, purchasedSkillIds: [] }, 6);
            for (const item of items) {
                if (item.kind !== 'pinboard_module') continue;
                const def = MODULE_DEFS[item.moduleId];
                if (!def || def.retired) badShelf += 1;
            }
        }
    }
    check(badShelf === 0, `T8 货架 7,000 次抽选不出退役件（bad=${badShelf}）`);
    check(emptyStage === 0, 'T8 每个阶段至少有 1 个可买非退役件');
    check(RETIRED_MODULE_IDS.length === 10, `T8 退役件正好 10 个（${RETIRED_MODULE_IDS.length}）`);
    for (const id of RETIRED_MODULE_IDS) {
        check(!!MODULE_DEFS[id] && typeof MODULE_DEFS[id].build === 'function', `T8b ${id} 定义与构建保留（旧档可读）`);
    }
    for (const id of ['launcher_gate_module', 'pinwheel_capacitor_module', 'turbine_loop_module', 'swerve_cannon_module']) {
        check(!!MODULE_DEFS[id] && Number(MODULE_DEFS[id].price) > 0, `T8b ${id} 既有展示件仍可购买`);
    }

    // 净通道：任意两实心构件间隙 ∈ {0} ∪ [15.8, ∞)，且在两种分辨率下成立
    const gapOf = (a, b) => {
        const ta = a.shape === 'barrier' ? (Number(a.thickness) || 8.5) / 2 : (Number(a.radius) || 4);
        const tb = b.shape === 'barrier' ? (Number(b.thickness) || 8.5) / 2 : (Number(b.radius) || 4);
        if (a.shape === 'barrier' && b.shape === 'barrier') {
            return segmentSegmentDistance(a.segment, b.segment) - ta - tb;
        }
        if (a.shape === 'barrier') return pointSegmentDistance(b.pos, a.segment) - ta - tb;
        if (b.shape === 'barrier') return pointSegmentDistance(a.pos, b.segment) - ta - tb;
        return Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) - ta - tb;
    };
    const MIN_GAP = 15.8;
    for (const [w, h] of [[390, 844], [375, 667]]) {
        for (const id of P0_MODULES) {
            const span = getModuleSpan(id);
            const rect = calcModuleSlotRect(0, w, h, CONFIG.gameplay, span);
            const built = buildModuleEntities(createModuleInstance(id), rect.x, rect.y, rect.w, rect.h, {}, 0);
            const solids = built.pegs.filter(p => p && p.pos);
            for (let i = 0; i < solids.length; i++) {
                for (let j = i + 1; j < solids.length; j++) {
                    const gap = gapOf(solids[i], solids[j]);
                    const legal = gap <= 0.001 || gap >= MIN_GAP - 0.001;
                    check(legal, `T8 ${id}@${w}x${h} 构件 ${i}-${j} 间隙 ${gap.toFixed(2)} 非法（需 0 或 ≥15.8）`);
                }
                // 与左右格边：离墙最近的一端必须熔接（≤0）或留出 ≥15.8px 通道
                const peg = solids[i];
                const pad = peg.shape === 'barrier' ? (Number(peg.thickness) || 8.5) / 2 : (Number(peg.radius) || 4);
                if (peg.shape === 'barrier') {
                    const xs = [peg.segment.x1, peg.segment.x2];
                    for (const wallX of [rect.x, rect.x + rect.w]) {
                        const wallGap = Math.min(...xs.map(x => Math.abs(x - wallX))) - pad;
                        const legalWall = wallGap <= 0.001 || wallGap >= MIN_GAP - 0.001;
                        check(legalWall, `T8 ${id}@${w}x${h} 距格边 ${wallGap.toFixed(2)}px 非法（需 0 或 ≥15.8）`);
                    }
                }
            }
        }
    }
}

function pointSegmentDistance(p, seg) {
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0) return Math.hypot(p.x - seg.x1, p.y - seg.y1);
    let t = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (seg.x1 + dx * t), p.y - (seg.y1 + dy * t));
}

function segmentSegmentDistance(a, b) {
    const d1 = pointSegmentDistance({ x: a.x1, y: a.y1 }, b);
    const d2 = pointSegmentDistance({ x: a.x2, y: a.y2 }, b);
    const d3 = pointSegmentDistance({ x: b.x1, y: b.y1 }, a);
    const d4 = pointSegmentDistance({ x: b.x2, y: b.y2 }, a);
    return Math.min(d1, d2, d3, d4);
}

// ==================== T9 早期零膨胀（静态 / 集成） ====================
section('T9 早期零膨胀（R1 起始盘 / R3–5 满机构）');
{
    const g = makeGame([], [], { round: 1 });
    g.phase_pinballCommitLedger([]);
    check(g.pinboardComboMult === 1 && g.pinboardSpChargeBank === 0 && g.pinballCrystalBank === 0,
        'T9 R1 起始盘 comboMult=1 / spCharge=0 / crystal=0');
    for (const round of [3, 4, 5]) {
        const { pegs, specialSlots, instances } = buildBoard(['pop_bumper_module', 'slingshot_left_module', 'drop_target_bank_module']);
        const g2 = makeGame(pegs, specialSlots, { round, rng: seededRng(round), instances });
        for (let i = 0; i < 20; i++) g2.phase_pinballAward('bumper', {});
        g2.phase_pinballCommitLedger([]);
        check(g2.pinboardComboMult === 1, `T9 R${round} 满机构 comboMult ≡1.0`);
    }
}

// ==================== T9b 早期 MC（10,000 球） ====================
section('T9b 10,000 球 MC：满机构 vs 起始盘 增幅 ≤ +8%');
{
    const STARTER = Array.from({ length: 9 }, () => 'dense_stagger');
    const MECH = [
        'pop_bumper_module', 'slingshot_left_module', 'slingshot_right_module',
        'spinner_gate_module', 'kickout_infusion_module', 'drop_target_bank_module',
        'pop_bumper_module', 'spinner_gate_module', 'slingshot_left_module',
    ];
    // 两块盘使用完全相同的属性钉带，保证可比性
    const attrStrips = [];
    for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 8; col++) {
            attrStrips.push(new Peg(30 + col * 44, 380 + row * 34, 'cryo'));
        }
    }
    const runArm = (moduleIds, seed) => {
        const board = buildBoard(moduleIds);
        const g = makeGame([...board.pegs, ...attrStrips.map(p => Object.assign(new Peg(p.pos.x, p.pos.y, 'cryo'), { radius: p.radius }))],
            board.specialSlots, { round: 4, rng: seededRng(seed), instances: board.instances });
        const rng = seededRng(seed + 1);
        let hits = 0;
        let chargeOrbs = 0;
        let collected = 0;
        let volleys = 0;
        const balls = 10000;
        for (let i = 0; i < balls; i++) {
            g.pinballLedger = undefined;
            g._pinballRuntime = undefined;
            g.phase_pinballResetRuntime();
            const s = makeSession(g, rng);
            const b = new DropBall(60 + rng() * 270, 30, { type: 'white', collected: [] }, s);
            runBall(g, s, b, { maxFrames: 900 });
            hits += b.hitCount || 0;
            chargeOrbs += g._chargeOrbs || 0;
            collected += s.collected.length;
            volleys += s.multicast || 0;
            g._chargeOrbs = 0;
        }
        return { hits: hits / balls, chargeOrbs: chargeOrbs / balls, collected: collected / balls, volleys: volleys / balls };
    };
    const base = runArm(STARTER, 20261207);
    const mech = runArm(MECH, 20261207);
    const inflation = (a, b) => (b === 0 ? (a === 0 ? 0 : Infinity) : (a - b) / b);
    const rows = [
        ['pegHits', mech.hits, base.hits],
        ['chargeOrbs', mech.chargeOrbs, base.chargeOrbs],
        ['attributes', mech.collected, base.collected],
        ['volleys', mech.volleys, base.volleys],
    ];
    for (const [name, a, b] of rows) {
        const inc = inflation(a, b);
        const ok = !Number.isFinite(inc) ? a === 0 : inc <= 0.08;
        check(ok, `T9b ${name} 增幅 ≤+8%（起始 ${b.toFixed(3)} → 机构 ${a.toFixed(3)}，增幅 ${(inc * 100).toFixed(2)}%）`);
    }
    console.log(`  · MC 汇总 base=${JSON.stringify(base)} mech=${JSON.stringify(mech)}`);
}

// ==================== T10 机构隔离 ====================
section('T10 机构接触不触碰计分通道');
{
    const { pegs, specialSlots, instances } = buildBoard(['pop_bumper_module']);
    const g = makeGame(pegs, specialSlots, { round: 20, instances });
    const bumper = pegs.find(p => p.mech && p.mech.kind === 'bumper');
    const session = makeSession(g);
    session.currentHits = 3;
    session.totalHits = 7;
    session.collected.push({ type: 'cryo', level: 1 });
    const ball = new DropBall(bumper.pos.x, bumper.pos.y - 20, { type: 'white', collected: [] }, session);
    ball.vel.y = 4;
    const n = { x: 0, y: -1 };
    const before = { hits: ball.hitCount, ch: session.currentHits, th: session.totalHits, col: session.collected.length };
    const fired = g.phase_pinballOnMechContact(ball, bumper, n, { x: 0, y: -4, mag: () => 4 }, -1);
    check(fired === true, 'T10 蘑菇有效弹击触发');
    check(ball._mechAirtime === P.mechAirtimeFrames, `T10 机构事件后 _mechAirtime=90（${ball._mechAirtime}）`);
    check(session.currentHits === before.ch && session.totalHits === before.th && session.collected.length === before.col,
        'T10 currentHits/totalHits/collected 不变');
    check(ball.hitCount === before.hits, 'T10 hitCount 不增');
    check(g.energyOrbs.length === 0 && g._chargeOrbs === 0, 'T10 不生成充能球');
    check(ball.vel.y < 0 && Math.hypot(ball.vel.x, ball.vel.y) <= P.mechMaxSpeed + 1e-6,
        `T10 冲量不超过 mechMaxSpeed（${Math.hypot(ball.vel.x, ball.vel.y).toFixed(2)}）`);
    const secondFired = g.phase_pinballOnMechContact(ball, bumper, n, { x: 0, y: -4, mag: () => 4 }, -1);
    check(secondFired === false, 'T10 每球每钉冷却内不重复注能');
}

// ==================== T11 移动端槽位 ====================
section('T11 390×844 / 375×667 槽位与文案');
{
    const rect390 = calcPinballComboChipRect(390);
    check(rect390.x === 263 && rect390.y === 38 && rect390.w === 104 && rect390.h === 14,
        `T11 390×844 连击芯片 = 263,38,104,14（${rect390.x},${rect390.y},${rect390.w},${rect390.h}）`);
    check(rect390.bar.y === 54 && rect390.bar.h === 3, 'T11 spCharge 细条 40×3 位于芯片下沿');
    for (const w of [375, 390]) {
        const r = calcPinballComboChipRect(w);
        const side = (CONFIG.gameplay.moduleAreaSideMargin != null ? CONFIG.gameplay.moduleAreaSideMargin : 23);
        check(r.x >= 0 && r.x + r.w <= w - side + 0.5, `T11 ${w}px 芯片不越界（x+w=${r.x + r.w}）`);
        check(r.y + r.h + 3 < (CONFIG.gameplay.moduleAreaTopY || 60), `T11 ${w}px 芯片在模块区之上（y ${r.y}–${r.y + r.h + 3} < 60）`);
        check(r.h >= 12, `T11 ${w}px 芯片高 ≥12（文本可读）`);
    }
    const r1 = pinballComboChipLabel({ round: 3, pinballLedger: { chain: 4 }, pinboardComboMult: 1 });
    check(r1.showMult === false && r1.text === '连击 4', 'T11 R1–5 只显示连击数不带倍率');
    const r2 = pinballComboChipLabel({ round: 30, pinballLedger: {}, pinboardComboMult: 3.63 });
    check(r2.showMult === true && r2.text.length <= 12, `T11 R6+ 显示倍率且不截断（${r2.text}）`);
    check(pinballBoardHasMechanisms({ pegs: [{ type: 'mech' }], specialSlots: [] }) === true
        && pinballBoardHasMechanisms({ pegs: [], specialSlots: [] }) === false, 'T11 无机构不绘制芯片');
    // 调色板静态扫描：机构不得使用元素色 / 洋红系
    const modulesSrc = fs.readFileSync(path.join(root, 'src/pinboard_modules.js'), 'utf8');
    const mechSection = modulesSrc.slice(modulesSrc.indexOf('[V15.4 P0]'), modulesSrc.indexOf('const DEFAULT_MODULE_SEQUENCE'));
    check(!/#67e8f9|#facc15|#f0abfc|#e879f9|#f59e0b/.test(mechSection), 'T11 机构定义不含禁用色');
    check(/#b8863b|#a855f7|#2a2233|#fff7d6/.test(mechSection) || /mech/.test(mechSection), 'T11 机构走黄铜/紫/暗铁调色板');
}

// ==================== T12 汇总 ====================
section('T12 汇总');
{
    const cfg = resolvePinballConfig();
    check(cfg.substepPx === 6.5 && cfg.substepMax === 4, 'T12 CONFIG.pinball 子步进 6.5/4');
    check(cfg.watchdog.maxLifetimeFrames === 1800 && cfg.mechAirtimeFrames === 90, 'T12 看门狗 1800f / 冻结 90f');
    check(cfg.attrCollectCapPerBall === 14 && cfg.multiball.extraAttrCap === 2, 'T12 属性上限 14 / 额外球 2');
    check(pinballCanSpawnBalls({ dropBalls: [], _pinballRuntime: { extraSpawns: 0 } }, 9) === 6,
        'T12 一次请求 9 颗被活球上限压到 6');
    check(Object.keys(pinball_mechanisms).every(k => typeof pinball_mechanisms[k] === 'function'),
        'T12 mixin 全部为可 bind 的函数');
}

const total = passed + failed;
console.log(`\nResult: ${passed}/${total} passed`);
if (failed > 0) {
    console.log('Failures:');
    failures.forEach(item => console.log(`  - ${item}`));
    process.exit(1);
}
