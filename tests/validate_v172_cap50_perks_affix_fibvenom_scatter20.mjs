#!/usr/bin/env node
/**
 * tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs
 * Independent acceptance gate for Ver 17.2 — written by @v170-verifier.
 *
 * Everything here is behavioural: real imports + headless simulation, not regex copies of the implementation.
 *
 *   A. 50 层上限 + 阶梯注入成本（1 / 2 / 3 / 5 点）+ 满层溢出落 `_attrOverflow`
 *   B. 取消符文属性共鸣 + 九属性分阶专属强化（10 / 20 / 35 / 50 档）
 *   C. 精炼专精 = 词条机制（9 属性 × Lv.1–4，溢层优先、保留底线、绝不写 `_refine`）
 *   D. 剧毒斐波那契折算伤害 + 按伤害值每回合衰减（冻结暂停）
 *   E. 散射 20%/层（5 层 1 满副弹、50 层 10 满副弹 + 1 partial，绝不倒射）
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
const ctxProxy = new Proxy({}, {
    get: (_t, p) => {
        if (p === 'canvas') return { width: 64, height: 64 };
        if (p === 'measureText') return () => ({ width: 10 });
        if (p === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        return typeof p === 'string' ? (() => ctxProxy) : undefined;
    },
    set: () => true,
});
const makeCanvas = () => ({ width: 64, height: 64, getContext: () => ctxProxy, toDataURL: () => 'data:,', style: {} });
globalThis.document = {
    createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, appendChild: noop, setAttribute: noop, removeAttribute: noop, addEventListener: noop, querySelectorAll: () => [], dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false } }),
    createElementNS: () => makeCanvas(),
    body: { appendChild: noop, removeChild: noop, classList: { add: noop, remove: noop } },
    documentElement: { style: {}, classList: { add: noop, remove: noop } },
    addEventListener: noop,
    removeEventListener: noop,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
};
globalThis.audio = { playEffect: noop, play: noop, playMusic: noop };

/* ── tiny harness ── */
const results = [];
function check(name, fn) {
    try {
        fn();
        results.push({ name, ok: true });
        console.log(`  PASS  ${name}`);
    } catch (err) {
        results.push({ name, ok: false, err });
        console.error(`  FAIL  ${name}`);
        console.error(err.stack || err);
    }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ── modules under test ── */
const AS = await import('file:///' + path.join(ROOT, 'src/combat/attribute_scaling.js').replace(/\\/g, '/'));
const AR = await import('file:///' + path.join(ROOT, 'src/combat/ammo_refinement.js').replace(/\\/g, '/'));
const PR = await import('file:///' + path.join(ROOT, 'src/combat/projectile_recipe.js').replace(/\\/g, '/'));
const AMMO_VIS = await import('file:///' + path.join(ROOT, 'src/render/composite_ammo_visuals.js').replace(/\\/g, '/'));
const SPAWN = await import('file:///' + path.join(ROOT, 'src/spawn_system.js').replace(/\\/g, '/'));
const PHASE = await import('file:///' + path.join(ROOT, 'src/game_phase.js').replace(/\\/g, '/'));
const ENEMY_MOD = await import('file:///' + path.join(ROOT, 'src/entities/enemy.js').replace(/\\/g, '/'));
const READOUT = await import('file:///' + path.join(ROOT, 'src/render/enemy_status_readout.js').replace(/\\/g, '/'));
const FUSION = await import('file:///' + path.join(ROOT, 'src/plinko_fusion.js').replace(/\\/g, '/'));
const RUNE_CFG = await import('file:///' + path.join(ROOT, 'src/rune_config.js').replace(/\\/g, '/'));
const BULLET_CARD = await import('file:///' + path.join(ROOT, 'src/ui/bullet_card.js').replace(/\\/g, '/'));
const AMMO_VAULT = await import('file:///' + path.join(ROOT, 'src/combat/ammo_vault.js').replace(/\\/g, '/'));
const ENTITIES = await import('file:///' + path.join(ROOT, 'src/entities.js').replace(/\\/g, '/'));
const { combat_system } = await import('../src/combat_system.js');
const { CollisionSystem } = await import('../src/combat/collision.js');

/* ── helpers ── */
const ATTRS = ['pyro', 'cryo', 'lightning', 'bounce', 'pierce', 'scatter', 'venom', 'damage', 'multicast'];

function makeCondenseGame(attrs, extra = {}) {
    const recipe = { damage: 4, ...attrs };
    return {
        round: 1,
        runFragments: 40,
        runRefineCount: 0,
        runCondenseCount: 0,
        ammoQueue: [recipe],
        ammoVault: [],
        workshopRun: { baseMagazine: [recipe] },
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        sys_saveRunState: noop,
        ...extra,
    };
}

function makeSpawnHost() {
    const host = Object.create(SPAWN.spawn_system);
    Object.assign(host, {
        projectiles: [],
        enemies: [],
        sonSwords: [],
        sonSwordQueue: [],
        swordQis: [],
        shotDamageMap: new Map(),
        activeRunewordEffects: {},
        suppressCombatEffects: true,
        combatRandom: () => 0.5,
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
    });
    return host;
}

function makeEnemy() {
    const e = new ENEMY_MOD.Enemy(100, 100, 40, 40, 100000, 100000, 'normal', []);
    e.startTurnAction = noop;
    e.pos = new ENTITIES.Vec2(100, 100);
    return e;
}

function makePhaseHost() {
    return {
        enemies: [],
        waveMomentumTimer: 0,
        turn: 1,
        round: 1,
        combat_recordDamage: noop,
        spawn_createFloatingText: noop,
        spawn_createParticle: noop,
        spawn_createSkillIgnition: noop,
        spawn_createHitSpark: noop,
        _triggerDeathFX: noop,
        phase_calcVenomEffectiveStacks: PHASE.game_phase.phase_calcVenomEffectiveStacks,
        phase_playThawFeedback: PHASE.game_phase.phase_playThawFeedback,
        phase_enemy_processTurn: PHASE.game_phase.phase_enemy_processTurn,
    };
}

/* ══════════════════════════════════════════════════════════════════════════════
 * Check A — 50 层上限 + 阶梯注入成本
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check A] 50 层上限 / 1-2-3-5 阶梯注入成本 / 满层溢出');

check('A1 MAX_BULLET_ATTR_LAYERS=50, MASTERY_THRESHOLDS=[1,10,20,35,50] and the four injection bands are exact', () => {
    assert.equal(AS.MAX_BULLET_ATTR_LAYERS, 50);
    assert.deepEqual([...AS.MASTERY_THRESHOLDS], [1, 10, 20, 35, 50]);
    assert.deepEqual(
        AS.ATTR_INJECTION_BANDS.map((b) => [b.tier, b.minLayer, b.maxLayer, b.costPerLayer]),
        [[1, 0, 10, 1], [2, 10, 20, 2], [3, 20, 35, 3], [4, 35, 50, 5]],
    );
});

check('A2 getInjectionCostForNextLayer returns 1/2/3/5 at band boundaries and Infinity at the 50 cap', () => {
    const map = [[0, 1], [9, 1], [10, 2], [19, 2], [20, 3], [34, 3], [35, 5], [49, 5], [50, Infinity], [60, Infinity]];
    for (const [layers, expected] of map) {
        assert.equal(AS.getInjectionCostForNextLayer(layers), expected, `layers=${layers}`);
    }
});

check('A3 band 1 costs exactly 1 point per layer and keeps the remainder in _attrInjectProgress', () => {
    const r = { damage: 0 };
    const a = AS.injectAttributeLayers(r, 'damage', 9);
    assert.equal(a.addedLayers, 9);
    assert.equal(a.newLayers, 9);
    assert.equal(a.progress, 0);
    assert.equal(a.costForNext, 1);
    assert.equal(r.damage, 9);
    // 3 more points: 1 finishes layer 10, the remaining 2 buy layer 11 at the new band-2 cost
    const b = AS.injectAttributeLayers(r, 'damage', 3);
    assert.equal(b.addedLayers, 2);
    assert.equal(b.newLayers, 11);
    assert.equal(b.progress, 0);
    assert.equal(b.costForNext, 2);
    assert.equal(r.damage, 11);
});

check('A4 band 2 charges 2 points per layer, band 3 charges 3, band 4 charges 5 (raw points are consumed, not layers)', () => {
    const r2 = { damage: 10 };
    const a = AS.injectAttributeLayers(r2, 'damage', 9);
    assert.equal(a.addedLayers, 4, '9 points at cost 2 => 4 layers + 1 banked point');
    assert.equal(a.progress, 1);
    assert.equal(r2.damage, 14);
    assert.equal(a.costForNext, 2);

    const r3 = { damage: 20 };
    const b = AS.injectAttributeLayers(r3, 'damage', 9);
    assert.equal(b.addedLayers, 3, '9 points at cost 3 => exactly 3 layers');
    assert.equal(b.progress, 0);
    assert.equal(r3.damage, 23);

    const r4 = { damage: 35 };
    const c = AS.injectAttributeLayers(r4, 'damage', 9);
    assert.equal(c.addedLayers, 1, '9 points at cost 5 => 1 layer + 4 banked points');
    assert.equal(c.progress, 4);
    assert.equal(r4.damage, 36);
    assert.equal(c.costForNext, 5);
});

check('A5 the cap is hard at 50: surplus raw points land in _attrOverflow (never layers) and keep accumulating', () => {
    const r = { damage: 0 };
    // 10*1 + 10*2 + 15*3 + 15*5 = 150 raw points to reach 50 layers
    const a = AS.injectAttributeLayers(r, 'damage', 200);
    assert.equal(r.damage, 50);
    assert.equal(a.overflowAdded, 50, '200 - 150 spent = 50 overflow');
    assert.equal(r._attrOverflow.damage, 50);
    assert.equal(a.progress, 0);
    assert.equal(a.costForNext, Infinity);
    const b = AS.injectAttributeLayers(r, 'damage', 7);
    assert.equal(r.damage, 50, 'never exceeds 50 layers');
    assert.equal(r._attrOverflow.damage, 57);
    assert.equal(b.addedLayers, 0);
    assert.equal(b.overflowAdded, 7);
});

check('A6 single-layer specials clamp at 1 and convert every surplus raw point into +1 damage (still capped at 50)', () => {
    const r = { laser: 0, damage: 0 };
    const a = AS.injectAttributeLayers(r, 'laser', 5);
    assert.equal(r.laser, 1);
    assert.equal(r.isLaser, true, 'isLaser must mirror laser');
    assert.equal(a.addedLayers, 1);
    assert.equal(a.overflowAdded, 4);
    assert.equal(r.damage, 4);
    const b = AS.injectAttributeLayers(r, 'laser', 3);
    assert.equal(r.laser, 1, 'still exactly one laser layer');
    assert.equal(r.damage, 7);
    assert.equal(b.addedLayers, 0);
});

check('A7 getInjectionStatus exposes layers/50, next-layer cost, banked progress and overflow', () => {
    const r = { damage: 36, _attrInjectProgress: { damage: 4 }, _attrOverflow: { damage: 12 } };
    const s = AS.getInjectionStatus(r, 'damage');
    assert.equal(s.layers, 36);
    assert.equal(s.maxLayers, 50);
    assert.equal(s.costForNext, 5);
    assert.equal(s.progress, 4);
    assert.equal(s.overflow, 12);
    assert.equal(s.maxed, false);
    assert.ok(near(s.ratio, 0.72, 1e-4));
});

check('A8 plinko fusion never lets a fused product exceed 50 layers and inherits the overflow ledger', () => {
    const fusion = FUSION.finalizePlinkoFusion({
        primaryRecipe: { damage: 40, pyro: 50, bounce: 48, multicast: 12 },
        drops: [
            { key: 'pyro', gain: 40, multiplier: 1, bucket: 11 },
            { key: 'bounce', gain: 30, multiplier: 1, bucket: 0 },
            { key: 'multicast', gain: 30, multiplier: 1, bucket: 6 },
        ],
        board: {},
        marbles: [],
        round: 5,
    });
    const product = fusion.product;
    assert.ok(product && typeof product === 'object', 'fusion must return a product');
    for (const key of ['damage', 'pyro', 'bounce', 'multicast']) {
        assert.ok(Number(product[key]) <= AS.MAX_BULLET_ATTR_LAYERS, `${key} must stay <= 50 (got ${product[key]})`);
    }
    assert.equal(product.pyro, 50, 'pyro was already maxed, so it must stay exactly 50');
    assert.ok(Number(product._attrOverflow?.pyro) > 0, 'surplus pyro points must be banked in _attrOverflow.pyro');
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check B — 取消符文属性共鸣 + 九属性分阶专属强化
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check B] 符文属性共鸣退役 / 九属性 10-20-35-50 分阶强化');

check('B1 ELEMENT_RESONANCE_DB is a frozen empty table (legacy imports no longer explode, no resonance can fire)', () => {
    const db = RUNE_CFG.ELEMENT_RESONANCE_DB;
    assert.ok(db && typeof db === 'object');
    assert.equal(Object.keys(db).length, 0);
    assert.equal(Object.isFrozen(db), true);
});

check('B2 no live combat/render module still reads activeElementResonances (comments stripped)', () => {
    const files = [
        'src/combat_system.js',
        'src/entities/projectile.js',
        'src/combat/collision.js',
        'src/game_phase.js',
        'src/combat/damage_calc.js',
        'src/combat/projectile_recipe.js',
        'src/combat/emplacement_recipe.js',
        'src/render/enemy_status_readout.js',
    ];
    for (const rel of files) {
        const src = stripJs(read(rel));
        assert.ok(!/\.activeElementResonances\s*(\?\.)?\[/.test(src), `${rel} must not index activeElementResonances`);
        assert.ok(!/activeElementResonances\s*&&\s*[^;]*\.(?:pierce|bounce|scatter|pyro|cryo|lightning|venom)\b/.test(src), `${rel} must not branch on resonance payloads`);
    }
    const launcher = stripJs(read('src/ui/rune_launcher.js'));
    assert.ok(/activeElementResonances\s*=\s*\{\}/.test(launcher), 'rune_launcher must reset activeElementResonances to an empty table');
    assert.ok(/rune-resonance-summary/.test(launcher), 'rune_launcher must explicitly hide the resonance summary');
});

check('B3 attribute perks ignore any legacy resonance payload (same output with and without it)', () => {
    const bare = AS.resolveBulletAttrPerks({ pierce: 20, bounce: 35, pyro: 50 });
    const poisoned = AS.resolveBulletAttrPerks({
        pierce: 20,
        bounce: 35,
        pyro: 50,
        activeElementResonances: { pierce: { dmgMult: 9, maxHits: 9 }, bounce: { extra: 9 } },
        _elementResonances: { pyro: { explode: 9 } },
    });
    for (const key of ATTRS) {
        assert.equal(poisoned[key].tier, bare[key].tier, `${key} tier must not be resonance-driven`);
        assert.deepEqual({ ...poisoned[key] }, { ...bare[key] }, `${key} perk payload must be resonance-free`);
    }
});

check('B4 all 9 attributes unlock their perk exactly at 10 / 20 / 35 / 50 layers (0 before 10)', () => {
    for (const key of ATTRS) {
        const tiers = [1, 9, 10, 19, 20, 34, 35, 49, 50].map((n) => AS.resolveBulletAttrPerks({ [key]: n })[key].tier);
        assert.deepEqual(tiers, [0, 0, 2, 2, 3, 3, 4, 4, 5], `${key} tier ladder mismatch (got ${tiers})`);
        assert.equal(AS.resolveBulletAttrPerks({ [key]: 50 })[key].name.length > 0, true, `${key} apex perk needs a name`);
        assert.equal(AS.resolveBulletAttrPerks({})[key].tier, 0, `${key} must start at tier 0`);
    }
});

check('B5 perk entries never grant extra attribute layers (they only carry combat parameters)', () => {
    for (const key of ATTRS) {
        for (const entry of AS.ATTR_TIER_PERKS[key]) {
            for (const field of Object.keys(entry)) {
                assert.ok(!/layer|stack|stackable|addAttr/i.test(field), `${key} perk field "${field}" must not add layers`);
            }
            assert.ok(entry.tier >= 2 && entry.tier <= 5, `${key} perk tier out of range`);
            assert.ok(typeof entry.name === 'string' && entry.name.length > 0, `${key} perk needs a Chinese name`);
        }
    }
});

check('B6 apex perks carry the contracted numbers for all nine attributes', () => {
    const apex = AS.resolveBulletAttrPerks({
        pyro: 50, cryo: 50, lightning: 50, bounce: 50, pierce: 50, scatter: 50, venom: 50, damage: 50, multicast: 50,
    });
    assert.equal(apex.pyro.apexSplashRatio, 0.35);
    assert.equal(apex.pyro.explodeThreshold, 100);
    assert.equal(apex.cryo.apexShatterBonus, 0.15);
    assert.equal(apex.cryo.frozenDmgAmp, 0.3);
    assert.equal(apex.lightning.apexSingleEchoArc, true);
    assert.equal(apex.lightning.chainChanceBonus, 0.5);
    assert.equal(apex.bounce.apexShockwaveEvery3, true);
    assert.equal(apex.bounce.noBounceDecay, true);
    assert.equal(apex.pierce.apexEscalationPerHit, 0.12);
    assert.equal(apex.scatter.apexSplashRatio, 0.15);
    assert.equal(apex.scatter.scatterAngleReduction, 0.3);
    assert.equal(apex.venom.apexContagionRatio, 0.5);
    assert.equal(apex.venom.ignoreShield, true);
    assert.equal(apex.damage.apexCurrentHpPct, 0.02);
    assert.equal(apex.damage.critDmgBonus, 0.35);
    assert.equal(apex.multicast.apexFinisherShot, true);
    assert.equal(apex.multicast.intervalScale, 0.55);
    assert.equal(apex.unlockedList.length, 9, 'a maxed-out bullet unlocks all nine apex perks');
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check C — 精炼专精 = 词条机制（9 属性 × Lv.1–4）
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check C] 精炼专精词条（确定性 Lv.1–4 / 溢层优先 / 保留底线 / 绝不写 _refine）');

check('C1 all 9 attributes × 4 grades condense deterministically and write _refinementMastery (never _refine)', () => {
    for (const attrKey of ATTRS) {
        for (let level = 1; level <= 4; level += 1) {
            const game = makeCondenseGame({ [attrKey]: 50 });
            const res = AR.applyCondensationToBullet(game, { source: 'mag', index: 0 }, attrKey, { rank: level });
            assert.equal(res.ok, true, `${attrKey} Lv.${level} rejected: ${res.reason || ''}`);
            assert.equal(res.succeeded, true);
            assert.equal(res.chance, 1, 'condensation is 100% deterministic');
            assert.equal(res.ticketUsed, false);
            assert.equal(res.rank, level);
            const table = AR.REFINEMENT_MASTERY_AFFIXES[attrKey][level - 1];
            assert.equal(res.affixName, table.affixName, `${attrKey} Lv.${level} affix name`);
            assert.deepEqual(res.params, { ...table.params }, `${attrKey} Lv.${level} params`);
            const recipe = game.ammoQueue[0];
            assert.equal(recipe._refinementMastery[attrKey].level, level);
            assert.equal(recipe._refinementMastery[attrKey].affixName, table.affixName);
            assert.deepEqual(recipe._refinementMastery[attrKey].params, { ...table.params });
            assert.equal(recipe._condensed[attrKey].rank, level, '_condensed.rank mirrors the affix level');
            assert.equal(recipe._condensed[attrKey].mult, 1, 'mult is flat 1 in the affix era');
            assert.equal(recipe._refine, undefined, `_refine must never be written (${attrKey} Lv.${level})`);
            assert.equal(AR.getAllRefinedForms(recipe).length, 0, 'no 8-form marble may be produced');
            const spend = AR.REFINEMENT_MASTERY_TIERS[level].spend;
            assert.equal(recipe[attrKey], 50 - spend, `Lv.${level} must spend ${spend} of 50 and keep the rest`);
        }
    }
});

check('C2 consumption prefers _attrOverflow before touching real layers', () => {
    const game = makeCondenseGame({ bounce: 20, _attrOverflow: { bounce: 12 } });
    const res = AR.applyCondensationToBullet(game, { source: 'mag', index: 0 }, 'bounce', { rank: 1 });
    assert.equal(res.ok, true, res.reason || '');
    assert.equal(res.overflowUsed, 4, 'Lv.1 costs 4 and all of it must come from overflow');
    assert.equal(res.lostLayers, 0);
    assert.equal(game.ammoQueue[0].bounce, 20, 'real layers stay untouched');
    assert.equal(game.ammoQueue[0]._attrOverflow.bounce, 8);
});

check('C3 thresholds and keep-floors are enforced (Lv.2 needs 20 available and keeps >= 8)', () => {
    const poor = makeCondenseGame({ bounce: 12 });
    const rejected = AR.applyCondensationToBullet(poor, { source: 'mag', index: 0 }, 'bounce', { rank: 2 });
    assert.equal(rejected.ok, false);
    assert.match(rejected.reason, /≥\s*20/);

    const rich = makeCondenseGame({ bounce: 20 });
    const ok = AR.applyCondensationToBullet(rich, { source: 'mag', index: 0 }, 'bounce', { rank: 2 });
    assert.equal(ok.ok, true, ok.reason || '');
    assert.equal(ok.lostLayers, 8);
    assert.equal(rich.ammoQueue[0].bounce, 12, 'keep floor is 8, so 20 - 8 = 12');
    const again = AR.applyCondensationToBullet(rich, { source: 'mag', index: 0 }, 'bounce', { rank: 3 });
    assert.equal(again.ok, false, 'cannot reach Lv.3 with only 12 available layers');
});

check('C4 grades can never be downgraded or re-bought below the current level', () => {
    const game = makeCondenseGame({ damage: 50 });
    const first = AR.applyCondensationToBullet(game, { source: 'mag', index: 0 }, 'damage', { rank: 3 });
    assert.equal(first.ok, true, first.reason || '');
    const lower = AR.applyCondensationToBullet(game, { source: 'mag', index: 0 }, 'damage', { rank: 2 });
    assert.equal(lower.ok, false);
    assert.match(lower.reason, /仅可向更高等级/);
    const same = AR.applyCondensationToBullet(game, { source: 'mag', index: 0 }, 'damage', { rank: 3 });
    assert.equal(same.ok, false);
});

check('C5 collectRefinementTargets / getEligibleRefinements only offer affix options with chance === 1', () => {
    const recipe = { damage: 4, bounce: 20 };
    const options = AR.getEligibleRefinements(recipe);
    assert.ok(options.length > 0, 'a 20-layer bullet must offer at least one affix grade');
    for (const opt of options) {
        assert.equal(opt.kind, 'condensation');
        assert.equal(opt.chance, 1);
        assert.equal(opt.deterministic, true);
        assert.equal(opt.mult, 1);
        assert.equal(opt.formKey, opt.attrKey, 'the legacy form key is gone; the attribute key is the identity');
        assert.ok(ATTRS.includes(opt.attrKey));
        assert.ok(opt.affixName && opt.affixName.length > 0);
        assert.ok(opt.rank >= 1 && opt.rank <= 4);
    }
    assert.ok(!options.some((o) => ['wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism'].includes(o.formKey)), 'no 8-form marble may be offered');
});

check('C6 UI surfaces the affix name + 层数/50 and never the retired "淬火 / 浓缩转化 / 8 形态" wording', () => {
    const recipe = { damage: 20, pyro: 12, _refinementMastery: { pyro: { level: 2, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', desc: '燃烧温度门槛 -10', params: {} } } };
    const progress = BULLET_CARD.buildAttrProgressHtml(recipe, { maxRows: 2 });
    assert.match(progress, /data-layer-cap="50"/);
    assert.match(progress, /data-layer-attr="damage"/);
    assert.match(progress, /50/);
    const affix = BULLET_CARD.buildRefinementAffixBadges(recipe);
    assert.ok(affix.some((b) => /余烬熔痕 Lv\.2/.test(b.text)), `affix badge must read 余烬熔痕 Lv.2 (got ${affix.map((b) => b.text).join(' / ')})`);
    const mastery = BULLET_CARD.buildMasteryBadgesHtml(recipe);
    assert.match(mastery, /vbc-affix-chip/);

    const game = {
        round: 3, runFragments: 30, runRefineCount: 0, runCondenseCount: 0,
        ammoQueue: [recipe], ammoVault: [], workshopRun: { baseMagazine: [recipe] },
        ui_updateAmmoUI: noop, ui_renderRecipeHUD: noop, sys_saveRunState: noop,
    };
    const html = AMMO_VAULT.renderRefinementWorkspaceHtml(game, { mode: 'refine', targetIndex: 0 }, {});
    assert.match(html, /data-refine-mode="condensation"/);
    assert.match(html, /精炼专精/);
    assert.match(html, /溢层/);
    assert.match(html, /50 层封顶/);
    assert.ok(!/淬\s*\d|淬火/.test(html), 'the retired quench wording must be gone');
    assert.ok(!/浓缩转化/.test(html), 'the retired condensation-transfer wording must be gone');
    assert.ok(!/data-refine-recipe/.test(html), 'no legacy form recipe hook may remain');

    const fusionUi = stripJs(read('src/ui/plinko_fusion_ui.js'));
    assert.ok(/精炼专精/.test(fusionUi), 'plinko fusion UI must speak the affix vocabulary');
    assert.ok(!/淬\s*\d|淬火/.test(fusionUi), 'plinko fusion UI must not advertise quench percentages');
});

check('C7 resolveBulletRefinementAffixes mirrors the mastery ledger for the combat layer', () => {
    const recipe = { damage: 50, pyro: 50 };
    const game = makeCondenseGame({}, { ammoQueue: [recipe], workshopRun: { baseMagazine: [recipe] } });
    AR.applyCondensationToBullet(game, { source: 'mag', index: 0 }, 'pyro', { rank: 4 });
    const engine = AR.resolveBulletRefinementAffixes(game.ammoQueue[0]);
    assert.equal(engine.pyro.level, 4);
    assert.equal(engine.pyro.affixName, '余烬熔痕');
    assert.deepEqual(engine.pyro.params, { ...AR.REFINEMENT_MASTERY_AFFIXES.pyro[3].params });
    assert.equal(engine.list.length, 1);
    assert.equal(engine.damage.level, 0);
    const mirror = AS.resolveBulletRefinementAffixes(game.ammoQueue[0]);
    assert.equal(mirror.pyro.level, 4, 'attribute_scaling mirror must agree with the authoritative table');
    assert.deepEqual(mirror.pyro.params, engine.pyro.params);
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check D — 剧毒斐波那契折算 + 按伤害值衰减
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check D] 剧毒斐波那契折算 / 每回合按伤害值衰减 / 冻结暂停');

check('D1 calcVenomFibonacciDamage matches the contracted 1..50 table and caps at 50 layers', () => {
    assert.deepEqual([...AS.VENOM_FIB_BAND_WEIGHTS], [1, 1, 2, 3, 5, 8, 13, 21, 34, 55]);
    const table = [[0, 0], [1, 1], [5, 5], [10, 10], [15, 20], [20, 35], [25, 60], [30, 100], [35, 165], [40, 270], [45, 440], [50, 715]];
    for (const [layers, expected] of table) {
        assert.equal(AS.calcVenomFibonacciDamage(layers), expected, `layers=${layers}`);
    }
    assert.equal(AS.calcVenomFibonacciDamage(60), 715, 'layers above 50 clamp to the 50-layer value');
    assert.equal(AS.calcVenomFibonacciDamage(-3), 0);
});

check('D2 the venom curve is monotonic and super-linear (the band weights really are Fibonacci)', () => {
    let prev = 0;
    for (let l = 0; l <= 50; l += 1) {
        const v = AS.calcVenomFibonacciDamage(l);
        assert.ok(v >= prev, `curve must never drop at layer ${l}`);
        prev = v;
    }
    const at10 = AS.calcVenomFibonacciDamage(10);
    const at20 = AS.calcVenomFibonacciDamage(20);
    const at30 = AS.calcVenomFibonacciDamage(30);
    assert.ok(at20 / at10 >= 3, '20 layers must be at least 3x the 10-layer venom');
    assert.ok(at30 / at20 >= 2.5, '30 layers must be at least 2.5x the 20-layer venom');
});

check('D3 calcVenomTurnDecay drops 25% of the damage value, floor 0, and reduction slows it to 5%', () => {
    assert.equal(AS.calcVenomTurnDecay(100), 75);
    assert.equal(AS.calcVenomTurnDecay(100, 0.25), 81);
    assert.equal(AS.calcVenomTurnDecay(100, 0.8), 95);
    assert.equal(AS.calcVenomTurnDecay(12), 9);
    assert.equal(AS.calcVenomTurnDecay(3), 2);
    assert.equal(AS.calcVenomTurnDecay(1), 0);
    assert.equal(AS.calcVenomTurnDecay(0), 0);
    let prev = 1000;
    for (let d = 1000; d > 0; d = Math.floor(d * 0.5)) {
        const next = AS.calcVenomTurnDecay(d);
        assert.ok(next < d || d === 0, 'decay must strictly shrink a positive pool');
        prev = next;
    }
    assert.equal(prev >= 0, true);
});

check('D4 enemy.applyVenom converts layers through Fibonacci into venomDamage and keeps venomStacks in sync', () => {
    const e = makeEnemy();
    assert.equal(e.venomDamage, 0);
    e.applyVenom(20);
    assert.equal(e.venomDamage, 35, '20 layers => 35 venom damage');
    assert.equal(e.venomStacks, 35, 'legacy stack mirror must round the damage pool');
    e.applyVenomDamage(5);
    assert.equal(e.venomDamage, 40);
    assert.equal(e.venomStacks, 40);
    const e2 = makeEnemy();
    e2.applyVenom(50);
    assert.equal(e2.venomDamage, 715);
});

check('D5 a real turn settles the damage pool and decays by value: 100 -> 75, overheated double tick, freeze pauses', () => {
    const host = makePhaseHost();

    const plain = makeEnemy();
    plain.venomDamage = 100;
    plain.temp = 0;
    const hp0 = plain.hp;
    PHASE.game_phase.phase_enemy_processTurn.call(host, plain);
    assert.equal(hp0 - plain.hp, 100, 'one tick of 100 damage');
    assert.equal(plain.venomDamage, 75, 'settlement decays the pool by 25% of its value (not to zero)');
    assert.equal(plain.venomStacks, 75);

    const hot = makeEnemy();
    hot.venomDamage = 100;
    hot.temp = 110;
    const hp1 = hot.hp;
    PHASE.game_phase.phase_enemy_processTurn.call(host, hot);
    assert.ok(hp1 - hot.hp >= 200, `overheated enemies take two venom ticks (got ${hp1 - hot.hp})`);
    assert.equal(hot.venomDamage, 75, 'double tick still decays by value once');

    const tough = makeEnemy();
    tough.venomDamage = 100;
    tough.temp = 0;
    tough._venomDecayReduction = 0.8;
    PHASE.game_phase.phase_enemy_processTurn.call(host, tough);
    assert.equal(tough.venomDamage, 95, 'affix decay reduction slows the bleed to 5%');

    const frozen = makeEnemy();
    frozen.venomDamage = 100;
    frozen.temp = -90;
    const hp2 = frozen.hp;
    PHASE.game_phase.phase_enemy_processTurn.call(host, frozen);
    assert.equal(hp2 - frozen.hp, 0, 'a frozen enemy takes no venom tick');
    assert.equal(frozen.venomDamage, 100, 'and the pool must not decay while frozen');
});

check('D5a 50 actual venom layers produce principal 715, then real turns settle 715 and 536', () => {
    const host = makePhaseHost();
    const enemy = makeEnemy();
    enemy.applyVenom(50);
    assert.equal(enemy.venomDamage, 715);
    const turns = [715, 536].map((expected, index) => {
        enemy.hasActedThisTurn = false;
        host.turn = index + 1;
        const hp = enemy.hp;
        host.phase_enemy_processTurn(enemy);
        assert.equal(hp - enemy.hp, expected);
        const principal = index === 0 ? 536 : 402;
        assert.equal(enemy.venomDamage, principal);
        assert.equal(enemy.venomStacks, principal);
        return { tickDamage: expected, remainingPrincipal: principal };
    });
    console.log('    venom turns', JSON.stringify(turns));
});

check('D6 the status readout mirrors the settlement maths (amount, overheat, freeze pause)', () => {
    const e = makeEnemy();
    e.venomDamage = 100;
    e.temp = 0;
    const base = READOUT.readEnemyVenomPerTurn(e);
    assert.equal(base.amount, 100);
    assert.equal(base.paused, false);

    e.temp = 110;
    const hot = READOUT.readEnemyVenomPerTurn(e);
    assert.ok(hot.amount >= 200, `readout must show the double tick (got ${hot.amount})`);

    e.temp = -90;
    const frozen = READOUT.readEnemyVenomPerTurn(e);
    assert.equal(frozen.paused, true);
    assert.equal(frozen.amount, 0);

    const legacy = makeEnemy();
    legacy.venomStacks = 20;
    legacy.temp = 0;
    assert.equal(READOUT.readEnemyVenomPerTurn(legacy).amount, 35, 'old saves that only carry venomStacks still read the Fibonacci value');
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check E — 散射 20%/层
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check E] 散射 20%/层（1/2/3/5/16/25/50 → 2/3/2/2/5/6/11 弹）');

check('E1 computeScatterSplit is the single source of truth for 0..100 layers', () => {
    const expect = {
        0: [0, 0, 0, 1], 1: [0, 0.2, 1, 2], 2: [0, 0.2, 2, 3], 3: [0, 0.6, 1, 2], 5: [1, 0, 1, 2],
        8: [1, 0.6, 2, 3], 16: [3, 0.2, 4, 5], 20: [4, 0, 4, 5], 25: [5, 0, 5, 6],
        35: [7, 0, 7, 8], 50: [10, 0, 10, 11], 100: [10, 0, 10, 11],
    };
    for (const [layers, [full, share, copies, shots]] of Object.entries(expect)) {
        const s = AS.computeScatterSplit(Number(layers));
        assert.equal(s.full, full, `L=${layers} full`);
        assert.equal(s.partialShare, share, `L=${layers} partialShare`);
        assert.equal(s.physicalCopies, copies, `L=${layers} physicalCopies`);
        assert.equal(s.totalShots, shots, `L=${layers} totalShots`);
        assert.ok(near(s.full + s.partialCount * s.partialShare, Math.min(50, Number(layers)) * 0.2));
        assert.equal(s.overflow, 0, 'scatter overflow is 0 in 17.2 (no layer compression)');
        assert.equal(s.condensedDamageMult, 1, 'scatter no longer carries a condensation multiplier');
        assert.equal(s.fanHalfAngleRad, 0.9075, 'the raw fan is locked at ±52°');
        if (s.partialCount > 0) {
            assert.ok(near(s.partialScale, 0.56 + 0.34 * share, 1e-3), `L=${layers} partialScale`);
        } else {
            assert.equal(s.partialScale, 0);
        }
    }
});

check('E2 the shot ladder 1/2/3/5/16/25/50 => 2/3/2/2/5/6/11 holds for split and scatterCopies', () => {
    const ladder = [[1, 2], [2, 3], [3, 2], [5, 2], [16, 5], [25, 6], [50, 11]];
    for (const [layers, shots] of ladder) {
        assert.equal(AS.computeScatterSplit(layers).totalShots, shots, `split L=${layers}`);
        const copies = PR.scatterCopies({}, { scatter: layers });
        assert.equal(copies.totalShots, shots, `copies L=${layers}`);
        assert.equal(copies.physicalCopies, shots - 1);
        assert.equal(copies.partialShare, AS.computeScatterSplit(layers).partialShare);
    }
});

check('E3 projectile_recipe bakes the fan narrowing once (only >= 20 layers) and never re-narrows downstream', () => {
    const fanAt = (l) => PR.scatterCopies({}, { scatter: l }).fanHalfAngleRad;
    assert.equal(fanAt(1), 0.9075);
    assert.equal(fanAt(16), 0.9075);
    assert.equal(fanAt(19), 0.9075);
    assert.ok(near(fanAt(20), 0.7714, 1e-3), `L=20 fan should be 0.9075*0.85 (got ${fanAt(20)})`);
    assert.ok(near(fanAt(35), 0.726, 1e-2), `L=35 fan should narrow to 0.726 (got ${fanAt(35)})`);
    assert.ok(near(fanAt(50), 0.6353, 1e-3), `L=50 fan should narrow to 0.6353 (got ${fanAt(50)})`);
    const spawnSrc = stripJs(read('src/spawn_system.js'));
    assert.ok(!/baseFan\s*\*\s*\(1\s*-\s*scatterAngleReduction\)/.test(spawnSrc), 'spawn must not narrow the fan a second time');
    assert.ok(/fanHalfAngleRad/.test(spawnSrc), 'spawn must consume the engine fan');
});

check('E4 card tiers match physical copies and retain one ring and partial scale 0.56+0.34×share', () => {
    const ladder = [[0, 1], [1, 2], [2, 3], [3, 2], [5, 2], [16, 5], [25, 6], [50, 11], [100, 11]];
    for (const [layers, count] of ladder) {
        const f = AMMO_VIS.getScatterFormation(layers, 10);
        assert.equal(f.length, count, `L=${layers} pellet count`);
        const mains = f.filter((p) => p.role === 'main');
        assert.equal(mains.length, 1, `L=${layers} exactly one main`);
        assert.equal(f[f.length - 1].role, 'main', `L=${layers} main must be drawn last`);
        assert.equal(f.filter((p) => p.ring === true).length, 1, `L=${layers} exactly one ring`);
        assert.equal(mains[0].ring, true);
        assert.ok(f.every((p, i) => i === 0 || p.z >= f[i - 1].z), `L=${layers} z must ascend`);
        const partials = f.filter((p) => p.role === 'partial');
        assert.equal(partials.length, AS.computeScatterSplit(layers).partialCount, `L=${layers} visual/physical partial count`);
        for (const p of partials) {
            assert.ok(near(p.scale, 0.56 + 0.34 * p.dmgShare, 1e-3), `partial scale must follow its share (${p.scale} vs ${p.dmgShare})`);
            assert.ok(p.dmgShare >= 0.2 && p.dmgShare <= 0.8);
        }
        assert.equal(f.some((p) => p.role === 'half'), false, 'the retired half role must be gone');
        assert.equal(f.isOverdriven, layers > 50, 'overdrive only exists above the 50-layer cap');
    }
    const sixteen = AMMO_VIS.getScatterFormation(16, 10);
    assert.equal(sixteen.fullCopies, 3);
    assert.equal(sixteen.partialShare, 0.2);
    assert.equal(sixteen.totalShots, 5);
});

check('E5 real spawn_spawnBullet emits the exact 20%/layer volley (2/2/2/5/6/11) with partial damage scaled', () => {
    const config = { damage: 10 };
    const volley = (scatter) => {
        const host = makeSpawnHost();
        host.spawn_spawnBullet(100, 300, new ENTITIES.Vec2(0, -10), { ...config, scatter }, 7, false);
        return host.projectiles;
    };

    const five = volley(5);
    assert.equal(five.length, 2, '5 layers = main + 1 full');
    assert.equal(five.filter((p) => p.config._scatterRole === 'full').length, 1);
    assert.equal(five.some((p) => p.config._scatterRole === 'partial'), false);

    const sixteen = volley(16);
    assert.equal(sixteen.length, 5, '16 layers = main + 3 full + 1 partial');
    assert.equal(sixteen.filter((p) => p.config._scatterRole === 'full').length, 3);
    const partial = sixteen.filter((p) => p.config._scatterRole === 'partial');
    assert.equal(partial.length, 1);
    assert.equal(partial[0].config._scatterPartialShare, 0.2);
    assert.equal(partial[0].config.damage, 2, '10 damage at 20% inheritance floors to 2');

    const fifty = volley(50);
    assert.equal(fifty.length, 11, '50 layers = main + 10 full');
    assert.equal(fifty.filter((p) => p.config._scatterRole === 'main').length, 1);
    assert.equal(fifty.filter((p) => p.config._scatterRole === 'full').length, 10);
    assert.equal(fifty.some((p) => p.config._scatterRole === 'partial'), false);
    for (const p of fifty.filter((x) => x.config._scatterRole === 'full')) {
        assert.equal(p.config.damage, 15, 'apex scatter perk applies the x1.5 scatter multiplier to every child');
    }
});

check('E6 every child flies inside ±fanHalfAngleRad and no child is ever reversed (|angle| < 90°)', () => {
    for (const layers of [1, 2, 3, 5, 16, 25, 35, 50]) {
        const host = makeSpawnHost();
        host.spawn_spawnBullet(100, 300, new ENTITIES.Vec2(0, -10), { damage: 10, scatter: layers }, 9, false);
        const fan = PR.scatterCopies({}, { scatter: layers }).fanHalfAngleRad;
        const kids = host.projectiles.filter((p) => p.config._scatterRole && p.config._scatterRole !== 'main');
        assert.equal(kids.length, PR.scatterCopies({}, { scatter: layers }).physicalCopies, `L=${layers} child count`);
        for (const kid of kids) {
            const angle = Number(kid.config._scatterAngle);
            assert.ok(Number.isFinite(angle), `L=${layers} child must record its angle`);
            assert.ok(Math.abs(angle) <= fan + 1e-9, `L=${layers} child angle ${angle} escapes the fan ${fan}`);
            assert.ok(Math.abs(angle) < Math.PI / 2, `L=${layers} child angle ${angle} would fly backwards`);
            assert.ok(kid.vel.y < 0, 'children must keep the forward component of the shot');
        }
        const spread = Math.max(...kids.map((k) => Math.abs(k.config._scatterAngle)));
        assert.ok(spread > 0 || kids.length === 1, `L=${layers} the volley must actually fan out`);
    }
});

function makeScatterCombatHost() {
    return Object.assign(makeSpawnHost(), combat_system, CollisionSystem, {
        width: 360, height: 400, round: 1, phase: 'combat',
        combatRandom: () => 0.99, ui_updateRoundDamage: noop, ui_updateDamageStats: noop,
        shotDamageHistory: [],
        projectileFateGuardEnabled: false,
    });
}

function scatterTarget(host, id, pos) {
    const target = new ENEMY_MOD.Enemy(pos.x, pos.y, 8, 8, 200, 200, 'normal', [], host);
    target.id = id;
    return target;
}

function assertSymmetricVolley(rows) {
    assert.equal(new Set(rows.map(row => row.id)).size, 3);
    const [left, main, right] = rows.sort((a, b) => a.angle - b.angle);
    assert.ok(left.angle < 0 && right.angle > 0);
    assert.equal(main.angle, 0);
    assert.ok(near(left.angle, -right.angle));
    assert.ok(main.hpLoss > 0 && near(left.hpLoss / main.hpLoss, 0.2) && near(right.hpLoss / main.hpLoss, 0.2));
    assert.ok(near((left.hpLoss + right.hpLoss) / main.hpLoss, 0.4));
}

check('E7 two scatter layers produce three distinct physical entities and exact HP shares on real impacts', () => {
    for (const [damage, multicast] of [[10, 0], [3, 10], [40, 0]]) {
        const host = makeScatterCombatHost();
        host.spawn_spawnBullet(180, 300, new ENTITIES.Vec2(0, -10), { damage, multicast, scatter: 2 }, 'scatter-pair');
        assert.equal(host.shotDamageMap.get('scatter-pair').projectileCount, 3);
        const rows = host.projectiles.map(projectile => {
            const angle = projectile.config._scatterAngle ?? 0;
            const target = scatterTarget(host, `target-${projectile.id}`, projectile.pos.add(projectile.vel.norm().mult(120)));
            return { projectile, target, angle };
        });
        host.enemies = rows.map(({ target }) => target);
        for (const { projectile } of rows) {
            for (let frame = 0; projectile.active && frame < 20; frame++) {
                projectile.update(360, 400, host.enemies, noop, 1);
            }
            assert.equal(projectile.destroyReason, 'enemy_hit');
        }
        const result = rows.map(({ projectile, target, angle }) => {
            assert.equal(projectile.lastHitEnemy, target);
            assert.ok(near(projectile.launchDamage, damage * (angle === 0 ? 1 : 0.2)));
            return { id: projectile.id, shotId: projectile.shotId, enemyId: target.id, angle,
                launchDamage: projectile.launchDamage, hpLoss: 200 - target.hp };
        });
        assertSymmetricVolley(result);
        console.log('    physical scatter', JSON.stringify({ damage, multicast, result }));
    }
});

check('E8 laser scatter preserves independent emitters and the 20% share even with low damage and sustained fire', () => {
    for (const [damage, multicast] of [[10, 0], [3, 10]]) {
        const host = makeScatterCombatHost();
        const recipe = { damage, multicast, scatter: 2, laser: 1, isLaser: true };
        const { fanHalfAngleRad } = PR.scatterCopies(host, recipe);
        const muzzle = new ENTITIES.Vec2(180, 300);
        const velocity = new ENTITIES.Vec2(0, -10);
        const targets = [-fanHalfAngleRad / 3, 0, fanHalfAngleRad / 3].map((angle, index) =>
            scatterTarget(host, `laser-target-${index}`, muzzle.add(velocity.rotate(angle).norm().mult(120))));
        host.enemies = targets;
        const receipts = [];
        host.combat_onLaserBeam = (points, _width, _color, id) => {
            const dir = points[1].sub(points[0]);
            receipts.push({ id, angle: Math.atan2(dir.x, -dir.y) });
        };
        host.spawn_spawnBullet(muzzle.x, muzzle.y, velocity, recipe, 'laser-pair');
        assert.equal(receipts.length, 3);
        const result = receipts.sort((a, b) => a.angle - b.angle)
            .map((row, index) => ({ ...row, enemyId: targets[index].id, hpLoss: 200 - targets[index].hp }));
        result[1].angle = Math.abs(result[1].angle) < 1e-9 ? 0 : result[1].angle;
        assertSymmetricVolley(result);
        if (multicast) {
            assert.deepEqual(new Set(host._continuousLaserState.emitters.map(em => em.recipe._laserEmitterId)),
                new Set(result.map(row => row.id)));
        }
        console.log('    laser scatter', JSON.stringify({ damage, multicast, result }));
    }
});

/* ── report ── */
const failed = results.filter((r) => !r.ok);
console.log('');
console.log(`[validate_v172_cap50_perks_affix_fibvenom_scatter20] ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) {
    console.error(`[validate_v172_cap50_perks_affix_fibvenom_scatter20] FAILED: ${failed.map((f) => f.name).join(' | ')}`);
    process.exit(1);
}
console.log('ALL 5 VER 17.2 MODULES (CAP50+INJECTION / PERKS-SSOT / AFFIX MASTERY / FIB VENOM / SCATTER 20%) CHECKS PASSED.');
