#!/usr/bin/env node
/**
 * tests/validate_v170_roundtable_v2_pwa_and_bgroup.mjs
 * Independent acceptance gate for Ver 17.0 (author: @v170-verifier, read-only over src/).
 *
 * Covered modules:
 *   Check 1  B1  Scatter formation visual==combat single source of truth
 *   Check 2  B2  Boss true severity + spatial ground telegraph
 *   Check 3  B3  targetRounds SSOT + locked station state
 *   Check 4      Roundtable V2 immersive rework
 *   Check 5      PWA + incremental hot update + progress bar
 *
 * Nothing in this file writes to src/ or the shell files; it only reads.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const countOf = (hay, needle) => hay.split(needle).length - 1;
const stripCss = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const stripJs = (js) => js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
const ruleOf = (css, selector) => {
    const idx = css.indexOf(selector);
    if (idx < 0) return '';
    const open = css.indexOf('{', idx);
    if (open < 0) return '';
    // brace-balanced scan: rule bodies can contain ${...} template braces
    let depth = 0;
    for (let i = open; i < css.length; i++) {
        const ch = css[i];
        if (ch === '{') depth += 1;
        else if (ch === '}') {
            depth -= 1;
            if (depth === 0) return css.slice(open + 1, i);
        }
    }
    return css.slice(open + 1);
};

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
        console.log(`  FAIL  ${name}`);
        console.log(`        ${String((err && err.message) || err).split('\n')[0]}`);
    }
}

let ammoVisuals;
let launcherRender;
let bossActions;
let gameSystem;
let hallUi;
let pwaUpdater;
let projectileModule;
try {
    ammoVisuals = await import('../src/render/composite_ammo_visuals.js');
    launcherRender = await import('../src/pixel/launcher_render.js');
    bossActions = await import('../src/combat/boss_turn_actions.js');
    gameSystem = await import('../src/game_system.js');
    hallUi = await import('../src/ui/workshop_hall_ui.js');
    pwaUpdater = await import('../src/ui/pwa_updater.js');
    projectileModule = await import('../src/entities/projectile.js');
} catch (err) {
    console.error('[validate_v170] FATAL: module bootstrap failed:', String((err && err.message) || err));
    process.exit(1);
}

/* ══════════════════════════════════════════════════════════════════════════════
 * Check 1 — B1 scatter formation (visual == combat)
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check 1] B1 scatter formation / ammoRamp / launcher+projectile rendering');

check('C1.1 getScatterFormation length === 1 + floor(L/5) + (L%5 ? 1 : 0), single trailing main, single ring', () => {
    // [Ver 17.2] 散射 20%/层：5 层 1 枚满继承副弹，余数补 1 枚 partial 副弹
    for (const L of [0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 15, 16, 20, 25, 35, 49, 50]) {
        const f = ammoVisuals.getScatterFormation(L, 10);
        const expected = L === 2 ? 3 : 1 + Math.floor(L / 5) + (L % 5 ? 1 : 0);
        assert.equal(f.length, expected, `L=${L} length mismatch`);
        const mains = f.filter((e) => e.role === 'main');
        assert.equal(mains.length, 1, `L=${L} must contain exactly 1 main`);
        assert.equal(f[f.length - 1].role, 'main', `L=${L} main must be last (top-most draw order)`);
        assert.equal(f.filter((e) => e.ring === true).length, 1, `L=${L} exactly one ring`);
        assert.equal(mains[0].ring, true, `L=${L} main must own the ring`);
        assert.ok(f.slice(0, -1).every((e) => e.ring === false), `L=${L} children must not carry a ring`);
        assert.ok(f.every((e, i) => i === 0 || e.z >= f[i - 1].z), `L=${L} formation must be z-ascending`);
        assert.equal(f.some((e) => e.role === 'half'), false, `L=${L} the retired half role must be gone`);
        assert.equal(f.filter((e) => e.role === 'partial').length, L === 2 ? 2 : Number(L % 5 !== 0));
    }
});

check('C1.2 scale main(1.0) > full(0.90) > partial(0.628@0.2) and dmgShare 1.0 / 1.0 / 0.2 (L=16)', () => {
    // [Ver 17.2] partial 副弹：scale = 0.56 + 0.34 × share，dmgShare = share
    const f = ammoVisuals.getScatterFormation(16, 12);
    const main = f.find((e) => e.role === 'main');
    const full = f.find((e) => e.role === 'full');
    const partial = f.find((e) => e.role === 'partial');
    assert.equal(main.scale, 1.0);
    assert.equal(full.scale, 0.90);
    assert.ok(partial, 'L=16 must carry one partial child');
    assert.ok(Math.abs(partial.scale - (0.56 + 0.34 * 0.2)) < 1e-3, `partial scale must be 0.628 (got ${partial.scale})`);
    assert.ok(main.scale > full.scale && full.scale > partial.scale);
    assert.equal(main.dmgShare, 1.0);
    assert.equal(full.dmgShare, 1.0);
    assert.equal(partial.dmgShare, 0.2);
    const pair = ammoVisuals.getScatterFormation(2, 12).filter(e => e.role === 'partial');
    assert.deepEqual(pair.map(e => e.dmgShare), [0.2, 0.2]);
    assert.ok(pair.every(e => Math.abs(e.scale - 0.628) < 1e-3) && pair[0].dx === -pair[1].dx && pair[0].dx < 0);
    for (const share of [0.4, 0.6, 0.8]) {
        const list = ammoVisuals.getScatterFormation(5 + Math.round(share * 5), 12);
        const p = list.find((e) => e.role === 'partial');
        assert.ok(p && Math.abs(p.scale - (0.56 + 0.34 * share)) < 1e-3, `share=${share} scale mismatch`);
    }
});

check('C1.3 angleMult narrows lateral fan (full dx scales with it, main stays centred)', () => {
    const wide = ammoVisuals.getScatterFormation(12, 10, { angleMult: 1 });
    const narrow = ammoVisuals.getScatterFormation(12, 10, { angleMult: 0.5 });
    const lat = (list) => Math.max(...list.filter((e) => e.role === 'full').map((e) => Math.abs(e.dx)));
    assert.ok(narrow.filter((e) => e.role === 'full').length >= 2, 'L=12 must expand at least 2 full children');
    assert.ok(lat(narrow) < lat(wide), `angleMult 0.5 must narrow lateral spread (${lat(narrow)} vs ${lat(wide)})`);
    assert.ok(Math.abs(lat(narrow) - lat(wide) * 0.5) < 1e-6, 'lateral spread must scale linearly with angleMult');
    for (const list of [wide, narrow]) {
        const main = list.find((e) => e.role === 'main');
        assert.equal(main.dx, 0, 'main must stay centred');
        assert.equal(main.dy, 0, 'main must stay centred');
    }
});

check('C1.4 ammoRamp keeps elemental identity (scatter+pyro -> fire, not scatter brass / slate)', () => {
    assert.equal(launcherRender.ammoRamp({ scatter: 3, pyro: 2 }), 'fire');
    assert.equal(launcherRender.ammoRamp({ scatter: 3, lightning: 2 }), 'volt');
    assert.equal(launcherRender.ammoRamp({ scatter: 3, cryo: 2 }), 'cyan');
    assert.equal(launcherRender.ammoRamp({ _scatterRole: 'half', scatter: 0, pyro: 2 }), 'fire');
    assert.equal(launcherRender.ammoRamp({ scatter: 3, isScatterChild: true, wind: 1 }), 'mint');
    const pure = launcherRender.ammoRamp({ scatter: 3 });
    assert.equal(typeof pure, 'string');
    assert.ok(pure.length > 0, 'pure scatter must still resolve a ramp');
});

check('C1.5 launcher_render.js shrinks half radius and overlays warm-gold core on main only', () => {
    const src = stripJs(read('src/pixel/launcher_render.js'));
    assert.ok(/scatterRole\s*===\s*'half'/.test(src), "launcher must branch on _scatterRole === 'half'");
    assert.ok(/baseRadius\s*\*\s*0\.66/.test(src), 'launcher half radius must use 0.66 scale');
    assert.ok(/baseRadius\s*-\s*2/.test(src), 'launcher half radius must be at least 2px smaller than main');
    assert.ok(/'main'/.test(src) && /scatterRole\s*===\s*'main'/.test(src), 'launcher must branch on main for the core');
    assert.ok(/RAMPS\.brass/.test(src) && /#efc75a/.test(src), 'launcher main core must use the warm brass gold');
    assert.ok(/fillRect\(Math\.round\(head\.x\), Math\.round\(head\.y\), 1, 1\)/.test(src), 'launcher main core must be a 1px warm-gold pixel');
});

check('C1.6 projectile.js applies the scatter scale exactly once (main > full > partial) and overlays warm-gold core on main only', () => {
    // [Ver 17.2] 散射缩放只由 attribute_scaling 决定（full 0.90 / partial 0.56+0.34×share），projectile 必须只乘一次：
    // 行为断言取代旧的「0.72 二次误缩」文本断言（该误缩已按契约删除）。
    const { Projectile } = projectileModule;
    const cfg = { damage: 6, scatter: 4 };
    const pMain = Projectile.calculateVisualParams({ ...cfg, _scatterRole: 'main' }, false);
    const pFull = Projectile.calculateVisualParams({ ...cfg, _scatterRole: 'full' }, true);
    const makePartial = (share) => Projectile.calculateVisualParams({
        ...cfg, _scatterRole: 'partial', _scatterPartialShare: share, _scatterInheritRatio: share,
    }, true);
    const pLow = makePartial(0.2);
    const pHigh = makePartial(0.8);
    assert.ok(pMain.radius > pFull.radius, `main must stay biggest (got ${pMain.radius} vs ${pFull.radius})`);
    assert.ok(pFull.radius > pHigh.radius && pHigh.radius > pLow.radius, 'partial children must shrink with their inheritance share');
    // 单次缩放：partial/main 的比值必须精确等于 0.56+0.34×share
    for (const [share, p] of [[0.2, pLow], [0.8, pHigh]]) {
        const ratio = p.radius / pMain.radius;
        const expected = 0.56 + 0.34 * share;
        assert.ok(Math.abs(ratio - expected) < 0.01, `share=${share} radius ratio must be ${expected.toFixed(3)} exactly once (got ${ratio.toFixed(3)})`);
    }
    assert.ok(Math.abs(pFull.radius / pMain.radius - 0.9) < 0.01, 'full children keep the single 0.90 scatter scale');
    assert.ok(pMain.radius - pLow.radius >= 2, 'a 20% partial child must be at least 2px smaller than the main');
    assert.ok(pMain.visualRadius <= 11.5 && pLow.visualRadius <= 11.5, 'visual radius must stay capped at 11.5px');
    assert.ok(Projectile.calculateVisualParams({}, false).radius > 0, 'an empty recipe must still produce a positive radius');

    const src = stripJs(read('src/entities/projectile.js'));
    assert.ok(!/this\.radius\s*\*\s*0\.72/.test(src) && !/this\.radius\s*-\s*2\b/.test(src), 'the legacy 0.72 double-shrink must be gone');
    assert.ok(Math.abs(pFull.visualRadius / pMain.visualRadius - 0.9) < 0.001, 'full visual scale applies exactly once');
    assert.ok(Math.abs(pLow.visualRadius / pMain.visualRadius - 0.628) < 0.001, 'partial visual scale applies exactly once');
    assert.ok(/config\._scatterRole\s*===\s*'main'/.test(src), 'projectile must branch on main for the core');
    assert.ok(/#efc75a/.test(src) && /ctx\.arc\(0,\s*0,\s*Math\.max\(1,\s*Math\.min\(1\.6/.test(src), 'projectile main core must be a warm-gold 1px-scale arc');
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check 2 — B2 boss true severity + spatial telegraph
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check 2] B2 boss severity invariants / telegraph table / spatial ground telegraph');

check('C2.1 volley severity is monotonic in fired count and capped at 3 (never 4)', () => {
    const sev = (fired) => bossActions.computeBossActionSeverity({ key: 'glacies_shard_volley', kind: 'volley', fired, volleyCount: fired });
    assert.equal(sev(1), 1);
    assert.equal(sev(2), 2);
    assert.equal(sev(3), 3);
    assert.equal(sev(4), 3);
    assert.equal(sev(9), 3);
    let prev = 0;
    for (const n of [1, 2, 3, 4, 5, 7]) {
        const s = sev(n);
        assert.ok(s >= prev, `severity must not drop when fired grows (${n})`);
        assert.ok(s <= 3, `volley can never reach severity 4 (fired=${n} -> ${s})`);
        prev = s;
    }
});

check('C2.2 devour / maw / force-maw are always severity 4, pull is not mis-promoted', () => {
    assert.equal(bossActions.computeBossActionSeverity({ key: 'chimera_thermal_devour', kind: 'devour' }), 4);
    assert.equal(bossActions.computeBossActionSeverity({ key: 'devourer_maw_feed', kind: 'devour' }), 4);
    assert.equal(bossActions.computeBossActionSeverity({ key: 'devourer_maw_feed', kind: 'summon', force: true }), 4);
    assert.equal(bossActions.computeBossActionSeverity({ key: 'devourer_abyss_pull', kind: 'pull', force: true }), 2);
});

check('C2.3 dual actions take max (extraActions / ctx.actions), never the sum', () => {
    const light = { key: 'glacies_shard_volley', kind: 'volley', fired: 1 };
    const buff = { key: 'viridis_spore_bloom', kind: 'buff', layers: 2 };
    assert.equal(bossActions.computeBossActionSeverity(light), 1);
    assert.equal(bossActions.computeBossActionSeverity(buff), 3);
    assert.equal(bossActions.computeBossActionSeverity(light, { actions: [buff] }), 3);
    assert.equal(bossActions.computeBossActionSeverity({ ...light, extraActions: [buff] }), 3);
    assert.equal(
        bossActions.computeBossActionSeverity(buff, { actions: [{ key: 'chimera_thermal_devour', kind: 'devour' }] }),
        4,
        'max must still honour a severity-4 devour companion'
    );
});

check('C2.4 BOSS_TELEGRAPH_FRAMES_BY_SEVERITY === {1:24,2:32,3:40,4:56} and is frozen', () => {
    assert.deepEqual({ ...bossActions.BOSS_TELEGRAPH_FRAMES_BY_SEVERITY }, { 1: 24, 2: 32, 3: 40, 4: 56 });
    assert.equal(Object.isFrozen(bossActions.BOSS_TELEGRAPH_FRAMES_BY_SEVERITY), true);
    assert.deepEqual([1, 2, 3, 4].map((s) => bossActions.BOSS_TELEGRAPH_FRAMES_BY_SEVERITY[s]), [24, 32, 40, 56]);
});

check('C2.5 arche enraged preview severity === actual severity (shared volley-count SSOT)', () => {
    for (const enraged of [false, true]) {
        const intent = { key: 'arche_archive_volley', kind: 'volley', volleyCount: 2 };
        const ctx = { isEnraged: enraged };
        const planned = bossActions.resolveBossVolleyCount(intent, ctx);
        const preview = bossActions.computeBossActionSeverity(intent, ctx);
        const actual = bossActions.computeBossActionSeverity(intent, { ...ctx, fired: planned });
        assert.equal(planned, enraged ? 3 : 2, `arche volley count enraged=${enraged}`);
        assert.equal(preview, actual, `preview must equal actual when enraged=${enraged}`);
        assert.equal(preview, enraged ? 3 : 2, `arche severity enraged=${enraged}`);
    }
    const src = stripJs(read('src/combat/boss_turn_actions.js'));
    assert.ok(/fired:\s*planned/.test(src), 'execute path must feed the planned count back into severity');
    assert.ok(countOf(src, 'resolveBossVolleyCount(') >= 2, 'preview and execute must share resolveBossVolleyCount');
    assert.ok(/severityForSingleAction/.test(src) && /Math\.max\(severity,\s*severityForSingleAction/.test(src), 'dual action severity must use max');
});

check('C2.6 boss_mechanism_vfx.js: no roundRect, panel yOffset >= 54, 3 shape-coded ground telegraphs', () => {
    const src = read('src/pixel/boss_mechanism_vfx.js');
    assert.equal(countOf(src, 'roundRect'), 0, 'zero rounded rectangles in the boss intent plate');
    const off = src.match(/BOSS_INTENT_PANEL_Y_OFFSET\s*=\s*(\d+)/);
    assert.ok(off, 'BOSS_INTENT_PANEL_Y_OFFSET must be declared');
    assert.ok(Number(off[1]) >= 54, `intent panel must be lifted at least 54px (got ${off[1]})`);
    for (const re of ['BOSS_VOLLEY_INTENT_RE', 'BOSS_GRAVITY_INTENT_RE', 'BOSS_AURA_INTENT_RE']) {
        assert.ok(src.includes(re), `ground telegraph must include ${re}`);
    }
    assert.ok(/fillRect\(startX/.test(src), 'volley telegraph must draw a row of target cells');
    assert.ok(/const arms = low \? 4 : 8/.test(src) && /pxLine\(g, ox, oy, tx, ty/.test(src), 'gravity telegraph must draw arrow arms');
    assert.ok(/const rings = \[\[r1/.test(src), 'aura telegraph must draw concentric rings');
    assert.ok(/severity >= 4/.test(src) && /BOSS_INTENT_DANGER/.test(src), 'severity 4 must add the danger marker');
    assert.ok(/bossTelegraphProgress/.test(src) && /0\.12 \+ 0\.18/.test(src), 'ground telegraph must brighten as the cast completes');
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check 3 — B3 targetRounds SSOT + locked stations
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check 3] B3 targetRounds SSOT / 4 read points / locked station state');

check('C3.1 resolveRunTargetRounds: default 20, campaign 100, endless infinity, intel priority', () => {
    const r = gameSystem.resolveRunTargetRounds;
    assert.equal(r(), 20, 'no game -> CONFIG targetRounds fallback (20)');
    assert.equal(r(null, null), 20);
    assert.equal(r({}, null), 20);
    assert.equal(r({ campaignMode: 'campaign_100f' }, null), 100);
    assert.equal(r({ saveData: { campaignMode: 'campaign_100f' } }, null), 100);
    assert.equal(r({ campaignMode: 'endless_101+' }, null), '∞');
    assert.equal(r({ campaignMode: 'campaign_100f' }, { targetRounds: 77 }), 77, 'intel numeric wins');
    assert.equal(r({ campaignMode: 'endless_101+' }, { targetRounds: 60 }), 60, 'intel numeric wins over endless');
    assert.equal(r({}, { targetRounds: '∞' }), '∞', 'intel infinity wins');
    assert.equal(r({ campaignMode: 'campaign_100f' }, { targetRounds: 0 }), 100, 'invalid intel falls through to mode');
});

check('C3.2 all four read points are closed onto the SSOT (no duplicated mode ternary)', () => {
    const hud = stripJs(read('src/pixel/hud_combat.js'));
    const ui = stripJs(read('src/ui_system.js'));
    const hall = stripJs(read('src/ui/workshop_hall_ui.js'));
    const sys = stripJs(read('src/game_system.js'));
    assert.ok(/import\s*\{[^}]*resolveRunTargetRounds[^}]*\}/.test(hud) && countOf(hud, 'resolveRunTargetRounds(') >= 1, 'hud_combat must import + call the SSOT');
    assert.ok(/import\s*\{[^}]*resolveRunTargetRounds[^}]*\}/.test(ui) && countOf(ui, 'resolveRunTargetRounds(') >= 2, 'ui_system must import + call the SSOT (HUD + default intel)');
    assert.ok(/import\s*\{[^}]*resolveRunTargetRounds[^}]*\}/.test(hall) && countOf(hall, 'resolveRunTargetRounds(') >= 2, 'workshop hall must import + call the SSOT (state + header)');
    assert.ok(countOf(sys, 'resolveRunTargetRounds(') >= 2, 'game_system must define and reuse the SSOT');
    for (const [name, src] of [['hud_combat.js', hud], ['ui_system.js', ui], ['workshop_hall_ui.js', hall]]) {
        assert.equal(countOf(src, "campaign_100f"), 0, `${name} must not keep a local campaign_100f branch`);
        assert.equal(countOf(src, "endless_101+"), 0, `${name} must not keep a local endless_101+ branch`);
    }
    assert.ok(/R\$\{escapeHtml\(intel\.round\)\}\/\$\{escapeHtml\(targetRounds\)\}/.test(hall), 'round table header must render through the resolved targetRounds');
});

check('C3.3 applyWorkshopStationLocks accepts string / true / object hints and leaves others unlocked', () => {
    const stations = [{ id: 'grind' }, { id: 'fusion' }, { id: 'rune_forge' }, { id: 'merchant_shop' }];
    hallUi.applyWorkshopStationLocks(stations, { grind: 'Craft Lv3', fusion: true, rune_forge: { unlockHint: 'Reach R10' } });
    const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
    assert.deepEqual({ locked: byId.grind.isLocked, hint: byId.grind.unlockHint }, { locked: true, hint: 'Craft Lv3' });
    assert.equal(byId.fusion.isLocked, true);
    assert.equal(byId.rune_forge.isLocked, true);
    assert.equal(byId.rune_forge.unlockHint, 'Reach R10');
    assert.equal(byId.merchant_shop.isLocked, false);
    assert.equal(byId.merchant_shop.unlockHint, '');
    const fromMap = [{ id: 'grind' }, { id: 'rune_forge' }];
    hallUi.applyWorkshopStationLocks(fromMap, new Map([['rune_forge', 'Reach R20']]));
    assert.equal(fromMap[1].isLocked, true);
    assert.equal(fromMap[1].unlockHint, 'Reach R20');
    hallUi.applyWorkshopStationLocks(fromMap, { rune_forge: { isLocked: false } });
    assert.equal(fromMap[1].isLocked, false, 'explicit unlocked object must clear a previous lock');
});

check('C3.4 buildWorkshopHallStations honours options.lockedStations / game.workshopLockedStations', () => {
    const viaOptions = hallUi.buildWorkshopHallStations({}, { lockedStations: { grind: true } });
    assert.ok(Array.isArray(viaOptions.stations) && viaOptions.stations.length >= 3, 'must build at least 3 stations');
    const grind = viaOptions.stations.find((s) => s.id === 'grind');
    assert.ok(grind && grind.isLocked === true, 'options.lockedStations must lock grind');
    assert.ok(viaOptions.stations.filter((s) => s.id !== 'grind').every((s) => s.isLocked === false), 'other stations stay unlocked');

    const viaGame = hallUi.buildWorkshopHallStations({ workshopLockedStations: { rune_forge: 'Reach R15' } });
    const locked = viaGame.stations.find((s) => s.id === 'rune_forge');
    assert.ok(locked && locked.isLocked === true && locked.unlockHint === 'Reach R15', 'game.workshopLockedStations must lock rune_forge');
});

check('C3.5 lock state renders brass lock icon + hint, clicks are inert, and the hall has zero emoji', () => {
    const src = read('src/ui/workshop_hall_ui.js');
    assert.ok(/awh-prop-lock/.test(src) && /awh-lock-mark/.test(src) && /awh-lock-hint/.test(src), 'locked station must render lock mark + hint');
    assert.ok(/AWH_ICON\.lock\('is-brass'\)/.test(src), 'lock glyph must come from the hand-drawn AWH_ICON.lock set');
    assert.ok(/lock:\s*\(cls\)\s*=>\s*S\(/.test(src), 'AWH_ICON.lock must exist as an SVG builder');
    assert.ok(/data-locked/.test(src), 'locked buttons must expose data-locked');
    assert.ok(/lockedStationIds\.has\(choiceId\)\) return;/.test(src), 'locked clicks must early-return (no glow, no transition)');
    const emoji = src.match(EMOJI_RE);
    assert.equal(emoji ? emoji.length : 0, 0, `hall UI must contain zero emoji (found ${emoji ? [...new Set(emoji)].join(' ') : ''})`);
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check 4 — Roundtable V2 immersive rework
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check 4] Roundtable V2 layout / header frag pill / 3D short names / ambient gradient');

function pngInfo(rel) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    const magic = buf.subarray(0, 8).toString('hex');
    return { magic, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
}

check('C4.1 workshop_table_cutout.png exists, is a real PNG, and is the wired table asset', () => {
    assert.ok(exists('assets/pixel-production/workshop_table_cutout.png'), 'cutout png must exist');
    const info = pngInfo('assets/pixel-production/workshop_table_cutout.png');
    assert.equal(info.magic, '89504e470d0a1a0a', 'cutout must be a valid PNG');
    assert.ok(info.w > 300 && info.h > 300, `cutout must be a usable resolution (got ${info.w}x${info.h})`);
    assert.ok(info.bytes > 50000, 'cutout must not be a placeholder');
    const ui = read('src/ui/workshop_hall_ui.js');
    const css = read('src/styles/workshop_hall_diegetic.css');
    assert.ok(/WORKSHOP_TABLE_CUTOUT\s*=\s*'assets\/pixel-production\/workshop_table_cutout\.png'/.test(ui), 'cutout path must be exported');
    assert.ok(/awh-table-cutout/.test(ui) && /WORKSHOP_TABLE_CUTOUT/.test(ui), 'cutout must be rendered in the stage');
    assert.ok(/--awh-img-cutout:\s*url\('\.\.\/\.\.\/assets\/pixel-production\/workshop_table_cutout\.png'\)/.test(css), 'cutout must be available to the stylesheet');
});

check('C4.2 fixed 390px scale box is gone; stage is full-width fluid and the table follows measured width', () => {
    const src = read('src/ui/workshop_hall_ui.js');
    const css = read('src/styles/workshop_hall_diegetic.css');
    assert.equal(countOf(src, '390px'), 0, 'no 390px fixed box may remain in the hall UI');
    const stage = ruleOf(src, '#normal-workshop-dispatch-overlay .awh-stage {');
    assert.ok(stage, '.awh-stage rule must exist');
    assert.ok(/width:\s*100%/.test(stage), '.awh-stage must be width:100%');
    assert.ok(!/transform:\s*scale\(/.test(stage), '.awh-stage must not be scaled down');
    const wrap = ruleOf(src, '#normal-workshop-dispatch-overlay .awh-table-wrap {');
    assert.ok(/width:\s*var\(--awh-table-w,\s*100%\)/.test(wrap), 'table wrap must follow the measured --awh-table-w (100% fallback)');
    assert.ok(/max-width:\s*100%/.test(wrap), 'table wrap must not overflow the viewport');
    assert.ok(/awh-round-table-stage|is-grid-4/.test(src), 'round table stage container must still exist');
});

check('C4.3 legacy .awh-drawer-bank / .awh-empty-seat / .awh-armed-bar are fully removed', () => {
    for (const rel of ['src/ui/workshop_hall_ui.js', 'src/styles/workshop_hall_diegetic.css']) {
        const src = read(rel);
        for (const cls of ['awh-drawer-bank', 'awh-empty-seat', 'awh-armed-bar']) {
            assert.equal(countOf(src, cls), 0, `${rel} must not contain ${cls}`);
        }
    }
});

check('C4.4 fragments moved to the header pill (.awh-frag-pill), single instance above the table', () => {
    const src = read('src/ui/workshop_hall_ui.js');
    assert.equal(countOf(src, 'awh-frag-pill'), 4, 'frag pill must be defined once (markup + 3 CSS rules)');
    const headerStart = src.indexOf('<header class="awh-header">');
    const headerEnd = src.indexOf('</header>', headerStart);
    assert.ok(headerStart > 0 && headerEnd > headerStart, 'hall must render a <header class="awh-header">');
    const header = src.slice(headerStart, headerEnd);
    assert.ok(/awh-frag-pill/.test(header), 'fragment pill must live in the header');
    assert.ok(/runFragments/.test(header), 'header pill must display the run fragment count');
    assert.ok(header.indexOf('awh-frag-pill') < header.indexOf('awh-lower-row'), 'frag pill must sit in the top info row, not the NPC row');
    const css = read('src/styles/workshop_hall_diegetic.css');
    assert.ok(/\.awh-frag-pill\s*\{/.test(css), 'frag pill styling must exist in the diegetic sheet');
    assert.ok(/awh-frag-crystal/.test(css) && /awh-frag-read/.test(css), 'frag pill crystal + numeric readout must be styled');
});

check('C4.5 3D floating short names + single-click .is-selected-glow + 240ms transition, synthetic click 0ms', () => {
    const src = read('src/ui/workshop_hall_ui.js');
    const css = read('src/styles/workshop_hall_diegetic.css');
    assert.ok(/shortName:\s*'/.test(src), 'stations must declare 3-4 char short names');
    assert.ok(/awh-prop-name-3d'\)?>?\$\{escapeHtml\(shortName\)\}/.test(src) || /class="awh-prop-name-3d">\$\{escapeHtml\(shortName\)\}/.test(src), 'short name must render as .awh-prop-name-3d');
    const propName = ruleOf(css, '#normal-workshop-dispatch-overlay .awh-prop-name {');
    assert.ok(/perspective:\s*420px/.test(propName) && /transform-style:\s*preserve-3d/.test(propName), '3D floating name must use perspective + preserve-3d');
    const name3d = ruleOf(css, '#normal-workshop-dispatch-overlay .awh-prop-name-3d {');
    assert.ok(/rotateX\(18deg\)/.test(name3d) && /rotateY\(var\(--awh-tilt/.test(name3d), '3D name must tilt on X/Y');
    assert.ok(/awhFloat3d/.test(name3d), '3D name must float');
    assert.ok(/classList\??\.add\('is-selected-glow'\)/.test(src), 'click must add .is-selected-glow');
    assert.ok(/\},\s*240\);/.test(src), 'transition must advance after 240ms');
    assert.ok(/is-transitioning/.test(src) && /awhStageAdvance 240ms/.test(src), '240ms stage advance animation must exist');
    assert.ok(/awhSelectFlash 240ms/.test(css), '240ms selection flash must exist');
    assert.ok(/isSynthetic/.test(src) && /ev\?\.isTrusted !== true/.test(src), 'synthetic clicks must be detected');
    const syntheticBlock = src.slice(src.indexOf('if (isSynthetic || reduceMotion) {'));
    assert.ok(/if \(isSynthetic \|\| reduceMotion\) \{\s*chooseStation\(choiceId\);\s*return;/.test(syntheticBlock), 'synthetic click must call chooseStation immediately (0ms)');
    assert.ok(/prefers-reduced-motion: reduce/.test(src), 'reduced motion must also bypass the delay');
});

check('C4.6 .awh-title no longer uses padding-bottom: 22px and is optically centred', () => {
    const css = stripCss(read('src/styles/workshop_hall_diegetic.css'));
    const title = ruleOf(css, '#normal-workshop-dispatch-overlay .awh-title {');
    assert.ok(title, '.awh-title rule must exist');
    assert.equal(countOf(title, 'padding-bottom: 22px'), 0, '.awh-title must not keep padding-bottom: 22px');
    assert.ok(!/padding-bottom/.test(title) || !/22px/.test(title), '.awh-title must not bottom-pad by 22px');
    const src = read('src/ui/workshop_hall_ui.js');
    const inlineTitle = ruleOf(src, '#normal-workshop-dispatch-overlay .awh-title {');
    assert.ok(/padding:\s*0 18px/.test(inlineTitle), '.awh-title must use symmetric horizontal padding only');
    assert.equal(countOf(inlineTitle, 'padding-bottom'), 0, '.awh-title must not bottom-pad at all');
});

check('C4.7 NPC parchment note font-size >= 13px', () => {
    const css = stripCss(read('src/styles/workshop_hall_diegetic.css'));
    const strip = ruleOf(css, '#normal-workshop-dispatch-overlay .awh-whisper-strip {');
    const m = strip.match(/font-size:\s*([\d.]+)px/);
    assert.ok(m, 'NPC parchment rule must declare font-size');
    assert.ok(Number(m[1]) >= 13, `NPC parchment font-size must be >= 13px (got ${m[1]}px)`);
    assert.ok(/background-color:\s*#c7aa76/.test(strip) || /--awh-img-parch/.test(strip), 'NPC note must stay on parchment, not a dark panel');
});

check('C4.8 overlay background is a bottom-up translucent battlefield veil, not solid #05060a', () => {
    const ui = read('src/ui/workshop_hall_ui.js');
    const css = read('src/styles/workshop_hall_diegetic.css');
    const overlay = ruleOf(ui, '#normal-workshop-dispatch-overlay {');
    const veil = overlay.match(/linear-gradient\(to top,[^;]+\)/);
    assert.ok(veil, 'overlay must use a bottom-up (to top) gradient veil');
    assert.ok(/rgba\([^)]+\)\s*0%/.test(veil[0]), 'veil gradient must start at the bottom edge');
    const alphas = [...veil[0].matchAll(/rgba\([^)]*,\s*([\d.]+)\)/g)].map((m) => Number(m[1]));
    assert.ok(alphas.length >= 3, 'veil gradient must have several alpha stops');
    assert.ok(Math.max(...alphas) < 1 && Math.min(...alphas) > 0, `veil alpha must stay translucent at both ends (${alphas.join(',')})`);
    assert.ok(alphas[0] > alphas[alphas.length - 1], `veil must be darkest at the bottom, clearer at the top (${alphas.join(',')})`);
    assert.equal(countOf(stripCss(css), '#05060a'), 0, 'diegetic CSS must not paint a solid #05060a background');
    assert.ok(!/background:\s*#05060a/.test(overlay), 'overlay must never fall back to a solid #05060a fill');
    const ambient = ruleOf(css, '#normal-workshop-dispatch-overlay .awh-ambient {');
    assert.ok(/display:\s*none\s*!important/.test(ambient), 'the full-screen blurred ambient layer must be display:none so the live battle canvas shows through');
    assert.equal(countOf(overlay, '#05060a'), 0, 'overlay must not use the solid #05060a stone wall');
    const veil2 = overlay.match(/linear-gradient\(to bottom,[^;]+?\)\)/);
    if (veil2) {
        const topStop = [...veil2[0].matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
        assert.ok(Math.max(...topStop) <= 68, `top HUD mask must stay within the first 68px (got ${topStop.join(',')})`);
    }
});

/* ══════════════════════════════════════════════════════════════════════════════
 * Check 5 — PWA + incremental update + progress bar
 * ═══════════════════════════════════════════════════════════════════════════════ */
