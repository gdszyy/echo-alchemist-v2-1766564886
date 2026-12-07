/**
 * tests/validate_v154_skill_synergy_t0_parity.mjs — V15.4 技能协同 T0（R1–R5）≡ V15.3 逐位一致
 *
 * 覆盖 05 §A.8 / 02 §10（兼容红线 I10 / I1）：
 *  T0-1 阶位门：R1–R5 恒 tier 0（R5 即使 slot2 已解锁 / peak 已记录也不升阶）
 *  T0-2 管线惰性：runSkillPipeline 在 T0 只做 clone + dispatch，无变异 / 无超频 / 无催化 / 无爆发 / 无反射窗
 *  T0-3 分发逐位：combat_activateSkill 与「直连 combat_skillDispatch（V15.3 路径）」伤害调用序列 100% 相同
 *  T0-4 充能逐位：combat_skillCharge_onHit / onBreak 的 SP 增量与 V15.3 常量一致（含 8×/4×/2× 暴击档）
 *  T0-5 I1 红线：技能来源伤害（_skillOriginDamageActive / origin:'skill' / 'skill:xxx'）零充能
 *  T0-6 超频/催化零副作用：T0 不发放超频、不累催化层、skillCatalystMult 恒 1
 *  T0-7 回合钩子：onSkillRoundStart / onEnemyTurnStart/End 在 T0 不写超频/催化（仅清 turnState）
 *  T0-8 关闭开关：enabled=false → inert 管线，params 仍为克隆原值
 *
 * 运行：node tests/validate_v154_skill_synergy_t0_parity.mjs   （末行 ALL n/n PASSED，退出码 0）
 */
import assert from 'node:assert/strict';

const noop = () => {};
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 390,
        innerHeight: 844,
        addEventListener: noop,
        removeEventListener: noop,
        localStorage: {
            _m: new Map(),
            getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
            setItem(k, v) { this._m.set(k, String(v)); },
            removeItem(k) { this._m.delete(k); },
        },
    };
}
if (typeof globalThis.localStorage === 'undefined') globalThis.localStorage = globalThis.window.localStorage;
if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
        createElement() {
            return {
                width: 32, height: 32, getContext: () => null, toDataURL: () => '', style: {}, dataset: {},
                classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
                addEventListener: noop, appendChild: noop, remove: noop,
                querySelector: () => null, querySelectorAll: () => [],
            };
        },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { appendChild: noop },
    };
}
if (typeof globalThis.OffscreenCanvas === 'undefined') {
    globalThis.OffscreenCanvas = class { constructor(w = 32, h = 32) { this.width = w; this.height = h; } getContext() { return null; } };
}
if (typeof globalThis.Image === 'undefined') globalThis.Image = class {};

const { CONFIG, SKILL_DB } = await import('../src/config.js');
const { combat_system } = await import('../src/combat_system.js');
const {
    runSkillPipeline,
    getSkillSynergyTier,
    onSkillRoundStart,
    onEnemyTurnStart,
    onEnemyTurnEnd,
    computeSkillCatalystMult,
} = await import('../src/combat/skill_synergy.js');

