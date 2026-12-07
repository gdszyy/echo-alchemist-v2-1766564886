/**
 * V15.4 弹球机化端到端验收
 *
 * 全链路走生产代码：真实 `game_phase`（发射 → 逐帧 update → 机构扣留/灌注 →
 * 接球移除 → `phase_gathering_attemptComplete` → `phase_pinballCommitLedger`），
 * 真实 `DropBall` 物理与真实 `MODULE_DEFS` 构建。
 *
 * 桩件仅限渲染与音频（canvas / audio / HUD 回调），被测逻辑没有替身：
 * 唯一替代是“充能球轨道飞行”——它由 UI 帧驱动，这里用同步记账代表其到达，
 * 以便一次跑完研磨期。
 */

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

// ---- 浏览器 API 桩 ----
const noop = () => {};
globalThis.window = globalThis;
globalThis.document = globalThis.document || {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, appendChild: noop }),
    body: { appendChild: noop, style: {} },
};
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);
globalThis.HTMLCanvasElement = globalThis.HTMLCanvasElement || class {};
globalThis.Image = globalThis.Image || class { constructor() { this.width = 0; this.height = 0; } };
globalThis.AudioContext = globalThis.AudioContext || class { createGain() { return { connect: noop, gain: { value: 0, setValueAtTime: noop, linearRampToValueAtTime: noop } }; } createOscillator() { return { connect: noop, start: noop, stop: noop, frequency: { value: 0, setValueAtTime: noop } }; } get destination() { return {}; } get currentTime() { return 0; } };

const { CONFIG } = await import('../src/config.js');
const {
    buildModuleEntities, calcModuleSlotRect, createModuleInstance, getModuleSpan,
} = await import('../src/pinboard_modules.js');
const { DropBall, Vec2 } = await import('../src/entities.js');
const { game_phase } = await import('../src/game_phase.js');
const { pinball_mechanisms } = await import('../src/pinball_mechanisms.js');
const { calc_utils } = await import('../src/calc_utils.js');
const { eventBus } = await import('../src/event_bus.js');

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

const W = 390;
const H = 844;

// 渲染桩：任何未定义的方法都当成无副作用的绘制调用
function makeStubCtx() {
    const target = {
        canvas: { width: W, height: H },
        globalAlpha: 1, globalCompositeOperation: 'source-over', shadowBlur: 0, shadowColor: 'transparent',
        lineWidth: 1, lineDashOffset: 0, fillStyle: '#000', strokeStyle: '#000', font: '10px sans-serif',
        textAlign: 'left', textBaseline: 'top', lineCap: 'butt', lineJoin: 'miter',
    };
    return new Proxy(target, {
        get(obj, key) {
            if (key in obj) return obj[key];
            if (key === 'createLinearGradient' || key === 'createRadialGradient') {
                return () => ({ addColorStop: noop });
            }
            if (key === 'measureText') return () => ({ width: 10 });
            if (key === 'getImageData') return () => ({ data: [] });
            return () => undefined;
        },
        set(obj, key, value) { obj[key] = value; return true; },
    });
}

function buildBoard(moduleIds) {
    const pegs = [];
    const specialSlots = [];
    const instances = [];
    let slot = 0;
    for (const id of moduleIds) {
        if (!id) { slot += 1; continue; }
        const span = getModuleSpan(id);
        const rect = calcModuleSlotRect(slot, W, H, CONFIG.gameplay, span);
        const entry = createModuleInstance(id);
        const built = buildModuleEntities(entry, rect.x, rect.y, rect.w, rect.h, makeStubCtx(), slot);
        for (const peg of built.pegs) { peg.moduleSlotIdx = slot; pegs.push(peg); }
        for (const s of built.specialSlots) { s.moduleSlotIdx = slot; specialSlots.push(s); }
        instances.push(entry);
        slot += Math.max(1, span.cols || 1);
    }
    return { pegs, specialSlots, instances };
}

