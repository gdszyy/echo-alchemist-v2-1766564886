/**
 * tests/validate_v154_skill_synergy.mjs — Ver 15.4「技能联动中枢」机制验收
 *
 * 覆盖（05 C.3 M1–M4 / 02 §13 ①–⑧）：
 *   ① skill_point 溢出：T0 无收益 / T1+ +1 超频；每回合获取 ≤2
 *   ② 钉盘银行：跨回合结转、1.0 → 1 枚、上限 2.0、tier0 只累积
 *   ③ 10 条 P0 词条变异（匹配 → 生效；不匹配 → 空）
 *   ④ 5 个 P0 引爆催化的代价（温度归零 / 毒层减半 / 解冻 / X 类聚变 / 集束标记）
 *   ⑤ 催化预算 ≤ 2.5 × chamberDamage × ocMult，超预算等比缩放（I8）
 *   ⑥ 循环守卫：连续 100 次释放，SP/超频无净增、无重入（I1/I2）
 *   ⑦ 10,000 局蒙特卡洛：U_cat ∈ [1, uCap] 且有限（I6）
 *   ⑧ 晶石：同一枚只处理 1 次、≥2 次反射开 1 次爆发、非防御技不产共鸣、≤6 点/回合、0 弹药（I9/I11）
 *   ⑨ 阶位规则 T0–T3 + 单调峰值 + 回滚开关
 *   ⑩ 配置 SSOT：damageBudgetMult = 2.5 / openReflects = 2 / bankCap = 2.0
 *
 * 运行：node tests/validate_v154_skill_synergy.mjs
 */
import assert from 'node:assert/strict';

// ── 无头最小 DOM 桩（与 validate_v151_scoring_scale 同口径）──
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
        addEventListener() {},
        removeEventListener() {},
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
                width: 32,
                height: 32,
                getContext: () => null,
                toDataURL: () => '',
                style: {},
                dataset: {},
                classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                addEventListener() {},
                appendChild() {},
                remove() {},
                querySelector: () => null,
                querySelectorAll: () => [],
            };
        },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { appendChild() {} },
    };
}

const { CONFIG } = await import('../src/config.js');
const SY = await import('../src/combat/skill_synergy.js');
const {
    runSkillPipeline,
    getSkillSynergyTier,
    computeSkillCatalystMult,
    computeSkillCatalystBreakdown,
    getSkillSynergyConfig,
    getSkillTags,
    getCatalystUpc,
    clampFinite,
    addOverclock,
    exchangeOverclockBank,
    addSpChargeBank,
    onJackpot,
    onSkillPointOverflow,
    onSkillRoundStart,
    onEnemyTurnStart,
    onEnemyTurnEnd,
    grantSkillCharge,
    openResonanceBurst,
    consumeBurstOnMuzzle,
    armParryWindow,
    handleCrystalParry,
    interceptCrystalShots,
    applySkillDamage,
    applyFormCatalysts,
    isSkillOriginDamage,
    selectRunewordMutations,
    getFormRank,
    RUNEWORD_SKILL_HOOKS,
    FORM_CATALYSTS,
    INVARIANTS,
} = SY;

// ── 断言工具 ──
let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg); passed += 1; }
function eq(actual, expected, msg) { assert.equal(actual, expected, `${msg}: expected ${expected}, got ${actual}`); passed += 1; }
function near(actual, expected, msg, eps = 1e-6) {
    assert.ok(Math.abs(Number(actual) - Number(expected)) <= eps, `${msg}: expected ${expected}±${eps}, got ${actual}`);
    passed += 1;
}
function throwsNot(fn, msg) { try { fn(); passed += 1; } catch (e) { assert.fail(`${msg}: 不应抛错 ${e?.message}`); } }

function createRng(seed = 20261207) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ── 夹具 ──
function makeEnemy(over = {}) {
    const enemy = {
        active: true,
        hp: 1e7,
        maxHp: 1e7,
        temp: 0,
        venomStacks: 0,
        frozenTurns: 0,
        lastOpts: null,
        takeDamage(amount, _source, _bypass, opts) {
            this.lastOpts = opts || null;
            const before = this.hp;
            this.hp = Math.max(0, before - Math.max(0, amount));
            return { hpDamage: before - this.hp, killed: this.hp <= 0 };
        },
        ...over,
    };
    return enemy;
}

function makeGame(over = {}) {
    const game = {
        round: 12,
        slotCount: 2,
        skillPoints: 3,
        skillChargeActualValue: 0,
        skillOverclock: { charges: 0, gainedThisRound: 0, lastGainRound: 0, jackpotRound: -1 },
        catalystStacks: 0,
        resonanceBurst: { active: false, shotsLeft: 0, bonus: 0, openedTurn: -1 },
        skillTurnState: { turnId: 0, overclockedCasts: 0, reflectsThisTurn: 0, burstOpened: false },
        parryWindow: null,
        ammoQueue: [{ damage: 12, multicast: 1 }],
        enemies: [],
        enemyProjectiles: [],
        bossDefeatedLog: [],
        pinboardSpChargeBank: 0,
        _activeRunewordLevels: new Map(),
        _skillCastSeq: 0,
        damageLog: [],
        combat_recordDamage(amount, type, kind, shotId) { this.damageLog.push({ amount, type, kind, shotId }); },
        ...over,
    };
    return game;
}

function skill(id, tags, params = {}, cost = 2) {
    return { id, methodId: id, name: id, cost, params, ...(tags ? { tags } : {}) };
}

