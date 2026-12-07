/**
 * tests/validate_v154_cat_reachability.mjs — `cat` 层生产方可达性（05 C.4 N8 / 02 §13 R2-B）
 *
 * 核心主张：`U_cat` 的 typ / deep 档**不是注入的**，而是由真实经济推出来的。
 *   - SP：回合开局 +1，命中/发射/元素反应经 `grantSkillCharge` 走真实充能曲线；
 *   - 超频：只经 `onSkillRoundStart`（钉盘银行兑换）+ `onJackpot`（每回合首个大奖）+ SP 满溢出；
 *   - 催化层：只由 `runSkillPipeline` 的 ④ 段（真实引爆催化命中）累加；
 *   - `U_cat`：只由 `computeSkillCatalystMult` / 出膛快照 `game.skillCatalystMult` 读取。
 * 本文件**从不**写 `game.catalystStacks` / `game.skillCatalystMult` / `skillOverclock.charges`。
 *
 * 战场元素状态（哪些敌人过热/冻结/中毒）由**子弹流**在两次释放之间重新施加，
 * 这是生产端供给（弹药元素层数），不是乘区注入；深度挂 R15/R30/R60/R100。
 *
 * 断言（02 §13）：typ ≥ 2.1；deep ≥ 2.5（R10–19）/ ≥ 3.6（R20+）；
 * 且相对 `uCapByTier` 的填充率 typ ≥ 0.50、deep ≥ 0.85（= 03 的 fill 假设可被真实经济兑现）。
 *
 * 运行：node tests/validate_v154_cat_reachability.mjs
 */
import assert from 'node:assert/strict';

// ── 无头最小 DOM 桩 ──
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
                width: 32, height: 32, getContext: () => null, toDataURL: () => '',
                style: {}, dataset: {},
                classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                addEventListener() {}, appendChild() {}, remove() {},
                querySelector: () => null, querySelectorAll: () => [],
            };
        },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { appendChild() {} },
    };
}

const SY = await import('../src/combat/skill_synergy.js');
const {
    runSkillPipeline,
    getSkillSynergyTier,
    computeSkillCatalystMult,
    computeSkillCatalystBreakdown,
    getSkillSynergyConfig,
    getCatalystUpc,
    addSpChargeBank,
    onJackpot,
    onSkillRoundStart,
    onEnemyTurnStart,
    onEnemyTurnEnd,
    grantSkillCharge,
    consumeBurstOnMuzzle,
} = SY;

let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg); passed += 1; }
function eq(actual, expected, msg) { assert.equal(actual, expected, `${msg}: expected ${expected}, got ${actual}`); passed += 1; }
function ge(actual, expected, msg) {
    assert.ok(actual >= expected - 1e-9, `${msg}: expected ≥ ${expected}, got ${actual}`);
    passed += 1;
}

// ── 各深度的真实供给参数（与 02 §6.3 的 S 口径一致：5/6 发每回合）──
// ledgerSpCharge = 单次研磨的 spCharge（01 §5.2：落靶全倒 0.30 + 大奖入槽 0.25 + 23 次蘑菇/弹击 0.46 ≈ 1.01）
// jackpotChance = 该深度「每回合首个大奖」的稳定发生率（落靶银行每回合可完成 1 次）
const DEPTH_PROFILE = {
    15: { shots: 4, hitsPerShot: 2, reactions: 1, ledgerSpCharge: 0.6, jackpotChance: 0.5, maxSP: 3 },
    30: { shots: 5, hitsPerShot: 2, reactions: 1, ledgerSpCharge: 1.0, jackpotChance: 0.9, maxSP: 3 },
    60: { shots: 6, hitsPerShot: 2, reactions: 2, ledgerSpCharge: 1.2, jackpotChance: 1.0, maxSP: 3 },
    100: { shots: 6, hitsPerShot: 2, reactions: 2, ledgerSpCharge: 1.2, jackpotChance: 1.0, maxSP: 3 },
};