console.log('\n[Check 5] PWA manifest / icons / updater / incremental diff / sw persistence');

check('C5.1 manifest.webmanifest + pwa_asset_manifest.json + icons + pwa_updater.js all exist and are valid', () => {
    for (const rel of ['manifest.webmanifest', 'pwa_asset_manifest.json', 'assets/icons/pwa_icon_192.png', 'assets/icons/pwa_icon_512.png', 'src/ui/pwa_updater.js']) {
        assert.ok(exists(rel), `${rel} must exist`);
    }
    const manifest = JSON.parse(read('manifest.webmanifest'));
    assert.ok(manifest.name && manifest.short_name, 'manifest must declare name + short_name');
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.display, 'standalone');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest must declare icons');
    const icon192 = manifest.icons.find((i) => i.sizes === '192x192');
    const icon512 = manifest.icons.find((i) => i.sizes === '512x512');
    assert.ok(icon192 && icon192.type === 'image/png' && icon192.src.includes('pwa_icon_192.png'), 'manifest must expose the 192 icon');
    assert.ok(icon512 && icon512.type === 'image/png' && icon512.src.includes('pwa_icon_512.png'), 'manifest must expose the 512 icon');
    assert.ok(manifest.icons.some((i) => String(i.purpose || '').includes('maskable')), 'manifest must declare a maskable icon');
    assert.ok(manifest.theme_color && manifest.background_color, 'manifest must declare theme/background colours');

    const p192 = pngInfo('assets/icons/pwa_icon_192.png');
    const p512 = pngInfo('assets/icons/pwa_icon_512.png');
    assert.deepEqual([p192.magic, p192.w, p192.h], ['89504e470d0a1a0a', 192, 192], '192 icon must be a real 192x192 PNG');
    assert.deepEqual([p512.magic, p512.w, p512.h], ['89504e470d0a1a0a', 512, 512], '512 icon must be a real 512x512 PNG');

    const assets = JSON.parse(read('pwa_asset_manifest.json'));
    assert.equal(typeof assets.version, 'string');
    assert.ok(assets.version.length > 0, 'asset manifest must carry a version');
    assert.ok(Array.isArray(assets.files) && assets.files.length > 100, 'asset manifest must enumerate the whole bundle');
    assert.equal(assets.files.length, assets.totalFiles, 'totalFiles must match the file list');
    for (const entry of assets.files.slice(0, 50)) {
        assert.equal(typeof entry.path, 'string');
        assert.equal(typeof entry.sha256, 'string');
        assert.ok(entry.sha256.length >= 8, `sha256 for ${entry.path} looks too short`);
        assert.equal(typeof entry.bytes, 'number');
        assert.ok(entry.group === 'core' || entry.group === 'assets' || entry.group === 'asset', `unexpected group for ${entry.path}`);
    }
    const coreEntry = assets.files.find((e) => e.path === 'index.html');
    assert.ok(coreEntry && coreEntry.group === 'core', 'index.html must be tracked as a core asset');

    for (const fn of ['diffAssetManifest', 'formatBytes', 'formatProgressText', 'initPwaHotUpdater']) {
        assert.equal(typeof pwaUpdater[fn], 'function', `pwa_updater.js must export ${fn}`);
    }
});

