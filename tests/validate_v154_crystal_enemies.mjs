/**
 * tests/validate_v154_crystal_enemies.mjs — V15.4 晶石敌人（α 群 / β 尖塔）→ 晶弹 → 拦截 / 格挡 / 反射
 *
 * 覆盖 05 §A.3 / §A.4 / §A.6 / §C.3（M9 终局性、I9 单次处理）：
 *  E1 发射：α_swoop 一波 3 发 telegraph；在飞上限 ≤6（maxInFlight）；β_spire 蓄力 2 回合后开火
 *  E2 推进：telegraph 倒计时 → flight；寿命 600 帧硬上限（不无限飞）；越界/防守线结算
 *  E3 子弹拦截：真 Projectile 碰撞 → `_spentOnIntercept` + 弹体失活 + 唯一入口 `combat_crystalShot_reflect`
 *  E4 光束拦截：`activeBeams` 段 × 晶弹 → 同样走唯一反射入口
 *  E5 自动格挡：炮口 120px 区内 + 反射窗 → skill 反射（ratio 3、0 弹药、只记共鸣、每回合 ≤2、满 2 开爆发）
 *  E6 晶片：≤8 片在飞、`_noReflect`（不可再反射）、X 段 = 0.15·HP_c、P 段同 bullet 口径
 *  E7 破防结算：有护盾扣盾不掉淤；无护盾 +1 晶淤（≤3）
 *  E8 共鸣唯一写入口：gateDepth 前不写、每回合 cap 12、pin 银行 ≤2/回合 1 次、无事件不写
 *  E9 敌方回合开始：`_cblResetForTurnStart` 清 `_rxn*` / 折半 DoT / 递减裂痕
 *
 * 运行：node tests/validate_v154_crystal_enemies.mjs   （末行 ALL n/n PASSED，退出码 0）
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

const { CONFIG } = await import('../src/config.js');
const { combat_system } = await import('../src/combat_system.js');
const { Enemy } = await import('../src/entities/enemy.js');
const { Projectile } = await import('../src/entities/projectile.js');
const { Vec2 } = await import('../src/utils/math_utils.js');
const { calcCompoundRoundEnemyHp } = await import('../src/combat/damage_calc.js');
const { handleCrystalParry } = await import('../src/combat/skill_synergy.js');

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

function makeHost(over = {}) {
    return Object.assign({}, combat_system, {
        phase: 'combat',
        round: 60,
        isEnemyTurn: true,
        suppressCombatEffects: true,
        isShowcaseSandbox: true,
        width: 390,
        height: 844,
        defeatLineY: 675.2,
        enemies: [],
        projectiles: [],
        activeBeams: [],
        enemyProjectiles: [],
        crystalShards: [],
        crystalResonance: 0,
        crystalSilt: 0,
        playerShield: 0,
        timeScale: 1,
        slowMotionTimer: 0,
        cblBuildTier: 2,
        skillTurnState: { turnId: 1, overclockedCasts: 0, reflectsThisTurn: 0, burstOpened: false },
        ui_triggerScreenShake: noop,
        ui_updateRoundDamage: noop,
        ui_renderRecipeHUD: noop,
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
        ...over,
    });
}

function livingEnemy(host, archetype, over = {}) {
    const e = new Enemy(over.x ?? 120, over.y ?? 300, 40, 40, over.hp ?? 500, over.maxHp ?? 500, 'normal', [], host);
    e._livingArchetype = archetype;
    e._spawnColIndex = 2;
    host.enemies.push(e);
    return e;
}

function flightShot(over = {}) {
    return {
        archetype: 'alpha_swoop',
        ownerId: 'living_x',
        lane: 1,
        hp: 1,
        damage: 20,
        crystalCharge: 1,
        state: 'flight',
        telegraphFrames: 0,
        x: 120,
        y: 300,
        vx: 1.2,
        vy: 0.8,
        speed: 1.4,
        radius: 9,
        lifeFrames: 600,
        age: 0,
        slowmoUsed: false,
        shape: 'triangle',
        color: '#f0abfc',
        splitOnIntercept: 1,
        splitOnParry: 2,
        filled: 1,
        ...over,
    };
}

// ════════════════════════════════════════════════════════════════════
// E1 发射 / 在飞上限 / β 蓄力
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost();
    const swoop = livingEnemy(host, 'alpha_swoop');
    const created = swoop._v154FireCrystalVolley(host);
    check(created >= 1, 'E1 α_swoop 一波至少 1 发', `created=${created}`);
    eq(host.enemyProjectiles.length, created, 'E1 弹体入列数量一致');
    check(host.enemyProjectiles.every(s => s.state === 'telegraph'), 'E1 全部先进入 telegraph（预警）');
    check(host.enemyProjectiles.every(s => s.ownerId === swoop._livingId), 'E1 ownerId 绑定发射者稳定 id');
    check(host.enemyProjectiles.every(s => Math.abs(s.vx) + Math.abs(s.vy) > 0), 'E1 弹体带飞行速度');

    // 在飞上限 6
    const maxInFlight = CONFIG.balance.livingEnemies.shots.maxInFlight;
    eq(maxInFlight, 6, 'E1 配置 maxInFlight = 6');
    for (let i = 0; i < 10; i++) swoop._v154FireCrystalVolley(host);
    check(host.enemyProjectiles.length <= maxInFlight, 'E1 在飞弹体严格 ≤ 6', `count=${host.enemyProjectiles.length}`);

    // β 蓄力 2 回合
    const spireHost = makeHost();
    const spire = livingEnemy(spireHost, 'beta_spire');
    eq(spire._v154FireCrystalVolley(spireHost), 0, 'E1 β_spire 第 1 回合只蓄力');
    eq(spire._spireCharge, 1, 'E1 β_spire 蓄力计数 1');
    check(spire._v154FireCrystalVolley(spireHost) >= 1, 'E1 β_spire 第 2 回合开火');
    eq(spire._spireCharge, 0, 'E1 β_spire 开火后清零蓄力');
}

// ════════════════════════════════════════════════════════════════════
// E2 推进 / 600 帧寿命 / 防守线结算
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost();
    host.enemyProjectiles = [{
        ...flightShot({ x: 120, y: 100, vx: 0, vy: 0.5, telegraphFrames: 3 }),
        state: 'telegraph',
    }];
    host.combat_updateEnemyProjectiles(1);
    eq(host.enemyProjectiles[0].telegraphFrames, 2, 'E2 telegraph 逐帧倒计时');
    host.combat_updateEnemyProjectiles(1);
    host.combat_updateEnemyProjectiles(1);
    eq(host.enemyProjectiles[0].state, 'flight', 'E2 telegraph 归零 → flight');
    eq(host.enemyProjectiles[0].filled, 1, 'E2 起飞即填满');

    // 600 帧硬上限
    const longHost = makeHost();
    longHost.enemyProjectiles = [flightShot({ x: 20, y: 100, vx: 0, vy: 0.001, age: 0 })];
    for (let i = 0; i < 700; i++) longHost.combat_updateEnemyProjectiles(1);
    eq(longHost.enemyProjectiles.length, 0, 'E2 超 600 帧必终结（不无限飞）');

    // 越过防守线 → 破防结算（无护盾 → 晶淤 +1）
    const breachHost = makeHost({ crystalSilt: 0 });
    breachHost.enemyProjectiles = [flightShot({ x: 100, y: breachHost.defeatLineY - 1, vx: 0, vy: 2 })];
    breachHost.combat_updateEnemyProjectiles(1);
    eq(breachHost.enemyProjectiles.length, 0, 'E2 越线弹体被消费');
    eq(breachHost.crystalSilt, 1, 'E2 无护盾越线 → 晶淤 +1');
}

// ════════════════════════════════════════════════════════════════════
// E3 子弹拦截（唯一反射入口）
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 60 });
    const shot = flightShot({ x: 200, y: 300, vx: 0, vy: 0 });
    host.enemyProjectiles = [shot];
    const bullet = new Projectile(200, 300, new Vec2(1, 0), { damage: 10, bounce: 0, pierce: 0 }, false, 'shot-e3', false, host);
    host.projectiles = [bullet];

    const handled = host.combat_tryBulletInterceptCrystalShot(shot);
    eq(handled, true, 'E3 子弹命中晶弹 → 拦截成立');
    eq(bullet._spentOnIntercept, true, 'E3 弹体标记 _spentOnIntercept');
    eq(bullet.active, false, 'E3 弹体失活（一发只拦一次）');
    eq(shot.state, 'reflected', 'E3 晶弹转 reflected（唯一入口）');
    eq(shot._reflected, true, 'E3 _reflected 幂等标记');
    eq(shot._skillHandled, undefined, 'E3 未走技能格挡路径');

    const shards = host.crystalShards.filter(s => s.active !== false);
    check(shards.length >= 1 && shards.length <= CONFIG.balance.livingEnemies.shots.maxShards, 'E3 产生晶片且 ≤ 8', `shards=${shards.length}`);
    check(shards.every(s => s._noReflect === true), 'E3 晶片不可再反射（_noReflect）');
    eq(host.crystalResonance, Math.round(CONFIG.balance.v154Compound.intercept.ammoRatio), 'E3 子弹拦截共鸣 = round(1.2) = 1');

    // 已消费弹体不再拦截第二发
    const shot2 = flightShot({ x: 200, y: 300, vx: 0, vy: 0 });
    host.enemyProjectiles.push(shot2);
    eq(host.combat_tryBulletInterceptCrystalShot(shot2), false, 'E3 已消费弹体不能再拦截');
}

// ════════════════════════════════════════════════════════════════════
// E4 光束拦截
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 60, projectiles: [] });
    host.activeBeams = [{ x1: 0, y1: 300, x2: 390, y2: 300, active: true }];
    const shot = flightShot({ x: 200, y: 302, vx: 0, vy: 0 });
    host.enemyProjectiles = [shot];
    eq(host.combat_tryBeamInterceptCrystalShot(shot), true, 'E4 光束扫到晶弹 → 拦截成立');
    eq(shot.state, 'reflected', 'E4 光束拦截同样走唯一反射入口');

    const missHost = makeHost({ round: 60 });
    missHost.activeBeams = [{ x1: 0, y1: 100, x2: 390, y2: 100, active: true }];
    const missShot = flightShot({ x: 200, y: 400 });
    missHost.enemyProjectiles = [missShot];
    eq(missHost.combat_tryBeamInterceptCrystalShot(missShot), false, 'E4 光束未扫到不拦截');
}

// ════════════════════════════════════════════════════════════════════
// E5 自动格挡（炮口 120px + 反射窗 → skill 反射）
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 60 });
    const metrics = host.combat_getCrystalFieldMetrics();
    const parryZone = CONFIG.balance.livingEnemies.shots.parryZonePx;
    eq(parryZone, 120, 'E5 格挡区半径 = 120px');

    host.parryWindow = { remaining: 2, expiresAtEnemyTurnEnd: true };
    const shot = flightShot({
        x: metrics.cannonX + 40, y: metrics.defeatLineY - 30, vx: 0, vy: 0,
    });
    host.enemyProjectiles = [shot];
    host.combat_updateEnemyProjectiles(1);
    eq(shot.state, 'reflected', 'E5 区内飞行弹被自动格挡反射');
    eq(shot._skillHandled, true, 'E5 走 handleCrystalParry（唯一格挡入口）');
    eq(host.parryWindow.remaining, 1, 'E5 每次格挡消耗 1 点窗');
    eq(host.skillTurnState.reflectsThisTurn, 1, 'E5 本回合反射计数 +1');
    eq(host.crystalResonance, CONFIG.balance.v154Compound.intercept.skillRatio, 'E5 技能反射只记共鸣（ratio 3）');
    eq(host.slowMotionTimer >= 8, true, 'E5 格挡触发 0.4× 慢放帧');
    check(host.timeScale <= CONFIG.balance.livingEnemies.shots.parrySlowScale + 1e-9, 'E5 timeScale 压到 0.4');

    // 第二次格挡 → 开爆发；第三次超每回合上限
    const shot2 = flightShot({ x: metrics.cannonX, y: metrics.defeatLineY - 60, vx: 0, vy: 0 });
    const r2 = handleCrystalParry(host, shot2);
    eq(r2.reflected, true, 'E5 第 2 次格挡成立');
    eq(host.resonanceBurst.active, true, 'E5 满 2 次格挡开共鸣爆发');
    const shot3 = flightShot({ x: metrics.cannonX, y: metrics.defeatLineY - 60, vx: 0, vy: 0 });
    const r3 = handleCrystalParry(host, shot3);
    eq(r3.reflected, false, 'E5 每回合反射 ≤ 2（第 3 次拒绝）');
    check(r3.reason === 'turn_cap' || r3.reason === 'no_window', 'E5 拒绝原因（窗耗尽 no_window / 回合上限 turn_cap）', `reason=${r3.reason}`);

    // 无窗不格挡
    const bareHost = makeHost({ round: 60 });
    const bare = flightShot({ x: metrics.cannonX, y: metrics.defeatLineY - 20, vx: 0, vy: 0 });
    bareHost.enemyProjectiles = [bare];
    bareHost.combat_updateEnemyProjectiles(1);
    eq(bare.state, 'flight', 'E5 无反射窗时不会自动格挡');
}

// ════════════════════════════════════════════════════════════════════
// E6 晶片数量与伤害口径
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 60, cblBuildTier: 2, crystalResonance: 4 });
    const shot = flightShot({ damage: 20, x: 100, y: 100, splitOnParry: 99 });
    for (let i = 0; i < 20; i++) host.combat_spawnCrystalShards(shot, 'parry');
    const shards = host.crystalShards.filter(s => s.active !== false);
    eq(shards.length, CONFIG.balance.livingEnemies.shots.maxShards, 'E6 晶片在飞严格 ≤ 8');
    const hp = calcCompoundRoundEnemyHp(60, 2);
    const vc = CONFIG.balance.v154Compound.intercept;
    eq(shards[0].xDamage, Math.max(1, Math.floor(vc.shardXCoeff * hp)), 'E6 X 段 = floor(0.15·HP_c)');
    eq(shards[0].pDamage, Math.max(1, Math.floor(vc.shardPCoeff * 20 * (1 + 0.35 * 4))), 'E6 P 段 = floor(0.5·damage·(1+0.35·共鸣))');
    check(shards.every(s => s._noReflect === true && s.lifeFrames > 0), 'E6 晶片带寿命且不可反射');
}

// ════════════════════════════════════════════════════════════════════
// E7 破防：护盾优先，晶淤 ≤3
// ════════════════════════════════════════════════════════════════════
{
    const shielded = makeHost({ playerShield: 100, crystalSilt: 0 });
    const r1 = shielded.combat_resolveCrystalShotBreach(flightShot({ damage: 30 }));
    eq(r1.blocked, true, 'E7 有护盾 → 扣盾');
    eq(shielded.playerShield, 70, 'E7 护盾精确扣伤害值');
    eq(shielded.crystalSilt, 0, 'E7 扣盾不积累晶淤');

    const bare = makeHost({ playerShield: 0, crystalSilt: 0 });
    for (let i = 0; i < 6; i++) bare.combat_resolveCrystalShotBreach(flightShot({ damage: 30 }));
    eq(bare.crystalSilt, CONFIG.balance.livingEnemies.silt.max, 'E7 晶淤上限 = 3');
}

// ════════════════════════════════════════════════════════════════════
// E8 共鸣唯一写入口
// ════════════════════════════════════════════════════════════════════
{
    // gateDepth 之前不写
    const gated = makeHost({ round: 4, crystalResonance: 0 });
    const g = gated.combat_addCrystalResonance(5, 'test');
    eq(g.gain, 0, 'E8 gateDepth 前零写入');
    eq(g.reason, 'gate', 'E8 拒绝原因 gate');
    eq(gated.crystalResonance, 0, 'E8 低深度共鸣保持 0');

    // 每回合 cap 12
    const capped = makeHost({ round: 60, crystalResonance: 0 });
    const first = capped.combat_addCrystalResonance(20, 'test');
    eq(first.gain, 12, 'E8 单次写入被每回合 cap 12 截断');
    eq(capped.crystalResonance, 12, 'E8 共鸣 = 12');
    const second = capped.combat_addCrystalResonance(3, 'test');
    eq(second.gain, 0, 'E8 本回合预算用尽后不再写入');
    eq(second.reason, 'no_gain', 'E8 拒绝原因 no_gain');

    // pin 银行：≤2，每回合 1 次
    const bank = makeHost({ round: 60, crystalResonance: 0, pinballCrystalBank: 5 });
    const b1 = bank.combat_addCrystalResonance(1, 'crystal');
    eq(b1.gain, 3, 'E8 银行 ≤2 + 事件 1 = 3');
    eq(bank.pinballCrystalBank, 3, 'E8 银行被扣 2');
    eq(bank.crystalResonancePinBank, 2, 'E8 记录本回合银行兑入 2');
    const b2 = bank.combat_addCrystalResonance(1, 'crystal');
    eq(b2.gain, 1, 'E8 同回合第二次只兑事件本身（银行不再兑）');
    eq(bank.pinballCrystalBank, 3, 'E8 银行不再被扣');

    // 无事件（amount 0）且无银行 → 不写
    const noEvent = makeHost({ round: 60, crystalResonance: 0, pinballCrystalBank: 0 });
    eq(noEvent.combat_addCrystalResonance(0, 'breach').gain, 0, 'E8 纯破防事件不产共鸣');

    // 敌方回合开始重置回合预算
    noEvent.combat_skillSynergy_onEnemyTurnStart();
    eq(noEvent._crystalResonanceGainThisTurn, 0, 'E8 回合开始清空共鸣预算');
    eq(noEvent._crystalPinBankUsedThisTurn, false, 'E8 回合开始重置银行兑换标记');
}

// ════════════════════════════════════════════════════════════════════
// E9 敌方回合重置（_cblResetForTurnStart）
// ════════════════════════════════════════════════════════════════════
{
    const host = makeHost({ round: 60 });
    const e = livingEnemy(host, 'alpha_flea');
    e._rxnIds = ['pyro_cryo', 'cryo_lightning', 'lightning_venom'];
    e._rxnEscalation = 3;
    e._cblDotMult = 4;
    e.crystalFractureTurns = 2;
    e._livingCooldown = 3;
    e._cblResetForTurnStart();
    eq(Array.isArray(e._rxnIds) ? e._rxnIds.length : 0, 0, 'E9 回合开始清空反应链');
    eq(e._rxnEscalation || 0, 0, 'E9 反应升级清零');
    eq(e._cblDotMult, 2, 'E9 DoT 账本折半');
    eq(e.crystalFractureTurns, 1, 'E9 裂痕回合 -1');
    eq(e._livingCooldown, 2, 'E9 晶弹冷却 -1');
}

// ── 汇总 ──
if (failures.length) {
    console.error(`\n❌ validate_v154_crystal_enemies: ${failures.length} failure(s), ${pass} passed`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
}
console.log(`\nALL ${pass}/${pass} V15.4 CRYSTAL ENEMY CHECKS PASSED.`);