// ============================================================================
// ⑩ 配置 SSOT（先跑，后面所有断言都依赖它）
// ============================================================================
console.log('── ⑩ 配置 SSOT ──');
{
    const cfg = getSkillSynergyConfig(makeGame());
    near(cfg.catalyst.damageBudgetMult, 2.5, 'damageBudgetMult 必须 = 2.5（05 §A.2 唯一旋钮）');
    eq(cfg.burst.openReflects, 2, 'burst.openReflects 必须 = 2（DECISION-2）');
    eq(cfg.burst.shots, 2, 'burst.shots = 2 次出膛');
    near(cfg.overclock.bankCap, 2.0, '银行上限 2.0');
    near(cfg.overclock.bankPerCharge, 1.0, '银行 1.0 换 1 枚');
    eq(JSON.stringify(cfg.overclock.capByTier), JSON.stringify([0, 1, 2, 3]), 'capByTier = [0,1,2,3]');
    eq(JSON.stringify(cfg.catalyst.stackCapByTier), JSON.stringify([0, 0, 5, 10]), 'stackCapByTier = [0,0,5,10]');
    eq(JSON.stringify(cfg.catalyst.uCapByTier), JSON.stringify([1, 1, 2.5, 4.0]), 'uCapByTier = [1,1,2.5,4.0]');
    eq(cfg.mutation.maxByTier[3], 2, 'T3 至多 2 条变异');
    near(getCatalystUpc(5), 1.0, 'Upc_cat R1–9 = 1.00');
    near(getCatalystUpc(15), 2.5, 'Upc_cat R10–19 = 2.50');
    near(getCatalystUpc(30), 3.6, 'Upc_cat R20+ = 3.60');
    eq(INVARIANTS.length, 11, 'I1–I11 全部登记');
    if (CONFIG.skillSynergy) {
        const live = CONFIG.skillSynergy?.catalyst?.damageBudgetMult;
        if (live != null) near(live, 2.5, 'CONFIG.skillSynergy.catalyst.damageBudgetMult 必须是 2.5');
        const liveBurst = CONFIG.skillSynergy?.burst?.openReflects;
        if (liveBurst != null) eq(liveBurst, 2, 'CONFIG.skillSynergy.burst.openReflects 必须是 2');
    }
    ok(Object.keys(RUNEWORD_SKILL_HOOKS).length === 10, 'RUNEWORD_SKILL_HOOKS 恰好 10 条 P0 变异');
    ok(Object.values(RUNEWORD_SKILL_HOOKS).every(h => h.tier === 'P0'), '10 条钩子全部标 P0');
    const p0Forms = FORM_CATALYSTS.filter(f => f.tier === 'P0').map(f => f.id).sort();
    eq(p0Forms.join(','), 'cluster,permafrost,plague,prism,solar', 'P0 引爆 = solar/permafrost/plague/prism/cluster');
}

// ============================================================================
// ⑨ 阶位规则
// ============================================================================
console.log('── ⑨ 阶位（T0–T3）──');
{
    eq(getSkillSynergyTier(makeGame({ round: 1 })), 0, 'R1 = T0');
    eq(getSkillSynergyTier(makeGame({ round: 5 })), 0, 'R5 = T0（即使有首领也不越级）');
    eq(getSkillSynergyTier(makeGame({ round: 5, bossDefeatedLog: [{}] })), 0, 'R5 硬地板压过 1 首领');
    eq(getSkillSynergyTier(makeGame({ round: 5, slotCount: 1 })), 0, 'R5 槽未满仍 T0');
    eq(getSkillSynergyTier(makeGame({ round: 6, slotCount: 1 })), 0, '槽 2 未解锁 → R6 仍 T0');
    eq(getSkillSynergyTier(makeGame({ round: 6, slotCount: 2 })), 1, 'R6 + 槽2 = T1');
    eq(getSkillSynergyTier(makeGame({ round: 10 })), 2, 'R10 = T2');
    eq(getSkillSynergyTier(makeGame({ round: 8, bossDefeatedLog: [{}] })), 2, 'R8 + 1 首领 = T2');
    eq(getSkillSynergyTier(makeGame({ round: 20 })), 3, 'R20 = T3');
    eq(getSkillSynergyTier(makeGame({ round: 12, bossDefeatedLog: [{}, {}] })), 3, '2 首领 = T3');
    const g = makeGame({ round: 30 });
    eq(getSkillSynergyTier(g), 3, 'R30 = T3');
    g.round = 7;
    eq(getSkillSynergyTier(g), 3, '降回 R7 不降阶（单调峰值）');
    const off = makeGame({ round: 30, skillSynergy: { enabled: false } });
    eq(getSkillSynergyTier(off), 0, '回滚开关 enabled=false → T0');
    eq(getSkillSynergyTier(makeGame({ round: NaN })), 0, '非法 round → T0');
}