check('C5.2 node scripts/build_pwa_manifest.mjs --check exits 0 (manifest matches disk)', () => {
    let out = '';
    assert.doesNotThrow(() => {
        out = execFileSync(process.execPath, ['scripts/build_pwa_manifest.mjs', '--check'], {
            cwd: ROOT,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 300000,
        });
    }, 'build_pwa_manifest --check must exit 0');
    assert.ok(/--check/.test(out), 'check mode must report its verdict');
});

check('C5.3 diffAssetManifest: unchanged 0 downloads, single change 1 download, deletions queued', () => {
    const remote = {
        version: 'v-test',
        files: [
            { path: 'src/a.js', sha256: 'hash-a', bytes: 100, group: 'core' },
            { path: 'assets/b.png', sha256: 'hash-b', bytes: 60, group: 'asset' },
        ],
    };
    const clean = pwaUpdater.diffAssetManifest({ 'src/a.js': 'hash-a', 'assets/b.png': 'hash-b' }, remote);
    assert.equal(clean.downloadFiles, 0, 'unchanged bundle must download nothing');
    assert.equal(clean.skippedFiles, 2);
    assert.equal(clean.bytesToDownload, 0);
    assert.equal(clean.skippedBytes, 160);
    assert.equal(clean.percent, 100);
    assert.deepEqual(clean.toDelete, []);

    const oneChanged = pwaUpdater.diffAssetManifest({ 'src/a.js': 'hash-a', 'assets/b.png': 'hash-old' }, remote);
    assert.equal(oneChanged.downloadFiles, 1, 'exactly the changed file must be queued');
    assert.deepEqual(oneChanged.toDownload.map((e) => e.path), ['assets/b.png']);
    assert.equal(oneChanged.bytesToDownload, 60);
    assert.equal(oneChanged.skippedFiles, 1);
    assert.equal(oneChanged.coreUpdated, false);

    const deleted = pwaUpdater.diffAssetManifest({ 'src/a.js': 'hash-a', 'assets/b.png': 'hash-b', 'assets/gone.png': 'hash-g' }, remote);
    assert.deepEqual(deleted.toDelete, ['assets/gone.png'], 'files removed remotely must enter the cleanup queue');
    assert.equal(deleted.downloadFiles, 0);

    const coreChanged = pwaUpdater.diffAssetManifest({ 'src/a.js': 'hash-old', 'assets/b.png': 'hash-b' }, remote);
    assert.equal(coreChanged.coreUpdated, true, 'a changed core file must be flagged for reload');

    const lostCache = pwaUpdater.diffAssetManifest(
        { 'src/a.js': 'hash-a', 'assets/b.png': 'hash-b' },
        remote,
        new Set(['src/a.js'])
    );
    assert.deepEqual(lostCache.toDownload.map((e) => e.path), ['assets/b.png'], 'hash matches but missing from cache must self-heal by re-downloading');
});