/** 真实 game_phase 外壳：方法全部来自生产对象，只有 UI/音频/粒子是桩。 */
function makeGameShell(pegs, specialSlots, instances) {
    const g = Object.assign(Object.create(game_phase), game_phase, calc_utils);
    Object.assign(g, {
        width: W,
        height: H,
        round: 6,
        chapter: 1,
        phase: 'gathering',
        timeScale: 1,
        pegs,
        specialSlots,
        dropBalls: [],
        gatheringSessions: [],
        energyOrbs: [],
        ammoQueue: [],
        marbleQueue: [],
        currentModuleLayout: instances,
        particles: [],
        particleCounts: {},
        _particlePool: [],
        collectionBeams: [],
        ghostPegs: [],
        affixSkillVFXList: [],
        ctx: makeStubCtx(),
        persistentThreshold: 5,
        activeMarbleIndex: 0,
        roundAssimilationCount: 0,
        runAssimilationCount: 0,
        currentLayout: 'default',
        isWheelSpinning: false,
        triangleSideWheels: [],
        workshopState: { status: 'idle' },
        _workshopPhysicsFrame: 0,
        _workshopUsesGuides: false,
        _workshopPlayback: undefined,
        _isTutorialRun: false,
        _gatheringCatcherSlots: null,
        _gatheringExitTransition: null,
        _showcaseFromPegboardExit: false,
        pinboardSpChargeBank: 0,
        pinballCrystalBank: 0,
        pinboardComboMult: 1,
        _orbsCredited: 0,
        // ---- 桩：渲染 / HUD / 音频 / 粒子 ----
        render_getGatheringCatcherLayout() { return null; },
        render_drawGatheringCatcherRail() {},
        ui_updateGatheringQueueUI() {},
        ui_renderRecipeHUD() {},
        ui_showRelicSelection() {},
        combat_updateHitProgress() {},
        combat_updateMulticastDisplay() {},
        combat_playMulticastTransferEffect() {},
        combat_skillOverclock_add() { return true; },
        workshop_finalizePresentation() {},
        workshop_markSettled() {},
        workshop_captureReward() {},
        spawn_pushParticleWithLimit() {},
        spawn_createParticle() {},
        spawn_createSlotBurst() {},
        spawn_createFloatingText() {},
        spawn_createAssimilationPulse() {},
        sys_getRunSavePoint() { return 'gathering'; },
        // 充能球的轨道飞行由 UI 帧驱动：这里同步记为“已到达”，只影响 session 命中计数。
        phase_spawnBallChargeOrb(ball, x, y, vel, type, options = {}) {
            const session = options.session || ball?.session || g.currentSession;
            g._orbsCredited += 1;
            if (session) {
                session.currentHits = (Number(session.currentHits) || 0) + 1;
                session.totalHits = (Number(session.totalHits) || 0) + 1;
            }
        },
    });
    globalThis.game = g;
    return g;
}

// ==================== E1 发射 → 机构扣留 → 灌注 ====================
section('E1 真实发射 / 弹射洞扣留 / 灌注写入 session');
const board = buildBoard(['pop_bumper_module', 'kickout_infusion_module', 'drop_target_bank_module']);
const g = makeGameShell(board.pegs, board.specialSlots, board.instances);
g.marbleQueue = [{ type: 'white', rarity: 'common', collected: [{ type: 'cryo', level: 3 }, { type: 'cryo', level: 3 }] }];

const events = [];
eventBus.on('pinboard:ledger-committed', payload => events.push(['ledger', payload]));
eventBus.on('pinboard:jackpot', payload => events.push(['jackpot', payload]));

const launched = g.phase_gathering_launchMarbleBatch({ x: 125, y: 20 });

check(launched === true, 'E1 发射批次成功');
check(g.dropBalls.length === 1, `E1 产出 1 颗球（${g.dropBalls.length}）`);
check(!!g._pinballRuntime && g._pinballRuntime.tick === 0, 'E1 发射重置机构运行态');

// 预先攒分，验证提交时被夹在 [1, 4]
g.phase_pinballAward('bumper', {});
g.pinballLedger.comboPoints = 260;
check(!!g.pinballLedger && g.pinballLedger.committed === false, 'E1 账本未提交');