// ============================================================================
// ① skill_point 溢出 + 超频上限
// ============================================================================
console.log('── ① skill_point 溢出 / 超频 ──');
{
    const g0 = makeGame({ round: 3 });
    g0.skillPoints = 3;
    const r0 = onSkillPointOverflow(g0);
    eq(r0.gained, 0, 'T0：SP 满溢出无额外收益（I10 逐位一致）');
    eq(g0.skillOverclock.charges, 0, 'T0：不发放超频');

    const g1 = makeGame({ round: 6 });
    g1.skillPoints = 3;
    const r1 = onSkillPointOverflow(g1);
    eq(r1.gained, 1, 'T1：SP 满溢出 +1 超频');
    eq(g1.skillOverclock.charges, 1, 'T1：超频 = 1');
    eq(g1.skillOverclock.gainedThisRound, 1, '本回合获取计数 +1');

    const g2 = makeGame({ round: 30 });
    g2.skillPoints = 3;
    onSkillPointOverflow(g2);
    onSkillPointOverflow(g2);
    const third = onSkillPointOverflow(g2);
    eq(g2.skillOverclock.charges, 2, '每回合获取 ≤2（第 3 次不再发放）');
    eq(third.gained, 0, '第 3 次 gained = 0');

    const g3 = makeGame({ round: 30 });
    g3.skillChargeActualValue = 0;
    g3.skillOverclock = { charges: 3, gainedThisRound: 0, lastGainRound: 30, jackpotRound: -1 };
    const over = addOverclock(g3, 1, 'slot');
    eq(over.gained, 0, '已到 capByTier[3]=3 → 不再加枚数');
    near(over.overflowCharge, 0.25, '溢出转 +0.25 技能充能');
    near(g3.skillChargeActualValue, 0.25, '技能充能实际 +0.25');
    eq(g3.skillOverclock.charges, 3, '枚数不越上限（I5）');

    const gj = makeGame({ round: 30 });
    eq(onJackpot(gj).gained, 1, '每回合首个大奖 +1 超频');
    eq(onJackpot(gj).gained, 0, '同回合第 2 个大奖不再给超频');
    eq(gj.skillOverclock.charges, 1, '大奖只计 1 枚');

    // SP 满时的 charge 通道
    const gc = makeGame({ round: 30 });
    gc.skillPoints = 3;
    const rc = grantSkillCharge(gc, 0.6);
    eq(rc.ocGained, 1, 'SP 满时充能转超频（T1+）');
    eq(gc.skillPoints, 3, 'SP 不越上限');
}

// ============================================================================
// ② 钉盘银行
// ============================================================================
console.log('── ② 钉盘银行 ──');
{
    const t0 = makeGame({ round: 3 });
    addSpChargeBank(t0, 3.5);
    near(t0.pinboardSpChargeBank, 2.0, '银行封顶 2.0');
    const ex0 = exchangeOverclockBank(t0);
    eq(ex0.gained, 0, 'T0：只累积不兑换');
    near(t0.pinboardSpChargeBank, 2.0, 'T0：银行不清零');

    const t1 = makeGame({ round: 6 });
    addSpChargeBank(t1, 2.0);
    const ex1 = exchangeOverclockBank(t1);
    eq(ex1.gained, 1, 'T1：1.0 → +1 超频');
    near(t1.pinboardSpChargeBank, 1.0, '银行扣 1.0 结转');
    const ex1b = exchangeOverclockBank(t1);
    eq(ex1b.gained, 0, '每回合最多兑换 1 次（bankChargesPerRound）');
    near(t1.pinboardSpChargeBank, 1.0, '同回合剩余银行保留');

    // T1 上限只有 1 枚：银行已满时不消耗银行，只转 +0.25 充能（不浪费）
    t1.round = 7;
    const start = onSkillRoundStart(t1);
    eq(start.overclockGained, 0, 'T1 超频已满：开局不再兑换');
    near(t1.pinboardSpChargeBank, 1.0, 'T1 超频已满：银行原样保留（跨回合结转）');
    near(t1.skillChargeActualValue, 0.5, 'T1 超频已满：每次阻塞兑换转 +0.25 充能（同回合 ex1b + 本回合开局 = 0.5）');

    // T3 上限 3 枚：银行每回合兑换 1 次，跨回合结转
    const t3 = makeGame({ round: 25 });
    t3.pinboardSpChargeBank = 2.0;
    const s25 = onSkillRoundStart(t3);
    eq(s25.overclockGained, 1, 'T3 第 1 回合兑换 1 枚');
    near(t3.pinboardSpChargeBank, 1.0, '银行剩 1.0 结转下一回合');
    t3.round = 26;
    const s26 = onSkillRoundStart(t3);
    eq(s26.overclockGained, 1, '跨回合结转：第 2 回合兑换剩余 1.0');
    near(t3.pinboardSpChargeBank, 0, '银行清零');
    eq(t3.skillOverclock.charges, 2, '累计 2 枚超频（≤capByTier[3]）');
}

