/**
 * tests/validate_v154_compound_burst.mjs — V15.4 CBL 五层复利 · 纯函数验收套件
 *
 * 覆盖（05 蓝图 §A.2/§A.3/§A.6、03 §B.2–§B.9）：
 *  T1  配置单一事实源：CONFIG.balance.v154Compound / livingEnemies / pinball / skillSynergy(2.5) + SKILL_DB[].tags（7 个 defense）
 *  T2  数值安全：NaN / ±Infinity / 负数 / 0 / 1e308 / 字符串 / 对象 / null / undefined 全部退化为恒等，绝不溢出或抛错
 *  T3  R1–R5 恒等：四层倍率 ≡ 1.00、HP_c ≡ calcRoundBaseEnemyHp、BM ≡ 8.5、暴露地板 ≡ 1.35
 *  T4  唯一层算子硬钳：M = min(max(1,U), cap(d), Upc(d))，逐格对照，且对 U 单调、不超 Upc
 *  T5  H(d,τ)：H(d,0) ≡ 1（全程）、τ 阶梯单调、R1–R5 ≡ 1、文档锚点（R30 τ3 = 9.711 …）
 *  T6  BM(d,τ)：BM(d≤5) ≡ 8.5、BM(d,0) ≡ 8.5、文档锚点（R60 τ1 = 23.676、R100 τ3 = 15.449）
 *  T7  100% 对拍 `docs/design/v154/03_combat_1m_calc.mjs`：d=1..300（含小数深度）逐函数逐格，最大相对误差 0
 *  T8  单发安全阀 clampCompoundHit：40×HP_c / 1e12 / ≥0 / 整数化，逐深度与模型一致
 *  T9  不变量：cap 单调、effCap ≤ Upc、HP_c 对每个 τ 严格单调、节点表与模型导出一致
 *  T10 填充率 → 构筑档：calcCompoundFill / calcCompoundTau（每波 ≤1 档）
 *  T11 慢动作门槛 evaluateSlowMotionGate({hpScale})：默认 1 逐位不变（v151 P0-3 保持）、hpScale 与 H 同步
 *  T12 碰撞纯函数：collideProjectileVsCrystalShot / collideBeamVsCrystalShot（命中/未命中/状态门/去重门/无副作用）
 *
 * 运行方式：node tests/validate_v154_compound_burst.mjs   （退出码 0 且末行 ALL n/n PASSED）
 */
import assert from 'node:assert/strict';

// ── 无头最小 DOM 桩（与 validate_v151_scoring_scale.mjs 同口径）──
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
const {
    calcRoundBaseEnemyHp,
    evaluateSlowMotionGate,
    calcCompoundDepthRamp,
    calcCompoundLayerCap,
    calcCompoundEffectiveCap,
    calcCompoundLayerMult,
    calcCompoundVulnMult,
    calcCompoundUpc,
    calcCompoundHpScale,
    calcCompoundRoundEnemyHp,
    calcCompoundBossMult,
    calcCompoundBossHp,
    calcBossHpMult,
    clampCompoundHit,
    calcCompoundFill,
    calcCompoundTau,
} = await import('../src/combat/damage_calc.js');
const {
    collideProjectileVsCrystalShot,
    collideBeamVsCrystalShot,
} = await import('../src/combat/collision.js');

// ── 静音导入数值模型（03 自己的断言在导入时执行；失败则本套件直接失败）──
const realLog = console.log;
let model = null;
try {
    console.log = noop;
    model = await import('../docs/design/v154/03_combat_1m_calc.mjs');
} finally {
    console.log = realLog;
}

let passed = 0;
const ok = (msg) => { passed += 1; console.log(`[PASS] ${msg}`); };
const check = (cond, msg) => { assert.ok(cond, msg); ok(msg); };
const fail = (msg) => { throw new Error(msg); };
const CBL = CONFIG.balance.v154Compound;
const KEYS = ['pin', 'cat', 'rxn', 'od'];
const BAD = [NaN, Infinity, -Infinity, -5, 0, 1e308, undefined, null, '12', {}, [], true, false];
const relDiff = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

console.log('─ T1 配置单一事实源 ─────────────────────────────────────────');

