/**
 * tests/validate_v154_e2e_damage.mjs — V15.4 CBL 真实链路（Enemy → Projectile → combat_system → takeDamage）
 *
 * 覆盖 05 蓝图 §A.3 / §A.5 / §A.6 / §C.3：
 *  A 消费端真链路：真 Projectile（含 cbl 快照）→ 真 Enemy.takeDamage → 单点复利一次，
 *    伤害与 `combat_getCompoundBreakdown` 查询口径逐层一致（M5 单点复利不重复）。
 *  A2 关闭开关（`CONFIG.balance.v154Compound.enabled=false`）→ 原值透传，V15.3 口径。
 *  A3 口径豁免：`percentHp`（%HP 真伤）完全不吃 CBL；`_spentOnIntercept` → 0 伤害。
 *  A4 `energyArmor` 蓄能甲：单次伤害被钳在 0.2·maxHp，溢出转护盾（防御层看到的是 D_final）。
 *  B  生产端真链路：R100 deep 配方真弹体连发，真实 `combat_recordDamage` 累加 ≥ 1e6，
 *    单发与 `docs/design/v154/03_combat_1m_calc.mjs` 的 `layerMult` 乘积误差 ≤ 2%。
 *    注：对齐的是 03 的 `dealt` 口径（base×Π五层），不是其含 overkill 启发式的 `realRoundDamage`
 *    —— 后者需要击杀溢出与全场 N=12 才能复现，物理单目标链路无法在 2% 内对齐，故此处明确取 dealt。
 *  C  τ0 ≡ legacy：R1–R5 四层倍率恒 1、HP_c ≡ calcRoundBaseEnemyHp、BM ≡ 8.5、真链路原值透传。
 *  D  数值安全阀：`roundDamage` ≥ 1e15 停累加并打 `cblOverflow`。
 *
 * 运行：node tests/validate_v154_e2e_damage.mjs   （末行 ALL n/n PASSED，退出码 0）
 */
import assert from 'node:assert/strict';

// ── 无头最小 DOM 桩（与 validate_v154_compound_burst.mjs 同口径）──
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