// ============================================================================
// ③ 10 条 P0 词条变异
// ============================================================================
console.log('── ③ 词条变异（10 条 P0）──');
{
    const cases = [
        { effectId: 'meltdown', tags: ['pyro'], params: { tempUp: 45 } },
        { effectId: 'absolute_zero', tags: ['cryo'], params: { freezeDuration: 3 } },
        { effectId: 'frost_nova', tags: ['cryo', 'bounce'], params: { bounce: 2 } },
        { effectId: 'thunderstorm', tags: ['lightning'], params: { chainLevel: 10 } },
        { effectId: 'thunder_scatter', tags: ['lightning', 'strike'], params: { baseDmg: 8 } },
        { effectId: 'kinetic_surge', tags: ['ammo', 'bounce'], params: { flatDamagePerBounce: 3 } },
        { effectId: 'toxic_bloom', tags: ['venom'], params: { spreadStacks: 2 } },
        { effectId: 'overload_core', tags: ['ammo', 'aoe', 'detonate'], params: { radiusBonus: 40 } },
        { effectId: 'elemental_fusion', tags: ['prism'], params: { forceFusion: true } },
        { effectId: 'focused_fire', tags: ['ammo', 'physical'], params: { critChance: 0.1 } },
    ];
    for (const c of cases) {
        const game = makeGame({ round: 25, _activeRunewordLevels: new Map([[`runeword_${c.effectId}`, 2]]) });
        const sk = skill(`skill_${c.effectId}_test`, c.tags, c.params);
        const ctx = runSkillPipeline(game, sk, { skipEcho: true, chamberDamage: 100 });
        ok(ctx.mutations.includes(c.effectId), `变异 ${c.effectId} 必须命中（tags=${c.tags.join('+')}）`);
        ok(ctx.mutationLog.length === 1 && ctx.mutationLog[0].changes.length > 0, `变异 ${c.effectId} 必须留下可观测改动`);
        eq(game._skillSynergyLock, false, `变异 ${c.effectId} 后管线锁释放`);

        // 不匹配 → 空
        const mismatchTags = ['laser'];
        if (!c.tags.includes('laser')) {
            const g2 = makeGame({ round: 25, _activeRunewordLevels: new Map([[`runeword_${c.effectId}`, 2]]) });
            const ctx2 = runSkillPipeline(g2, skill('skill_laser_test', mismatchTags, {}), { skipEcho: true });
            eq(ctx2.mutations.length, 0, `变异 ${c.effectId} 遇到不匹配技能必须为空`);
        }
    }
    // 具体数值抽查
    {
        const g = makeGame({ round: 25, _activeRunewordLevels: new Map([['runeword_meltdown', 1]]) });
        const ctx = runSkillPipeline(g, skill('skill_meltdown_nova', ['pyro', 'aoe'], { tempUp: 45 }), { skipEcho: true });
        near(ctx.params.tempUp, 67.5, 'meltdown: tempUp ×1.5');
        near(ctx.catalystBias.solar, 0.2, 'meltdown: solar 系数 +0.2');
    }
    {
        const g = makeGame({ round: 25, _activeRunewordLevels: new Map([['runeword_thunderstorm', 2]]) });
        const ctx = runSkillPipeline(g, skill('skill_thunder_call', ['lightning', 'strike'], { chainLevel: 10 }), { skipEcho: true });
        eq(ctx.params.chainLevel, 12, 'thunderstorm: chainLevel +2');
        ok(ctx.effects.chainDecayBonus > 0, 'thunderstorm: decayBonus 生效');
    }
    {
        const g = makeGame({ round: 25, _activeRunewordLevels: new Map([['runeword_focused_fire', 1]]) });
        const ctx = runSkillPipeline(g, skill('skill_precision_volley', ['ammo', 'physical'], { critChance: 0.1 }), { skipEcho: true });
        near(ctx.ammoPatch.critChance, 0.2, 'focused_fire: 下一发 critChance +0.2（增量补丁）');
    }
    {
        const g = makeGame({ round: 25, _activeRunewordLevels: new Map([['runeword_kinetic_surge', 1]]) });
        const ctx = runSkillPipeline(g, skill('skill_kinetic_burst', ['ammo', 'bounce'], { flatDamagePerBounce: 3 }), { skipEcho: true });
        eq(ctx.ammoPatch._kineticSurgeFlat, 6, 'kinetic_surge: flatDamage ×2');
    }
    {
        // 只取 1 条（T2 上限），按 rwLv 降序 + effectId 字典序
        const g = makeGame({
            round: 25,
            _activeRunewordLevels: new Map([['runeword_meltdown', 1], ['runeword_thunderstorm', 3]]),
        });
        const picked = selectRunewordMutations(g, ['pyro', 'lightning'], 1);
        eq(picked.length, 1, 'T1–T2 至多 1 条变异');
        eq(picked[0].effectId, 'thunderstorm', '按 rwLv 降序优先');
        const picked2 = selectRunewordMutations(g, ['pyro', 'lightning'], 2);
        eq(picked2.length, 2, 'T3 可取 2 条');
        eq(picked2.map(p => p.effectId).join(','), 'thunderstorm,meltdown', '稳定排序（rwLv 降序 → effectId 字典序）');
    }
}

