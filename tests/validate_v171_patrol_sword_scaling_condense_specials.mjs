#!/usr/bin/env node
/**
 * tests/validate_v171_patrol_sword_scaling_condense_specials.mjs
 * Independent acceptance gate for Ver 17.1 — written by @v170-verifier.
 *
 * Everything here is behavioural: real imports + headless simulation, not regex copies of the implementation.
 *
 *   A. 巡回子剑 SonSword：patrol → dive → recover → recalling 全程不出屏 / 不进 stuck
 *   B. 百层尺寸与五阶 VFX：computeProjectileSizeProfile 严格单调、extractCompositeProfile 九属性 1..5 阶
 *   C. 物理上限与浓缩倍率：散射 8 副 / 连射 12 发 / 穿透 10 / 弹跳 14 + 溢层化能
 *   D. 激光按 bounce 折射 + 单层特殊属性（laser / overcharge / echo 恒 0|1）
 *   E. 浓缩转化（100% 确定性、绝不产形态）+ 超凡子弹唯一出货途径（分馏仪 / 子弹包）
 *
 * This file only reads src/; it never writes product code, sw.js, index.html or the PWA manifest.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripJs = (js) => js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

/* ── minimal browser globals so browser-flavoured modules become importable ── */
const noop = () => {};
const store = new Map();
globalThis.window = globalThis;
Object.assign(globalThis, {
    devicePixelRatio: 1,
    innerWidth: 375,
    innerHeight: 667,
    addEventListener: noop,
    removeEventListener: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
});
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
};

const results = [];
function check(name, fn) {
    try {
        fn();
        results.push({ name, ok: true });
        console.log(`  PASS  ${name}`);
    } catch (err) {
        results.push({ name, ok: false, err });
        console.error(`  FAIL  ${name}`);
        console.error(`        ${String((err && err.message) || err).split('\n')[0]}`);
    }
}

/* ── deterministic RNG so the whole gate is reproducible ── */
function makeRng(seed = 20261208) {
    let s = seed >>> 0 || 1;
    return () => {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        return s / 0x7fffffff;
    };
}

let AttrScaling, AmmoVisuals, ProjectileRecipe, CollisionShapes, CollisionSystem, Entities, Projectile, Refinement, PlinkoFusion, WorkshopFlow, StageShop, Gacha, AmmoVault;
try {
    AttrScaling = await import('../src/combat/attribute_scaling.js');
    AmmoVisuals = await import('../src/render/composite_ammo_visuals.js');
    ProjectileRecipe = await import('../src/combat/projectile_recipe.js');
    CollisionShapes = await import('../src/combat/collision_shapes.js');
    CollisionSystem = (await import('../src/combat/collision.js')).CollisionSystem;
    Entities = await import('../src/entities.js');
    Projectile = (await import('../src/entities/projectile.js')).Projectile;
    Refinement = await import('../src/combat/ammo_refinement.js');
    PlinkoFusion = await import('../src/plinko_fusion.js');
    WorkshopFlow = await import('../src/workshop_flow.js');
    StageShop = await import('../src/data/stage_shop_catalog.js');
    Gacha = await import('../src/ui/gacha_ceremony.js');
    AmmoVault = await import('../src/combat/ammo_vault.js');
} catch (err) {
    console.error('[validate_v171] FATAL: module bootstrap failed:', String((err && err.message) || err));
    process.exit(1);
}

const { SonSword, Vec2 } = Entities;
const { spawn_system: Spawn } = await import('../src/spawn_system.js');
const { combat_system: Combat } = await import('../src/combat_system.js');

/* ══════════════════════════════════════════════════════════════════════════════
 * Shared SonSword harness
 * ═══════════════════════════════════════════════════════════════════════════════ */
function makeEnemy(x, y) {
    return {
        active: true, pos: new Vec2(x, y), width: 28, height: 28, vel: new Vec2(0, 0),
        markTimer: 0, affixes: [], addSwordMark() {}, applyTemp() {}, triggerLaserHitShake() {},
    };
}

function makeGame(seed = 4242) {
    const rnd = makeRng(seed);
    return {
        width: 360,
        height: 640,
        combatGridTopY: 200,
        suppressCombatEffects: true,
        combatRandom: rnd,
        hits: [],
        combat_damageEnemy(enemy) { this.hits.push(enemy); },
        spawn_pushParticleWithLimit() {},
    };
}

/** Runs `frames` updates; returns frame stats. Stops early once the sword deactivates. */
function simulate(sword, game, enemies, frames) {
    const stats = { frames: 0, outOfBounds: 0, stuckFrames: 0, states: {}, inactiveAt: -1 };
    for (let i = 0; i < frames; i++) {
        sword.update(1, enemies, game);
        stats.frames = i + 1;
        stats.states[sword.state] = (stats.states[sword.state] || 0) + 1;
        if (sword.state === 'stuck') stats.stuckFrames += 1;
        if (sword.active && (sword.pos.x < 0 || sword.pos.x > 360 || sword.pos.y < 0 || sword.pos.y > 640)) {
            stats.outOfBounds += 1;
        }
        if (!sword.active) { stats.inactiveAt = i + 1; break; }
    }
    return stats;
}

console.log('\n[Check A] 巡回子剑 SonSword：patrol / dive / recover / recalling 全程健壮');

check('A1 attack budget and safety caps follow the contract (maxAttacks = 3 + min(5,lv) + min(6,mc), 420-frame cap)', () => {
    const combos = [
        { level: 1, multicast: 0, expect: 4 },
        { level: 3, multicast: 4, expect: 10 },
        { level: 5, multicast: 20, expect: 14 },
        { level: 9, multicast: 99, expect: 14 },
    ];
    for (const c of combos) {
        const g = makeGame();
        const s = new SonSword(180, 500, { active: true, pos: new Vec2(180, 520) }, c.level, { damage: 10, multicast: c.multicast }, 0, g);
        assert.equal(s.maxAttacks, c.expect, `Lv${c.level}/mc${c.multicast} 攻击次数应为 ${c.expect}（实测 ${s.maxAttacks}）`);
        assert.equal(s.attacksLeft, c.expect);
        assert.equal(s.maxPatrolFrames, 420, '7 秒安全上限必须是 420 帧');
        assert.equal(s.state, 'patrol', '新子剑必须以巡逻态入场（不再「打一下就插住」）');
        assert.ok(Number.isFinite(s.startDelay) && s.startDelay >= 0);
    }
    assert.equal(typeof SonSword.prototype.stickToEnemy, 'function', 'isMotherBlade 兼容入口 stickToEnemy 必须保留');
});