check(!!model && typeof model.layerMult === 'function', 'T1.0 03_combat_1m_calc.mjs 已导入并通过其自带 ASSERT（SSOT 基线可用）');
check(CBL && CBL.enabled === true, 'T1.1 CONFIG.balance.v154Compound 存在且 enabled=true');
check(CONFIG.balance.livingEnemies && CONFIG.balance.livingEnemies.enabled === true, 'T1.2 CONFIG.balance.livingEnemies 存在且 enabled=true');
check(CONFIG.pinball && CONFIG.pinball.substepPx === 6.5 && CONFIG.pinball.watchdog.budgetP95Ms === 12000, 'T1.3 CONFIG.pinball 含 substepPx 6.5 / budgetP95Ms 12000');
check(CONFIG.skillSynergy && CONFIG.skillSynergy.catalyst.damageBudgetMult === 2.5, 'T1.4 CONFIG.skillSynergy.catalyst.damageBudgetMult 唯一值 2.5');
check(CONFIG.skillSynergy.enabled === true && CONFIG.skillSynergy.crystal.parryTag === 'defense', 'T1.5 skillSynergy.enabled=true 且 parryTag=defense（DECISION-2）');

const defenseSkills = SKILL_DB.filter(s => Array.isArray(s.tags) && s.tags.includes('defense')).map(s => s.id).sort();
check(JSON.stringify(defenseSkills) === JSON.stringify([
    'skill_alchemy_aegis', 'skill_chrono_freeze', 'skill_frost_prison',
    'skill_gravity_well', 'skill_phoenix_blessing', 'skill_res_cryo', 'skill_static_field',
]), 'T1.6 SKILL_DB 恰有 7 个 defense tag 技能（02 §5.1 / DECISION-2）');
check(SKILL_DB.every(s => Array.isArray(s.tags) && s.tags.length > 0), 'T1.7 全部 SKILL_DB 条目都有非空 tags（只加字段，不改既有值）');
check(JSON.stringify(CBL.hpKnots) === JSON.stringify(model.HP_KNOTS), 'T1.8 config.hpKnots 与 03 模型导出的 HP_KNOTS 逐格一致（零漂移）');
check(JSON.stringify(CBL.boss.multKnots) === JSON.stringify(model.BOSS_KNOTS), 'T1.9 config.boss.multKnots 与 03 模型导出的 BOSS_KNOTS 逐格一致');

console.log('─ T2 数值安全（NaN / ±Inf / 负 / 0 / 1e308 / 字符串 / 对象）─────────');

for (const v of BAD) {
    const label = String(v);
    for (const k of [...KEYS, 'vuln', 'pinboard', 'skillCatalyst', 'nope', '', null, 42]) {
        const cap = calcCompoundLayerCap(k, v);
        if (!Number.isFinite(cap) || cap < 1) fail(`不安全 cap(${label},${String(k)}) = ${cap}`);
        const eff = calcCompoundEffectiveCap(k, v);
        if (!Number.isFinite(eff) || eff < 1) fail(`不安全 effCap(${label},${String(k)}) = ${eff}`);
        const m = calcCompoundLayerMult(k, v, v);
        if (!Number.isFinite(m) || m < 1) fail(`不安全 layerMult(${label},${String(k)}) = ${m}`);
        const upc = calcCompoundUpc(k, v);
        if (!Number.isFinite(upc) || upc < 1) fail(`不安全 upc(${label},${String(k)}) = ${upc}`);
    }
    const ramp = calcCompoundDepthRamp(v);
    if (!Number.isFinite(ramp) || ramp < 0) fail('不安全 depthRamp ' + label);
    for (const t of [0, 1, 2, 3, v, -1]) {
        const h = calcCompoundHpScale(v, t);
        if (!Number.isFinite(h) || h < 1) fail(`不安全 hpScale(${label},${String(t)}) = ${h}`);
        const hp = calcCompoundRoundEnemyHp(v, t);
        if (!Number.isFinite(hp) || hp < 1) fail(`不安全 roundEnemyHp(${label},${String(t)}) = ${hp}`);
        const bm = calcCompoundBossMult(v, t);
        if (!Number.isFinite(bm) || bm < 1) fail(`不安全 bossMult(${label},${String(t)}) = ${bm}`);
        const bh = calcCompoundBossHp(v, t);
        if (!Number.isFinite(bh) || bh < 1) fail(`不安全 bossHp(${label},${String(t)}) = ${bh}`);
    }
    const v1 = calcCompoundVulnMult(v, true, v);
    if (!Number.isFinite(v1) || v1 < 1) fail('不安全 vulnMult ' + label);
    const v0 = calcCompoundVulnMult(v, false, v);
    if (v0 !== 1) fail('未暴露 vulnMult 必须恒 1，得到 ' + v0);
    const hit = clampCompoundHit(v, v, v);
    if (!Number.isFinite(hit) || hit < 0) fail('不安全 clampHit ' + label);
    const hitBig = clampCompoundHit(1e308, v, v);
    if (!Number.isFinite(hitBig) || hitBig < 0 || hitBig > CBL.hitCeilAbs) fail('不安全 clampHit(1e308) ' + label);
    const fill = calcCompoundFill({ pin: v, cat: v, rxn: v, od: v }, null, v);
    if (!Number.isFinite(fill) || fill < 0 || fill > 1) fail('不安全 fill ' + label);
    const tau = calcCompoundTau(v, v);
    if (!Number.isFinite(tau) || tau < 0 || tau > 3) fail('不安全 tau ' + label);
}
ok('T2.1 全部 CBL 函数对 NaN/±Inf/负/0/1e308/字符串/对象/数组/布尔安全（有限、下界 1、伤害 ≥0）');