// ============================================================================
// ④ 5 个 P0 引爆催化：伤害 + 代价
// ============================================================================
console.log('── ④ 引爆催化（5 个 P0）──');
{
    // solar
    const e1 = makeEnemy({ temp: 80 });
    const e2 = makeEnemy({ temp: 40 });
    const g = makeGame({ round: 25, enemies: [e1, e2], ammoQueue: [{ damage: 12, pyro: 2 }] });
    const ctx = runSkillPipeline(g, skill('skill_res_pyro', ['pyro', 'aoe', 'detonate'], {}), { chamberDamage: 100 });
    eq(ctx.catalysts.find(c => c.id === 'solar')?.hits, 1, 'solar 命中 1 个过热目标');
    ok(e1.hp < 1e7, 'solar 对过热目标造成伤害');
    eq(e1.temp, 0, 'solar 代价：温度归零（I4）');
    eq(e2.hp, 1e7, '温度不足 60% 阈值不引爆');
    eq(e2.temp, 40, '未引爆目标温度不变');

    // permafrost
    const f1 = makeEnemy({ temp: -60, frozenTurns: 120 });
    const g2 = makeGame({ round: 25, enemies: [f1], ammoQueue: [{ damage: 12, cryo: 2 }] });
    runSkillPipeline(g2, skill('skill_res_cryo', ['cryo', 'freeze', 'defense'], {}), { chamberDamage: 100 });
    ok(f1.hp < 1e7, 'permafrost 对冻结目标造成伤害');
    eq(f1.temp, 0, 'permafrost 代价：解冻温度');
    eq(f1.frozenTurns, 0, 'permafrost 代价：清除冻结计时');

    // plague
    const p1 = makeEnemy({ venomStacks: 10 });
    const g3 = makeGame({ round: 25, enemies: [p1], ammoQueue: [{ damage: 12, venom: 2 }] });
    const ctx3 = runSkillPipeline(g3, skill('skill_res_venom', ['venom', 'aoe', 'detonate'], {}), { chamberDamage: 100 });
    ok(p1.hp < 1e7, 'plague 对中毒目标造成伤害');
    eq(p1.venomStacks, 5, 'plague 代价：毒层 ×0.5 向下取整');

    // prism（X 类：无预算伤害、调 fusion check、每敌每回合 1 次）
    const x1 = makeEnemy({ temp: 55, venomStacks: 4 });
    const g4 = makeGame({ round: 25, enemies: [x1], ammoQueue: [{ damage: 12, prism: 1 }] });
    let fusionCalls = 0;
    g4.combat_runeword_elementalFusion_check = () => { fusionCalls += 1; };
    const ctx4 = runSkillPipeline(g4, skill('skill_prismatic_shot', ['ammo', 'prism'], {}), { chamberDamage: 100 });
    eq(fusionCalls, 1, 'prism：每个 ≥2 状态目标触发 1 次聚变判定');
    near(ctx4.catalystSpent, 0, 'prism 不占催化预算（X 类）');
    eq(x1.hp, 1e7, 'prism 自身不产生预算伤害（交 03 的 X 段）');
    eq(x1._prismCatalystTurn, 25, 'prism 每名敌人每回合 1 次');
    runSkillPipeline(g4, skill('skill_prismatic_shot', ['ammo', 'prism'], {}), { chamberDamage: 100 });
    eq(fusionCalls, 1, 'prism 同回合第二次不再触发');

    // cluster
    const ammo = { damage: 12, cluster: 2 };
    const g5 = makeGame({ round: 25, enemies: [], ammoQueue: [ammo] });
    const ctx5 = runSkillPipeline(g5, skill('skill_overload_chamber', ['ammo'], {}), { chamberDamage: 100 });
    eq(ammo._catalystClusterBonus, 2, 'cluster：下一发集束 +rank');
    eq(ctx5.catalystHits, 1, 'cluster 记为 1 次成功催化');
    runSkillPipeline(g5, skill('skill_overload_chamber', ['ammo'], {}), { chamberDamage: 100 });
    eq(ammo._catalystClusterBonus, 2, 'cluster 每发只吃 1 次');

    // 目标上限
    const many = Array.from({ length: 12 }, () => makeEnemy({ temp: 90 }));
    const g6 = makeGame({ round: 25, enemies: many, ammoQueue: [{ damage: 12, pyro: 1 }] });
    runSkillPipeline(g6, skill('skill_res_pyro', ['pyro'], {}), { chamberDamage: 10 });
    eq(many.filter(e => e.hp < 1e7).length, 8, 'solar ≤8 名目标');
}

// ============================================================================
// ⑤ 催化预算（I8）
// ============================================================================
console.log('── ⑤ 催化预算 ──');
{
    const enemies = Array.from({ length: 8 }, () => makeEnemy({ temp: 90 }));
    const g = makeGame({ round: 30, enemies, ammoQueue: [{ damage: 12, pyro: 3 }] });
    g.skillOverclock = { charges: 1, gainedThisRound: 0, lastGainRound: 30, jackpotRound: -1 };
    const ctx = runSkillPipeline(g, skill('skill_res_pyro', ['pyro'], {}), { chamberDamage: 100 });
    const budget = 2.5 * 100 * 1.5;   // 375
    near(ctx.catalystBudget, budget, '预算 = 2.5 × chamberDamage × ocMult');
    ok(ctx.overclocked, '超频释放（消耗 1 枚）');
    near(ctx.ocMult, 1.5, '超频输出 ×1.5');
    ok(ctx.catalystSpent <= budget + 1e-9, `催化伤害 ≤ 预算（spent=${ctx.catalystSpent} budget=${budget}）`);
    near(ctx.catalystSpent, budget, '超预算时吃满预算（等比缩放）');
    const totalHp = enemies.reduce((s, e) => s + (1e7 - e.hp), 0);
    near(totalHp, budget, '实际施加总伤害 = 预算', 1e-6);
    const each = 1e7 - enemies[0].hp;
    for (const e of enemies) near(1e7 - e.hp, each, '各目标等比缩放（等额）', 1e-9);
    near(ctx.catalystBudgetScale, budget / (100 * 1.5 * 1.2 * 8), '缩放系数 = budget / 原始总量', 1e-9);
    eq(g.skillOverclock.charges, 0, '超频被消耗 1 枚');

    // 无超频时不缩放
    const g2 = makeGame({ round: 30, enemies: [makeEnemy({ temp: 90 })], ammoQueue: [{ damage: 12, pyro: 1 }] });
    const ctx2 = runSkillPipeline(g2, skill('skill_res_pyro', ['pyro'], {}), { chamberDamage: 100 });
    near(ctx2.catalystBudget, 250, '非超频预算 = 2.5 × chamberDamage');
    ok(ctx2.catalystSpent < 250, '单目标小额引爆不触发缩放');
    near(ctx2.catalystBudgetScale, 1, '缩放系数 = 1');
}