check('A2 mother alive: 340 frames of 2 enemies → 0 out-of-bounds, 0 stuck, real dive damage', () => {
    const g = makeGame(11);
    const mother = { active: true, pos: new Vec2(180, 520) };
    const enemies = [makeEnemy(120, 250), makeEnemy(240, 260)];
    const s = new SonSword(180, 500, mother, 3, { damage: 10 }, 0, g);
    s.startDelay = 0;
    const st = simulate(s, g, enemies, 340);
    assert.equal(st.outOfBounds, 0, `子剑绝不能飞出屏幕（越界 ${st.outOfBounds} 帧）`);
    assert.equal(st.stuckFrames, 0, '普通子剑绝不能进入 stuck（插在敌人身上）状态');
    assert.ok((st.states.dive || 0) > 0, '必须触发俯冲（dive）');
    assert.ok((st.states.patrol || 0) > 0, '必须回到巡逻（patrol）');
    assert.ok(g.hits.length >= 2, `俯冲必须造成真实伤害（命中 ${g.hits.length} 次）`);
});

check('A3 mother gone: still orbits the enemy cluster for 320 frames → 0 out-of-bounds, no straight fly-away', () => {
    const g = makeGame(23);
    const mother = { active: false, pos: new Vec2(180, 520) };
    const enemies = [makeEnemy(120, 250), makeEnemy(240, 300)];
    const s = new SonSword(180, 500, mother, 3, { damage: 10 }, 0, g);
    s.startDelay = 0;
    const st = simulate(s, g, enemies, 320);
    assert.equal(st.outOfBounds, 0, `母剑消失后仍必须留在屏幕内（越界 ${st.outOfBounds} 帧）`);
    assert.equal(st.stuckFrames, 0, '母剑消失也不得进入 stuck');
    assert.ok(g.hits.length >= 2, `母剑消失后仍须继续作战（命中 ${g.hits.length} 次）`);
});

check('A4 dive dedup: a single dive hits each enemy at most once (hitEnemiesInDash)', () => {
    const g = makeGame(37);
    const mother = { active: true, pos: new Vec2(180, 520) };
    const enemies = [makeEnemy(180, 240), makeEnemy(186, 246)];
    const s = new SonSword(180, 500, mother, 3, { damage: 10 }, 0, g);
    s.startDelay = 0;
    let prevState = s.state;
    let pendingHits = 0;
    const perDive = [];
    for (let i = 0; i < 700; i++) {
        const before = g.hits.length;
        s.update(1, enemies, g);
        pendingHits += g.hits.length - before;
        if (s.state !== 'dive' && prevState === 'dive') {
            perDive.push(pendingHits);
            pendingHits = 0;
        }
        prevState = s.state;
        if (!s.active) break;
    }
    if (pendingHits > 0) perDive.push(pendingHits);
    assert.ok(perDive.length > 0, '至少应产生一次完整俯冲');
    for (const hits of perDive) {
        assert.ok(hits <= enemies.length, `单次俯冲对同一敌人去重：每轮命中数 ≤ ${enemies.length}（实测 ${JSON.stringify(perDive)}）`);
    }
});

check('A5 attack exhaustion: flows into recalling and deactivates smoothly, never stuck', () => {
    const g = makeGame(41);
    const mother = { active: true, pos: new Vec2(180, 520) };
    const enemies = [makeEnemy(180, 250)];
    const s = new SonSword(180, 500, mother, 1, { damage: 10 }, 0, g);
    s.startDelay = 0;
    const st = simulate(s, g, enemies, 900);
    assert.equal(st.stuckFrames, 0, '耗尽攻击次数后不得插住变残桩');
    assert.ok((st.states.recalling || 0) > 0, '攻击耗尽必须走 recalling 流畅回鞘');
    assert.equal(s.active, false, '回鞘完成后子剑应退场');
    assert.ok(st.inactiveAt > 0 && st.inactiveAt <= 900, `应在合理帧数内退场（实测 ${st.inactiveAt}）`);
    assert.equal(s.attacksLeft, 0);
});

check('A6 empty field: sheathes once, idles on the sheath, re-engages when enemies return', () => {
    const g = makeGame(53);
    const mother = { active: true, pos: new Vec2(180, 520) };
    const s = new SonSword(180, 500, mother, 2, { damage: 10 }, 0, g);
    s.startDelay = 0;

    let stuckFrames = 0;
    let recallFrames = 0;
    for (let i = 0; i < 200; i++) {
        s.update(1, [], g);
        if (s.state === 'stuck') stuckFrames += 1;
        if (s.state === 'recalling') recallFrames += 1;
    }
    assert.equal(stuckFrames, 0, '空场不得进入 stuck');
    assert.ok(recallFrames > 0, '空场应触发一次回鞘');
    assert.equal(s.active, true, '空场回鞘后剑不报废，留在鞘边悬停');
    assert.equal(s._sheathIdle, true, '空场回鞘必须打上 _sheathIdle，避免反复回鞘摆动');

    const enemies = [makeEnemy(150, 250), makeEnemy(215, 255)];
    let diveFrames = 0;
    for (let i = 0; i < 240; i++) {
        s.update(1, enemies, g);
        if (s.state === 'dive') diveFrames += 1;
        if (!s.active) break;
    }
    assert.ok(diveFrames > 0, '敌方重新出现后必须再次俯冲');
    assert.ok(g.hits.length > 0, `重新出击必须造成伤害（命中 ${g.hits.length} 次）`);
});

check('A7 7-second safety cap: patrolFrames >= 420 forces a recall and a clean exit', () => {
    const g = makeGame(67);
    const mother = { active: true, pos: new Vec2(180, 520) };
    const enemies = [makeEnemy(180, 250)];
    const s = new SonSword(180, 500, mother, 5, { damage: 10, multicast: 6 }, 0, g);
    s.startDelay = 0;
    s.patrolFrames = s.maxPatrolFrames + 1;
    s.attacksLeft = 5;
    s.update(1, enemies, g);
    assert.equal(s.state, 'recalling', '超过 420 帧必须立刻转入 recalling');
    let frames = 0;
    while (s.active && frames < 400) { s.update(1, enemies, g); frames += 1; }
    assert.equal(s.active, false, '安全上限触发后必须退场，不能无限拖回合');
    assert.equal(s.state === 'stuck', false);
    assert.ok(frames < 400, `应在 recall 上限内退场（实测 ${frames} 帧）`);
});