const { CONFIG } = await import('../src/config.js');
const { combat_system } = await import('../src/combat_system.js');
const { Enemy } = await import('../src/entities/enemy.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { Vec2 } = await import('../src/utils/math_utils.js');
const model = await import('../docs/design/v154/03_combat_1m_calc.mjs');
const {
    calcRoundBaseEnemyHp,
    calcCompoundLayerMult,
    calcCompoundVulnMult,
    calcCompoundRoundEnemyHp,
    calcCompoundBossMult,
    calcCompoundHpScale,
} = await import('../src/combat/damage_calc.js');

// ── 断言统计 ──
let pass = 0;
const failures = [];
function check(cond, label, detail = '') {
    if (cond) { pass++; return true; }
    failures.push(label + (detail ? ` — ${detail}` : ''));
    return false;
}
function eq(actual, expected, label) {
    return check(Object.is(actual, expected), label, `expected ${expected}, got ${actual}`);
}
function within(actual, expected, tol, label) {
    const ok = Math.abs(actual - expected) <= Math.max(1e-9, Math.abs(expected) * tol);
    return check(ok, label, `expected ${expected} ±${(tol * 100).toFixed(1)}%, got ${actual} (Δ${(expected ? ((actual - expected) / expected * 100).toFixed(3) : 'n/a')}%)`);
}

// ── 真宿主：combat_system 全方法 + 无头数据字段（效果一律静音）──
function makeHost(over = {}) {
    return Object.assign({}, combat_system, {
        phase: 'combat',
        round: 60,
        isShowcaseSandbox: true,
        suppressCombatEffects: true,
        enemies: [],
        ownedRelics: [],
        activeRunewordEffects: {},
        activeElementResonances: {},
        shotDamageMap: new Map(),
        roundDamage: 0,
        runDamageTotal: 0,
        currentShotDamage: 0,
        currentShotDamageByAttr: {},
        cblBuildTier: 0,
        pinboardResonanceSnapshot: 1,
        skillCatalystMult: 1,
        crystalResonance: 0,
        crystalSilt: 0,
        crystalShards: [],
        enemyProjectiles: [],
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
        spawn_createShockwave: noop,
        spawn_createImpactBlast: noop,
        spawn_pushParticleWithLimit: noop,
        spawn_createExplosionHitGust: noop,
        triggerScreenShake: noop,
        combat_reportDamage: noop,
        combat_triggerChromaticAberration: noop,
        combat_triggerBigDamageSlowMo: () => false,
        combat_getHitFeedbackLabel: () => null,
        ui_updateRoundDamage: noop,
        ui_updateCombatStats: noop,
        ui_renderRecipeHUD: noop,
        ui_updateHUD: noop,
        ...over,
    });
}

function makeEnemy(host, opts = {}) {
    const maxHp = opts.maxHp ?? 2e9;
    const enemy = new Enemy(opts.x ?? 100, opts.y ?? 100, 40, 40, opts.hp ?? maxHp, maxHp, 'normal', opts.affixes || [], host);
    if (opts.rxnSteps) {
        enemy._rxnIds = Array.from({ length: opts.rxnSteps }, (_, i) => `rxn_${i}`);
        enemy._rxnEscalation = opts.rxnSteps;
    }
    return enemy;
}

function makeProjectile(host, configOverride = {}, explicitCbl = null) {
    const config = {
        // [Ver 17.2] 默认值不能再落在 50 层满阶伤害弹上：满阶【破势一击】会附加 2% 当前生命伤害，
        // 把 2e9 血的沙盒木桩一发打到千万级。每个用例都显式传 damageOverride，这里只做普通弹基准。
        damage: 12,
        bounce: 0,
        pierce: 0,
        scatter: 0,
        multicast: 0,
        pyro: 0, cryo: 0, lightning: 0, venom: 0,
        ...configOverride,
    };
    if (explicitCbl) config.cbl = explicitCbl;
    return new Projectile(100, 100, new Vec2(1, 0), config, false, 'v154-shot', false, host);
}

// ════════════════════════════════════════════════════════════════════
// A. 消费端真链路：单点复利一次 + 查询口径一致（M5）
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({
        round: 60,
        cblBuildTier: 2,
        pinboardResonanceSnapshot: 2.2,
        skillCatalystMult: 2.6,
        crystalResonance: 6,
    });
    const enemy = makeEnemy(host);
    host.enemies = [enemy];
    const cbl = { pin: 2.2, cat: 2.6, od: 3.1, depth: 60 };
    const projectile = makeProjectile(host, {}, cbl);

    eq(projectile.cbl.pin, 2.2, 'A1 Projectile 继承显式 cbl.pin');
    eq(projectile.cbl.cat, 2.6, 'A1 Projectile 继承显式 cbl.cat');
    eq(projectile.cbl.od, 3.1, 'A1 Projectile 继承显式 cbl.od');
    eq(projectile.cbl.depth, 60, 'A1 Projectile 继承显式 cbl.depth');

    const before = enemy.hp;
    host.combat_damageEnemy(enemy, projectile, 1000);
    const dealt = before - enemy.hp;
    const bd = enemy._cblLastBreakdown;

    check(!!bd, 'A2 真链路记录 _cblLastBreakdown');
    if (bd) {
        eq(bd.pin, 2.2, 'A2 pin 层 = U_pin（未触顶）');
        eq(bd.cat, 2.6, 'A2 cat 层 = U_cat');
        eq(bd.od, 3.1, 'A2 od 层 = U_od');
        eq(bd.rxn, 1, 'A2 rxn 层无反应记录 ≡ 1');
        eq(bd.vuln, 1, 'A2 未暴露 vuln ≡ 1');
        eq(bd.silt, 1, 'A2 无晶淤 silt ≡ 1');
        eq(bd.origin, 'bullet', 'A2 origin = bullet');

        const ceiling = Math.min(
            Number(CONFIG.balance.v154Compound.hitCeilAbs) || 1e12,
            (Number(CONFIG.balance.v154Compound.hitCeilMult) || 40) * calcCompoundRoundEnemyHp(60, 2),
        );
        const expectedOnce = Math.round(Math.min(ceiling, Math.max(0, 1000 * bd.pin * bd.cat * bd.rxn * bd.od * bd.vuln * bd.silt)));
        eq(bd.finalAmount, expectedOnce, 'A2 finalAmount = round(base × 五层 × silt) 并受 clamp');
        eq(dealt, bd.finalAmount, 'A2 实扣血 = finalAmount（复利只发生一次，不重复乘）');
        within(dealt, 1000 * 2.2 * 2.6 * 3.1, 0.0001, 'A2 实扣血 = 1000×2.2×2.6×3.1（无其它乘子）');

        const q = host.combat_getCompoundBreakdown(enemy, { depth: 60 });
        eq(q.layers.pin, bd.pin, 'A3 查询 pin 与运行期一致');
        eq(q.layers.cat, bd.cat, 'A3 查询 cat 与运行期一致');
        within(q.layers.od, bd.od, 1e-12, 'A3 查询 od 与运行期一致');
        within(bd.od, 3.1, 1e-12, 'A3 od 层 = 1 + 0.35×6');
        eq(q.layers.rxn, bd.rxn, 'A3 查询 rxn 与运行期一致');
        eq(q.layers.vuln, bd.vuln, 'A3 查询 vuln 与运行期一致');
        within(q.product, 17.732, 0.0001, 'A3 查询乘积 = 2.2×2.6×3.1');
        eq(q.tau, 2, 'A3 查询 τ = cblBuildTier');
        eq(q.depth, 60, 'A3 查询深度 = round');
    }

    // A4 关闭开关 → 原值透传（V15.3 口径）
    const cfg = CONFIG.balance.v154Compound;
    const prevEnabled = cfg.enabled;
    cfg.enabled = false;
    try {
        const offEnemy = makeEnemy(host);
        const offShot = makeProjectile(host, {}, { pin: 4, cat: 3, od: 5, depth: 60 });
        const b2 = offEnemy.hp;
        host.combat_damageEnemy(offEnemy, offShot, 1000);
        eq(b2 - offEnemy.hp, 1000, 'A4 开关关闭：真链路原值透传 1000');
    } finally {
        cfg.enabled = prevEnabled;
    }

    // A5 origin 豁免：%HP 真伤完全不吃 CBL
    const pctEnemy = makeEnemy(host, { hp: 1000, maxHp: 1000 });
    const pctAmount = Math.floor(pctEnemy.maxHp * 0.10);
    const b3 = pctEnemy.hp;
    pctEnemy.takeDamage(pctAmount, null, false, { damageMeta: { origin: 'percentHp', cbl: { pin: 4, cat: 4, od: 5, depth: 60 } } });
    eq(b3 - pctEnemy.hp, pctAmount, 'A5 percentHp 豁免：精确扣 10% maxHp');

    // A6 敌方炮弹豁免 + 拦截扣费弹 → 0
    const esEnemy = makeEnemy(host, { hp: 1000, maxHp: 1000 });
    const b4 = esEnemy.hp;
    esEnemy.takeDamage(120, null, false, { damageMeta: { origin: 'enemyShot', cbl: { pin: 4, cat: 4, od: 5, depth: 60 } } });
    eq(b4 - esEnemy.hp, 120, 'A6 enemyShot 豁免：原值 120');

    const spentHost = makeHost({
        round: 60, cblBuildTier: 2, pinboardResonanceSnapshot: 3, skillCatalystMult: 3, crystalResonance: 12,
    });
    const spentEnemy = makeEnemy(spentHost);
    const spentShot = makeProjectile(spentHost, {}, { pin: 3, cat: 3, od: 5, depth: 60 });
    spentShot._spentOnIntercept = true;
    const b5 = spentEnemy.hp;
    spentHost.combat_damageEnemy(spentEnemy, spentShot, 1000);
    eq(b5 - spentEnemy.hp, 0, 'A7 _spentOnIntercept 弹体命中真伤 = 0（拦截成本已在发射端记账）');

    // A8 energyArmor：单次被钳在 0.2·maxHp，溢出转护盾
    const armorHost = makeHost({
        round: 60, cblBuildTier: 2, pinboardResonanceSnapshot: 3, skillCatalystMult: 3, crystalResonance: 9,
    });
    const armorEnemy = makeEnemy(armorHost, { hp: 1000, maxHp: 1000, affixes: ['energyArmor'] });
    armorHost.enemies = [armorEnemy];
    const armorShot = makeProjectile(armorHost, {}, { pin: 3, cat: 3, od: 4.15, depth: 60 });
    const b6 = armorEnemy.hp;
    armorHost.combat_damageEnemy(armorEnemy, armorShot, 1e6);
    const armorDealt = b6 - armorEnemy.hp;
    const armorThreshold = Math.max(1, armorEnemy.maxHp * (CONFIG.balance.affixes.energyArmorThresholdPct || 0.2));
    eq(armorDealt, Math.floor(armorThreshold), 'A8 蓄能甲：实扣血 = 0.2·maxHp');
    check((armorEnemy.energyArmorShield || 0) > 0, 'A8 蓄能甲：溢出转为护盾');
    check((armorEnemy.energyArmorShield || 0) <= armorEnemy.maxHp + 1e-6, 'A8 蓄能甲：护盾 ≤ 1.0·maxHp 上限');
}