// ============================================================================
// ⑥ 循环守卫（I1 / I2）
// ============================================================================
console.log('── ⑥ 循环守卫 ──');
{
    const game = makeGame({
        round: 30,
        enemies: [makeEnemy({ temp: 90, venomStacks: 8 })],
        ammoQueue: [{ damage: 12, pyro: 2, venom: 2, prism: 1 }],
        _activeRunewordLevels: new Map(Object.keys(RUNEWORD_SKILL_HOOKS).map(k => [`runeword_${k}`, 3])),
    });
    let chargeOnHit = 0;
    let chargeOnBreak = 0;
    let ocAdds = 0;
    game.combat_skillCharge_onHit = () => { chargeOnHit += 1; };
    game.combat_skillCharge_onBreak = () => { chargeOnBreak += 1; };
    game.combat_skillOverclock_add = () => { ocAdds += 1; };
    const spBefore = game.skillPoints;
    const chargesBefore = game.skillOverclock.charges;
    const sk = skill('skill_res_pyro', ['pyro', 'aoe', 'detonate'], { tempUp: 45 });
    for (let i = 0; i < 100; i++) {
        const ctx = runSkillPipeline(game, sk, { chamberDamage: 50 });
        eq(ctx.ok, true, `第 ${i + 1} 次释放成功`);
        eq(game._skillSynergyLock, false, `第 ${i + 1} 次释放后锁释放`);
        eq(ctx.depth, 0, 'P0 depth ≡ 0');
        if (i === 0) {
            eq(ctx.catalystHits >= 2, true, '多形态催化命中 ≥2');
        }
    }
    eq(game.skillPoints, spBefore, 'I1：连续 100 次释放 SP 零净增');
    eq(game.skillOverclock.charges, chargesBefore, 'I1：连续 100 次释放超频零净增');
    eq(chargeOnHit, 0, 'I1：技能伤害不触发 onHit 充能');
    eq(chargeOnBreak, 0, 'I1：技能伤害不触发 onBreak 充能');
    eq(ocAdds, 0, 'I1：技能伤害不发放超频');
    ok(game.damageLog.every(l => l.kind === 'skill'), '全部伤害日志标记为 skill');
    ok(isSkillOriginDamage({ origin: 'skill' }) && isSkillOriginDamage('skill:skill_res_pyro'), 'I1 守卫识别技能来源');
    ok(!isSkillOriginDamage({ origin: 'bullet' }) && !isSkillOriginDamage(null), 'I1 守卫不误伤子弹伤害');

    // 伤害元数据
    const e = makeEnemy();
    const g2 = makeGame({ round: 30, enemies: [e] });
    const res = applySkillDamage(g2, e, 123, { sourceId: 'skill:x', castSeq: 7, element: 'pyro' });
    near(res.hpDamage, 123, 'applySkillDamage 结算伤害');
    eq(e.lastOpts?.damageMeta?.origin, 'skill', 'damageMeta.origin = skill');
    eq(e.lastOpts?.damageMeta?.sourceId, 'skill:x', 'damageMeta.sourceId = skill:x');
    eq(e.lastOpts?.damageMeta?.shotId, 7, 'damageMeta.shotId = castSeq');

    // 重入
    const g3 = makeGame({ round: 30 });
    let inner = null;
    runSkillPipeline(g3, skill('skill_overload_chamber', ['ammo'], {}), {
        dispatch: () => { inner = runSkillPipeline(g3, skill('skill_overload_chamber', ['ammo'], {})); },
    });
    eq(inner?.ok, false, 'I2：管线执行中重入被拒绝');
    eq(inner?.reason, 'locked', 'I2：重入原因为 locked');
    eq(runSkillPipeline(g3, skill('x'), { depth: 2 }).reason, 'depth_exceeded', 'I2：depth > 1 直接拒绝');
}

// ============================================================================
// ⑦ 10,000 局蒙特卡洛：U_cat 有限且在上限内（I6）
// ============================================================================
console.log('── ⑦ 10,000 局 MC ──');
{
    const rng = createRng(20261207);
    const samples = [NaN, Infinity, -Infinity, -5, 0, 1e308, '12', {}, null, undefined, [], true];
    for (const v of samples) {
        const u = computeSkillCatalystMult(makeGame({ round: 30, catalystStacks: v, resonanceBurst: { active: true, bonus: v } }));
        ok(Number.isFinite(u) && u >= 1, `非法 stacks/bonus (${String(v)}) → U_cat 有限且 ≥1`);
    }
    let maxSeen = 0;
    let minSeen = Infinity;
    for (let i = 0; i < 10000; i++) {
        const round = 1 + Math.floor(rng() * 100);
        const tier = getSkillSynergyTier(makeGame({ round }));
        const stacks = Math.floor(rng() * 20) - 2;
        const burstActive = rng() < 0.5;
        const bonus = [0, 0, 0.5, 1.0][tier];
        const game = makeGame({
            round,
            catalystStacks: stacks,
            resonanceBurst: { active: burstActive, shotsLeft: 2, bonus, openedTurn: round },
        });
        const u = computeSkillCatalystMult(game);
        ok(Number.isFinite(u), 'MC：U_cat 有限');
        const cfg = getSkillSynergyConfig(game);
        ok(u >= 1 && u <= cfg.catalyst.uCapByTier[tier] + 1e-12, `MC：U_cat ∈ [1, uCap[tier]] (tier=${tier}, u=${u})`);
        ok(u <= getCatalystUpc(round) + 1e-12, `MC：U_cat ≤ Upc_cat(${round})=${getCatalystUpc(round)}`);
        maxSeen = Math.max(maxSeen, u);
        minSeen = Math.min(minSeen, u);
    }
    near(minSeen, 1, 'MC：U_cat 下限 = 1（不投入不惩罚）');
    ok(maxSeen >= 3.6, `MC：U_cat 触达 3.6（实测 ${maxSeen}）`);

    const bd = computeSkillCatalystBreakdown(makeGame({ round: 30, catalystStacks: 8, resonanceBurst: { active: true, bonus: 1.0 } }));
    near(bd.raw, 3.6, 'deep 口径：stacks 8 + burst 1.0 → raw 3.6');
    near(bd.u, 3.6, 'deep 口径：U_cat = 3.6');
    const t2 = computeSkillCatalystBreakdown(makeGame({ round: 15, catalystStacks: 5, resonanceBurst: { active: true, bonus: 0.5 } }));
    near(t2.raw, 2.5, 'typ R15：stacks 5 + 0.5 → raw 2.5');
    near(t2.u, 2.5, 'typ R15：U_cat 被 Upc_cat 2.5 夹取');
    eq(computeSkillCatalystMult(makeGame({ round: 8, catalystStacks: 9, resonanceBurst: { active: true, bonus: 1 } })), 1, 'T1 无乘区（I10）');
    eq(computeSkillCatalystMult(makeGame({ round: 30, skillSynergy: { enabled: false }, catalystStacks: 10 })), 1, '回滚开关 → U_cat 1');
}