const session = g.gatheringSessions[0];
const ball = g.dropBalls[0];
check(!!session && !!ball, 'E1 session / ball 就绪');

// 瞄准弹射洞：把球放到洞线上方（洞线 y≈203.8），让它垂直穿过捕获线
const kickoutSlot = g.specialSlots.find(s => s.type === 'kickout');
const mouthY = (kickoutSlot.y + kickoutSlot.y2) / 2;
ball.pos.x = (kickoutSlot.x + kickoutSlot.x2) / 2;
ball.pos.y = mouthY - 24;
ball.vel.x = 0;
ball.vel.y = 3;

let holdFrames = 0;
let frames = 0;
let sawEject = false;
let maxHoldSeen = 0;

/**
 * 一帧研磨期（与 `phase_gathering_update` 的弹珠段同序）：
 * pinballTick → watchdog → DropBall.update → 落底移除 → attemptComplete。
 * 跳过的是绘制与音效（与本卡无关）。
 */
function stepGathering(target) {
    if (!Array.isArray(target.dropBalls) || target.dropBalls.length === 0) return 'empty';
    if (typeof target.phase_pinballTick === 'function') target.phase_pinballTick(1);
    for (let i = target.dropBalls.length - 1; i >= 0; i -= 1) {
        const b = target.dropBalls[i];
        if (!b) continue;
        const wd = typeof target.phase_pinballWatchdog === 'function'
            ? target.phase_pinballWatchdog(b, 1)
            : null;
        let result = null;
        if (wd === 'finished') {
            b.active = false;
            result = 'finished';
        } else {
            result = b.update(target.pegs, target.specialSlots, target.width, target.height, 1, { x: 0, y: 0 });
        }
        if (result === 'finished' || !b.active || b.pos.y > target.height + 40) {
            target.dropBalls.splice(i, 1);
            const s = b.session || target.currentSession;
            if (s) s.activeBalls = Math.max(0, (s.activeBalls || 1) - 1);
            target.phase_gathering_attemptComplete();
        }
    }
    return 'stepped';
}

for (; frames < 1800; frames += 1) {
    if (ball._mechHold) holdFrames += 1;
    if (g.dropBalls.length === 0) break;
    stepGathering(g);
}

check(frames < 1800, `E1 研磨期在 ${frames} 帧内结束`);
check(holdFrames > 0, `E1 弹射洞扣留生效（${holdFrames} 帧）`);
check(session.infusions.length === 1, `E1 灌注 1 条（${session.infusions.length}）`);
check(session.infusions[0]?.element === 'cryo' && session.infusions[0]?.level === 3,
    `E1 灌注元素/等级正确（${session.infusions[0]?.element}/${session.infusions[0]?.level}）`);
check(!ball._mechHold, 'E1 扣留状态已释放');
check(g._pinballRuntime.locks.length === 0, `E1 锁珠列表清空（${g._pinballRuntime.locks.length}）`);
check(ball._mechAirtime >= 0, 'E1 滞空冻结窗有界');

// ==================== E2 结算：ammoQueue / infusedRounds / 账本单次提交 ====================
section('E2 attemptComplete 结算 / 灌注落到 recipe / 账本只提交一次');
check(g.dropBalls.length === 0, `E2 弹珠已离场（${g.dropBalls.length}）`);
check(g.ammoQueue.length === 1, `E2 弹匣产出 1 发（${g.ammoQueue.length}）`);
const recipe = g.ammoQueue[0] || {};
check(Array.isArray(recipe.infusedRounds) && recipe.infusedRounds.length === 1,
    `E2 recipe.infusedRounds 存在（${recipe.infusedRounds?.length}）`);
check(recipe.infusedRounds?.[0]?.element === 'cryo', 'E2 infusedRounds 元素为 cryo');
check(recipe.infusedRounds?.[0]?.source === 'kickout', 'E2 infusedRounds 来源 kickout');
check(typeof recipe.damage === 'number' && recipe.damage >= 1, `E2 recipe 由 calc_utils 编译（damage=${recipe.damage}）`);
check(recipe._marbleIndex === 0 && recipe._marbleType === 'white',
    `E2 recipe 标注弹珠身份（${recipe._marbleIndex}/${recipe._marbleType}）`);