// ════════════════════════════════════════════════════════════════════
// B. 生产端真链路：R100 deep 连发，真实 roundDamage ≥ 1e6（≤2% 对齐 03 模型）
// ════════════════════════════════════════════════════════════════════
{
    const DEEP_RECIPE = {
        damage: 48, bounce: 10, multicast: 6, pierce: 5, scatter: 5,
        pyro: 10, cryo: 8, lightning: 8, venom: 8,
        _refine: { forms: { prism: { rank: 3 }, tesla: { rank: 3 }, solar: { rank: 3 }, cluster: { rank: 3 }, sword: { rank: 3 } } },
    };
    const DEPTH = 100;
    const TAU = 3;
    const U_PIN = 3.2;      // 01 §5.3 p95 @R100（≤ upc 3.75）
    const U_CAT = 3.08;     // 02 深度参考 @R100（≤ upc 3.6）
    const RXN_STEPS = 7;    // U_rxn = 1 + 0.5×7 = 4.5（整数步可达，≤ upc 5.0）
    const U_RXN = 1 + 0.5 * RXN_STEPS;
    const RESONANCE = 9;    // U_od = 1 + 0.35×9 = 4.15（≤ upc 5.2）
    const U_OD = 1 + 0.35 * RESONANCE;

    // B1 真实单发烟雾：null override 走完整上游（软上限 + 衰减），至少产出一笔复利命中
    const smokeHost = makeHost({
        round: DEPTH, cblBuildTier: TAU, pinboardResonanceSnapshot: U_PIN,
        skillCatalystMult: U_CAT, crystalResonance: RESONANCE,
    });
    const smokeEnemy = makeEnemy(smokeHost, { hp: 1e12, maxHp: 1e12, rxnSteps: RXN_STEPS });
    smokeHost.enemies = [smokeEnemy];
    const smokeShot = makeProjectile(smokeHost, { ...DEEP_RECIPE }, { pin: U_PIN, cat: U_CAT, od: U_OD, depth: DEPTH });
    const sb = smokeEnemy.hp;
    smokeHost.combat_damageEnemy(smokeEnemy, smokeShot);
    const smokeDealt = sb - smokeEnemy.hp;
    check(smokeDealt > 0, 'B1 真单发（null override）产生正伤害', `dealt=${smokeDealt}`);
    check(!!smokeEnemy._cblLastBreakdown, 'B1 真单发写入复利账本');
    if (smokeEnemy._cblLastBreakdown) {
        eq(smokeEnemy._cblLastBreakdown.origin, 'bullet', 'B1 真单发 origin = bullet');
        eq(smokeEnemy._cblLastBreakdown.mult > 100, true, 'B1 真单发复利乘积 > 100');
    }

    // B2 R100 deep 真链路
    const host = makeHost({
        round: DEPTH,
        cblBuildTier: TAU,
        pinboardResonanceSnapshot: U_PIN,
        skillCatalystMult: U_CAT,
        crystalResonance: RESONANCE,
        crystalSilt: 0,
    });
    const enemy = makeEnemy(host, { hp: 1e12, maxHp: 1e12, rxnSteps: RXN_STEPS });
    host.enemies = [enemy];

    // 捕获每次 combat_damageEnemy 真正交给 takeDamage 的「未复利」单发入参（含上游元素/冻结加成）
    let incoming = null;
    const _origTakeDamage = enemy.takeDamage.bind(enemy);
    enemy.takeDamage = function (amount, source, bypass, opts) {
        if (incoming === null) incoming = amount;
        return _origTakeDamage(amount, source, bypass, opts);
    };

    const modelPi = model.layerMult('pin', DEPTH, U_PIN)
        * model.layerMult('cat', DEPTH, U_CAT)
        * model.layerMult('rxn', DEPTH, U_RXN)
        * model.layerMult('od', DEPTH, U_OD);
    check(modelPi > 100, 'B2 03 模型 R100 deep 五层乘积 > 100', `Π=${modelPi.toFixed(2)}`);

    // 03 模型口径：base/turn = estimateRecipeExpectedShotDamage(deep,{targetsInWave:6}) × S(=6)
    // 命中事件数 hits = hitEvents(deep) × S；单事件未复利基础 = base/turn ÷ hits
    const S = 6;
    const estPerTurn = model.estimateRecipeExpectedShotDamage
        ? model.estimateRecipeExpectedShotDamage(DEEP_RECIPE, { targetsInWave: S }) * S
        : null;
    const hits = (1 + (DEEP_RECIPE.multicast || 0))
        * (1 + 0.45 * (DEEP_RECIPE.bounce || 0) + 0.4 * (DEEP_RECIPE.pierce || 0) + 0.25 * (DEEP_RECIPE.scatter || 0))
        * S;
    check(estPerTurn === null || estPerTurn > 1000, 'B2 03 base/turn 可计算', `estPerTurn=${estPerTurn}`);
    const baseTurn = estPerTurn === null
        ? (await import('../src/combat/damage_calc.js')).estimateRecipeExpectedShotDamage(DEEP_RECIPE, { targetsInWave: S }) * S
        : estPerTurn;
    const rawPerHit = baseTurn / hits;
    console.log(`[B] base/turn=${baseTurn.toFixed(2)} hits=${hits.toFixed(1)} raw/hit=${rawPerHit.toFixed(3)}`);

    const firstShot = makeProjectile(host, { ...DEEP_RECIPE }, { pin: U_PIN, cat: U_CAT, od: U_OD, depth: DEPTH });
    const hb = enemy.hp;
    incoming = null;
    host.combat_damageEnemy(enemy, firstShot, rawPerHit);
    const firstIncoming = incoming;
    const firstDealt = hb - enemy.hp;
    console.log(`[B] Π=${modelPi.toFixed(3)} 单发=${firstDealt.toFixed(1)}`);
    const realBd = enemy._cblLastBreakdown;

    check(!!realBd, 'B2 R100 真链路产生复利账本');
    if (realBd) {
        eq(realBd.pin, model.layerMult('pin', DEPTH, U_PIN), 'B2 pin 层 = 03 layerMult(pin)');
        eq(realBd.cat, model.layerMult('cat', DEPTH, U_CAT), 'B2 cat 层 = 03 layerMult(cat)');
        eq(realBd.rxn, model.layerMult('rxn', DEPTH, U_RXN), 'B2 rxn 层 = 03 layerMult(rxn)');
        eq(realBd.od, model.layerMult('od', DEPTH, U_OD), 'B2 od 层 = 03 layerMult(od)');
        eq(realBd.vuln, 1, 'B2 未破绽 vuln ≡ 1');
        eq(realBd.depth, DEPTH, 'B2 深度 = 100');
    }
    const firstVuln = model.vulnMult(DEPTH, (realBd?.vuln || 1) > 1, 0);
    within(realBd ? realBd.finalAmount : 0, firstIncoming * modelPi * firstVuln, 0.02, 'B2 单发主命中 vs 03 layerMult 乘积（≤2%）');
    check(firstDealt >= (realBd ? realBd.finalAmount : 0), 'B2 主命中之外还叠加了元素/精练衍生伤害（真实链路）');

    // B3 连发累加：真实 combat_recordDamage 累加至 roundDamage ≥ 1e6（一个回合 = hits 个命中事件）
    const MAX_SHOTS = 4000;
    let shots = 1;
    let mainSum = realBd ? realBd.finalAmount : 0;
    let predictedSum = firstIncoming * modelPi;
    while (mainSum < 1e6 && shots < MAX_SHOTS) {
        const shot = makeProjectile(host, { ...DEEP_RECIPE }, { pin: U_PIN, cat: U_CAT, od: U_OD, depth: DEPTH });
        incoming = null;
        host.combat_damageEnemy(enemy, shot, rawPerHit);
        shots++;
        if (enemy._cblLastBreakdown && enemy._cblLastBreakdown.origin === 'bullet') {
            mainSum += enemy._cblLastBreakdown.finalAmount;
            const bdNow = enemy._cblLastBreakdown;
            const modelMultNow = model.layerMult('pin', DEPTH, bdNow.pin)
                * model.layerMult('cat', DEPTH, bdNow.cat)
                * model.layerMult('rxn', DEPTH, bdNow.rxn)
                * model.layerMult('od', DEPTH, bdNow.od)
                * model.vulnMult(DEPTH, (bdNow.vuln || 1) > 1, 0);
            predictedSum += (Number.isFinite(incoming) ? incoming : 0) * modelMultNow;
            check(bdNow.rxn >= U_RXN - 1e-9 && bdNow.rxn <= 5 + 1e-9, 'B3 rxn 随反应升级（4.5 → 上限 5.0）', `rxn=${bdNow.rxn}`);
        }
    }
    console.log(`[B] shots=${shots} mainSum=${mainSum.toFixed(1)} roundDamage=${host.roundDamage.toFixed(1)} modelDealt=${(shots * rawPerHit * modelPi).toFixed(1)}`);
    check(mainSum >= 1e6, 'B3 主命中累计 ≥ 1e6（真实 takeDamage → recordDamage）', `mainSum=${mainSum}, shots=${shots}`);
    check(host.roundDamage >= 1e6, 'B3 真实 roundDamage 达到 ≥ 1e6', `roundDamage=${host.roundDamage}, shots=${shots}`);
    within(mainSum, predictedSum, 0.02, 'B3 主命中累计 vs 03 layerMult 逐发求和（≤2%）');
    check(shots <= Math.ceil(hits), 'B3 达到 1M 所需命中事件数 ≤ 03 单回合事件预算', `shots=${shots}, budget=${Math.ceil(hits)}`);
    check(host.cblOverflow !== true, 'B3 未触发 1e15 溢出阀');

    // B4 同深度典型档（τ1）不应越档：cat/rxn 未达 deep 值
    const typPi = model.layerMult('pin', DEPTH, 2.24)
        * model.layerMult('cat', DEPTH, 2.17)
        * model.layerMult('rxn', DEPTH, 2.8)
        * model.layerMult('od', DEPTH, 2.8);
    check(typPi < modelPi, 'B4 deep 乘积严格大于 typ（档位单调）', `typ=${typPi.toFixed(2)} vs deep=${modelPi.toFixed(2)}`);
}

