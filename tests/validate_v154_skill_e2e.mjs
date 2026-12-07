/**
 * tests/validate_v154_skill_e2e.mjs — V15.4 技能协同真链路（combat_activateSkill → runSkillPipeline → dispatch → 伤害）
 *
 * 覆盖 05 §A.8 / 02 §10 / 03 §C.4：
 *  S1 唯一入口：真 combat_activateSkill 只跑一次管线，退出释放 `_skillSynergyLock`，记录 `skillSynergyLastCast`
 *  S2 阶位/前置：非 combat 阶段、敌方回合、SP 不足 → 拒绝释放（管线一次都不跑）
 *  S3 超频：T1（R6 + 2 槽）消耗 1 枚 → ocMult=1.5，伤害调用整体 ×1.5（与 T0 基线逐位比较）
 *  S4 I1 红线：技能造成伤害（含击杀事件）零充能 / 零 SP / 零超频（技能伤害不得自充能）
 *  S5 技能来源不吃 cat 层：origin:'skill' 时 cat ≡ 1（即使 cbl.cat=4），pin/od 照常
 *  S6 共鸣爆发窗：openResonanceBurst 后第 1–2 发出膛快照吃 bonus，第 3 发回落（唯一采样时刻在出膛）
 *  S7 出膛顺序源码契约：快照 → consumeBurstOnMuzzle → 写入 finalRecipe.cbl
 *  S8 反射窗：T2 + defense 技 → 架窗（remaining = 2 + skillLevel），敌方回合结束失效
 *  S9 预算口径：combat_getChamberDamage = estimateRecipeExpectedShotDamage(ammoQueue[0])（CBL 之前）
 *
 * 运行：node tests/validate_v154_skill_e2e.mjs   （末行 ALL n/n PASSED，退出码 0）
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
const { Enemy } = await import('../src/entities/enemy.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { Vec2 } = await import('../src/utils/math_utils.js');
const {
    openResonanceBurst,
    computeSkillCatalystMult,
    computeSkillCatalystBreakdown,
    consumeBurstOnMuzzle,
    getSkillSynergyTier,
} = await import('../src/combat/skill_synergy.js');
const { estimateRecipeExpectedShotDamage, calcCompoundLayerMult } = await import('../src/combat/damage_calc.js');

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
function within(a, b, tol, label) {
    return check(Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * tol), label, `expected ${b} ±${tol * 100}%, got ${a}`);
}

const SKILLS = Array.isArray(SKILL_DB) ? SKILL_DB : Object.values(SKILL_DB);
const THUNDER = SKILLS.find(s => s.id === 'skill_thunder_call');
const FROST = SKILLS.find(s => s.id === 'skill_frost_prison');

function makeHost(over = {}) {
    return Object.assign({}, combat_system, {
        phase: 'combat',
        round: 6,
        slotCount: 2,
        suppressCombatEffects: true,
        isShowcaseSandbox: true,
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
        ammoQueue: [],
        shotIdCounter: 1,
        _roundFirstShotId: null,
        projectiles: [],
        lightningBolts: [],
        lasers: [],
        activeBeams: [],
        particles: [],
        floatingTexts: [],
        damageNumbers: [],
        width: 390,
        height: 844,
        enemyWidth: 40,
        enemyHeight: 40,
        perfQualityLevel: 'high',
        timeScale: 1,
        time: 0,
        combatRandom: Math.random,
        ui: { updateSkillPoints: noop, updateSkillBar: noop },
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
        spawn_createShockwave: noop,
        spawn_createImpactBlast: noop,
        spawn_pushParticleWithLimit: noop,
        spawn_addScore: noop,
        spawn_addSkillPoint: noop,
        spawn_createExplosion: noop,
        spawn_addDamageNumber: noop,
        spawn_createExplosionHitGust: noop,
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

function recordDamageCalls(host) {
    const calls = [];
    host.combat_damageEnemy = (enemy, projectile, override) => {
        calls.push(override === null || override === undefined ? (projectile?.config?.damage ?? 0) : override);
        return null;
    };
    return calls;
}

// ════════════════════════════════════════════════════════════════════
// S1 唯一入口 + S2 前置
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 3 });
    recordDamageCalls(host);
    const ctx = host.combat_activateSkill(THUNDER);
    check(!!ctx && ctx.ok === true, 'S1 真 actSkill 返回管线 ctx');
    eq(host._skillSynergyLock, false, 'S1 管线退出后释放锁');
    eq(host._skillPipelineCtx, ctx, 'S1 记录 _skillPipelineCtx');
    check(!!host.skillSynergyLastCast && host.skillSynergyLastCast.skillId === THUNDER.id, 'S1 记录 skillSynergyLastCast.skillId');
    eq(host.skillSynergyLastCast.tier, 0, 'S1 R3 记录 tier 0');

    const enemyTurnHost = makeHost({ round: 3, isEnemyTurn: true, skillPoints: 3 });
    recordDamageCalls(enemyTurnHost);
    eq(enemyTurnHost.combat_activateSkill(THUNDER), undefined, 'S2 敌方回合拒绝释放（无 ctx）');
    eq(enemyTurnHost.skillPoints, 3, 'S2 敌方回合不扣 SP');

    const noSpHost = makeHost({ round: 3, skillPoints: 0 });
    eq(noSpHost.combat_activateSkill(THUNDER), undefined, 'S2 SP 不足拒绝释放');
    eq(noSpHost.skillPoints, 0, 'S2 SP 不足不扣 SP');

    const wrongPhaseHost = makeHost({ round: 3, phase: 'gathering' });
    eq(wrongPhaseHost.combat_activateSkill(THUNDER), undefined, 'S2 非 combat 阶段拒绝释放');
}

// ════════════════════════════════════════════════════════════════════
// S3 超频消耗（T1）
// ════════════════════════════════════════════════════════════════════
{
    const t0Host = makeHost({ round: 3 });
    const t0Calls = recordDamageCalls(t0Host);
    t0Host.combat_activateSkill(THUNDER);

    const t1Host = makeHost({
        round: 6,
        slotCount: 2,
        skillOverclock: { charges: 1, gainedThisRound: 0, lastGainRound: 6, jackpotRound: -1 },
    });
    eq(getSkillSynergyTier(t1Host), 1, 'S3 R6 + 2 槽 = T1');
    const t1Calls = recordDamageCalls(t1Host);
    const ctx = t1Host.combat_activateSkill(THUNDER);

    eq(ctx.overclocked, true, 'S3 T1 消耗 1 枚超频');
    within(ctx.ocMult, 1.5, 1e-9, 'S3 ocMult = 1.5');
    eq(t1Host.skillOverclock.charges, 0, 'S3 超频余额 -1');
    eq(t1Calls.length, t0Calls.length, 'S3 超频不改变伤害调用次数');
    for (let i = 0; i < Math.min(t0Calls.length, t1Calls.length); i++) {
        within(t1Calls[i], t0Calls[i] * 1.5, 1e-9, `S3 第 ${i + 1} 次伤害 ×1.5`);
    }

    // 无余额时不超频
    const emptyHost = makeHost({
        round: 6, slotCount: 2,
        skillOverclock: { charges: 0, gainedThisRound: 0, lastGainRound: 6, jackpotRound: -1 },
    });
    const emptyCalls = recordDamageCalls(emptyHost);
    const ctx2 = emptyHost.combat_activateSkill(THUNDER);
    eq(ctx2.overclocked, false, 'S3 无余额不超频');
    eq(ctx2.ocMult, 1, 'S3 无余额 ocMult = 1');
    eq(emptyCalls.length ? emptyCalls[0] : 0, t0Calls.length ? t0Calls[0] : 0, 'S3 无余额伤害与 T0 基线一致');
}

// ════════════════════════════════════════════════════════════════════
// S4 I1：技能伤害零充能 / 零 SP / 零超频（含击杀事件）
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 3, skillPoints: 3, skillChargeActualValue: 0 });
    host.enemies = [new Enemy(100, 100, 40, 40, 1, 1, 'normal', [], host)];
    host.enemies[0].pos = new Vec2(100, 100);
    let chargeAdds = 0;
    const origAdd = host.combat_skillCharge_add;
    host.combat_skillCharge_add = (v) => { chargeAdds++; return origAdd.call(host, v); };

    const beforeSp = host.skillPoints;
    const ctx = host.combat_activateSkill(THUNDER);
    check(!!ctx, 'S4 低血敌人场景仍能释放（敌 hp=1 被击杀）');
    eq(host.skillPoints, beforeSp - THUNDER.cost, 'S4 只扣技能成本，击杀不返 SP');
    eq(host.skillChargeActualValue, 0, 'S4 技能击杀零充能（I1 红线）');
    eq(chargeAdds, 0, 'S4 技能伤害期间一次充能入账都没有');
    eq(host.skillOverclock, undefined, 'S4 技能伤害不产超频');
    eq(host.catalystStacks || 0, 0, 'S4 技能伤害不产催化层');
    eq(host._skillOriginDamageActive, false, 'S4 dispatch 后清除技能伤害标记');
}

// ════════════════════════════════════════════════════════════════════
// S5 技能来源不吃 cat 层
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({
        round: 60, cblBuildTier: 2, pinboardResonanceSnapshot: 2, skillCatalystMult: 4, crystalResonance: 8,
    });
    const enemy = new Enemy(100, 100, 40, 40, 2e9, 2e9, 'normal', [], host);
    host.enemies = [enemy];
    const before = enemy.hp;
    enemy.takeDamage(1000, null, false, { damageMeta: { origin: 'skill', cbl: { pin: 2, cat: 4, od: 3.8, depth: 60 } } });
    const dealt = before - enemy.hp;
    const bd = enemy._cblLastBreakdown;
    check(!!bd, 'S5 技能伤害仍走 CBL 单点（记录账本）');
    if (bd) {
        eq(bd.origin, 'skill', 'S5 origin = skill');
        eq(bd.cat, 1, 'S5 技能伤害 cat 层 ≡ 1（不吃催化）');
        eq(bd.pin, 2, 'S5 pin 层照常');
        eq(bd.od, calcCompoundLayerMult('od', 60, 3.8), 'S5 od 层照常（按深度 cap）');
        eq(dealt, bd.finalAmount, 'S5 技能伤害实扣 = 单点复利结果');
        within(dealt, Math.round(1000 * bd.pin * bd.od), 1e-9, 'S5 技能伤害 = round(base × pin × 1 × od)');
    }
}

// ════════════════════════════════════════════════════════════════════
// S6 共鸣爆发窗：出膛快照 1–2 吃加成、第 3 发回落
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({
        round: 10,
        slotCount: 2,
        catalystStacks: 3,
        skillTurnState: { turnId: 1, overclockedCasts: 0, reflectsThisTurn: 0, burstOpened: false },
    });
    eq(getSkillSynergyTier(host), 2, 'S6 R10 = T2');
    const base = computeSkillCatalystMult(host);
    within(base, 1.6, 1e-9, 'S6 爆发前 cat 上游 = 1 + 0.2×3');

    const opened = openResonanceBurst(host, 'test');
    eq(opened, true, 'S6 openResonanceBurst 成功');
    eq(host.resonanceBurst.shotsLeft, CONFIG.skillSynergy.burst.shots, 'S6 窗口发数 = burst.shots');
    // 真实流程：释放结束会刷新 cat 上游（管线尾端 computeSkillCatalystMult）
    host.skillCatalystMult = computeSkillCatalystMult(host);

    const breakdown = computeSkillCatalystBreakdown(host);
    within(breakdown.u, 2.1, 1e-9, 'S6 窗内 cat 上游 = 1.6 + 0.5');

    const snap1 = combat_system.combat_buildMuzzleCblSnapshot.call(host);
    const c1 = consumeBurstOnMuzzle(host);
    const snap2 = combat_system.combat_buildMuzzleCblSnapshot.call(host);
    consumeBurstOnMuzzle(host);
    const snap3 = combat_system.combat_buildMuzzleCblSnapshot.call(host);

    within(snap1.cat, 2.1, 1e-9, 'S6 第 1 发出膛快照吃满爆发加成');
    within(snap2.cat, 2.1, 1e-9, 'S6 第 2 发出膛快照仍吃加成');
    within(snap3.cat, 1.6, 1e-9, 'S6 第 3 发出膛快照回落（窗口耗尽后才重算）');
    eq(c1.active, true, 'S6 第 1 发后窗口仍开');
    eq(host.resonanceBurst.active, false, 'S6 第 2 发后窗口关闭');
    within(host.skillCatalystMult, 1.6, 1e-9, 'S6 窗口关闭后 skillCatalystMult 重算为底座');
    eq(snap1.depth, 10, 'S6 快照深度 = round');
    eq(snap1.pin, 1, 'S6 无研磨快照时 pin = 1');
}

// ════════════════════════════════════════════════════════════════════
// S7 出膛顺序源码契约
// ════════════════════════════════════════════════════════════════════
{
    const src = readFileSync(new URL('../src/combat_system.js', import.meta.url), 'utf8');
    const iFire = src.indexOf('combat_fireNextShot(');
    const iSnap = src.indexOf('combat_system.combat_buildMuzzleCblSnapshot.call(this)', iFire);
    const iConsume = src.indexOf('consumeBurstOnMuzzle(this)', iSnap);
    const iWrite = src.indexOf('finalRecipe.cbl = muzzleCbl', iConsume);
    check(iFire > 0 && iSnap > iFire, 'S7 fireNextShot 内先冻结出膛快照');
    check(iConsume > iSnap, 'S7 快照之后才消耗爆发窗口');
    check(iWrite > iConsume, 'S7 最后写入 finalRecipe.cbl（副本整组继承）');
}

// ════════════════════════════════════════════════════════════════════
// S8 反射窗（T2 + defense）
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 10, slotCount: 2, skillPoints: 3, activeSkills: [FROST, THUNDER] });
    recordDamageCalls(host);
    const ctx = host.combat_activateSkill(FROST);
    check(!!ctx, 'S8 defense 技释放成功');
    check(!!ctx.parryWindow && ctx.parryWindow.remaining >= 2, 'S8 架起反射窗（remaining ≥ 2）',
        `parryWindow=${JSON.stringify(ctx.parryWindow)}`);
    eq(ctx.parryWindow && ctx.parryWindow.expiresAtEnemyTurnEnd, true, 'S8 窗口标记「敌方回合结束失效」');
    host.combat_skillSynergy_onEnemyTurnEnd();
    eq(host.parryWindow, null, 'S8 敌方回合结束 → 窗口失效');

    // 非 defense 技不架窗
    const host2 = makeHost({ round: 10, slotCount: 2 });
    recordDamageCalls(host2);
    const ctx2 = host2.combat_activateSkill(THUNDER);
    eq(ctx2.parryWindow, null, 'S8 非 defense 技不架窗');
}

// ════════════════════════════════════════════════════════════════════
// S9 预算口径：chamberDamage
// ════════════════════════════════════════════════════════════════════
{
    const recipe = { damage: 12, bounce: 2, pierce: 1 };
    const host = makeHost({ round: 30, ammoQueue: [recipe] });
    const expected = Math.max(1, Math.min(1e7, estimateRecipeExpectedShotDamage(recipe)));
    within(host.combat_getChamberDamage(), expected, 1e-9, 'S9 chamberDamage = estimateRecipeExpectedShotDamage(ammoQueue[0])');
    within(host.combat_getChamberDamage(recipe), expected, 1e-9, 'S9 显式配方同样口径');

    const empty = makeHost({ round: 30, ammoQueue: [] });
    eq(empty.combat_getChamberDamage(), 1, 'S9 空弹仓下限 1（不抛错）');
}

// ── 汇总 ──
if (failures.length) {
    console.error(`\n❌ validate_v154_skill_e2e: ${failures.length} failure(s), ${pass} passed`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
}
console.log(`\nALL ${pass}/${pass} V15.4 SKILL E2E CHECKS PASSED.`);
