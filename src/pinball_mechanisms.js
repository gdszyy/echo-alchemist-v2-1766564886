/**
 * pinball_mechanisms.js — V15.4 P0 钉盘机构（弹球机化）
 *
 * 所有机构逻辑集中在 `pinball_mechanisms` 这个 mixin 对象里，由
 * `game_phase.js` 展开进 `game_phase`，core 的组合式构造会自动 bind 到 Game 实例，
 * 因此 `game.phase_pinball*` 在任何 DropBall / 结算路径上都可用。
 *
 * 运行态 `game._pinballRuntime` 与 `game.pinballLedger` 都是瞬态的（不存档）。
 * 持久化只有：`pinboardComboMult`、`pinboardSpChargeBank`、`pinballCrystalBank`、
 * `moduleInstance.mechState`。
 *
 * 单一事实源：`CONFIG.pinball`（缺失时回落到本文件的 PINBALL_DEFAULTS，
 * 数值与 `docs/design/v154/01_pinball_modules_proposal.md` §6 完全一致）。
 */

import { CONFIG } from './config.js';
import { eventBus } from './event_bus.js';

export const PINBALL_MECHANISMS_VERSION = 1;

/** 11 个资源槽：额外球（payoutMuted）对它们只做被动碰撞。 */
export const RESOURCE_SLOT_TYPES = Object.freeze([
    'skill_point', 'multicast', 'recall', 'launcher', 'wheel', 'energy_wheel',
    'split', 'kickout', 'ball_lock', 'jackpot', 'relic',
]);

/** P0 机构专属槽（非资源槽，但同样受 payoutMuted 静默）。 */
export const MECH_SLOT_TYPES = Object.freeze(['kickout', 'ball_lock', 'spinner', 'jackpot']);

export const MECH_KINDS = Object.freeze(['bumper', 'sling', 'spinner', 'drop_target', 'post', 'flipper']);

/** 与 01 §6 逐字段一致的默认值（CONFIG.pinball 优先）。 */
export const PINBALL_DEFAULTS = Object.freeze({
    hardSpeedCap: 14.5,
    mechMaxSpeed: 9.5,
    substepPx: 6.5,
    substepMax: 4,
    mechAirtimeFrames: 90,
    attrCollectCapPerBall: 14,
    mechEnabled: true,
    bumper: { radius: 9, kick: 4.2, minOut: 3.5, retriggerFrames: 10, kicksPerBall: 24 },
    sling: { kick: 3.6, activeFaceDot: 0.5, retriggerFrames: 12, kicksPerBall: 16 },
    flipper: {
        length: 30, thickness: 8, restDeg: 30, upDeg: -25, upFrames: 8, holdFrames: 6,
        downFrames: 10, cooldown: 30, sensorH: 22, usesPerBall: 3, surfaceGain: 1.6,
    },
    spinner: { boost: 1.15, revGain: 0.35, decay: 0.96, maxRevsPerPass: 6, passCooldown: 20 },
    dropTarget: { radius: 5, resetDelay: 90, raiseClearance: 2, raiseDeferMax: 60, completionsPerGathering: 2 },
    jackpot: { windowFrames: 300 },
    kickout: { dwell: 36, maxDwell: 60, ejectSpeed: 9.0, cooldown: 45, chargesPerSession: 2, escapeSpeed: 4 },
    lock: { capacity: 2, maxHoldFrames: 300, soloHoldFrames: 45, releaseStagger: 8, releaseVx: 2.5, releaseVy: 1.5 },
    multiball: { maxLiveBalls: 6, maxExtraSpawnsPerGathering: 3, extraAttrCap: 2 },
    watchdog: {
        windowFrames: 240, minProgressPx: 24, muteFrames: 120, escapeVy: 3.5, escapeVxMax: 1.2,
        noclipFrames: 30, maxLifetimeFrames: 1800, budgetP95Ms: 12000, budgetP99Ms: 20000,
    },
    ledger: {
        comboK: 80, chainWindow: 45, chainMax: 10, chainStep: 0.1,
        spChargePerGatherCap: 1.4, spChargeBankCap: 2.0, crystalBankPerGatherCap: 2,
        comboCapByRound: [[1, 1.0], [6, 1.5], [10, 2.0], [20, 2.6], [40, 3.2], [60, 4.0]],
    },
});

const HW = Object.freeze({
    marbleRadius: () => Number(CONFIG?.physics?.marbleRadius) || 5.8,
    maxMarbleRadius: () => (Number(CONFIG?.physics?.marbleRadius) || 5.8)
        + (Number(CONFIG?.physics?.maxMarbleSizeBonus) || 0),
});

/** 兼容 CONFIG.pinball 尚未落地的中间态：逐层合并，不做深拷贝缓存。 */
export function resolvePinballConfig() {
    const cfg = (CONFIG && CONFIG.pinball) || {};
    const merged = { ...PINBALL_DEFAULTS, ...cfg };
    for (const key of ['bumper', 'sling', 'flipper', 'spinner', 'dropTarget', 'jackpot',
        'kickout', 'lock', 'multiball', 'watchdog', 'ledger']) {
        merged[key] = { ...PINBALL_DEFAULTS[key], ...(cfg[key] || {}) };
    }
    return merged;
}

export function isResourceSlotType(type) {
    return RESOURCE_SLOT_TYPES.includes(type);
}