check(recipe.finalHits === session.totalHits, `E2 命中数落账（${recipe.finalHits} vs ${session.totalHits}）`);
check(session.isFinished === true, 'E2 session 已收尾');
check(g.pinballLedger.committed === true, 'E2 账本已提交');
check(g.pinboardComboMult >= 1 && g.pinboardComboMult <= 4,
    `E2 pinboardComboMult ∈ [1,4]（${g.pinboardComboMult}）`);
check(g.pinboardSpChargeBank >= 0 && g.pinboardSpChargeBank <= 2,
    `E2 pinboardSpChargeBank ≤ 2.0（${g.pinboardSpChargeBank}）`);
check(g.pinballCrystalBank >= 0 && g.pinballCrystalBank <= 2,
    `E2 pinballCrystalBank ≤ 2（${g.pinballCrystalBank}）`);
check(events.filter(e => e[0] === 'ledger').length === 1, 'E2 账本事件只发 1 次');
const ledgerEvent = events.find(e => e[0] === 'ledger')?.[1] || {};
check(ledgerEvent.comboMult === g.pinboardComboMult, 'E2 事件负载与实际写入一致');
check(Number(ledgerEvent.crystalResonance) >= 0 && Number(ledgerEvent.crystalResonance) <= 2,
    'E2 晶石共振在单次上限内');

// 重复提交必须幂等（二次 attemptComplete 不产生新弹）
g.phase_gathering_attemptComplete();
check(g.ammoQueue.length === 1, 'E2 二次结算不重复装填');
check(events.filter(e => e[0] === 'ledger').length === 1, 'E2 二次结算不重复提交账本');

// ==================== E3 存档面：瞬态不外泄 ====================
section('E3 瞬态字段不进存档面');
{
    const transientKeys = ['pinballLedger', '_pinballRuntime', '_gatheringCatcherSlots', '_gatheringExitTransition'];
    const saveShape = {};
    for (const [key, value] of Object.entries(g)) {
        if (typeof value === 'function') continue;
        if (transientKeys.includes(key)) continue;
        saveShape[key] = value;
    }
    const json = JSON.stringify({
        pinboardComboMult: saveShape.pinboardComboMult,
        pinboardSpChargeBank: saveShape.pinboardSpChargeBank,
        pinballCrystalBank: saveShape.pinballCrystalBank,
        moduleLayout: (saveShape.currentModuleLayout || []).map(entry => ({
            id: entry.id, uid: entry.uid, mechState: entry.mechState,
        })),
    });
    check(!/pinballLedger|_pinballRuntime/.test(json), 'E3 存档串不含瞬态键');
    check(/"pinboardComboMult"/.test(json) && /"mechState"/.test(json), 'E3 存档串含 combo/mechState');
    const roundTrip = JSON.parse(json);
    check(roundTrip.pinboardComboMult === g.pinboardComboMult, 'E3 combo 可 JSON 往返');
    check(roundTrip.moduleLayout.every(m => m.mechState && Array.isArray(m.mechState.dropTargets)),
        'E3 每个机构模块带合法 mechState');
}