// 别名解析（UI 不得自定义第三个名字，但旧字段名必须能解析）
check(calcCompoundLayerMult('pinboard', 60, 99) === calcCompoundLayerMult('pin', 60, 99)
    && calcCompoundLayerMult('skillCatalyst', 60, 99) === calcCompoundLayerMult('cat', 60, 99),
    'T2.2 层键别名 pinboard→pin / skillCatalyst→cat 解析一致');
check(calcCompoundLayerMult('vuln', 60, 99) === 1 && calcCompoundLayerMult('bogus', 60, 99) === 1,
    'T2.3 非四层键（vuln/bogus）不进乘法管线，恒返回 1');
check(calcCompoundLayerMult('pin', 60, 0.5) === 1 && calcCompoundLayerMult('pin', 60, -3) === 1,
    'T2.4 U ≤ 1 时层算子恒 1（永不产生 <1 的乘区）');

console.log('─ T3 R1–R5 恒等（与 V15.3 逐位一致）────────────────────────');

for (let d = 1; d <= 5; d++) {
    for (const k of KEYS) {
        if (calcCompoundLayerCap(k, d) !== 1) fail(`R${d} ${k} cap !== 1`);
        if (calcCompoundLayerMult(k, d, 1e9) !== 1) fail(`R${d} ${k} mult !== 1`);
        if (calcCompoundEffectiveCap(k, d) !== 1) fail(`R${d} ${k} effCap !== 1`);
    }
    if (calcCompoundLayerCap('vuln', d) !== 1) fail(`R${d} vuln cap !== 1`);
    if (calcCompoundHpScale(d, 3) !== 1) fail(`R${d} H(τ3) 必须 1`);
    if (calcCompoundRoundEnemyHp(d, 3) !== calcRoundBaseEnemyHp(d)) fail(`R${d} HP_c != legacy`);
    if (calcCompoundBossMult(d, 3) !== CBL.boss.mult) fail(`R${d} BM != 8.5`);
}
ok('T3.1 R1–R5：四层 cap/effCap/层倍率（U=1e9）全 ≡ 1.00，H ≡ 1，HP_c ≡ calcRoundBaseEnemyHp，BM ≡ boss.mult');
check(calcCompoundVulnMult(5, true, 2) === 1.35, 'T3.2 R5 暴露破绽仍为旧版地板 1.35（V15.3 逐位）');
check(calcCompoundVulnMult(1, true, 2) === 1.35 && calcCompoundVulnMult(3, true, 0) === 1.35,
    'T3.3 R1–R5 暴露地板恒 1.35（爬坡未启动）');
check(calcCompoundRoundEnemyHp(5, 0) === calcRoundBaseEnemyHp(5) && calcCompoundHpScale(5, 0) === 1,
    'T3.4 R5 τ0 血量与旧版逐位一致');

console.log('─ T4 唯一层算子硬钳 min(max(1,U), cap(d), Upc(d)) ──────────────');

for (let d = 1; d <= 300; d++) {
    for (const k of KEYS) {
        const cap = calcCompoundLayerCap(k, d);
        const upc = calcCompoundUpc(k, d);
        const eff = calcCompoundEffectiveCap(k, d);
        if (Math.abs(eff - Math.min(cap, upc)) > 1e-12) fail(`effCap != min(cap,upc) ${k}@${d}`);
        if (eff > upc + 1e-12) fail(`effCap > Upc ${k}@${d}`);
        for (const U of [1, 1.0001, 1.5, 2.5, 3.6, 10, 1e6]) {
            const want = Math.min(Math.max(1, U), cap, upc);
            const got = calcCompoundLayerMult(k, d, U);
            if (Math.abs(got - want) > 1e-12) fail(`硬钳不符 ${k}@${d} U=${U}: ${got} != ${want}`);
        }
        let prev = 1;
        for (let U = 1; U <= 8; U += 0.05) {
            const got = calcCompoundLayerMult(k, d, U);
            if (got < prev - 1e-12) fail(`层算子对 U 非单调 ${k}@${d}`);
            if (got > upc + 1e-12) fail(`层算子超过生产方硬上限 ${k}@${d}`);
            prev = got;
        }
    }
}
ok('T4.1 d=1..300 × 四层 × U 网格：M 严格等于 min(max(1,U), cap, Upc)，对 U 单调且永不超 Upc');
check(calcCompoundEffectiveCap('pin', 30) === 1.95 && calcCompoundEffectiveCap('pin', 100) === 3.75,
    'T4.2 pin 的 Upc 走 01 §5.3 p95 曲线（R30 1.95 / R100 3.75）');