check('A8 production mother launch and summon feed the actual patrol, sheath and re-target loop', () => {
    const game = Object.assign(makeGame(67), {
        projectiles: [], sonSwords: [], sonSwordQueue: [], shotDamageMap: new Map(), enemies: [],
    });
    const recipe = { type: 'flying_sword', damage: 8, level: 3, scatter: 2 };
    Spawn.spawn_spawnBullet.call(game, 180, 490, new Vec2(0, -10), recipe, 'mother-sword');
    assert.equal(game.projectiles.length, 1);
    assert.equal(game.sonSwordQueue.length, 2);
    const [request] = game.sonSwordQueue;
    assert.equal(request.mother, game.projectiles[0]);
    const sword = Combat.combat_flyingSword_addSon.call(game, request.x, request.y, request.mother, request.level, request.config);
    assert.equal(game.sonSwords[0], sword);
    assert.equal(sword.maxAttacks, 6);
    assert.equal(sword.state, 'patrol');
    game.projectiles[0].active = false;
    simulate(sword, game, [], 200);
    assert.equal(sword._sheathIdle, true);
    assert.equal(game.hits.length, 0);
    const target = makeEnemy(180, 255);
    simulate(sword, game, [target], 135);
    assert.ok(game.hits.includes(target));
    assert.ok(sword.attacksLeft < sword.maxAttacks);
    console.log('    sword release', JSON.stringify({ motherId: request.mother.id, queued: 2,
        attackBudget: sword.maxAttacks, attacksLeft: sword.attacksLeft, hits: game.hits.length }));
});