export function isMechSlotType(type) {
    return MECH_SLOT_TYPES.includes(type);
}

export function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}

/** 机构持久化（`moduleInstance.mechState`）：落靶进度跨回合保留。 */
function mechModuleEntry(game, uid) {
    if (!uid || !Array.isArray(game?.currentModuleLayout)) return null;
    return game.currentModuleLayout.find(entry => entry && entry.uid === uid) || null;
}

function writeMechState(game, peg, patch = {}) {
    const entry = mechModuleEntry(game, peg?.mech?.moduleUid);
    if (!entry) return;
    const state = entry.mechState && typeof entry.mechState === 'object'
        ? entry.mechState
        : (entry.mechState = { v: 1, dropTargets: [0, 0, 0], bankCompletions: 0 });
    if (!Array.isArray(state.dropTargets)) state.dropTargets = [0, 0, 0];
    if (typeof patch.down === 'boolean' && Number.isInteger(peg?.mech?.idx)) {
        state.dropTargets[peg.mech.idx] = patch.down ? 1 : 0;
    }
    if (Number.isInteger(patch.bankCompletions)) state.bankCompletions = patch.bankCompletions;
}

function clamp(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
}

function randomOf(game) {
    const fn = game?.runRng || game?.random;
    return typeof fn === 'function' ? fn : Math.random;
}

/** 每个研磨期重置的瞬态运行态。 */
export function createPinballRuntime() {
    return {
        v: 1,
        tick: 0,
        locks: [],
        flippers: [],
        spinners: [],
        targets: [],
        jackpotSlots: [],
        banks: {},
        extraSpawns: 0,
        fxBudget: 0,
    };
}

export function createPinballLedger() {
    return {
        v: 1,
        comboPoints: 0,
        chain: 0,
        chainTimer: 0,
        spCharge: 0,
        crystalBank: 0,
        jackpots: 0,
        multiballs: 0,
        infusions: [],
        hits: {
            bumper: 0, sling: 0, flipper: 0, spinnerRevs: 0,
            target: 0, kickout: 0, lock: 0, jackpot: 0, bank: 0,
        },
        committed: false,
    };
}

export function getPinballLedger(game) {
    if (!game.pinballLedger || typeof game.pinballLedger !== 'object') {
        game.pinballLedger = createPinballLedger();
    }
    const led = game.pinballLedger;
    if (!led.hits || typeof led.hits !== 'object') led.hits = createPinballLedger().hits;
    for (const key of ['comboPoints', 'chain', 'chainTimer', 'spCharge', 'crystalBank', 'jackpots', 'multiballs']) {
        if (!Number.isFinite(led[key])) led[key] = 0;
    }
    if (!Array.isArray(led.infusions)) led.infusions = [];
    return led;
}

/** 回合 → 连击倍率硬上限（R1–5 恒 1.0）。 */
export function pinballComboCapForRound(round, cfg = resolvePinballConfig()) {
    const r = Math.max(1, Math.floor(Number(round) || 1));
    if (r <= 5) return 1.0;
    const table = cfg?.ledger?.comboCapByRound || PINBALL_DEFAULTS.ledger.comboCapByRound;
    let cap = 1.0;
    for (const [threshold, value] of table) {
        if (r >= threshold) cap = Number(value) || 1.0;
    }
    return clamp(cap, 1.0, 4.0);
}

/** 账本 → pinboardComboMult（指数饱和，R1–5 硬 1.0，终值 ∈ [1,4]）。 */
export function pinballComboMultFromPoints(comboPoints, round, cfg = resolvePinballConfig()) {
    const cap = pinballComboCapForRound(round, cfg);
    if (cap <= 1) return 1;
    const k = Math.max(1, Number(cfg?.ledger?.comboK) || 80);
    const points = Math.max(0, Number(comboPoints) || 0);
    let mult = 1 + (cap - 1) * (1 - Math.exp(-points / k));
    if (!Number.isFinite(mult)) mult = 1;
    return Math.min(4.0, Math.max(1.0, mult));
}

/** 生球统一闸门：同屏活球 ≤6，每次研磨额外生球 ≤3。返回实际可生数量。 */
export function pinballCanSpawnBalls(game, n = 1, extraMode = false) {
    const cfg = resolvePinballConfig();
    const want = Math.max(0, Math.floor(Number(n) || 0));
    if (want <= 0) return 0;
    const balls = Array.isArray(game?.dropBalls) ? game.dropBalls : [];
    const live = balls.filter(ball => ball && !ball._catchState).length;
    let room = Math.max(0, (cfg.multiball.maxLiveBalls || 6) - live);
    if (extraMode) {
        const rt = game?._pinballRuntime;
        const usedExtra = Math.max(0, Number(rt?.extraSpawns) || 0);
        room = Math.min(room, Math.max(0, (cfg.multiball.maxExtraSpawnsPerGathering || 3) - usedExtra));
    }
    return Math.max(0, Math.min(want, room));
}

/** 供生球路径记账（只统计真正的“额外球”）。 */
export function pinballNoteExtraSpawn(game, count = 1) {
    if (!game._pinballRuntime) game._pinballRuntime = createPinballRuntime();
    game._pinballRuntime.extraSpawns = Math.max(0, Number(game._pinballRuntime.extraSpawns) || 0)
        + Math.max(0, Math.floor(Number(count) || 0));
}