check(calcCompoundEffectiveCap('cat', 9) === 1
    && calcCompoundUpc('cat', 10) === 2.5 && calcCompoundUpc('cat', 19) === 2.5 && calcCompoundUpc('cat', 20) === 3.6
    && calcCompoundEffectiveCap('cat', 10) === calcCompoundLayerCap('cat', 10)
    && calcCompoundEffectiveCap('cat', 100) === 3.6,
    'T4.3 cat 阶梯：R≤9 恒 1.00（T1 无乘区）· R10–19 Upc 2.5 · R20+ 由 02 参考值 3.6 封顶（R10 有效上限 1.18）');
check(near(calcCompoundUpc('rxn'), 5.0) && near(calcCompoundUpc('od'), 5.2) && near(calcCompoundUpc('vuln'), 2.025),
    'T4.4 rxn Upc 5.0 / od Upc 5.2 / vuln Upc 2.025（03 表 B-1）');
check(Math.abs(calcCompoundEffectiveCap('od', 100) - 5.0) < 1e-12, 'T4.5 od 在 R100 的 effCap = 5.00（reachable 9 点共振）');

console.log('─ T5 H(d,τ) 构筑档血量系数 ────────────────────────────────');

for (let d = 1; d <= 300; d++) {
    if (calcCompoundHpScale(d, 0) !== 1) fail('H(d,0) 必须恒 1 @' + d);
    for (const t of [0, 1, 2, 3]) {
        const h = calcCompoundHpScale(d, t);
        if (!Number.isFinite(h) || h < 1) fail(`H(${d},${t}) 非法`);
    }
    if (calcCompoundHpScale(d, 1) > calcCompoundHpScale(d, 2) + 1e-12) fail('τ 阶梯非单调 τ1>τ2 @' + d);
    if (calcCompoundHpScale(d, 2) > calcCompoundHpScale(d, 3) + 1e-12) fail('τ 阶梯非单调 τ2>τ3 @' + d);
    if (calcCompoundRoundEnemyHp(d + 1, 3) < calcCompoundRoundEnemyHp(d, 3)) fail('HP_c 非单调 τ3 @' + d);
}
ok('T5.1 H(d,0) ≡ 1 全程（d=1..300）、四档有限且 ≥1、τ 阶梯单调不降、HP_c(τ3) 单调不降');
check(near(calcCompoundHpScale(15, 1), 1.501) && near(calcCompoundHpScale(15, 2), 2.2) && near(calcCompoundHpScale(15, 3), 2.728)
    && near(calcCompoundHpScale(30, 1), 2.773) && near(calcCompoundHpScale(30, 2), 6.107) && near(calcCompoundHpScale(30, 3), 9.711),
    'T5.2 文档锚点：R15 H 1.501/2.2/2.728、R30 H 2.773/6.107/9.711（03 表 B-2b）');
check(near(calcCompoundHpScale(60, 3), 11.039) && near(calcCompoundHpScale(100, 3), 2.177),
    'T5.3 文档锚点 R60 τ3 11.039 / R100 τ3 2.177');
check(calcCompoundRoundEnemyHp(30, 3) === 4661 && calcCompoundRoundEnemyHp(100, 3) === 143009 && calcCompoundRoundEnemyHp(100, 0) === 65691,
    'T5.4 文档锚点 HP_c：R30 τ3 4661 / R100 τ3 143009 / R100 τ0 65691');
check(calcCompoundHpScale(6, 3) === 1 && calcCompoundHpScale(10, 3) === 1, 'T5.5 R6–R10 无血量加成（H ≡ 1，早期不撞墙）');

console.log('─ T6 BM(d,τ) Boss 血量倍数（DECISION-1）─────────────────────');