check('C5.4 sw.js keeps echo-alchemist-persistent-v1 across versions and never clears it on activate', () => {
    const sw = read('sw.js');
    assert.ok(/const PERSISTENT_CACHE = 'echo-alchemist-persistent-v1'/.test(sw) || /PERSISTENT_CACHE\s*=\s*'echo-alchemist-persistent-v1'/.test(sw), 'persistent cache name must be the cross-version store');
    const verMatch = sw.match(/const CACHE_VERSION = '([^']+)'/);
    assert.ok(verMatch, 'sw.js must declare a versioned CACHE_VERSION');
    const verParts = verMatch[1].match(/^v(\d{8})-v(\d+)$/);
    assert.ok(verParts, `CACHE_VERSION must look like vYYYYMMDD-vN (got ${verMatch[1]})`);
    assert.ok(Number(verParts[2]) >= 170, `sw.js must ship at least the Ver 17.0 stamp (got ${verMatch[1]})`);
    const activate = sw.slice(sw.indexOf("addEventListener('activate'"), sw.indexOf("addEventListener('fetch'") > 0 ? sw.indexOf("addEventListener('fetch'") : undefined);
    assert.ok(activate.length > 0, 'activate handler must exist');
    assert.ok(/name === PERSISTENT_CACHE \|\| name === META_CACHE\) return null;/.test(activate), 'activate must skip (never delete) the persistent cache');
    assert.ok(!/caches\.delete\(PERSISTENT_CACHE\)/.test(sw), 'persistent cache must never be deleted');
    assert.ok(/LEGACY_CACHE_PREFIXES/.test(sw), 'only legacy versioned caches may be swept');
    assert.ok(/persistent/i.test(sw) && /cache-first/.test(sw), 'assets must be served persistent cache-first');
});