/** 链式连击打分：只写账本，不触碰 currentHits / multicast / collected。 */
export function phase_pinballAward(kind, payload = {}) {
    const cfg = resolvePinballConfig();
    const led = getPinballLedger(this);
    const table = {
        bumper: { points: 1, sp: 0.03 },
        sling: { points: 1, sp: 0.03 },
        flipper: { points: 2, sp: 0.04 },
        spinner: { points: 0.5, sp: 0.015 },
        target: { points: 3, sp: 0.06 },
        bank: { points: 12, sp: 0.20 },
        jackpot: { points: 20, sp: 0.30 },
        kickout: { points: 6, sp: 0.12 },
        lock: { points: 4, sp: 0.06 },
        multiball: { points: 10, sp: 0.20 },
    };
    const row = table[kind];
    if (!row) return null;
    const muted = !!payload.muted;
    if (led.chainTimer > 0) {
        led.chain = Math.min(cfg.ledger.chainMax, led.chain + 1);
    } else {
        led.chain = 0;
    }
    led.chainTimer = cfg.ledger.chainWindow;
    const chainMult = Math.min(2.0, 1 + cfg.ledger.chainStep * led.chain);
    const gained = row.points * chainMult;
    led.comboPoints += gained;
    if (!muted) {
        led.spCharge = Math.min(cfg.ledger.spChargePerGatherCap, led.spCharge + row.sp);
    }
    if (led.hits && Object.prototype.hasOwnProperty.call(led.hits, kind)) {
        led.hits[kind] += 1;
    } else if (led.hits) {
        led.hits[kind === 'spinner' ? 'spinnerRevs' : kind] =
            (led.hits[kind === 'spinner' ? 'spinnerRevs' : kind] || 0) + 1;
    }
    return { kind, points: gained, chain: led.chain, muted };
}

/** 一次性提交：pinboardComboMult / pinboardSpChargeBank / pinballCrystalBank。 */
export function phase_pinballCommitLedger(sessions = []) {
    const cfg = resolvePinballConfig();
    const led = getPinballLedger(this);
    if (led.committed) return null;
    led.committed = true;
    const round = Math.max(1, Math.floor(Number(this.round) || 1));
    const comboMult = pinballComboMultFromPoints(led.comboPoints, round, cfg);
    this.pinboardComboMult = comboMult;

    const spGain = Math.min(led.spCharge, cfg.ledger.spChargePerGatherCap);
    const spBank = clamp((Number(this.pinboardSpChargeBank) || 0) + spGain, 0, cfg.ledger.spChargeBankCap);
    this.pinboardSpChargeBank = spBank;

    const crystalGain = Math.min(Math.floor(led.crystalBank), cfg.ledger.crystalBankPerGatherCap);
    const crystalBank = clamp(Math.floor((Number(this.pinballCrystalBank) || 0)) + crystalGain, 0, 2);
    this.pinballCrystalBank = crystalBank;

    // 灌注子弹落到每个 session 的真实 recipe 上（attemptComplete 已 push 进 ammoQueue）。
    for (const session of Array.isArray(sessions) ? sessions : []) {
        if (!session) continue;
        const list = Array.isArray(session.infusions) ? session.infusions.slice(0, 2) : [];
        if (list.length === 0) continue;
        const recipe = this.ammoQueue
            ? [...this.ammoQueue].reverse().find(r => r && r._marbleIndex === (session.marbleIndex ?? r._marbleIndex))
            : null;
        if (recipe) recipe.infusedRounds = list.map(item => ({ ...item }));
    }

    const payload = {
        comboMult,
        spCharge: spGain,
        crystalResonance: crystalGain,
        crystalBank,
        jackpots: led.jackpots,
        multiballs: led.multiballs,
        round,
    };
    eventBus.emit('pinboard:ledger-committed', payload);
    return payload;
}

/** 弹射洞灌注：取会话内最高等级元素；没有元素时改记 +1 晶石银行。 */
export function phase_pinballInfuse(ball, slot = null) {
    const led = getPinballLedger(this);
    const elements = ['cryo', 'pyro', 'lightning', 'venom', 'wind', 'echo'];
    const counts = new Map();
    const list = Array.isArray(ball?.session?.collected) ? ball.session.collected : [];
    for (const item of list) {
        const type = typeof item === 'string' ? item : item?.type;
        if (!elements.includes(type)) continue;
        if (item && typeof item === 'object' && item.source === 'rune_slot') continue;
        const lv = typeof item === 'string' ? 1 : Math.max(1, Number(item?.level) || 1);
        counts.set(type, (counts.get(type) || 0) + lv);
    }
    const infusions = Array.isArray(ball?.session?.infusions) ? ball.session.infusions : null;
    if (counts.size === 0) {
        led.crystalBank = Math.min(2, led.crystalBank + 1);
        return null;
    }
    let best = null;
    let bestStack = 0;
    for (const [element, stack] of counts) {
        if (stack > bestStack) { best = element; bestStack = stack; }
    }
    const entry = {
        element: best,
        level: Math.min(3, 1 + Math.floor(bestStack / 3)),
        shots: 2,
        source: 'kickout',
    };
    if (infusions && infusions.length < 2) {
        infusions.push({ ...entry });
        led.infusions.push({ ...entry });
    }
    return entry;
}