for (let d = 1; d <= 5; d++) for (const t of [0, 1, 2, 3]) {
    if (calcCompoundBossMult(d, t) !== 8.5) fail(`BM(${d},τ${t}) 必须 8.5`);
}
ok('T6.1 BM(d≤5, 任意 τ) ≡ 8.5（R1–R5 Boss 血量逐位不变）');
for (let d = 6; d <= 300; d++) {
    if (calcCompoundBossMult(d, 0) !== CBL.boss.mult) fail('BM(d,0) 必须恒 boss.mult @' + d);
    const bm = calcCompoundBossMult(d, 3);
    if (!Number.isFinite(bm) || bm <= 0) fail('BM 非有限 @' + d);
}
ok('T6.2 BM(d,τ0) 全程 ≡ boss.mult 8.5；τ1–τ3 全程有限正数');
check(calcCompoundBossMult(60, 1) === 23.675999999999995 || Math.abs(calcCompoundBossMult(60, 1) - 23.676) < 1e-12,
    'T6.3 文档锚点 BM(60, τ1) = 23.676（最大放大 23.676×）');
check(Math.abs(calcCompoundBossMult(100, 3) - 15.449) < 1e-12 && Math.abs(calcBossHpMult(100, 3) - 15.449) < 1e-12,
    'T6.4 文档锚点 BM(100, τ3) = 15.449，calcBossHpMult 别名同值');
check(calcCompoundBossHp(100, 3) === calcCompoundBossMult(100, 3) * calcCompoundRoundEnemyHp(100, 3),
    'T6.5 bossHp = BM(d,τ) × HP_c(d,τ)');
check(calcCompoundBossMult(6, 1) < 8.5 && calcCompoundBossMult(100, 1) < 8.5,
    'T6.6 构筑后 Boss 倍数低于 τ0（只对高构筑收紧 Boss 血量）');

console.log('─ T7 100% 对拍 03_combat_1m_calc.mjs ───────────────────────');

let worst = 0;
let compared = 0;
const parity = (name, a, b, ctx) => {
    compared += 1;
    if (!Number.isFinite(a) || !Number.isFinite(b)) fail(`对拍出现非有限值 ${name} ${ctx}: ${a} vs ${b}`);
    const d = relDiff(a, b);
    if (d > worst) worst = d;
    if (d > 1e-12) fail(`对拍不符 ${name} ${ctx}: src=${a} model=${b} (rel ${d})`);
};

for (let d = 1; d <= 300; d++) {
    parity('depthRamp', calcCompoundDepthRamp(d), model.depthRamp(d), `@${d}`);
    for (const k of KEYS) {
        parity(`layerCap.${k}`, calcCompoundLayerCap(k, d), model.layerCap(k, d), `@${d}`);
        parity(`effCap.${k}`, calcCompoundEffectiveCap(k, d), model.effCap(k, d), `@${d}`);
        parity(`upc.${k}`, calcCompoundUpc(k, d), model.upc(k, d), `@${d}`);
    }
    parity('layerCap.vuln', calcCompoundLayerCap('vuln', d), model.layerCap('vuln', d), `@${d}`);
    for (const t of [0, 1, 2, 3]) {
        parity(`H.τ${t}`, calcCompoundHpScale(d, t), model.hpScale(d, t), `@${d}`);
        parity(`HP_c.τ${t}`, calcCompoundRoundEnemyHp(d, t), model.compoundRoundEnemyHp(d, t), `@${d}`);
        parity(`BM.τ${t}`, calcCompoundBossMult(d, t), model.bossMult(d, t), `@${d}`);
    }
    for (const U of [1, 1.05, 1.2, 1.45, 2, 2.5, 3.6, 5, 12, 99]) {
        for (const k of KEYS) parity(`M.${k}`, calcCompoundLayerMult(k, d, U), model.layerMult(k, d, U), `@${d} U=${U}`);
    }
    for (const m of [0, 1, 2, 3]) {
        parity('vuln.exposed', calcCompoundVulnMult(d, true, m), model.vulnMult(d, true, m), `@${d} m=${m}`);
    }
    parity('vuln.hidden', calcCompoundVulnMult(d, false, 2), model.vulnMult(d, false, 2), `@${d}`);
    for (const x of [0, 1, 999, 1e6, 1e12]) {
        parity('clampHit', clampCompoundHit(x, d, 3), model.clampHit(x, d, 3), `@${d} x=${x}`);
    }
}
ok(`T7.1 d=1..300 整数深度全函数对拍：${compared} 次比较，最大相对误差 ${worst}`);