// ── 构筑：low / typ / deep ──
// forms 由炮膛弹元素层数决定（02 §6.1 的生产方判定），不是直接写 U。
const BUILDS = {
    low: {
        label: 'low（从不用技能）',
        castsPerTurn: 0,
        recipe: { damage: 30, pyro: 6 },
        hotEnemies: 2,
        frozenEnemies: 0,
        casts: [],
    },
    typ: {
        label: 'typ（每回合 1 次超频释放，2 形态）',
        castsPerTurn: 1,
        recipe: { damage: 40, pyro: 6, venom: 6 },
        hotEnemies: 2,
        frozenEnemies: 2,
        casts: [
            { id: 'skill_res_pyro', tags: ['pyro', 'aoe', 'detonate'], cost: 2, params: { tempUp: 45 } },
        ],
    },
    deep: {
        label: 'deep（每回合 2 次超频释放，3 形态）',
        castsPerTurn: 2,
        recipe: { damage: 60, pyro: 6, cryo: 6, venom: 6 },
        hotEnemies: 2,
        frozenEnemies: 2,
        casts: [
            { id: 'skill_overload_chamber', tags: ['ammo'], cost: 1, params: { damageFlat: 1 } },
            { id: 'skill_res_pyro', tags: ['pyro', 'aoe', 'detonate'], cost: 2, params: { tempUp: 45 } },
        ],
    },
};

function makeEnemy(role) {
    return {
        active: true,
        hp: 1e9,
        maxHp: 1e9,
        temp: 0,
        venomStacks: 0,
        frozenTurns: 0,
        role,
        takeDamage(amount) {
            const before = this.hp;
            this.hp = Math.max(1, before - Math.max(0, amount));
            return { hpDamage: before - this.hp, killed: false };
        },
    };
}

/**
 * 单局 200 回合驱动器。`game.round` 固定为被测深度（该档的稳态窗口），
 * 其余一切经真实入口推进。
 */