/** 机构接触统一入口（K4）。只做机构收益，绝不触碰计分/属性/充能通道。 */
export function phase_pinballOnMechContact(ball, peg, n, impactVel, d) {
    const cfg = resolvePinballConfig();
    if (!ball || !peg || !peg.mech || !n) return false;
    if (!this._pinballRuntime) this._pinballRuntime = createPinballRuntime();
    if (cfg.mechEnabled === false) return false;
    if (ball._mechMuted > 0) return false;
    const kind = peg.mech.kind;
    if (!ball._mechCd) ball._mechCd = new Map();
    if (!ball._mechUses) ball._mechUses = {};
    const cd = Number(ball._mechCd.get(peg) || 0);
    const muted = !!ball.payoutMuted;
    let fired = false;

    if (d < 0 && cd <= 0) {
        if (kind === 'bumper') {
            const uses = Number(ball._mechUses.bumper) || 0;
            if (uses < cfg.bumper.kicksPerBall) {
                ball._mechUses.bumper = uses + 1;
                ball.vel.x += n.x * cfg.bumper.kick;
                ball.vel.y += n.y * cfg.bumper.kick;
                const speed = Math.hypot(ball.vel.x, ball.vel.y);
                if (speed < cfg.bumper.minOut) {
                    ball.vel.x = n.x * cfg.bumper.minOut;
                    ball.vel.y = n.y * cfg.bumper.minOut;
                }
                ball._mechCd.set(peg, cfg.bumper.retriggerFrames);
                fired = true;
                this.phase_pinballAward('bumper', { muted, peg });
            }
        } else if (kind === 'sling') {
            const face = peg.mech.faceNormal;
            const active = !face || (n.x * face.x + n.y * face.y) > cfg.sling.activeFaceDot;
            const uses = Number(ball._mechUses.sling) || 0;
            if (active && uses < cfg.sling.kicksPerBall) {
                ball._mechUses.sling = uses + 1;
                ball.vel.x += n.x * cfg.sling.kick;
                ball.vel.y += n.y * cfg.sling.kick;
                ball._mechCd.set(peg, cfg.sling.retriggerFrames);
                fired = true;
                this.phase_pinballAward('sling', { muted, peg });
            }
        } else if (kind === 'drop_target') {
            if (!peg.mech.down) {
                peg.mech.down = true;
                writeMechState(this, peg, { down: true });
                const rt = this._pinballRuntime;
                rt.targets.push({
                    peg,
                    moduleUid: peg.mech.moduleUid,
                    moduleSlotIdx: peg.moduleSlotIdx,
                    down: true,
                    resetTimer: cfg.dropTarget.resetDelay,
                    pendingRaise: false,
                });
                ball._mechCd.set(peg, cfg.bumper.retriggerFrames);
                fired = true;
                this.phase_pinballAward('target', { muted, peg });
                this.phase_pinballCheckDropBank(peg, { muted });
            }
        }
    }

    if (fired || kind === 'bumper' || kind === 'sling' || kind === 'drop_target') {
        // 机构滞空冻结窗：机构事件后 90 帧内普通/属性钉不计分、不发充能球、不收属性。
        // （`post` 是纯结构立柱，不产生收益，也不进冻结窗。）
        ball._mechAirtime = cfg.mechAirtimeFrames;
    }
    // 只做钉体闪光，不调 peg.hit()（避免污染动态冷却与计分语义）。
    peg.lit = true;
    peg.litTimer = Math.max(Number(peg.litTimer) || 0, 6);
    if (ball.vel && Number.isFinite(ball.vel.x) && Number.isFinite(ball.vel.y)) {
        const cap = cfg.mechMaxSpeed;
        const speed = Math.hypot(ball.vel.x, ball.vel.y);
        if (speed > cap) {
            ball.vel.x = (ball.vel.x / speed) * cap;
            ball.vel.y = (ball.vel.y / speed) * cap;
        }
    }
    return fired;
}

/** 落靶三连：全倒 → 记 bank 完成（每研磨 ≤2）并点亮同模块 jackpot。 */
export function phase_pinballCheckDropBank(triggerPeg, opts = {}) {
    const cfg = resolvePinballConfig();
    const rt = this._pinballRuntime || (this._pinballRuntime = createPinballRuntime());
    const uid = triggerPeg?.mech?.moduleUid;
    if (!uid) return false;
    const bankPegs = (this.pegs || []).filter(p => p && p.type === 'mech'
        && p.mech && p.mech.kind === 'drop_target' && p.mech.moduleUid === uid);
    if (bankPegs.length === 0 || bankPegs.some(p => !p.mech.down)) return false;
    const done = Number(rt.banks[uid]) || 0;
    if (done >= cfg.dropTarget.completionsPerGathering) return false;
    rt.banks[uid] = done + 1;
    writeMechState(this, triggerPeg, { bankCompletions: rt.banks[uid] });
    this.phase_pinballAward('bank', { muted: !!opts.muted, peg: triggerPeg });
    const slot = (this.specialSlots || []).find(s => s
        && s.moduleSlotIdx === triggerPeg.moduleSlotIdx
        && s.type === 'jackpot');
    if (slot) {
        slot._pinballArmed = true;
        slot._pinballWindow = cfg.jackpot.windowFrames;
        slot.hit = false;
        if (!rt.jackpotSlots.some(entry => entry.slot === slot)) {
            rt.jackpotSlots.push({ slot, window: cfg.jackpot.windowFrames });
        } else {
            const entry = rt.jackpotSlots.find(e => e.slot === slot);
            entry.window = cfg.jackpot.windowFrames;
        }
    }
    return true;
}