let fracCompared = 0;
for (const d of [1.5, 4.9, 5.5, 6.5, 9.5, 12.5, 17.25, 23.7, 33.3, 47.7, 66.6, 74.4, 88.8, 99.9, 120.5, 250.25]) {
    for (const t of [0, 1, 2, 3]) {
        parity(`H.τ${t}`, calcCompoundHpScale(d, t), model.hpScale(d, t), `frac@${d}`);
        parity(`BM.τ${t}`, calcCompoundBossMult(d, t), model.bossMult(d, t), `frac@${d}`);
        fracCompared += 2;
    }
    parity('pinUpc', calcCompoundUpc('pin', d), model.pinUpc(d), `frac@${d}`);
    parity('depthRamp', calcCompoundDepthRamp(d), model.depthRamp(d), `frac@${d}`);
}
check(worst === 0, `T7.2 对拍最大相对误差 = ${worst}（含 16 个小数深度 × ${fracCompared} 次）——与 03 逐位一致`);
check(model.TIERS && model.TIERS.deep.tau === 3 && model.TIERS.typ.tau === 1,
    'T7.3 模型档位定义未漂移（typ=τ1 / deep=τ3）');

console.log('─ T8 单发安全阀 clampCompoundHit ──────────────────────────');

for (let d = 1; d <= 300; d++) {
    for (const t of [0, 1, 2, 3]) {
        const hp = calcCompoundRoundEnemyHp(d, t);
        const cap = Math.min(CBL.hitCeilAbs, CBL.hitCeilMult * hp);
        if (clampCompoundHit(1e300, d, t) !== Math.round(cap)) fail(`安全阀上限不符 @${d} τ${t}`);
        if (clampCompoundHit(-5, d, t) !== 0) fail('负伤害必须夹到 0');
        if (clampCompoundHit(NaN, d, t) !== 0) fail('NaN 伤害必须夹到 0');
        if (clampCompoundHit(1234, d, t) !== Math.round(Math.min(1234, cap))) fail('安全区内伤害必须原样通过（整数化）');
    }
}
ok('T8.1 d=1..300 × 四档：clampHit 上限 = round(min(1e12, 40×HP_c))、负/NaN → 0、安全区内原样通过');
check(clampCompoundHit(1e12, 100, 3) === Math.round(40 * 143009), 'T8.2 R100 τ3 安全阀 = 5,720,360（40×143,009），不做单发 1M 承诺');

console.log('─ T9 不变量 ───────────────────────────────────────────');

for (let d = 1; d <= 299; d++) {
    for (const k of [...KEYS, 'vuln']) {
        if (calcCompoundLayerCap(k, d + 1) < calcCompoundLayerCap(k, d) - 1e-12) fail(`cap 非单调 ${k}@${d}`);
    }
}
ok('T9.1 五层 cap 对深度单调不降（d=1..300）');
for (const t of [0, 1, 2, 3]) {
    for (let d = 1; d <= 299; d++) {
        if (calcCompoundRoundEnemyHp(d + 1, t) < calcCompoundRoundEnemyHp(d, t)) fail(`HP_c 非单调 τ${t}@${d}`);
    }
}
ok('T9.2 HP_c(d,τ) 对每个 τ 严格单调不降（旧血量自身 1.055^d 增长）');
check(calcCompoundDepthRamp(5) === 0 && calcCompoundDepthRamp(100) === 1,
    'T9.3 爬坡 s(5)=0（闸门）、s(100)=1（参考深度），R1–R5 全层恒 1.00');

console.log('─ T10 填充率 → 构筑档 ───────────────────────────────────');

check(calcCompoundTau(0, 0) === 0 && calcCompoundTau(0.1, 3) === 2 && calcCompoundTau(0.3, 0) === 1,
    'T10.1 填充率量化：0 → τ0、0.1 从 τ3 只能降到 τ2、0.3 → τ1（每波 ≤1 档）');
check(calcCompoundTau(1, 0) === 1 && calcCompoundTau(1, 3) === 3, 'T10.2 满填充 → τ3，但单波最多升 1 档');
check(calcCompoundTau(0.25, 0) === 1 && calcCompoundTau(0.5, 1) === 2 && calcCompoundTau(0.75, 2) === 3,
    'T10.3 档位边界 0.25/0.50/0.75 依次进入 τ1/τ2/τ3');