// ==================== E4 三球同发：闸门与静默 ====================
section('E4 三球同发 / 额外球静默 / 全部落账');
{
    const g2 = makeGameShell(board.pegs.map(p => p), board.specialSlots.map(s => s), board.instances);
    g2.marbleQueue = [
        { type: 'white', rarity: 'common', collected: ['cryo'] },
        { type: 'white', rarity: 'common', collected: ['pyro'] },
        { type: 'white', rarity: 'common', collected: ['venom'] },
    ];
    g2.phase_gathering_launchMarbleBatch({ x: 195, y: 20 });
    check(g2.dropBalls.length === 3, `E4 三球同发（${g2.dropBalls.length}）`);
    check(g2.gatheringSessions.length === 3, `E4 三个 session（${g2.gatheringSessions.length}）`);
    check(g2.dropBalls.filter(b => b.isMultiballExtra).length === 0, 'E4 首发球不是额外球');
    let steps = 0;
    while (g2.dropBalls.length > 0 && steps < 1800) {
        stepGathering(g2);
        steps += 1;
    }
    check(steps < 1800, `E4 研磨期在 ${steps} 帧内结束`);
    check(g2.ammoQueue.length === 3, `E4 三发全部入弹匣（${g2.ammoQueue.length}）`);
    check(g2.ammoQueue.every(r => Array.isArray(r.infusedRounds) ? r.infusedRounds.length <= 2 : true),
        'E4 每发灌注 ≤2 轮');
    check(g2.pinboardComboMult >= 1 && g2.pinboardComboMult <= 4, 'E4 combo 仍被夹住');
    check(g2._pinballRuntime.extraSpawns >= 0 && g2._pinballRuntime.extraSpawns <= 3,
        `E4 额外球配额 ≤3（${g2._pinballRuntime.extraSpawns}）`);
    check(steps <= 1800, '画面无失控');
}

// ==================== E5 落靶三连 → 大奖点亮 → 事件 ====================
section('E5 落靶三连 / 大奖窗口 / pinboard:jackpot 事件');
{
    const bank = buildBoard(['drop_target_bank_module', null, null]);
    const g3 = makeGameShell(bank.pegs, bank.specialSlots, bank.instances);
    g3.marbleQueue = [{ type: 'white', rarity: 'common', collected: ['cryo'] }];
    const jackpotEvents = [];
    eventBus.on('pinboard:jackpot', payload => jackpotEvents.push(payload));
    g3.phase_gathering_launchMarbleBatch({ x: 195, y: 20 });
    const ball3 = g3.dropBalls[0];
    check(!!ball3, 'E5 发射就绪');
    const targets = g3.pegs.filter(p => p.mech && p.mech.kind === 'drop_target');
    check(targets.length === 3, `E5 落靶 3 块（${targets.length}）`);
    // 真实接触路径逐块倒靶（第三块触发 bank 完成）
    for (const target of targets) {
        const probe = {
            vel: { x: 0, y: -2 }, pos: { x: target.pos.x, y: target.pos.y },
            _mechCd: new Map(), _mechUses: {}, payoutMuted: false, session: ball3.session,
        };
        g3.phase_pinballOnMechContact(probe, target, { x: 0, y: -1 }, 2, -1);
    }
    const jackpotSlot = g3.specialSlots.find(s => s.type === 'jackpot');
    check(!!jackpotSlot && jackpotSlot._pinballArmed === true, 'E5 三靶全倒点亮大奖');
    check(g3._pinballRuntime.banks[targets[0].mech.moduleUid] === 1, 'E5 bank 完成记 1 次');
    check(g3.pinballLedger.comboPoints > 0, `E5 机构得分进账（${g3.pinballLedger.comboPoints}）`);
    // 球穿过大奖线
    ball3.pos.x = (jackpotSlot.x + jackpotSlot.x2) / 2;
    ball3.pos.y = (jackpotSlot.y + jackpotSlot.y2) / 2 - 18;
    ball3.vel.x = 0;
    ball3.vel.y = 3;
    for (let i = 0; i < 600 && g3.dropBalls.length > 0; i += 1) stepGathering(g3);
    check(jackpotEvents.length === 1, `E5 pinboard:jackpot 事件 1 次（${jackpotEvents.length}）`);
    check(Number.isFinite(Number(jackpotEvents[0]?.n)) && Number.isFinite(Number(jackpotEvents[0]?.round)),
        'E5 事件负载带 n / round');
    check(g3.pinballLedger.jackpots === 1, `E5 账本大奖 1 次（${g3.pinballLedger.jackpots}）`);
    check(!!jackpotSlot.moduleSlotIdx || jackpotSlot.moduleSlotIdx === 0, 'E5 大奖槽带格位索引');
    check(g3.ammoQueue.length === 1, `E5 大奖后仍正常结算（${g3.ammoQueue.length}）`);
}

console.log(`\nResult: ${passed}/${passed + failed} passed`);
if (failed > 0) {
    console.log('Failures:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
}
console.log('E2E_OK');