/** 机构专属槽（K3）：返回 undefined 表示“本次不触发，继续找别的槽”。 */
export function phase_pinballOnSlot(ball, slot) {
    const cfg = resolvePinballConfig();
    if (!ball || !slot || !isMechSlotType(slot.type)) return undefined;
    if (!this._pinballRuntime) this._pinballRuntime = createPinballRuntime();
    const rt = this._pinballRuntime;
    const led = getPinballLedger(this);
    const muted = !!ball.payoutMuted;

    // 额外球对全部资源槽（含机构资源产出）只做被动碰撞。
    if (muted) {
        ball.portalCooldown = Math.max(Number(ball.portalCooldown) || 0, cfg.spinner.passCooldown);
        return undefined;
    }

    if (slot.type === 'kickout') {
        if (ball._mechHold) return undefined;
        if (typeof slot.tryActivate === 'function' && !slot.tryActivate(ball.session, this, ball)) return undefined;
        ball._mechHold = {
            kind: 'kickout', t: 0, dwell: cfg.kickout.dwell, max: cfg.kickout.maxDwell, slot,
        };
        ball.vel.x = 0;
        ball.vel.y = 0;
        this.phase_pinballInfuse(ball, slot);
        this.phase_pinballAward('kickout', { muted, slot });
        return { type: 'slot', slotType: 'kickout', pos: ball.pos };
    }

    if (slot.type === 'spinner') {
        if ((Number(ball.portalCooldown) || 0) > 0) return undefined;
        let entry = rt.spinners.find(s => s.slot === slot);
        if (!entry) {
            entry = { slot, omega: 0, passes: 0 };
            rt.spinners.push(entry);
        }
        entry.omega += Math.abs(Number(ball.vel.y) || 0) * cfg.spinner.revGain;
        ball.vel.x *= cfg.spinner.boost;
        ball.vel.y *= cfg.spinner.boost;
        const speed = Math.hypot(ball.vel.x, ball.vel.y);
        if (speed > cfg.mechMaxSpeed) {
            ball.vel.x = (ball.vel.x / speed) * cfg.mechMaxSpeed;
            ball.vel.y = (ball.vel.y / speed) * cfg.mechMaxSpeed;
        }
        ball._spinnerRevs = Math.max(0, Number(ball._spinnerRevs) || 0) + 1;
        ball._spinnerHold = 40;
        entry.passes += 1;
        if (ball._spinnerRevs <= cfg.spinner.maxRevsPerPass) {
            this.phase_pinballAward('spinner', { muted, slot });
        }
        ball.portalCooldown = Math.max(Number(ball.portalCooldown) || 0, cfg.spinner.passCooldown);
        return { type: 'slot', slotType: 'spinner', pos: ball.pos };
    }

    if (slot.type === 'jackpot') {
        const armed = !!slot._pinballArmed || (Number(slot._pinballWindow) || 0) > 0;
        if (!armed) return undefined;
        if (led.jackpots >= 2) return undefined;
        slot._pinballArmed = false;
        slot._pinballWindow = 0;
        slot.hit = true;
        led.jackpots += 1;
        led.crystalBank = Math.min(2, led.crystalBank + 1);
        this.phase_pinballAward('jackpot', { muted, slot });
        const idx = rt.jackpotSlots.findIndex(e => e.slot === slot);
        if (idx >= 0) rt.jackpotSlots.splice(idx, 1);
        eventBus.emit('pinboard:jackpot', {
            moduleUid: slot.moduleUid || (slot.moduleSlotIdx ?? null),
            slotIdx: slot.moduleSlotIdx ?? null,
            round: Math.max(1, Math.floor(Number(this.round) || 1)),
            n: led.jackpots,
        });
        return { type: 'slot', slotType: 'jackpot', pos: ball.pos };
    }

    if (slot.type === 'ball_lock') {
        if (ball._mechHold || ball.isMultiballExtra) return undefined;
        if (rt.locks.length >= cfg.lock.capacity) return undefined;
        if (typeof slot.tryActivate === 'function' && !slot.tryActivate(ball.session, this, ball)) return undefined;
        const others = (this.dropBalls || []).filter(other => other && other !== ball
            && other.active && !other._mechHold && !other._catchState).length;
        const dwell = others > 0 ? cfg.lock.maxHoldFrames : cfg.lock.soloHoldFrames;
        ball._mechHold = {
            kind: 'lock', t: 0, dwell, max: cfg.lock.maxHoldFrames, slot,
            releaseDelay: rt.locks.length * cfg.lock.releaseStagger,
        };
        ball.vel.x = 0;
        ball.vel.y = 0;
        rt.locks.push({ ball, slot });
        this.phase_pinballAward('lock', { muted, slot });
        return { type: 'slot', slotType: 'ball_lock', pos: ball.pos };
    }

    return undefined;
}