// ============================================================================
// ⑧ 晶石拦截 / 反射窗（I9 / I11）
// ============================================================================
console.log('── ⑧ 晶石拦截 / 反射 ──');
{
    // 反射窗：任意 defense 技能
    const g = makeGame({ round: 15 });
    eq(armParryWindow(g, skill('skill_res_pyro', ['pyro']), {}), null, '非 defense 技能不开窗');
    const w = armParryWindow(g, skill('skill_alchemy_aegis', null), {});
    ok(!!w, 'defense 技能（SKILL_TAGS 兜底）开窗');
    eq(w.remaining, 3, 'remaining = 2 + skillLevel(1)');
    eq(w.expiresAtEnemyTurnEnd, true, 'expiresAtEnemyTurnEnd = true');
    eq(armParryWindow(makeGame({ round: 15 }), skill('skill_alchemy_aegis', ['defense']), { skillLevel: 3 }).remaining, 5, 'Lv3 → remaining 5');
    eq(armParryWindow(makeGame({ round: 8 }), skill('skill_alchemy_aegis', ['defense']), {}), null, 'T1 不开窗（T2 起）');
    for (const id of ['skill_res_cryo', 'skill_frost_prison', 'skill_static_field', 'skill_chrono_freeze', 'skill_gravity_well', 'skill_phoenix_blessing', 'skill_alchemy_aegis']) {
        const gg = makeGame({ round: 15 });
        ok(!!armParryWindow(gg, skill(id, null), {}), `defense tag 覆盖 ${id}（DECISION-2 泛化）`);
    }
    eq(getSkillTags({ id: 'skill_res_cryo' }).includes('defense'), true, 'SKILL_TAGS 兜底给 skill_res_cryo 打 defense');

    // 反射：每枚只处理 1 次、≤2 次/回合、ratio 3、0 弹药、2 次开爆发
    const shots = [
        { id: 1, state: 'flight', pos: { y: 600 } },
        { id: 2, state: 'flight', pos: { y: 580 } },
        { id: 3, state: 'flight', pos: { y: 560 } },
    ];
    const g2 = makeGame({ round: 15, enemyProjectiles: shots, ammoQueue: [{ damage: 12, multicast: 2 }] });
    const ammoBefore = JSON.stringify(g2.ammoQueue);
    const calls = [];
    g2.combat_crystalShot_reflect = (shot, opts) => { calls.push({ shotId: shot.id, opts }); return { shard: { shotId: shot.id }, resonanceGain: opts.ratio }; };
    let resonanceWrites = 0;
    g2.combat_addCrystalResonance = () => { resonanceWrites += 1; };
    armParryWindow(g2, skill('skill_alchemy_aegis', ['defense']), { skillLevel: 3 });
    const r1 = handleCrystalParry(g2, shots[0]);
    eq(r1.reflected, true, '第 1 次反射成功');
    eq(handleCrystalParry(g2, shots[0]).reason, 'already_handled', '同一枚晶石弹只处理 1 次（I9）');
    const r2 = handleCrystalParry(g2, shots[1]);
    eq(r2.burstOpened, true, '本回合反射 ≥2 发 → 开启共鸣爆发（openReflects=2）');
    eq(openResonanceBurst(g2, 'reflect'), false, '爆发每回合最多开 1 次（I7）');
    eq(handleCrystalParry(g2, shots[2]).reason, 'turn_cap', '每回合反射 ≤2 次（I11）');
    eq(calls.length, 2, '反射入口被调用 2 次');
    eq(calls[0].opts.source, 'skill', '反射 source = skill');
    eq(calls[0].opts.ratio, 3, '反射 ratio = 3（只记账）');
    eq(calls[0].opts.ammoCost, 0, '反射 0 弹药');
    eq(JSON.stringify(g2.ammoQueue), ammoBefore, '反射不消耗弹药（ammoQueue 不变）');
    eq(resonanceWrites, 0, '02 不直接写 crystalResonance（只经 03 唯一入口）');
    near(computeSkillCatalystMult(g2), 1.5, '反射开窗后 U_cat = 1 + burst 0.5 = 1.5');

    // 无窗口 / 无晶石弹
    const g3 = makeGame({ round: 15, enemyProjectiles: [{ id: 9, state: 'flight', pos: { y: 500 } }] });
    eq(handleCrystalParry(g3, g3.enemyProjectiles[0]).reason, 'no_window', '无窗口不反射');
    eq(interceptCrystalShots(g3, skill('x', [], {}, 1)).intercepted, 1, '通用拦截：无窗口也能拦截');
    g3.parryWindow = { remaining: 3, expiresAtEnemyTurnEnd: true };
    eq(handleCrystalParry(g3, g3.enemyProjectiles[0]).reason, 'already_handled', '被拦截的弹不再处理（不产资源）');
    eq(g3.parryWindow.remaining, 3, '被拦截的弹不消耗反射窗');
    eq(interceptCrystalShots(makeGame({ round: 15 }), skill('x', [], {}, 1)).intercepted, 0, '场上无晶石弹 → 0');

    // 通用拦截：按 skill.cost 数量、不产资源
    const g4 = makeGame({
        round: 15,
        enemyProjectiles: [
            { id: 11, state: 'flight', pos: { y: 600 } },
            { id: 12, state: 'telegraph', pos: { y: 520 } },
            { id: 13, state: 'flight', pos: { y: 400 } },
        ],
    });
    let resWrites = 0;
    g4.combat_crystalShot_reflect = () => { resWrites += 1; return {}; };
    const int = interceptCrystalShots(g4, skill('x', [], {}, 2));
    eq(int.intercepted, 2, '通用拦截 = skill.cost 发');
    eq(g4.enemyProjectiles.filter(p => p.state === 'dead').length, 2, '被拦截弹置 dead');
    eq(resWrites, 0, '通用拦截不产资源（不调用反射/共鸣）');

    // 爆发在 2 次出膛后关闭
    const g5 = makeGame({ round: 15 });
    openResonanceBurst(g5, 'catalyst');
    eq(g5.resonanceBurst.active, true, '爆发激活');
    eq(consumeBurstOnMuzzle(g5).shotsLeft, 1, '第 1 次出膛后剩 1');
    eq(consumeBurstOnMuzzle(g5).active, false, '第 2 次出膛后关闭');

    // 敌方回合开始 / 结束
    const g6 = makeGame({ round: 15, catalystStacks: 5 });
    g6.resonanceBurst = { active: true, shotsLeft: 2, bonus: 0.5, openedTurn: 15 };
    g6.parryWindow = { remaining: 3, expiresAtEnemyTurnEnd: true };
    onEnemyTurnStart(g6);
    eq(g6.catalystStacks, 0, '敌方回合开始清零催化层（I6）');
    eq(g6.resonanceBurst.active, false, '敌方回合开始关闭爆发');
    ok(!!g6.parryWindow, '反射窗在敌方回合开始仍在');
    onEnemyTurnEnd(g6);
    eq(g6.parryWindow, null, '敌方回合结束反射窗失效');

    // 管线内：防御技开窗 + 拦截
    const g7 = makeGame({
        round: 15,
        enemyProjectiles: [
            { id: 21, state: 'flight', pos: { y: 600 } },
            { id: 22, state: 'flight', pos: { y: 500 } },
        ],
    });
    const ctx = runSkillPipeline(g7, skill('skill_alchemy_aegis', ['defense', 'push'], {}, 2), { chamberDamage: 100 });
    ok(!!g7.parryWindow, '管线：T2 释放 defense 技能设 parryWindow');
    eq(ctx.intercepted, 2, '管线：同一次释放拦截 2 发（cost=2）');
}