check(calcCompoundTau(0.9, 0) === 1 && calcCompoundTau(0.9, 1) === 2, 'T10.4 每波 tierStepPerWave=1 的上行钳制');
check(calcCompoundFill({ pin: 1, cat: 1, rxn: 1, od: 1 }, null, 60) === 0, 'T10.5 全层倍率 1 → 填充率 0（τ0）');
const fullFill = calcCompoundFill({
    pin: calcCompoundLayerCap('pin', 60), cat: calcCompoundLayerCap('cat', 60),
    rxn: calcCompoundLayerCap('rxn', 60), od: calcCompoundLayerCap('od', 60),
}, null, 60);
check(Math.abs(fullFill - 1) < 1e-12, 'T10.6 全层顶满 → 填充率 1.000（几何均值）');
const halfFill = calcCompoundFill({
    pin: 1 + (calcCompoundLayerCap('pin', 60) - 1) * 0.5, cat: 1 + (calcCompoundLayerCap('cat', 60) - 1) * 0.5,
    rxn: 1 + (calcCompoundLayerCap('rxn', 60) - 1) * 0.5, od: 1 + (calcCompoundLayerCap('od', 60) - 1) * 0.5,
}, null, 60);
check(Math.abs(halfFill - 0.5) < 1e-12, 'T10.7 全层 50% → 填充率 0.500');

console.log('─ T11 慢动作门槛 evaluateSlowMotionGate({hpScale}) ────────────');

const gBase = evaluateSlowMotionGate({ damage: 500, round: 100, now: 9_999_999, lastSlowMoAt: 0 });
const gOne = evaluateSlowMotionGate({ damage: 500, round: 100, now: 9_999_999, lastSlowMoAt: 0, hpScale: 1 });
const gNaN = evaluateSlowMotionGate({ damage: 500, round: 100, now: 9_999_999, lastSlowMoAt: 0, hpScale: NaN });
check(gBase.roundBaseHp === gOne.roundBaseHp && gBase.roundBaseHp === gNaN.roundBaseHp
    && gBase.minDamageThreshold === gOne.minDamageThreshold,
    'T11.1 hpScale 默认/显式 1/非法值：roundBaseHp 与门槛逐位不变（旧路径零变化）');
check(gBase.roundBaseHp === calcRoundBaseEnemyHp(100), 'T11.2 hpScale=1 时 roundBaseHp === calcRoundBaseEnemyHp(round)');
const hR100 = calcCompoundHpScale(100, 3);
const gScaled = evaluateSlowMotionGate({ damage: 500, round: 100, now: 9_999_999, lastSlowMoAt: 0, hpScale: hR100 });
check(gScaled.roundBaseHp === Math.max(1, Math.round(calcRoundBaseEnemyHp(100) * hR100)),
    'T11.3 hpScale=H(100,τ3) 时门槛与复合血量同步上调（03 §B.10）');
check(gScaled.minDamageThreshold >= gBase.minDamageThreshold, 'T11.4 血量上调后慢动作门槛不降低');
check(gScaled.roundBaseHp > gBase.roundBaseHp, 'T11.5 R100 τ3 血量上调实际生效');
const gR5 = evaluateSlowMotionGate({ damage: 500, round: 5, now: 9_999_999, lastSlowMoAt: 0, hpScale: calcCompoundHpScale(5, 3) });
check(gR5.roundBaseHp === calcRoundBaseEnemyHp(5), 'T11.6 R5 传入 hpScale 也恒 1（H(5)=1，早期零变化）');
const bypass = evaluateSlowMotionGate({
    damage: 5, targetMaxHp: calcRoundBaseEnemyHp(100), round: 100, now: 9_999_999, lastSlowMoAt: 0, refineFormationBypass: true,
});
check(bypass.allowed === true && bypass.reason === 'refine_formation_bypass',
    'T11.7 v151 P0-3 精炼首成阵 bypass 在高深度仍放行（validate_v151_scoring_scale 6/6 保持）');
const burstGate = evaluateSlowMotionGate({ damage: 10, burstDamage: 4000, round: 60, isBurstWindow: true, now: 9_999_999, lastSlowMoAt: 0 });
check(burstGate.minDamageThreshold === Math.max(12, Math.round(calcRoundBaseEnemyHp(60) * 1.45)),
    'T11.8 爆发窗门槛公式未变（burstRoundHpRatio 1.45）');

console.log('─ T12 碰撞纯函数 ──────────────────────────────────────');

const proj = { pos: { x: 100, y: 100 }, radius: 11, active: true };
const shotAt = (x, y, extra = {}) => ({ pos: { x, y }, hp: 1, state: 'flight', ...extra });
check(collideProjectileVsCrystalShot(proj, shotAt(118, 100)) === true, 'T12.1 圆心距 18 ≤ 11+9=20 → 命中');
check(collideProjectileVsCrystalShot(proj, shotAt(121, 100)) === false, 'T12.2 圆心距 21 > 20 → 未命中');
check(collideProjectileVsCrystalShot(proj, shotAt(120, 100)) === true, 'T12.3 相切（=半径和）算命中');
check(collideProjectileVsCrystalShot(proj, shotAt(118, 100, { state: 'telegraph' })) === false,
    'T12.4 仅 flight 态可拦截（telegraph 不行）');