function ejectFromHold(game, ball, hold) {
    const cfg = resolvePinballConfig();
    const slot = hold.slot;
    const midX = slot ? (slot.x + slot.x2) / 2 : ball.pos.x;
    const midY = slot ? (slot.y + slot.y2) / 2 : ball.pos.y;
    let dir = { x: 0, y: -1 };
    if (slot && typeof slot.getLaunchDirection === 'function') {
        const d = slot.getLaunchDirection();
        if (d && Number.isFinite(d.x) && Number.isFinite(d.y)) dir = d;
    } else if (slot && slot.launchDirection && typeof slot.launchDirection === 'object') {
        dir = { x: slot.launchDirection.x, y: slot.launchDirection.y };
    }
    const speed = hold.kind === 'lock' ? null : (Number(slot?.launchSpeed) || cfg.kickout.ejectSpeed);
    if (hold.kind === 'lock') {
        const sign = (ball._lockSign || 1);
        ball._lockSign = -sign;
        ball.pos.x = midX;
        ball.pos.y = midY;
        ball.vel.x = sign * cfg.lock.releaseVx;
        ball.vel.y = cfg.lock.releaseVy;
    } else {
        let x = midX + dir.x * (ball.radius + 6);
        let y = midY + dir.y * (ball.radius + 6);
        let velX = dir.x * speed;
        let velY = dir.y * speed;
        const blocked = (game.pegs || []).some(peg => peg && peg !== slot && peg.pos
            && Math.hypot(peg.pos.x - x, peg.pos.y - y) < ball.radius + (peg.radius || 4) + 1);
        if (blocked) {
            x = midX;
            y = midY + ball.radius + 6;
            velX = 0;
            velY = cfg.kickout.escapeSpeed;
        }
        ball.pos.x = x;
        ball.pos.y = y;
        ball.vel.x = velX;
        ball.vel.y = velY;
        ball.portalCooldown = Math.max(Number(ball.portalCooldown) || 0, cfg.kickout.cooldown * 0.6);
    }
    ball._mechHold = null;
    ball._mechAirtime = cfg.mechAirtimeFrames;
    if (slot) slot._spinAngle = (Number(slot._spinAngle) || 0) + 0.5;
}

/** K1 扣留步进：kickout / ball_lock 停留期唯一推进入口。 */
export function phase_pinballStepHold(ball, timeScale = 1) {
    const cfg = resolvePinballConfig();
    const hold = ball?._mechHold;
    if (!hold) return null;
    const runtime = this._pinballRuntime;
    const skip = this._workshopPlayback === 'skip'
        || this._workshopRegenFastForward
        || (Number(timeScale) || 1) > 1;
    const step = Math.max(1, Number(timeScale) || 1);
    hold.t = Math.max(0, Number(hold.t) || 0) + step;
    const limit = Math.min(Number(hold.dwell) || 0, Number(hold.max) || 0);
    if (!skip && hold.t < limit) {
        ball.vel.x = 0;
        ball.vel.y = 0;
        ball.pos.x = (hold.slot ? (hold.slot.x + hold.slot.x2) / 2 : ball.pos.x);
        ball.pos.y = (hold.slot ? (hold.slot.y + hold.slot.y2) / 2 : ball.pos.y);
        return null;
    }
    if (runtime && hold.kind === 'lock') {
        const idx = runtime.locks.findIndex(entry => entry.ball === ball);
        if (idx >= 0) runtime.locks.splice(idx, 1);
    }
    ejectFromHold(this, ball, hold);
    return null;
}

/** 强制释放全部扣留球（快进/跳过/结算兜底）。 */
export function phase_pinballReleaseLocks() {
    for (const ball of this.dropBalls || []) {
        if (ball && ball._mechHold) ejectFromHold(this, ball, ball._mechHold);
    }
    if (this._pinballRuntime) this._pinballRuntime.locks = [];
}

/** 停滞看门狗：240 帧无进展 → 静音 120 帧；再犯 → 30 帧穿钉；1800 帧兜底离场。 */
export function phase_pinballWatchdog(ball, timeScale = 1) {
    const cfg = resolvePinballConfig();
    if (!ball || ball._mechHold || ball._catchState || !ball.active) return null;
    const step = Math.max(0.25, Number(timeScale) || 1);
    const life = Number(ball.lifeTime) || 0;
    if (life >= cfg.watchdog.maxLifetimeFrames) {
        ball.active = false;
        return 'finished';
    }
    if (!Number.isFinite(ball._wdMaxY)) {
        ball._wdMaxY = ball.pos.y;
        ball._wdFrames = 0;
        ball._wdStrikes = 0;
    }
    ball._wdFrames = (Number(ball._wdFrames) || 0) + step;
    if (ball.pos.y > ball._wdMaxY + cfg.watchdog.minProgressPx) {
        ball._wdMaxY = ball.pos.y;
        ball._wdFrames = 0;
        return null;
    }
    if (ball._wdFrames < cfg.watchdog.windowFrames) return null;
    ball._wdFrames = 0;
    ball._wdMaxY = ball.pos.y;
    ball._wdStrikes = (Number(ball._wdStrikes) || 0) + 1;
    if (ball._wdStrikes === 1) {
        ball._mechMuted = cfg.watchdog.muteFrames;
        const rnd = Number(randomOf(this)()) || 0;
        ball.vel.x = (rnd - 0.5) * 2 * cfg.watchdog.escapeVxMax;
        ball.vel.y = cfg.watchdog.escapeVy;
    } else {
        ball._noclipFrames = cfg.watchdog.noclipFrames;
        ball.vel.x *= 0.3;
        ball.vel.y = 4;
    }
    return 'escaped';
}