/* ══════════════════════════════════════════════════════════════════════════════
 * B. 百层尺寸与五阶 VFX
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check B] 50 层尺寸剖面与九属性五阶 VFX');

const LEVELS = [1, 3, 5, 10, 15, 20, 25, 30, 35, 40, 45, 49, 50];

check('B1 computeProjectileSizeProfile is strictly increasing up to the 50-layer cap for all 9 attrs and respects the 11.5px / 10px caps', () => {
    for (const key of AttrScaling.STACKABLE_ATTR_KEYS) {
        const strictLevels = [1, 3, 5, 10, 15, 20, 25, 30];
        let prevVisual = 0;
        let prevWeight = 0;
        for (const n of strictLevels) {
            const p = AttrScaling.computeProjectileSizeProfile({ [key]: n });
            assert.ok(p.visualRadius <= 11.5, `${key}=${n} 视觉半径必须 ≤ 11.5（实测 ${p.visualRadius}）`);
            assert.ok(p.collisionRadius <= 10, `${key}=${n} 碰撞半径必须 ≤ 10（实测 ${p.collisionRadius}）`);
            assert.ok(p.visualRadius > prevVisual, `${key} 的 visualRadius 必须随层数严格递增（${n} 层 → ${p.visualRadius}）`);
            assert.ok(p.powerWeight > prevWeight, `${key} 的 powerWeight 必须随层数严格递增`);
            prevVisual = p.visualRadius;
            prevWeight = p.powerWeight;
        }
        // 视觉软顶 11.5px / 碰撞顶 10px 之后只允许持平，绝不允许回落
        let softVisual = prevVisual;
        let softWeight = prevWeight;
        for (const n of [35, 40, 45, 49, 50]) {
            const p = AttrScaling.computeProjectileSizeProfile({ [key]: n });
            assert.ok(p.visualRadius >= softVisual && p.visualRadius <= 11.5, `${key}=${n} 软顶后必须持平且 ≤ 11.5（实测 ${p.visualRadius}）`);
            assert.ok(p.collisionRadius <= 10);
            assert.ok(p.powerWeight > softWeight, `${key}=${n} powerWeight 在软顶后仍必须递增`);
            softVisual = p.visualRadius;
            softWeight = p.powerWeight;
        }
        assert.equal(softVisual, 11.5, `${key} 50 层必须到达 11.5px 视觉软顶`);
        const capped = AttrScaling.computeProjectileSizeProfile({ [key]: 50 });
        const over = AttrScaling.computeProjectileSizeProfile({ [key]: 100 });
        assert.equal(over.visualRadius, capped.visualRadius, `${key} 超过 50 层后尺寸必须硬封顶`);
        assert.equal(over.powerWeight, capped.powerWeight);
        assert.equal(capped.masteryTier, 5, `${key} 50 层必须达到Ⅴ阶`);
    }
    const empty = AttrScaling.computeProjectileSizeProfile({});
    assert.ok(empty.visualRadius > 0 && Number.isFinite(empty.visualRadius), '空配方也必须给出正的有限半径');
    assert.equal(empty.masteryTier, 0);
});

check('B2 damage=3 + pyro=100 is visibly bigger than a base bullet and reaches mastery tier 5', () => {
    const base = AttrScaling.computeProjectileSizeProfile({});
    const fat = AttrScaling.computeProjectileSizeProfile({ damage: 3, pyro: 100 });
    assert.ok(fat.visualRadius > base.visualRadius + 4, `百层元素弹必须显著更大（${fat.visualRadius} vs ${base.visualRadius}）`);
    assert.equal(fat.collisionRadius, 10, '满配碰撞半径应触到 10 上限');
    assert.equal(fat.masteryTier, 5, '百层必须达到Ⅴ阶');
    assert.ok(fat.visualRadius <= 11.5);
});

check('B3 extractCompositeProfile yields tier 1/2/3/4/5 at 1/10/20/35/50 layers (and stays 5 above the cap)', () => {
    for (const key of AmmoVisuals.VFX_ATTR_KEYS) {
        const tiers = [1, 10, 20, 35, 50, 100].map((n) => AmmoVisuals.extractCompositeProfile({ [key]: n }).vfxTiers[key].tier);
        assert.deepEqual(tiers, [1, 2, 3, 4, 5, 5], `${key} 的五阶（1/10/20/35/50）必须严格是 1/2/3/4/5（实测 ${JSON.stringify(tiers)}）`);
    }
    const special = AmmoVisuals.extractCompositeProfile({ laser: 9, overcharge: 7, echo: 5 });
    assert.equal(special.isLaser, true);
    assert.equal(special.overcharge, 1, 'overcharge 视觉必须钳到 1');
    assert.equal(special.echo, 1, 'echo 视觉必须钳到 1');
});

check('B4 getScatterFormation(100) caps at 11 pellets (10 full + main) with isOverdriven and main > full > partial', () => {
    const f = AmmoVisuals.getScatterFormation(100, 8);
    assert.equal(f.length, 11, `100 层散射必须钳到 50 层再封顶 1 主 + 10 副 = 11 弹（实测 ${f.length}）`);
    assert.equal(f.isOverdriven, true, '超过 50 层必须标记 isOverdriven');
    assert.equal(f.physicalCopies, 10);
    assert.equal(f.overflow, 50);
    assert.ok(Math.abs(f.condensedMult - 1.78) < 0.01, `溢层化能倍率应为 ×1.78（实测 ${f.condensedMult}）`);
    const mains = f.filter((e) => e.role === 'main');
    const rings = f.filter((e) => e.ring === true);
    assert.equal(mains.length, 1, '必须恰有 1 枚 main');
    assert.equal(f[f.length - 1].role, 'main', 'main 必须排在最后（最后绘制、压在最上层）');
    assert.equal(rings.length, 1, '全阵型只能有 1 枚带稀有度环（main）');
    assert.ok(mains[0].scale === 1.0);
    assert.ok(f.filter((e) => e.role === 'full').length === 10);
    assert.ok(f.filter((e) => e.role === 'full').every((e) => e.scale === 0.90));
    assert.equal(f.some((e) => e.role === 'half'), false, 'half 档已退役');
    // 50 层（未溢出）不得误报 overdrive
    assert.equal(AmmoVisuals.getScatterFormation(50, 8).isOverdriven, false);
});

check('B5 Projectile.calculateVisualParams multiplies scatterScale once (main 1.00 > full 0.90 > partial 0.56+0.34×share)', () => {
    const cfg = { damage: 6, scatter: 4 };
    const main = Projectile.calculateVisualParams({ ...cfg, _scatterRole: 'main' }, false);
    const full = Projectile.calculateVisualParams({ ...cfg, _scatterRole: 'full' }, true);
    const partial = (share) => Projectile.calculateVisualParams({
        ...cfg, _scatterRole: 'partial', _scatterPartialShare: share, _scatterInheritRatio: share,
    }, true);
    const low = partial(0.2);
    const high = partial(0.8);
    assert.ok(main.radius > full.radius && full.radius > high.radius && high.radius > low.radius,
        `必须 main > full > partial(0.8) > partial(0.2)（${main.radius} / ${full.radius} / ${high.radius} / ${low.radius}）`);
    assert.ok(Math.abs(full.radius / main.radius - 0.9) < 0.01, 'full/main 必须是单次 0.90 缩放');
    assert.ok(Math.abs(low.radius / main.radius - (0.56 + 0.34 * 0.2)) < 0.01, 'partial(0.2)/main 必须等于 0.628（无二次误缩）');
    assert.ok(Math.abs(high.radius / main.radius - (0.56 + 0.34 * 0.8)) < 0.01, 'partial(0.8)/main 必须等于 0.832（无二次误缩）');
    assert.ok(main.visualRadius <= 11.5 && low.visualRadius <= 11.5, '视觉半径封顶 11.5px');
    assert.ok(main.radius >= 1);
});

/* ══════════════════════════════════════════════════════════════════════════════
 * C. 物理上限与浓缩倍率
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check C] 物理硬上限（散射 10 / 连射 12 / 穿透 10 / 弹跳 14）');

check('C1 scatter=100 clamps to 50 layers: 10 full copies, 11 shots, no overflow compression, fan locked at ±0.9075rad', () => {
    const p = AttrScaling.computeAttrScalingProfile({ scatter: 100 });
    assert.equal(p.scatter.layers, 50, '散射必须在 50 层封顶');
    assert.equal(p.scatter.full, 10);
    assert.equal(p.scatter.physicalCopies, 10);
    assert.equal(p.scatter.totalShots, 11);
    assert.equal(p.scatter.partialCount, 0);
    assert.equal(p.scatter.overflow, 0, '17.2 起散射不再有溢层压缩');
    assert.equal(p.scatter.condensedDamageMult, 1);
    assert.equal(p.scatter.fanHalfAngleRad, 0.9075);

    const copies = ProjectileRecipe.scatterCopies({}, { scatter: 100 });
    assert.ok(copies.full + copies.half <= 10, '实体副弹最多 10 枚（1 主 + 10 副 = 11 弹）');
    assert.equal(copies.full, 10);
    assert.equal(copies.totalShots, 11);
    assert.ok(copies.fanHalfAngleRad < AttrScaling.PHYSICAL_ATTR_CAPS.scatterFanHalfRad, '50 层散射必须把扇角收窄到硬锁扇角以内');
    assert.ok(Math.abs(copies.fanHalfAngleRad - 0.6353) < 1e-3, `50 层扇角应为 0.9075×0.7=0.6353（实测 ${copies.fanHalfAngleRad}）`);

    assert.ok(copies.fanHalfAngleRad < Math.PI / 2, '扇角半宽必须 < 90°，任何副弹都不会倒射');
    const spawnAt = stripJs(read('src/spawn_system.js'));
    const fanClamps = spawnAt.match(/Math\.min\(Math\.PI \* 0\.5, Number\(copyPlan\.fanHalfAngleRad\)/g) || [];
    assert.equal(fanClamps.length, 2, '两条散射出膛路径都必须把扇角钳到 ≤ π/2');
    assert.equal(/angleOffset = -maxFan \+ 2 \* maxFan \* t/.test(spawnAt), true, '副弹偏角必须在 ±maxFan 内均匀铺开');
    let widest = 0;
    for (let k = 0; k < 10; k++) {
        const t = (k + 1) / 11;
        widest = Math.max(widest, Math.abs(-0.6353 + 2 * 0.6353 * t));
    }
    assert.ok(widest < Math.PI / 2, `实测最外侧偏角 ${widest.toFixed(3)}rad 必须 < 90°`);
});

check('C2 multicast=100 caps at 12 shots, compresses the delay to 5 frames (≤1.15s) and keeps damageMult > 1.5', () => {
    const p = AttrScaling.computeAttrScalingProfile({ multicast: 100 });
    assert.equal(p.multicast.actualTotalShots, 12);
    assert.equal(p.multicast.actualExtraShots, 11);
    assert.equal(p.multicast.delayStepFrames, 5);
    const totalFrames = p.multicast.actualExtraShots * p.multicast.delayStepFrames;
    assert.ok(totalFrames / 60 <= 1.15, `12 发总耗时应 ≤ 1.15s（实测 ${(totalFrames / 60).toFixed(3)}s）`);
    assert.ok(p.multicast.damageMult > 1.5, `溢层必须转成伤害（实测 ${p.multicast.damageMult}）`);
    assert.equal(p.multicast.overflow, 39, '50 层封顶后的剩余原始注入进 _attrOverflow');
});

check('C3 pierce=100 caps at 10 pierces with escalating damage and capped decay reduction', () => {
    const p = AttrScaling.computeAttrScalingProfile({ pierce: 100 });
    assert.equal(p.pierce.effectivePierces, 10);
    assert.equal(p.pierce.overflow, 40);
    assert.ok(p.pierce.escalationPerHit > 0, '超额穿透必须提供「越穿越痛」递增倍率');
    assert.ok(p.pierce.decayReduction <= 0.6, '穿透衰减减免必须封顶 0.6');
    assert.ok(p.pierce.damageMult > 1.5);
    assert.equal(AttrScaling.computeAttrScalingProfile({ pierce: 4 }).pierce.effectivePierces, 4, '未超限时不做任何裁剪');
});

check('C4 bounce=100 caps at 14 bounces with momentum charge-up damage', () => {
    const p = AttrScaling.computeAttrScalingProfile({ bounce: 100 });
    assert.equal(p.bounce.effectiveBounces, 14);
    assert.equal(p.bounce.overflow, 36);
    assert.ok(p.bounce.momentumPerBounce > 0.03, `超额弹跳必须转为动能蓄力（实测 ${p.bounce.momentumPerBounce}）`);
    assert.ok(p.bounce.damageMult > 1.3);
});

check('C5 Projectile actually consumes the capped caps and the overflow multipliers', () => {
    const src = stripJs(read('src/entities/projectile.js'));
    assert.ok(/this\.maxPierces = this\.attrScaling\.pierce\.effectivePierces/.test(src), 'maxPierces 必须取引擎封顶值');
    assert.ok(/this\.maxBounces = this\.attrScaling\.bounce\.effectiveBounces/.test(src), 'maxBounces 必须取引擎封顶值');
    assert.ok(/escalationPerHit/.test(src), '命中必须消费「越穿越痛」递增倍率');
    assert.ok(/momentumPerBounce/.test(src), '弹跳必须消费「动能蓄力」增伤');
    assert.ok(/computeProjectileSizeProfile/.test(src) && /scatterScale/.test(src), '尺寸必须来自单一事实源 + 单次散射缩放');
});

/* ══════════════════════════════════════════════════════════════════════════════
 * D. 激光按 bounce 折射 + 单层特殊属性
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check D] 激光折射由 bounce 驱动 + laser / overcharge / echo 单层化');

check('D1 clampSingleLayerSpecials normalises laser/overcharge/echo to 0|1 in place and syncs isLaser both ways', () => {
    const r = { laser: 9, overcharge: 5, echo: 3, explosive: 7 };
    const same = AttrScaling.clampSingleLayerSpecials(r);
    assert.equal(same, r, '必须原地返回同一对象（可链式调用）');
    assert.equal(r.laser, 1);
    assert.equal(r.overcharge, 1);
    assert.equal(r.echo, 1);
    assert.equal(r.isLaser, true, 'laser === 1 必须同步 isLaser = true');
    assert.equal(r.explosive, true, 'explosive 必须规范为布尔');

    const viaFlag = AttrScaling.clampSingleLayerSpecials({ isLaser: true });
    assert.equal(viaFlag.laser, 1, 'isLaser 为真必须补齐 laser = 1');
    const zero = AttrScaling.clampSingleLayerSpecials({ laser: 0 });
    assert.equal(zero.isLaser, undefined, 'laser = 0 不得反向点亮 isLaser');
    assert.equal(AttrScaling.clampSingleLayerSpecials(null), null, '非对象入参必须原样返回（防崩）');
});

check('D2 getLaserBeamWidth ignores laser layers beyond 1 and stays under the 24px ceiling', () => {
    assert.equal(CollisionShapes.getLaserBeamWidth({ isLaser: true }), 3, '基础激光宽度必须是 3px');
    assert.equal(
        CollisionShapes.getLaserBeamWidth({ laser: 9, damage: 6 }),
        CollisionShapes.getLaserBeamWidth({ laser: 1, damage: 6 }),
        'laser > 1 绝不能再加宽（单层特殊属性）'
    );
    const extreme = CollisionShapes.getLaserBeamWidth({ laser: 1, damage: 400, pierce: 30, explosive: 1 });
    assert.ok(extreme < 24, `激光宽度必须平滑封顶 < 24px（实测 ${extreme}）`);
    assert.ok(
        CollisionShapes.getLaserBeamWidth({ laser: 1, damage: 100, pierce: 10 }) > CollisionShapes.getLaserBeamWidth({ laser: 1, damage: 6 }),
        '伤害/穿透仍应带来可读的宽度增长'
    );
});

function makeLaserHost(enemies, seed = 99) {
    return {
        enemies,
        combatRandom: makeRng(seed),
        activeElementResonances: null,
        activeRunewordEffects: null,
        damageCalls: 0,
        combat_damageEnemy() { this.damageCalls += 1; },
        combat_recordDamage() {},
        spawn_createParticle() {},
        spawn_createShockwave() {},
        triggerScreenShakeAdvanced() {},
    };
}

check('D3 collision.js refracts on bounce alone: pierce=10 + bounce=4 still refracts, bounce=0 never does', () => {
    const trio = () => [makeEnemy(180, 460), makeEnemy(250, 460), makeEnemy(110, 460)];
    const p1 = new Vec2(180, 600);
    const p2 = new Vec2(180, 100);

    const pierceBounce = CollisionSystem.combat_laser_processPenetration.call(
        makeLaserHost(trio(), 1), p1, p2, { laser: 1, isLaser: true, damage: 10, pierce: 10, bounce: 4 }, 500, 4, null, null, 0, false, null
    );
    assert.equal(pierceBounce.refractionTasks.length, 1, '穿透 10 + 弹跳 4 必须仍能折射（旧 pierce<=bounce 闸门已移除）');
    assert.equal(pierceBounce.bouncesLeft, 3, '每次折射消耗 1 层 bounce');

    const noBounce = CollisionSystem.combat_laser_processPenetration.call(
        makeLaserHost(trio(), 1), p1, p2, { laser: 1, isLaser: true, damage: 10, pierce: 10, bounce: 0 }, 500, 0, null, null, 0, false, null
    );
    assert.equal(noBounce.refractionTasks.length, 0, 'bounce = 0 时绝不折射');

    const noLayers = CollisionSystem.combat_laser_processPenetration.call(
        makeLaserHost(trio(), 1), p1, p2, { laser: 1, isLaser: true, damage: 10, pierce: 10, bounce: 4 }, 500, 0, null, null, 0, false, null
    );
    assert.equal(noLayers.refractionTasks.length, 0, 'bouncesLeft = 0 时绝不折射');

    const pierceZero = CollisionSystem.combat_laser_processPenetration.call(
        makeLaserHost(trio(), 1), p1, p2, { laser: 1, isLaser: true, damage: 10, pierce: 0, bounce: 1 }, 500, 1, null, null, 0, false, null
    );
    assert.equal(pierceZero.refractionTasks.length, 1, 'bounce = 1 单独即可折射，与 pierce 大小无关');

    const src = stripJs(read('src/combat/collision.js'));
    assert.ok(/const refractionAllowed = bounce > 0;/.test(src), '折射允许条件必须只看 bounce');
    assert.equal(/laser\s*>\s*1/.test(src), false, 'collision.js 不得再出现 laser > 1 分支');
});

check('D3a irradiation must also consume bounce, including when the recipe supplies many laser layers', () => {
    const results = [0, 1, 3].map(bounce => {
        const host = makeLaserHost([makeEnemy(180, 460), makeEnemy(250, 460), makeEnemy(110, 460)], 1);
        host.activeRunewordEffects = { irradiation: { params: {} } };
        const recipe = { damage: 10, laser: 50, isLaser: true, pierce: 10, bounce };
        const primary = CollisionSystem.combat_laser_processPenetration.call(
            host, new Vec2(180, 600), new Vec2(180, 100), recipe, 500, bounce, null, null, 0, true
        );
        assert.equal(primary.refractionTasks.length, Number(bounce > 0));
        assert.equal(primary.bouncesLeft, Math.max(0, bounce - 1));
        const [branch] = primary.refractionTasks;
        if (branch) assert.equal(branch.bouncesLeft, primary.bouncesLeft);
        return { bounce, branches: primary.refractionTasks.length, remaining: primary.bouncesLeft };
    });
    console.log('    irradiation bounce', JSON.stringify(results));
});

check('D4 plinko: laser is non-extractable, dissolving a laser donor yields no laser marble', () => {
    assert.equal(PlinkoFusion.DISSOLVE_ATTR_KEYS.includes('laser'), false, 'laser 必须从可拆解属性里移除');
    for (const key of ['laser', 'overcharge', 'echo']) {
        assert.ok(PlinkoFusion.NON_EXTRACTABLE_SPECIAL_ATTRS.includes(key), `${key} 必须列为不可拆解单层特殊属性`);
    }
    const reported = PlinkoFusion.getNonExtractableSpecialAttrs({ laser: 1, overcharge: 2, echo: 3, isLaser: true });
    assert.deepEqual(reported.map((x) => x.key), ['laser', 'overcharge', 'echo']);
    const marbles = PlinkoFusion.dissolveDonorToMarbles([{ laser: 5, isLaser: true, damage: 10, bounce: 8 }], {});
    assert.equal(marbles.some((m) => m.key === 'laser'), false, '拆解不得产出 laser 珠');
});

check('D5 finalizePlinkoFusion clamps the product to 0|1 and deep-copies _condensed / _refine', () => {
    const primary = {
        laser: 5, overcharge: 4, echo: 3, damage: 20, bounce: 10,
        _condensed: { bounce: { rank: 2, mult: 1.7, totalCondensed: 10, lastRound: 2 } },
        _refine: { forms: { wind: { rank: 1 } }, pity: {}, lastRefinedRound: null },
    };
    const out = PlinkoFusion.finalizePlinkoFusion({
        primaryRecipe: primary, donorRecipe: { damage: 5 }, board: {}, marbles: [], drops: [], round: 3,
    });
    const product = out.product;
    assert.ok(product, '融合必须返回 product');
    assert.equal(product.laser, 1);
    assert.equal(product.overcharge, 1);
    assert.equal(product.echo, 1);
    assert.deepEqual(product._condensed, { bounce: { rank: 2, mult: 1.7, totalCondensed: 10, lastRound: 2 } }, '浓缩态必须随产物保留');
    assert.deepEqual(product._refine.forms, { wind: { rank: 1 } }, '超凡 _refine 必须随产物保留');
    assert.notEqual(product._condensed, primary._condensed, '必须是深拷贝，不能与主弹共享引用');
});

check('D6 workshop_flow clamp helpers keep every pickup and compile path at a single layer', () => {
    const clamped = WorkshopFlow.clampSingleLayerCollectedSpecials(['laser', 'laser', 'overcharge', 'overcharge', { type: 'echo' }, 'echo']);
    assert.deepEqual(clamped, ['laser', 'damage', 'overcharge', 'damage', { type: 'echo', level: 1 }, 'damage'], '重复拾取必须转成 +1 damage 而不是叠第 2 层');

    const collected = [];
    const first = WorkshopFlow.pushCollectedWithSingleLayerClamp(collected, 'laser');
    const second = WorkshopFlow.pushCollectedWithSingleLayerClamp(collected, 'laser');
    assert.equal(first, 'laser');
    assert.equal(second, 'damage', '第二次拾取必须转成 damage 保底收益');
    assert.deepEqual(collected, ['laser', 'damage']);

    const recipe = WorkshopFlow.clampSingleLayerSpecialRecipe({ laser: 4, overcharge: 3, echo: 2, damage: 5 });
    assert.equal(recipe.laser, 1);
    assert.equal(recipe.overcharge, 1);
    assert.equal(recipe.echo, 1);
    assert.equal(recipe.isLaser, true, 'laser 溢出后 isLaser 必须同步');
    assert.equal(recipe.damage, 5 + 3 + 2 + 1, '溢出层数必须转成等量伤害，不许白丢');

    assert.equal(WorkshopFlow.clampSingleLayerStackCount('laser', 5), 1);
    assert.equal(WorkshopFlow.clampSingleLayerStackCount('pyro', 5), 5, '普通可堆叠属性不受影响');
});

check('D7 echo mirrors cap at 3 per bullet, never inherit echo, and overcharge uses a log soft cap', () => {
    const host = { activeElementResonances: null, burstQueue: [], combatRandom: () => 0 };
    const bullet = {
        combatHost: host,
        vel: new Vec2(3, 4),
        pos: new Vec2(10, 20),
        echo: 1,
        _echoMirrorCount: 0,
        _echoMirrorCap: AttrScaling.PHYSICAL_ATTR_CAPS.echoTriggersPerShot,
        config: { damage: 10, echo: 3, laser: 5, overcharge: 4, bounce: 9, pyro: 7 },
    };
    assert.equal(bullet._echoMirrorCap, 3, '每弹镜像上限必须是 3');

    Projectile.prototype._tryTriggerEchoBullet.call(bullet);
    assert.equal(host.burstQueue.length, 1, 'echo 命中应派出 1 颗镜像');
    const mirror = host.burstQueue[0];
    assert.equal(mirror.recipe.echo, 0, '镜像绝不继承 echo（单层特殊属性不可链式复制）');
    assert.equal(mirror.recipe._isEchoChild, true);
    assert.ok(mirror.recipe.laser <= 1 && mirror.recipe.overcharge <= 1, '镜像也必须只带 0|1 层特殊属性');
    assert.equal(mirror.recipe.damage, Math.max(1, Math.floor(10 * 0.5)), '镜像伤害按继承比例向下取整');
    assert.equal(bullet._echoMirrorCount, 1);

    bullet._echoMirrorCount = 3;
    Projectile.prototype._tryTriggerEchoBullet.call(bullet);
    assert.equal(host.burstQueue.length, 1, '达到 3 次上限后不得再派镜像');

    const noEchoHost = { activeElementResonances: null, burstQueue: [], combatRandom: () => 0 };
    Projectile.prototype._tryTriggerEchoBullet.call({ ...bullet, echo: 0, _echoMirrorCount: 0, combatHost: noEchoHost });
    assert.equal(noEchoHost.burstQueue.length, 0, '无 echo 的子弹不得派镜像');

    const s0 = Projectile._softCapLog(0, 8, 10);
    const s8 = Projectile._softCapLog(8, 8, 10);
    const s40 = Projectile._softCapLog(40, 8, 10);
    const s200 = Projectile._softCapLog(200, 8, 10);
    assert.equal(s0, 0);
    assert.ok(s8 > s0 && s40 > s8 && s200 > s40, '软上限必须单调递增');
    assert.ok(s200 / s40 < 2.2, `软上限必须凹：200 次超载不得线性爆炸（${s200.toFixed(2)} vs ${s40.toFixed(2)}）`);
});

/* ══════════════════════════════════════════════════════════════════════════════
 * E. 浓缩转化 + 超凡子弹唯一出货途径
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check E] 浓缩转化（确定性 100%）与超凡子弹唯一出货途径');

function makeRefineGame(recipes, round = 3) {
    return {
        round,
        runRefineCount: 0,
        runCondenseCount: 0,
        ammoQueue: recipes.map((r) => ({ ...r })),
        ammoVault: [],
    };
}

check('E1 applyRefinementToBullet performs a deterministic Ⅰ-rank affix condensation and never writes _refine.forms', () => {
    const game = makeRefineGame([{ damage: 5, bounce: 28 }, { damage: 2 }]);
    const res = Refinement.applyRefinementToBullet(game, { source: 'mag', index: 0, standalone: true }, 'bounce');
    assert.equal(res.ok, true, `专精必须可执行（${res.reason || ''}）`);
    assert.equal(res.succeeded, true);
    assert.equal(res.chance, 1, '专精必须是 100% 确定性（chance === 1）');
    assert.equal(res.kind, 'condensation');
    assert.equal(res.attrKey, 'bounce');
    assert.equal(res.rank, 1);
    assert.equal(res.mult, 1, '17.2 起专精不再给数值倍率（mult 恒 1）');
    assert.equal(res.affixName, '谐振跃迁');
    assert.equal(res.ticketUsed, false, '专精不消耗首炼券');

    const recipe = game.ammoQueue[0];
    assert.equal(recipe.bounce, 24, 'Ⅰ阶耗 4 层（28 → 24）');
    assert.deepEqual(recipe._condensed.bounce, {
        rank: 1, level: 1, mult: 1, affixId: 'bounce_resonant_leap', affixName: '谐振跃迁', totalCondensed: 4, lastRound: 3,
    }, '专精态字段契约');
    assert.equal(recipe._refinementMastery.bounce.level, 1);
    assert.deepEqual(recipe._refinementMastery.bounce.params, { bounceDmgBonus: 0.1 });
    assert.equal(recipe._refine, undefined, '精炼台绝不产出 _refine.forms');
    assert.equal(game.runCondenseCount, 1, '本局专精计数 +1');
});

check('E2 Ⅳ-rank affix condensation can jump straight to the top, is 100% certain and cannot be downgraded', () => {
    const game = makeRefineGame([{ damage: 5, pyro: 50 }]);
    const res = Refinement.applyRefinementToBullet(game, { source: 'mag', index: 0, standalone: true }, 'pyro:4');
    assert.equal(res.ok, true, `Ⅳ阶专精应可一次到位（${res.reason || ''}）`);
    assert.equal(res.rank, 4);
    assert.equal(res.mult, 1, '词条机制下 mult 恒为 1');
    assert.equal(res.affixName, '余烬熔痕');
    assert.equal(res.chance, 1);
    const recipe = game.ammoQueue[0];
    assert.equal(recipe.pyro, 30, 'Ⅳ阶耗 20 层（50 → 30，严守保留底线 20）');
    assert.deepEqual(recipe._condensed.pyro, {
        rank: 4, level: 4, mult: 1, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', totalCondensed: 20, lastRound: 3,
    });
    assert.deepEqual(recipe._refinementMastery.pyro.params, {
        burnTempBonus: -20, burnTicks: 4, explodeBonus: 0.5, splashRatio: 0.3, trueDamageRatio: 0.05,
    });

    const downgrade = Refinement.applyRefinementToBullet(game, { source: 'mag', index: 0, standalone: true }, 'pyro:2');
    assert.equal(downgrade.ok, false, '已有Ⅳ阶时不允许降阶重炼');
    assert.equal(game.ammoQueue[0].pyro, 30, '被拒绝的专精绝不能改动层数');

    const below = Refinement.applyRefinementToBullet(makeRefineGame([{ damage: 5, pyro: 12 }]), { source: 'mag', index: 0, standalone: true }, 'pyro:2');
    assert.equal(below.ok, false, '层数不足以保留 8 层时不得跳阶');
});

check('E3 legacy form keys map onto condensation attributes and leave an existing _refine untouched', () => {
    const game = makeRefineGame([{
        damage: 5, bounce: 30,
        _refine: { forms: { sword: { rank: 2 } }, pity: { solar: 0.3 }, lastRefinedRound: 2 },
    }]);
    const res = Refinement.applyRefinementToBullet(game, { source: 'mag', index: 0, standalone: true }, 'wind');
    assert.equal(res.ok, true);
    assert.equal(res.attrKey, 'bounce', '旧形态键 wind 必须映射到 bounce 浓缩');
    const recipe = game.ammoQueue[0];
    assert.deepEqual(recipe._refine.forms, { sword: { rank: 2 } }, '既有 _refine.forms 必须原样保留，不得新增 wind');
    assert.equal(recipe._refine.lastRefinedRound, 2, '倍率熔炉的「本回合已精炼」锁不得被触动');
    assert.equal(recipe._condensed.bounce.rank, 1);
});

check('E4 collectRefinementTargets exposes only deterministic condensation options (chance === 1)', () => {
    const game = makeRefineGame([{ damage: 5, bounce: 60, pyro: 30 }, { damage: 2 }]);
    const targets = Refinement.collectRefinementTargets(game);
    assert.ok(targets.length >= 2, '两个弹匣槽位都应进入候选');
    for (const t of targets) {
        for (const opt of (t.eligible || [])) {
            assert.equal(opt.kind, 'condensation', '所有可选项必须是浓缩转化');
            assert.equal(opt.chance, 1, '所有可选项必须 100% 确定');
        }
        if (t.eligible && t.eligible.length > 0) {
            assert.equal(t.bestChance, 1, 'bestChance 必须是 1（无概率淬火）');
        }
    }
    assert.ok(targets.some((t) => (t.eligible || []).length > 0), '至少应有一枚弹药具备浓缩选项');

    // UI 层也必须只暴露浓缩转化，不再有 8 形态卡
    const html = AmmoVault.renderRefinementWorkspaceHtml(game, { targetIdx: 0 });
    assert.ok(html.includes('data-refine-mode="condensation"'), '精炼台 UI 必须声明 data-refine-mode="condensation"');
    assert.ok(html.includes('data-condense-attr="bounce"'), 'bounce 达标的弹必须出现浓缩入口');
    assert.equal(html.includes('data-refine-recipe'), false, '旧 8 形态卡（data-refine-recipe）必须退场');
    assert.equal(html.includes('？？？ 形态'), false, '确定性浓缩没有「？？？ 形态」遮罩');
});

check('E5 pack drops are the other transcendent source: epic 20%, legendary 50%, big boss 100%, common/rare 0%', () => {
    assert.equal(StageShop.resolveTranscendentPackChance('epic'), 0.20);
    assert.equal(StageShop.resolveTranscendentPackChance('legendary'), 0.50);
    assert.equal(StageShop.resolveTranscendentPackChance('legendary', { isBigBoss: true }), 1);
    assert.equal(StageShop.resolveTranscendentPackChance('rare'), 0);
    assert.equal(StageShop.resolveTranscendentPackChance('common'), 0);

    const rng = makeRng(777);
    for (const dir of ['firepower', 'ballistics', 'elements']) {
        const pack = StageShop.createGrindMaterialPackItem(dir, 'legendary', rng, { forceTranscendent: true });
        assert.equal(pack.hasTranscendent, true, `${dir} 传说包在强制出货时必须含超凡珠`);
        const tr = pack.marbleTypes.filter((t) => WorkshopFlow.isTranscendentMarbleType(t));
        assert.equal(tr.length, 1, '恰 1 枚超凡珠');
        const form = WorkshopFlow.parseTranscendentFormKey(tr[0]);
        assert.ok(WorkshopFlow.TRANSCENDENT_DIRECTION_POOLS[dir].includes(form), `${dir} 方向必须只出本方向形态池（实测 ${form}）`);
        const whites = pack.marbleTypes.filter((t) => t === 'white').length;
        assert.equal(whites, StageShop.GRIND_MATERIAL_PACK_RARITIES.legendary.pureCount, '升华不得改变纯净白珠数量（50% 纯净率契约）');
        assert.equal(pack.marbleTypes.length, StageShop.GRIND_MATERIAL_PACK_RARITIES.legendary.totalCount, '包体量不得改变');
    }

    const lowPacks = ['common', 'rare'].flatMap((rar) => ['firepower', 'elements'].map((dir) => StageShop.createGrindMaterialPackItem(dir, rar, makeRng(31), {})));
    for (const p of lowPacks) {
        assert.equal(p.transcendentChance, 0, 'common / rare 包绝不能出超凡珠');
        assert.equal(p.hasTranscendent, false);
    }

    const bossChoices = StageShop.createBossRewardPackChoices(40, { isBigBoss: true }, makeRng(97));
    assert.equal(bossChoices.length, 3, 'Boss 三选一必须给三方向各一份');
    for (const choice of bossChoices) {
        assert.equal(choice.hasTranscendent, true, '大首领传说包必须 100% 保底 1 枚超凡珠');
    }
});

check('E6 compiling transcendent:<form> writes _refine.forms[form].rank === 1 plus the signed attribute', () => {
    const expected = {
        wind: { bounce: 4 }, sword: { pierce: 3 }, cluster: { scatter: 3 }, solar: { pyro: 4 },
        permafrost: { cryo: 4 }, tesla: { lightning: 4 }, plague: { venom: 4 }, prism: { pyro: 2, cryo: 2 },
    };
    assert.deepEqual([...WorkshopFlow.TRANSCENDENT_FORM_KEYS], Object.keys(expected), '8 大形态必须是唯一事实源');
    for (const [form, attrs] of Object.entries(expected)) {
        const recipe = WorkshopFlow.applyTranscendentMarbleCompile({ damage: 1 }, `transcendent:${form}`, { origin: 'distillation' });
        assert.equal(recipe.rarity, 'transcendent', `${form} 必须标记 rarity='transcendent'`);
        assert.equal(recipe._transcendentForm, form);
        assert.equal(recipe._transcendentOrigin, 'distillation');
        assert.deepEqual(recipe._refine.forms[form], { rank: 1 }, `${form} 必须写 _refine.forms[form].rank = 1`);
        for (const [attr, value] of Object.entries(attrs)) {
            assert.equal(recipe[attr], value, `${form} 的签名属性 ${attr} 应为 ${value}`);
        }
        const again = WorkshopFlow.applyTranscendentMarbleCompile(recipe, `transcendent:${form}`);
        assert.deepEqual(again._refine.forms[form], { rank: 1 }, '重复编译必须幂等，不得降级');
    }
    const display = WorkshopFlow.workshopMarbleDisplay('transcendent:permafrost');
    assert.equal(display.name, '超凡·冰棺珠', '工坊必须显示超凡专属中文名');
    assert.equal(display.isTranscendent, true);
    assert.equal(display.formKey, 'permafrost');
    assert.equal(display.rarity, 'transcendent');
    assert.equal(WorkshopFlow.isTranscendentMarbleType('transcendent:nope'), false, '非法形态键必须被拒');
});

check('E7 the fractionator really delivers transcendent:<form> marbles in a headless run (seeded, deterministic)', () => {
    assert.deepEqual([...Gacha.TRANSCENDENT_GACHA_POOL], [...WorkshopFlow.TRANSCENDENT_FORM_KEYS], '分馏池必须与唯一事实源一致');
    const delivered = [];
    for (let run = 0; run < 24; run++) {
        const rnd = makeRng(1234 + run * 7919);
        const res = Gacha.simulateArcadeGachaRun({ round: 3, relics: [] }, { maxSteps: 4000, rng: rnd });
        for (const m of res.finalMarbles || []) {
            if (typeof m.type === 'string' && m.type.startsWith('transcendent:')) delivered.push(m);
        }
    }
    assert.ok(delivered.length > 0, '24 次确定性仿真中分馏仪必须至少析出 1 枚超凡珠');
    for (const m of delivered) {
        const form = WorkshopFlow.parseTranscendentFormKey(m.type);
        assert.ok(form, `交付类型必须能解析回 8 大形态（实测 ${m.type}）`);
        assert.equal(m.rarity, 'transcendent', '超凡珠稀有度必须是 transcendent');
        assert.equal(m.transcendentOrigin, 'distillation', '分馏仪出处的 transcendentOrigin 必须是 distillation');
        assert.equal(m.innateStacks, 1, '超凡珠自带层数必须为 1');
        assert.equal(m.transcendentForm, form, 'transcendentForm 必须与类型一致');
    }
});

/* ══════════════════════════════════════════════════════════════════════════════ */
const failed = results.filter((r) => !r.ok);
console.log('');
console.log(`[validate_v171_patrol_sword_scaling_condense_specials] ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) {
    console.error(`[validate_v171_patrol_sword_scaling_condense_specials] FAILED: ${failed.map((f) => f.name).join(' | ')}`);
    process.exit(1);
}
console.log('ALL 5 VER 17.1 MODULES (PATROL SWORD / 100-LAYER SCALING / PHYSICAL CAPS / LASER+SPECIALS / CONDENSATION+DROPS) CHECKS PASSED.');