check(collideProjectileVsCrystalShot(proj, shotAt(118, 100, { state: 'reflected' })) === false, 'T12.5 reflected 态不可再拦');
check(collideProjectileVsCrystalShot(proj, shotAt(118, 100, { hp: 0 })) === false, 'T12.6 hp≤0 的晶弹不再结算');
check(collideProjectileVsCrystalShot({ ...proj, _spentOnIntercept: true }, shotAt(100, 100)) === false,
    'T12.7 已在本回合拦截中耗尽的玩家弹不再结算（_spentOnIntercept）');
check(collideProjectileVsCrystalShot({ ...proj, active: false }, shotAt(100, 100)) === false, 'T12.8 失效玩家弹跳过');
check(collideProjectileVsCrystalShot({ x: 0, y: 0 }, { x: 0, y: 0, hp: 1 }) === true,
    'T12.9 纯 {x,y} 形态（无 pos）也可判定');
check(collideProjectileVsCrystalShot(proj, shotAt(118, 100), { crystalRadiusPx: 1 }) === false,
    'T12.10 crystalRadiusPx 可覆盖（11+1=12 < 18 → 未命中）');
for (const bad of BAD) {
    if (collideProjectileVsCrystalShot(bad, shotAt(100, 100)) !== false) fail('非法 projectile 必须 false');
    if (collideProjectileVsCrystalShot(proj, bad) !== false) fail('非法 crystalShot 必须 false');
}
ok('T12.11 非法输入（NaN/±Inf/负/字符串/对象/布尔/null/undefined）一律 false，不抛错');

check(collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, shotAt(100, 100)) === true,
    'T12.12 线段穿过圆心 → 命中');
check(collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, shotAt(100, 109)) === true,
    'T12.13 相切（垂距 9 = r）算命中');
check(collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, shotAt(100, 110)) === false,
    'T12.14 垂距 10 > r=9 → 未命中');
check(collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, shotAt(250, 100)) === false,
    'T12.15 线段外（延长线上）不算命中');
check(collideBeamVsCrystalShot({ start: { x: 0, y: 0 }, end: { x: 0, y: 200 } }, shotAt(0, 150)) === true,
    'T12.16 {start,end} 光束对象形式');
check(collideBeamVsCrystalShot({ x1: 0, y1: 0, x2: 200, y2: 0 }, shotAt(150, 4)) === true,
    'T12.17 {x1,y1,x2,y2} 形式');
check(collideBeamVsCrystalShot({ pos: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, length: 200 }, shotAt(150, 0)) === true,
    'T12.18 {pos,dir,length} 射线形式');
check(collideBeamVsCrystalShot({ x: 100, y: 100 }, { x: 100, y: 100 }, shotAt(100, 100)) === true,
    'T12.19 退化零长线段（起点=终点）仍按点圆判定');
check(collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, shotAt(100, 100, { state: 'dead' })) === false,
    'T12.20 非 flight 态光束不结算');
for (const bad of BAD) {
    if (collideBeamVsCrystalShot(bad, { x: 200, y: 100 }, shotAt(100, 100)) !== false) fail('非法线段必须 false');
    if (collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, bad) !== false) fail('非法晶弹必须 false');
}
ok('T12.21 非法输入一律 false（含零长、缺字段、非有限坐标）');

const snapshot = JSON.stringify({ proj, shot: shotAt(100, 100) });
collideProjectileVsCrystalShot(proj, shotAt(100, 100));
collideBeamVsCrystalShot({ x: 0, y: 100 }, { x: 200, y: 100 }, shotAt(100, 100));
check(JSON.stringify({ proj, shot: shotAt(100, 100) }) === snapshot, 'T12.22 两个碰撞函数无副作用（不修改入参）');

console.log(`\nALL ${passed}/${passed} V15.4 CBL COMPOUND BURST CHECKS PASSED.`);
console.log(`对拍结果：03_combat_1m_calc.mjs 逐格 ${compared} + ${fracCompared} 次，最大相对误差 ${worst}；`
    + `R1–R5 四层 ≡ 1.00、H(d,0) ≡ 1、BM(d≤5) ≡ 8.5、硬钳 min(max(1,U),cap,Upc)、安全阀 40×HP_c。`);