/** 子步进几何扫掠：每子步 ≤6.5 px，避免高速穿钉（含既有发射器 13/14.5）。 */
export function phase_pinballSubstepSweep(ball, pegs, width, height, stepVec, steps) {
    if (!ball || !ball.pos || !ball.vel) return ball?.pos || null;
    const count = Math.max(1, Math.min(resolvePinballConfig().substepMax, Math.floor(Number(steps) || 1)));
    const sx = stepVec.x / count;
    const sy = stepVec.y / count;
    for (let s = 0; s < count; s++) {
        ball.pos.x += sx;
        ball.pos.y += sy;
        for (const peg of pegs || []) {
            if (!peg || !peg.pos) continue;
            if (peg.mech?.down) continue;
            if (peg.shape === 'barrier' && peg.segment) {
                const ax = peg.segment.x1;
                const ay = peg.segment.y1;
                const bx = peg.segment.x2;
                const by = peg.segment.y2;
                const dx = bx - ax;
                const dy = by - ay;
                const lenSq = dx * dx + dy * dy;
                if (lenSq <= 0) continue;
                let t = ((ball.pos.x - ax) * dx + (ball.pos.y - ay) * dy) / lenSq;
                t = Math.max(0, Math.min(1, t));
                const cx = ax + dx * t;
                const cy = ay + dy * t;
                const dist = Math.hypot(ball.pos.x - cx, ball.pos.y - cy);
                const half = (Number(peg.thickness) || Number(peg.radius) * 2 || 8.5) / 2;
                const minDist = ball.radius + half;
                if (dist >= minDist) continue;
                const nx = dist > 0.001 ? (ball.pos.x - cx) / dist : -dy / Math.sqrt(lenSq);
                const ny = dist > 0.001 ? (ball.pos.y - cy) / dist : dx / Math.sqrt(lenSq);
                ball.pos.x = cx + nx * (minDist + 0.1);
                ball.pos.y = cy + ny * (minDist + 0.1);
                const vd = ball.vel.x * nx + ball.vel.y * ny;
                if (vd < 0) {
                    const e = Math.min(1.22, (Number(CONFIG?.physics?.elasticity) || 0.8) * 1.136);
                    ball.vel.x = (ball.vel.x - 2 * vd * nx) * e;
                    ball.vel.y = (ball.vel.y - 2 * vd * ny) * e;
                }
            } else {
                const dx = ball.pos.x - peg.pos.x;
                const dy = ball.pos.y - peg.pos.y;
                const dist = Math.hypot(dx, dy);
                const minDist = ball.radius + (Number(peg.radius) || 4);
                if (dist >= minDist || dist <= 0.0001) continue;
                const nx = dx / dist;
                const ny = dy / dist;
                ball.pos.x = peg.pos.x + nx * (minDist + 0.1);
                ball.pos.y = peg.pos.y + ny * (minDist + 0.1);
                const vd = ball.vel.x * nx + ball.vel.y * ny;
                if (vd < 0) {
                    const e = peg.type === 'pink' ? 1.136 : 0.86;
                    ball.vel.x = (ball.vel.x - 2 * vd * nx) * e;
                    ball.vel.y = (ball.vel.y - 2 * vd * ny) * e;
                }
            }
        }
    }
    if (ball.pos.x < ball.radius) { ball.pos.x = ball.radius; ball.vel.x = Math.abs(ball.vel.x) * 0.6; }
    if (ball.pos.x > width - ball.radius) { ball.pos.x = width - ball.radius; ball.vel.x = -Math.abs(ball.vel.x) * 0.6; }
    return ball.pos;
}