function drive200Turns({ depth, build, seed = 20261207 }) {
    const profile = DEPTH_PROFILE[depth];
    const cfg = getSkillSynergyConfig({});
    let rngState = (seed + depth * 7919) >>> 0;
    const rng = () => {
        rngState = (rngState + 0x6d2b79f5) >>> 0;
        let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const enemies = [];
    for (let i = 0; i < build.hotEnemies; i++) enemies.push(makeEnemy('hot'));
    for (let i = 0; i < build.frozenEnemies; i++) enemies.push(makeEnemy('frozen'));

    const game = {
        round: depth,
        slotCount: 2,
        skillPoints: profile.maxSP,
        maxSkillPoints: profile.maxSP,
        skillChargeActualValue: 0,
        skillOverclock: { charges: 0, gainedThisRound: 0, lastGainRound: 0, jackpotRound: -1 },
        catalystStacks: 0,
        resonanceBurst: { active: false, shotsLeft: 0, bonus: 0, openedTurn: -1 },
        skillTurnState: { turnId: 0, overclockedCasts: 0, reflectsThisTurn: 0, burstOpened: false },
        parryWindow: null,
        pinboardSpChargeBank: 0,
        bossDefeatedLog: [],
        enemyProjectiles: [],
        ammoQueue: [build.recipe],
        enemies,
        _activeRunewordLevels: new Map(),
        _skillCastSeq: 0,
        _skillSynergyLock: false,
        roundDamage: 0,
        combat_recordDamage(amount) { this.roundDamage += amount; },
    };

    // 子弹流把元素载荷重新打到对应角色的敌人身上（生产端状态供给）
    const refreshBoard = () => {
        for (const enemy of enemies) {
            if (enemy.role === 'hot') { enemy.temp = 80; }
            else if (enemy.role === 'frozen') { enemy.temp = -60; enemy.frozenTurns = 60; }
            enemy.venomStacks = Math.max(enemy.venomStacks, 10);
        }
    };

    const stats = {
        depth,
        build: build.label,
        maxU: 0,
        maxStack: 0,
        maxCharges: 0,
        maxSP: 0,
        minSP: profile.maxSP,
        casts: 0,
        overclockedCasts: 0,
        skippedCasts: 0,
        burstOpens: 0,
        muzzleSamples: 0,
        capViolations: 0,
        spViolations: 0,
        tier: getSkillSynergyTier(game),
    };

    for (let turn = 1; turn <= 200; turn++) {
        game.round = depth;                              // 稳态窗口：该档深度
        onSkillRoundStart(game);                         // 回合态清零 + 银行兑换（真实入口）

        // 回合开局 SP +1（game_system 既有行为）
        game.skillPoints = Math.min(profile.maxSP, game.skillPoints + 1);

        // 钉盘账本结算 → 银行（01 侧只写银行）
        addSpChargeBank(game, profile.ledgerSpCharge);

        // 每回合首个大奖 → +1 超频（02 §4.2 来源 C）
        if (build.castsPerTurn > 0 && rng() < profile.jackpotChance) onJackpot(game, { n: 1 });

        // ── 释放阶段：SP 不够就诚实跳过（不注入资源）──
        for (let c = 0; c < build.castsPerTurn; c++) {
            const meta = build.casts[c % build.casts.length];
            if (game.skillPoints < meta.cost) { stats.skippedCasts += 1; break; }
            game.skillPoints -= meta.cost;               // combat_activateSkill 的扣费
            refreshBoard();
            const beforeBurst = game.resonanceBurst.active;
            const ctx = runSkillPipeline(game, meta, { chamberDamage: 200 + depth * 10 });
            assert.equal(ctx.ok, true, `cast failed at R${depth}: ${ctx.reason}`);
            stats.casts += 1;
            if (ctx.overclocked) stats.overclockedCasts += 1;
            if (!beforeBurst && game.resonanceBurst.active) stats.burstOpens += 1;
        }

        // ── 射击阶段：充能 + 出膛快照 ──
        for (let s = 0; s < profile.shots; s++) {
            const gain = 0.25 + profile.hitsPerShot * 0.05;   // 发射 0.25 + 每命中 0.05
            grantSkillCharge(game, gain);
            consumeBurstOnMuzzle(game);                       // 出膛计数（与 cat 快照同一时刻）
            const snapshot = game.skillCatalystMult;           // 03 出膛时读到的 cat 层上游值
            const recompute = computeSkillCatalystMult(game);
            eq(snapshot, recompute, `R${depth} 出膛快照必须等于 computeSkillCatalystMult`);
            stats.maxU = Math.max(stats.maxU, Number(snapshot) || 1);
            stats.muzzleSamples += 1;
        }
        // 元素反应充能（02 §4.2 / config.gameplay.skillChargeReactionGain 0.35）
        grantSkillCharge(game, profile.reactions * 0.35);

        stats.maxStack = Math.max(stats.maxStack, game.catalystStacks);
        stats.maxCharges = Math.max(stats.maxCharges, game.skillOverclock.charges);
        stats.maxSP = Math.max(stats.maxSP, game.skillPoints);
        stats.minSP = Math.min(stats.minSP, game.skillPoints);
        if (game.skillOverclock.charges > cfg.overclock.capByTier[getSkillSynergyTier(game)]) stats.capViolations += 1;
        if (game.skillPoints < 0 || game.skillPoints > profile.maxSP) stats.spViolations += 1;

        onEnemyTurnStart(game);                            // 催化层清零 + 爆发关闭
        onEnemyTurnEnd(game);                              // 反射窗失效
    }

    stats.finalBreakdown = computeSkillCatalystBreakdown(game);
    stats.upc = getCatalystUpc(depth);
    stats.uCap = cfg.catalyst.uCapByTier[getSkillSynergyTier(game)];
    stats.fill = (stats.maxU - 1) / Math.max(1e-9, stats.uCap - 1);
    return stats;
}

const results = {};
for (const depth of [15, 30, 60, 100]) {
    for (const key of ['low', 'typ', 'deep']) {
        results[`${key}@R${depth}`] = drive200Turns({ depth, build: BUILDS[key] });
    }
}

// ============================================================================
// 打印 + 断言
// ============================================================================
console.log('\n深度  构筑  阶位  maxU  fill   maxStack  maxOC  casts/skip  burst  tierCap  Upc_cat');
console.log('─'.repeat(96));
for (const key of Object.keys(results)) {
    const r = results[key];
    console.log(
        `R${String(r.depth).padEnd(4)}${r.build.split('（')[0].padEnd(7)}T${r.tier}    ` +
        `${r.maxU.toFixed(2)}  ${r.fill.toFixed(2)}   ${String(r.maxStack).padEnd(9)}${String(r.maxCharges).padEnd(7)}` +
        `${String(r.casts).padStart(4)}/${String(r.skippedCasts).padEnd(8)}${String(r.burstOpens).padEnd(7)}` +
        `${String(r.uCap).padEnd(9)}${r.upc}    OC释放 ${r.overclockedCasts}/${r.casts}`
    );
}

console.log('\n断言：');
// ── low：从不投入 → 不产生乘区（不惩罚不投入）──
for (const depth of [15, 30, 60, 100]) {
    const r = results[`low@R${depth}`];
    eq(r.maxU, 1, `R${depth} low：maxU = 1（不投入不产生乘区）`);
    eq(r.maxStack, 0, `R${depth} low：催化层恒 0`);
    eq(r.casts, 0, `R${depth} low：不释放技能`);
}

// ── typ：1 次超频释放 × 2 形态 → 2.1（R10–19 被 Upc 2.5 允许）──
for (const depth of [15, 30, 60, 100]) {
    const r = results[`typ@R${depth}`];
    ge(r.maxU, 2.1, `R${depth} typ：maxU ≥ 2.1（02 §13 阈值）`);
    ge(r.fill, 0.5, `R${depth} typ：填充率 ≥ 0.50（= 03 fill 假设）`);
    ge(r.casts, 150, `R${depth} typ：200 回合里至少 150 次真实释放（SP 经济成立）`);
    ge(r.burstOpens, 50, `R${depth} typ：共鸣爆发可被反复开启`);
    eq(r.capViolations, 0, `R${depth} typ：超频从不越过 capByTier（I5）`);
    eq(r.spViolations, 0, `R${depth} typ：SP 从不越界/变负`);
}

// ── deep：2 次超频释放 × 3 形态 → 2.5（R15）/ 3.6（R30+）──
ge(results['deep@R15'].maxU, 2.5, 'R15 deep：maxU ≥ 2.5（Upc_cat 2.5 顶满）');
for (const depth of [30, 60, 100]) {
    const r = results[`deep@R${depth}`];
    ge(r.maxU, 3.6, `R${depth} deep：maxU ≥ 3.6（03 的 deep fill 假设）`);
    ge(r.fill, 0.85, `R${depth} deep：填充率 ≥ 0.85`);
    ge(r.maxStack, 8, `R${depth} deep：催化层至少累计 8（2 次释放 × 3 形态 + 超频加成）`);
    ge(r.casts, 180, `R${depth} deep：200 回合里至少 180 次真实释放`);
    eq(r.capViolations, 0, `R${depth} deep：超频从不越过 capByTier（I5）`);
    eq(r.spViolations, 0, `R${depth} deep：SP 从不越界/变负`);
}

// ── 档位上限（生产方永远不越 05 §A.4 的 cat Upc）──
for (const depth of [15, 30, 60, 100]) {
    const r = results[`deep@R${depth}`];
    ok(r.maxU <= r.upc + 1e-9, `R${depth} deep：maxU ≤ Upc_cat(${depth}) = ${r.upc}`);
    ok(r.maxU <= r.uCap + 1e-9, `R${depth} deep：maxU ≤ uCapByTier = ${r.uCap}`);
    eq(r.finalBreakdown.u, computeSkillCatalystMult({ round: depth, catalystStacks: 0 }), `R${depth}：敌方回合清算后 U_cat 回到 1`);
}

// ── 单调：同深度 deep ≥ typ ≥ low ──
for (const depth of [15, 30, 60, 100]) {
    ok(results[`deep@R${depth}`].maxU >= results[`typ@R${depth}`].maxU - 1e-9, `R${depth}：deep ≥ typ`);
    ok(results[`typ@R${depth}`].maxU >= results[`low@R${depth}`].maxU - 1e-9, `R${depth}：typ ≥ low`);
}

console.log(`\n✅ validate_v154_cat_reachability: ${passed} assertions PASSED（无注入 U；真实 SP/超频/银行 200 回合驱动）`);