// ============================================================================
// T0 逐位一致性（I10）
// ============================================================================
console.log('── I10 T0（R1–R5）──');
{
    const g = makeGame({
        round: 4,
        skillPoints: 3,
        enemies: [makeEnemy({ temp: 90, venomStacks: 5 })],
        ammoQueue: [{ damage: 12, pyro: 2, venom: 2 }],
        _activeRunewordLevels: new Map([['runeword_meltdown', 2], ['runeword_toxic_bloom', 2]]),
    });
    g.skillOverclock = { charges: 3, gainedThisRound: 2, lastGainRound: 4, jackpotRound: 4 };
    const ctx = runSkillPipeline(g, skill('skill_res_pyro', ['pyro'], { tempUp: 45 }), { chamberDamage: 100 });
    eq(ctx.tier, 0, 'R4 → T0');
    eq(ctx.overclocked, false, 'T0：不消耗超频');
    eq(ctx.ocMult, 1, 'T0：ocMult ≡ 1');
    eq(ctx.mutations.length, 0, 'T0：② 早退（无变异）');
    eq(ctx.catalystHits, 0, 'T0：④ 早退（无催化）');
    eq(ctx.catalystMult, 1, 'T0：无 cat 乘区');
    eq(ctx.params.tempUp, 45, 'T0：params 不被改写');
    eq(g.skillOverclock.charges, 3, 'T0：超频枚数不变');
    eq(g.enemies[0].temp, 90, 'T0：敌人温度不变');
    eq(g.enemies[0].venomStacks, 5, 'T0：毒层不变');

    const g2 = makeGame({ round: 4, pinboardSpChargeBank: 2.0 });
    const start = onSkillRoundStart(g2);
    eq(start.overclockGained, 0, 'T0：银行开局不兑换');
    near(g2.pinboardSpChargeBank, 2.0, 'T0：银行保留');
    eq(addOverclock(g2, 2, 'bank').gained, 0, 'T0：addOverclock 不发放');

    // enabled=false 回滚
    const g3 = makeGame({ round: 30, skillSynergy: { enabled: false } });
    const ctx3 = runSkillPipeline(g3, skill('skill_res_pyro', ['pyro'], { tempUp: 45 }), { chamberDamage: 100 });
    eq(ctx3.inert, true, 'enabled=false → 管线惰性');
    eq(ctx3.catalystMult, 1, 'enabled=false → U_cat 1');
    eq(g3.skillCatalystMult, 1, 'enabled=false → game.skillCatalystMult = 1');
}

// ============================================================================
// 汇总
// ============================================================================
console.log(`\n✅ validate_v154_skill_synergy: ${passed} assertions PASSED`);