/** 每帧一次：计时器、衰减、落靶复位、大奖窗口。 */
export function phase_pinballTick(timeScale = 1) {
    const cfg = resolvePinballConfig();
    const rt = this._pinballRuntime;
    if (!rt) return;
    const step = Math.max(0, Number(timeScale) || 1);
    rt.tick += 1;
    const led = getPinballLedger(this);
    if (led.chainTimer > 0) led.chainTimer = Math.max(0, led.chainTimer - step);
    if (led.chainTimer <= 0) led.chain = 0;

    for (const ball of this.dropBalls || []) {
        if (!ball) continue;
        if (ball._mechAirtime > 0) ball._mechAirtime = Math.max(0, ball._mechAirtime - step);
        if (ball._mechMuted > 0) ball._mechMuted = Math.max(0, ball._mechMuted - step);
        if (ball._noclipFrames > 0) ball._noclipFrames = Math.max(0, ball._noclipFrames - step);
        if (ball._spinnerHold > 0) {
            ball._spinnerHold = Math.max(0, ball._spinnerHold - step);
            if (ball._spinnerHold === 0) ball._spinnerRevs = 0;
        }
    }

    for (const entry of rt.spinners) {
        entry.omega *= Math.pow(cfg.spinner.decay, step);
        if (Math.abs(entry.omega) < 0.01) entry.omega = 0;
    }

    for (let i = rt.jackpotSlots.length - 1; i >= 0; i--) {
        const entry = rt.jackpotSlots[i];
        entry.window = Math.max(0, (Number(entry.window) || 0) - step);
        entry.slot._pinballWindow = entry.window;
        if (entry.window <= 0) {
            entry.slot._pinballArmed = false;
            rt.jackpotSlots.splice(i, 1);
        }
    }

    for (let i = rt.targets.length - 1; i >= 0; i--) {
        const target = rt.targets[i];
        if (!target || !target.peg || !target.peg.mech) { rt.targets.splice(i, 1); continue; }
        target.resetTimer = Math.max(0, (Number(target.resetTimer) || 0) - step);
        if (target.resetTimer > 0) continue;
        const peg = target.peg;
        const clearance = (Number(peg.radius) || cfg.dropTarget.radius) + HW.maxMarbleRadius() + cfg.dropTarget.raiseClearance;
        const blocked = (this.dropBalls || []).some(ball => ball && !ball._catchState && ball.pos
            && Math.hypot(ball.pos.x - peg.pos.x, ball.pos.y - peg.pos.y) < clearance);
        if (blocked) {
            target.pendingRaise = true;
            target.deferFrames = (Number(target.deferFrames) || 0) + step;
            if (target.deferFrames < cfg.dropTarget.raiseDeferMax) continue;
        }
        peg.mech.down = false;
        writeMechState(this, peg, { down: false });
        target.pendingRaise = false;
        rt.targets.splice(i, 1);
    }
}

/** 研磨开始：重置瞬态运行态 + 账本；不触碰任何持久化银行。 */
export function phase_pinballResetRuntime() {
    this._pinballRuntime = createPinballRuntime();
    this.pinballLedger = createPinballLedger();
    // 落靶/大奖进度跨回合保留：把 mechState.bankCompletions 接回运行态。
    for (const entry of Array.isArray(this.currentModuleLayout) ? this.currentModuleLayout : []) {
        if (!entry || !entry.uid || !entry.mechState) continue;
        const done = Number(entry.mechState.bankCompletions) || 0;
        if (done > 0) this._pinballRuntime.banks[entry.uid] = done;
    }
    this.pinboardComboMult = 1.0;
    if (!Number.isFinite(Number(this.pinboardSpChargeBank))) this.pinboardSpChargeBank = 0;
    if (!Number.isFinite(Number(this.pinballCrystalBank))) this.pinballCrystalBank = 0;
    this.pinballCrystalBank = clamp(Math.floor(Number(this.pinballCrystalBank) || 0), 0, 2);
    return this._pinballRuntime;
}

/** 连击芯片槽位（B.3）：263,38,367,52 @390×844；由游戏宽度推导，不写死坐标。 */
export function calcPinballComboChipRect(width = 390, cfg = null) {
    const gameplay = cfg || CONFIG?.gameplay || {};
    const sideMargin = gameplay.moduleAreaSideMargin != null ? gameplay.moduleAreaSideMargin : 23;
    const topY = gameplay.moduleAreaTopY || 60;
    const chipW = 104;
    const chipH = 14;
    return {
        x: Math.max(0, Math.round(width - sideMargin - chipW)),
        y: Math.max(0, Math.round(topY - 22)),
        w: chipW,
        h: chipH,
        bar: {
            x: Math.max(0, Math.round(width - sideMargin - chipW)),
            y: Math.max(0, Math.round(topY - 6)),
            w: chipW,
            h: 3,
        },
    };
}

/** 连击芯片文案：R1–5 只显示连击数，R6+ 显示有效 `pin` 层倍率。 */
export function pinballComboChipLabel(game) {
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const led = game?.pinballLedger;
    const chain = Math.max(0, Math.floor(Number(led?.chain) || 0));
    if (round <= 5) return { text: `连击 ${chain}`, showMult: false };
    let mult = Number(game?.pinboardComboMult) || 1;
    if (typeof game?.combat_getEffectiveLayerMult === 'function') {
        const eff = Number(game.combat_getEffectiveLayerMult('pin'));
        if (Number.isFinite(eff)) mult = eff;
    }
    mult = Math.min(4.0, Math.max(1.0, mult));
    return { text: `连击 ×${mult.toFixed(2)}`, showMult: true, mult };
}

/** 研磨屏推导：机构存在的判定（无机构不绘制芯片）。 */
export function pinballBoardHasMechanisms(game) {
    if ((game?.specialSlots || []).some(slot => slot && isMechSlotType(slot.type))) return true;
    return (game?.pegs || []).some(peg => peg && peg.type === 'mech');
}

export const pinball_mechanisms = {
    phase_pinballResetRuntime,
    phase_pinballTick,
    phase_pinballStepHold,
    phase_pinballOnSlot,
    phase_pinballOnMechContact,
    phase_pinballCheckDropBank,
    phase_pinballWatchdog,
    phase_pinballReleaseLocks,
    phase_pinballAward,
    phase_pinballInfuse,
    phase_pinballCommitLedger,
    phase_pinballSubstepSweep,
    phase_canSpawnBalls(n = 1, extraMode = true) {
        return pinballCanSpawnBalls(this, n, extraMode);
    },
    phase_pinballNoteExtraSpawn(count = 1) {
        return pinballNoteExtraSpawn(this, count);
    },
};

export default pinball_mechanisms;