check('C5.5 index.html wires manifest, viewport-fit=cover, apple standalone and the hot updater', () => {
    const html = read('index.html');
    assert.ok(/<link rel="manifest" href="\.\/manifest\.webmanifest">/.test(html), 'index.html must link the web manifest');
    assert.ok(/viewport-fit=cover/.test(html), 'viewport must opt into the safe-area cover');
    assert.ok(/<meta name="apple-mobile-web-app-capable" content="yes">/.test(html), 'iOS standalone meta must be present');
    assert.ok(/import \{ initPwaHotUpdater \} from '\.\/src\/ui\/pwa_updater\.js'/.test(html), 'index.html must import the hot updater');
    assert.ok(/initPwaHotUpdater\(/.test(html), 'index.html must boot the hot updater');
});

check('C5.6 sw.js and index.html cache stamps are aligned on the Ver 17.0 version', () => {
    const swVer = read('sw.js').match(/const CACHE_VERSION = '([^']+)'/);
    assert.ok(swVer, 'sw.js must declare CACHE_VERSION');
    const m = swVer[1].match(/^v(\d{8})-v(\d+)$/);
    assert.ok(m, `CACHE_VERSION must look like vYYYYMMDD-vN (got ${swVer[1]})`);
    assert.ok(Number(m[2]) >= 170, `Ver 17.0 release stamp must be >= v170 (got ${swVer[1]})`);
    const stamp = `${m[1]}-v${m[2]}`;
    const html = read('index.html');
    assert.equal(countOf(html, `?v=${stamp}`), 15, `index.html must stamp exactly 15 assets with ?v=${stamp}`);
    const stale = [...html.matchAll(/\?v=(\d{8}-v\d+)/g)].map((x) => x[1]).filter((v) => v !== stamp);
    assert.deepEqual(stale, [], `index.html must not keep stamps that disagree with sw.js (got ${stale.join(',')})`);
    assert.ok(/CACHE_VERSION/.test(read('scripts/build_pwa_manifest.mjs')), 'manifest builder must read the same CACHE_VERSION');
    const manifestVersion = JSON.parse(read('pwa_asset_manifest.json')).version;
    assert.equal(manifestVersion, swVer[1], `pwa_asset_manifest.version must equal sw.js CACHE_VERSION (${manifestVersion} vs ${swVer[1]})`);
});

/* ══════════════════════════════════════════════════════════════════════════════ */
const failed = results.filter((r) => !r.ok);
console.log('');
console.log(`[validate_v170_roundtable_v2_pwa_and_bgroup] ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) {
    console.error(`[validate_v170_roundtable_v2_pwa_and_bgroup] FAILED: ${failed.map((f) => f.name).join(' | ')}`);
    process.exit(1);
}
console.log('ALL 5 VER 17.0 MODULES (B1/B2/B3 + ROUNDTABLE V2 + PWA) CHECKS PASSED.');