// ════════════════════════════════════════════════════════════════════
// C. τ0 ≡ legacy（R1–R5 逐位一致）
// ════════════════════════════════════════════════════════════════════
{
    let hpParity = true;
    let scaleParity = true;
    let bossParity = true;
    for (let d = 1; d <= 120; d++) {
        if (calcCompoundRoundEnemyHp(d, 0) !== calcRoundBaseEnemyHp(d)) hpParity = false;
        if (calcCompoundHpScale(d, 0) !== 1) scaleParity = false;
        if (calcCompoundBossMult(d, 0) !== 8.5) bossParity = false;
    }
    check(hpParity, 'C1 H(d,τ0) ≡ calcRoundBaseEnemyHp(d)（d=1..120）');
    check(scaleParity, 'C1 H_scale(d,τ0) ≡ 1（d=1..120）');
    check(bossParity, 'C1 BM(d,τ0) ≡ 8.5（d=1..120）');

    let layerParity = true;
    for (let d = 1; d <= 5; d++) {
        for (const k of ['pin', 'cat', 'rxn', 'od']) {
            for (const U of [1, 1.5, 3.2, 5]) {
                if (calcCompoundLayerMult(k, U, d) !== 1) layerParity = false;
            }
        }
        if (calcCompoundVulnMult(d, false, 0) !== 1) layerParity = false;
    }
    check(layerParity, 'C2 R1–R5 四层倍率恒 ≡ 1（任意 U），未暴露 vuln ≡ 1');
    eq(calcCompoundVulnMult(4, true, 2), 1.35, 'C2 暴露 vuln 地板恒为 1.35（调用方按 R5 门控）');
    within(calcCompoundVulnMult(5, true, 2), 1.35, 1e-12, 'C2 R5 暴露 vuln = 1.35（与 03 piNormal 一致）');

    // C3 真链路：R3 大 U 也原值透传
    const host = makeHost({ round: 3, cblBuildTier: 0, pinboardResonanceSnapshot: 4, skillCatalystMult: 3, crystalResonance: 12 });
    const enemy = makeEnemy(host);
    host.enemies = [enemy];
    const shot = makeProjectile(host, {}, { pin: 4, cat: 3, od: 5.2, depth: 3 });
    const b = enemy.hp;
    host.combat_damageEnemy(enemy, shot, 77);
    eq(b - enemy.hp, 77, 'C3 R3 真链路原值透传 77（τ0 ≡ legacy）');
    check(!!enemy._cblLastBreakdown, 'C3 R3 记录账本（值与 1 层完全一致）');
    if (enemy._cblLastBreakdown) {
        eq(enemy._cblLastBreakdown.mult, 1, 'C3 R3 五层乘积 ≡ 1');
        eq(enemy._cblLastBreakdown.finalAmount, 77, 'C3 R3 finalAmount = 原值');
    }
}

// ════════════════════════════════════════════════════════════════════
// D. 数值安全阀：roundDamage 1e15 上限
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 100, roundDamage: 1e15 - 10 });
    host.combat_recordDamage(1e6, 'damage', 'main', null);
    eq(host.roundDamage, 1e15, 'D1 超限截断：roundDamage 精确停在 1e15');
    eq(host.cblOverflow, true, 'D1 打 cblOverflow 标记');

    const host2 = makeHost({ round: 100, roundDamage: 5 });
    host2.combat_recordDamage(1e16, 'damage', 'main', null);
    eq(host2.roundDamage, 1e15, 'D2 单次巨值也被钳在 1e15');
    eq(host2.cblOverflow, true, 'D2 单次巨值同样打标');

    const host3 = makeHost({ round: 100, roundDamage: 1e15 });
    host3.combat_recordDamage(123, 'damage', 'main', null);
    eq(host3.roundDamage, 1e15, 'D3 已达上限后继续累加无效');
}

// ── 汇总 ──
if (failures.length) {
    console.error(`\n❌ validate_v154_e2e_damage: ${failures.length} failure(s), ${pass} passed`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
}
console.log(`\nALL ${pass}/${pass} V15.4 E2E DAMAGE CHECKS PASSED.`);