let pass = 0;
const failures = [];
function check(cond, label, detail = '') {
    if (cond) { pass++; return true; }
    failures.push(label + (detail ? ` — ${detail}` : ''));
    return false;
}
function eq(a, b, label) {
    return check(Object.is(a, b), label, `expected ${b}, got ${a}`);
}
function deepEq(a, b, label) {
    return check(JSON.stringify(a) === JSON.stringify(b), label, `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

const SKILLS = Array.isArray(SKILL_DB) ? SKILL_DB : Object.values(SKILL_DB);
const THUNDER = SKILLS.find(s => s.id === 'skill_thunder_call');
const BLADE = SKILLS.find(s => s.id === 'skill_blade_rain');

function makeHost(over = {}) {
    return Object.assign({}, combat_system, {
        phase: 'combat',
        round: 3,
        isEnemyTurn: false,
        skillPoints: 3,
        activeSkills: [],
        enemies: [],
        ownedRelics: [],
        activeRunewordEffects: {},
        activeElementResonances: {},
        shotDamageMap: new Map(),
        roundDamage: 0,
        currentShotDamage: 0,
        currentShotDamageByAttr: {},
        skillChargeActualValue: 0,
        skillChargeTempValue: 0,
        skillChargeLevel: 0,
        ui: { updateSkillPoints: noop, updateSkillBar: noop },
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
        spawn_createShockwave: noop,
        spawn_createImpactBlast: noop,
        spawn_pushParticleWithLimit: noop,
        triggerScreenShake: noop,
        combat_reportDamage: noop,
        combat_triggerChromaticAberration: noop,
        combat_triggerBigDamageSlowMo: () => false,
        combat_getHitFeedbackLabel: () => null,
        ui_updateRoundDamage: noop,
        ui_renderRecipeHUD: noop,
        ui_triggerScreenShake: noop,
        ui_updateAmmoUI: noop,
        ui_updateRunFragmentDisplay: noop,
        ui_renderMobileCombatDock: noop,
        ui_openSkillEditor: noop,
        ui_renderSkillEditor: noop,
        ...over,
    });
}

// ════════════════════════════════════════════════════════════════════
// T0-1 阶位门
// ════════════════════════════════════════════════════════════════════
{
    for (const round of [1, 2, 3, 4, 5]) {
        eq(getSkillSynergyTier({ round }), 0, `T0-1 R${round} 阶位 = 0`);
        eq(getSkillSynergyTier({ round, skillSynergyTierPeak: 0, slot2Unlocked: true }), 0, `T0-1 R${round} 即使 slot2 解锁也不升阶`);
        eq(getSkillSynergyTier({ round, bossDefeatedCount: 9 }), 0, `T0-1 R${round} 即使已杀 9 Boss 也不升阶`);
    }
    eq(getSkillSynergyTier({ round: 3, skillSynergyTierPeak: 3 }), 0, 'T0-1 R1–R5 硬门优先：即使 peak=3 也返回 0（不回写峰值）');
    eq(getSkillSynergyTier({ round: 6, skillSynergyTierPeak: 2 }), 2, 'T0-1 出 R5 后 peak 生效（单调不回退）');
}

// ════════════════════════════════════════════════════════════════════
// T0-2 管线惰性
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 3, skillCatalystMult: 1 });
    let dispatchCount = 0;
    let seenParams = null;
    const ctx = runSkillPipeline(host, THUNDER, {
        chamberDamage: 100,
        dispatch: (c, s) => { dispatchCount++; seenParams = c.params; },
    });
    eq(dispatchCount, 1, 'T0-2 dispatch 恰好 1 次');
    eq(ctx.ok, true, 'T0-2 ctx.ok');
    eq(ctx.tier, 0, 'T0-2 ctx.tier = 0');
    eq(ctx.ocMult, 1, 'T0-2 ctx.ocMult = 1');
    eq(ctx.overclocked, false, 'T0-2 未超频');
    eq(ctx.mutations.length, 0, 'T0-2 无词条变异');
    eq(ctx.catalysts.length, 0, 'T0-2 无催化');
    eq(ctx.catalystHits, 0, 'T0-2 催化命中 0');
    eq(ctx.catalystSpent, 0, 'T0-2 催化消耗 0');
    eq(ctx.burstOpened, false, 'T0-2 未开爆发');
    eq(ctx.parryWindow, null, 'T0-2 未开反射窗');
    eq(ctx.intercepted, 0, 'T0-2 无拦截');
    eq(ctx.catalystMult, 1, 'T0-2 catalystMult = 1');
    eq(host.skillCatalystMult, 1, 'T0-2 game.skillCatalystMult = 1');
    deepEq(seenParams, THUNDER.params, 'T0-2 dispatch 收到的 params 与技能原值逐位相同');
    check(seenParams !== THUNDER.params, 'T0-2 params 为克隆（不共享引用）');
    eq(host._skillSynergyLock, false, 'T0-2 管线退出后释放锁');
    eq(host.skillOverclock, undefined, 'T0-2 T0 不创建超频状态');
    eq(host.catalystStacks || 0, 0, 'T0-2 T0 不累催化层');
}

// ════════════════════════════════════════════════════════════════════
// T0-3/4/5 分发 / 充能逐位 + I1 红线
// ════════════════════════════════════════════════════════════════════
{
    // 伤害调用记录：真实 combat_activateSkill（管线） vs 直连 dispatch（V15.3 路径）
    const record = (host, skill) => {
        const calls = [];
        host.combat_damageEnemy = (enemy, projectile, override) => {
            calls.push({
                dmg: override === null || override === undefined ? (projectile?.config?.damage ?? 0) : override,
                attr: projectile?.config?._sourceTypeOverride || 'main',
            });
            return null;
        };
        return calls;
    };

    const pipelineHost = makeHost({ round: 3, skillPoints: 3 });
    const pipelineCalls = record(pipelineHost, THUNDER);
    const pCtx = pipelineHost.combat_activateSkill(THUNDER);
    const pipelinePoints = pipelineHost.skillPoints;

    const legacyHost = makeHost({ round: 3, skillPoints: 3 });
    const legacyCalls = record(legacyHost, THUNDER);
    legacyHost.skillPoints -= THUNDER.cost;
    legacyHost.combat_skillDispatch({ params: JSON.parse(JSON.stringify(THUNDER.params)), ocMult: 1 }, THUNDER);
    const legacyPoints = legacyHost.skillPoints;

    check(pCtx && pCtx.ok === true, 'T0-3 管线 ok');
    eq(pipelinePoints, legacyPoints, 'T0-3 技能点消耗一致');
    eq(pipelineCalls.length, legacyCalls.length, 'T0-3 伤害调用次数一致', `${pipelineCalls.length} vs ${legacyCalls.length}`);
    deepEq(pipelineCalls, legacyCalls, 'T0-3 每次伤害调用数值/来源逐位一致（V15.3 兼容）');
    eq(pipelineHost._skillOriginDamageActive, false, 'T0-3 dispatch 结束后清除技能伤害标记');
    eq(pipelineHost.skillCatalystMult, 1, 'T0-3 actSkill 后 cat 层上游 = 1');
    eq(pipelineHost.skillOverclock, undefined, 'T0-3 actSkill 不产生超频');
    eq(pipelineHost.catalystStacks || 0, 0, 'T0-3 actSkill 不产生催化层');

    // T0-4 充能常量逐位（stub Math.random 三档暴击）
    const origRandom = Math.random;
    try {
        const cases = [
            { roll: 0.005, mult: 8 },
            { roll: 0.03, mult: 4 },
            { roll: 0.10, mult: 2 },
            { roll: 0.50, mult: 1 },
        ];
        for (const c of cases) {
            Math.random = () => c.roll;
            for (const isKill of [false, true]) {
                const h = makeHost({ round: 3, skillChargeActualValue: 0 });
                const before = { oc: h.skillOverclock, cat: h.catalystStacks || 0 };
                let captured = 0;
                h.combat_skillCharge_add = (v) => { captured = Number(v) || 0; };
                h.combat_skillCharge_onHit(10, 10, isKill, null);
                const base = isKill
                    ? (CONFIG.gameplay.skillChargeKillGain ?? 0.10)
                    : (CONFIG.gameplay.skillChargeHitGain ?? 0.03);
                check(Math.abs(captured - base * c.mult) < 1e-9,
                    `T0-4 onHit roll=${c.roll} kill=${isKill} 增量 = base×${c.mult}`,
                    `expected ${base * c.mult}, got ${captured}`);
                eq(h.skillOverclock, before.oc, 'T0-4 onHit 不写超频');
                eq(h.catalystStacks || 0, before.cat, 'T0-4 onHit 不写催化');
            }
        }
    } finally {
        Math.random = origRandom;
    }

    // 同一随机序列两次运行 → 逐位相同（字节级可复现）
    const runSeq = () => {
        const orig = Math.random;
        const seq = [0.004, 0.2, 0.06, 0.9, 0.11];
        let i = 0;
        Math.random = () => seq[i++ % seq.length];
        try {
            const h = makeHost({ round: 3, skillChargeActualValue: 0 });
            for (let k = 0; k < 5; k++) h.combat_skillCharge_onHit(0, 0, k % 2 === 1, null);
            h.combat_skillCharge_onBreak(null);
            return { v: h.skillChargeActualValue, sp: h.skillPoints };
        } finally {
            Math.random = orig;
        }
    };
    deepEq(runSeq(), runSeq(), 'T0-4 同随机序列 → 充能/SP 逐位可复现');

    // T0-5 I1 红线
    for (const meta of [{ origin: 'skill' }, { sourceId: 'skill:skill_thunder_call' }, 'skill:skill_thunder_call']) {
        const h = makeHost({ round: 3 });
        h.combat_skillCharge_onHit(0, 0, true, meta);
        eq(h.skillChargeActualValue, 0, `T0-5 技能来源 ${typeof meta === 'string' ? meta : JSON.stringify(meta)} → onHit 零充能`);
        h.combat_skillCharge_onBreak(meta);
        eq(h.skillChargeActualValue, 0, 'T0-5 技能来源 onBreak 零充能');
    }
    const flagHost = makeHost({ round: 3 });
    flagHost._skillOriginDamageActive = true;
    flagHost.combat_skillCharge_onHit(0, 0, true, null);
    eq(flagHost.skillChargeActualValue, 0, 'T0-5 _skillOriginDamageActive → onHit 零充能');
    flagHost._skillOriginDamageActive = false;
    Math.random = () => 0.5;
    try {
        flagHost.combat_skillCharge_onHit(0, 0, false, null);
    } finally {
        Math.random = origRandom;
    }
    check(flagHost.skillChargeActualValue > 0, 'T0-5 非技能来源照常充能');
}

// ════════════════════════════════════════════════════════════════════
// T0-6/7 超频/催化/回合钩子在 T0 零副作用
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 3 });
    const r = host.combat_skillOverclock_add(1, 'test');
    eq(r.gained, 0, 'T0-6 T0 超频入账 = 0');
    eq(r.reason, 'tier0', 'T0-6 拒绝原因 tier0');
    eq(host.skillOverclock?.charges || 0, 0, 'T0-6 超频余额仍 0');

    eq(computeSkillCatalystMult(host), 1, 'T0-6 catalystMult 恒 1');

    const turnHost = makeHost({ round: 3, catalystStacks: 5, skillCatalystMult: 2.5 });
    onSkillRoundStart(turnHost);
    eq(turnHost.skillCatalystMult, 1, 'T0-7 onSkillRoundStart 后 cat 上游回到 1');
    eq(turnHost.catalystStacks, 5, 'T0-7 onSkillRoundStart 不清催化层（只在敌方回合开始清）');
    check(!!turnHost.skillTurnState && typeof turnHost.skillTurnState.turnId === 'number', 'T0-7 onSkillRoundStart 建立 turnId');

    const enemyTurnHost = makeHost({ round: 3, catalystStacks: 5, skillCatalystMult: 2.5 });
    enemyTurnHost.resonanceBurst = { active: true, shotsLeft: 2, bonus: 1.5, openedTurn: 1 };
    onEnemyTurnStart(enemyTurnHost);
    eq(enemyTurnHost.catalystStacks, 0, 'T0-7 onEnemyTurnStart 清催化层');
    eq(enemyTurnHost.resonanceBurst.active, false, 'T0-7 onEnemyTurnStart 关爆发');
    eq(enemyTurnHost.skillCatalystMult, 1, 'T0-7 onEnemyTurnStart 后 cat 上游 = 1');
    enemyTurnHost.parryWindow = { remaining: 3 };
    onEnemyTurnEnd(enemyTurnHost);
    eq(enemyTurnHost.parryWindow, null, 'T0-7 onEnemyTurnEnd 清反射窗');
}

// ════════════════════════════════════════════════════════════════════
// T0-8 关闭开关 / 重入锁
// ════════════════════════════════════════════════════════════════════
{
    // 关闭开关：通过 game.skillSynergy 覆盖对象（配置 getter 按源对象缓存）
    {
        const host = makeHost({ round: 3, skillCatalystMult: 2.2, skillSynergy: { enabled: false } });
        let dispatched = 0;
        const ctx = runSkillPipeline(host, THUNDER, { chamberDamage: 100, dispatch: () => { dispatched++; } });
        eq(ctx.inert, true, 'T0-8 关闭开关 → inert');
        eq(ctx.reason, 'disabled', 'T0-8 原因 disabled');
        eq(ctx.catalystMult, 1, 'T0-8 inert catalystMult = 1');
        eq(host.skillCatalystMult, 1, 'T0-8 inert 强制 cat 上游 = 1');
        eq(dispatched, 0, 'T0-8 inert 时不 dispatch（回滚开关：调用方走旧路径）');
        deepEq(ctx.params, THUNDER.params, 'T0-8 inert params 为克隆原值');
    }

    const locked = makeHost({ round: 3, _skillSynergyLock: true });
    const ctx2 = runSkillPipeline(locked, THUNDER, { chamberDamage: 100, dispatch: () => { check(false, 'T0-8 锁住时不得 dispatch'); } });
    eq(ctx2.ok, false, 'T0-8 重入锁：ok=false');
    eq(ctx2.reason, 'locked', 'T0-8 重入锁：原因 locked');
    eq(locked._skillSynergyLock, true, 'T0-8 重入锁不释放他人锁');
}

// ── 汇总 ──
if (failures.length) {
    console.error(`\n❌ validate_v154_skill_synergy_t0_parity: ${failures.length} failure(s), ${pass} passed`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
}
console.log(`\nALL ${pass}/${pass} V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.`);
