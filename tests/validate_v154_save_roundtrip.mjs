/**
 * tests/validate_v154_save_roundtrip.mjs — V15.4 §A.7 持久化真 JSON 往返（5 个存档点）+ 存在性门禁
 *
 * 覆盖 05 §A.7：
 *  P1 五个存档点都能写：gathering 起始 / gathering 落珠后 / round_start / 敌方回合后 combat_idle / 反射窗已架
 *  P2 载荷完整：pinboardComboMult / pinboardSpChargeBank / pinballCrystalBank / cblBuildTier /
 *     pinboardResonanceSnapshot / crystalResonance / crystalResonancePinBank / crystalSilt / crystalResonanceShots /
 *     skillOverclock / skillSynergyTierPeak / catalystStacks / resonanceBurst / skillTurnState / parryWindow /
 *     enemyProjectiles（仅 telegraph）/ 敌人 v154Living（archetype/id/cooldown/shotsFired/spireCharge/rxn/dot/ledger/fracture）
 *  P3 真往返：JSON.stringify → localStorage → sys_loadRunState 逐字段还原（含 currentModuleLayout 深拷贝）
 *  P4 旧档缺字段：全部 v15.4 字段缺失 → 安全默认值、不抛错、行为退回 V15.3
 *  P5 存在性门禁：飞行晶弹 / 反射中晶弹 / 在飞晶片 / 格挡慢放 / _skillSynergyLock / resonanceBurst.active /
 *     _mechHold 扣留球 / 落点 pendingRaise → sys_getRunSavePoint() 一律 null
 *
 * 运行：node tests/validate_v154_save_roundtrip.mjs   （末行 ALL n/n PASSED，退出码 0）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
void root;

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

// ── 无头环境（FakeElement + MemoryStorage + 假 2D ctx，保证真 Enemy 构造可跑）──
const noop = () => {};
const fakeCtx = new Proxy({}, {
    get(target, prop) {
        if (prop in target) return target[prop];
        if (prop === 'canvas') return { width: 64, height: 64 };
        if (prop === 'measureText') return () => ({ width: 0 });
        if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        if (prop === 'createImageData') return (w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)) });
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') {
            return () => ({ addColorStop: noop });
        }
        return noop;
    },
    set(target, prop, value) { target[prop] = value; return true; },
});

class MemoryStorage {
    constructor() { this.data = new Map(); }
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
    setItem(key, value) { this.data.set(key, String(value)); }
    removeItem(key) { this.data.delete(key); }
    clear() { this.data.clear(); }
}

class FakeElement {
    constructor(id = '') {
        this.id = id;
        this.style = { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' };
        this.dataset = {};
        this.attributes = new Map();
        this.classList = { add: noop, remove: noop, toggle: () => false, contains: () => false };
        this.children = [];
        this.parentNode = null;
        this.isConnected = true;
        this.disabled = false;
        this.textContent = '';
        this.innerText = '';
        this.innerHTML = '';
        this.width = 64;
        this.height = 64;
        this.listeners = new Map();
    }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    addEventListener(type, fn) { this.listeners.set(type, fn); }
    removeEventListener(type, fn) { if (this.listeners.get(type) === fn) this.listeners.delete(type); }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    removeChild(child) { this.children = this.children.filter(entry => entry !== child); child.parentNode = null; }
    remove() { this.parentNode?.removeChild(this); this.isConnected = false; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    focus() { globalThis.document.activeElement = this; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 400, height: 700 }; }
    getContext() { return fakeCtx; }
}

const elements = new Map();
const body = new FakeElement('body');
elements.set('body', body);
function autoElement(id) {
    // 无头 DOM：任何 getElementById 都返回稳定元素，避免 UI 恢复路径读到 null
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
}
globalThis.document = {
    body,
    activeElement: body,
    getElementById: id => autoElement(id),
    createElement: tag => new FakeElement(tag),
    querySelectorAll: () => [],
    querySelector: () => null,
};
globalThis.localStorage = new MemoryStorage();
globalThis.Image = globalThis.Image || class { constructor() { this.width = 64; this.height = 64; } };
globalThis.OffscreenCanvas = globalThis.OffscreenCanvas || class {
    constructor(w = 64, h = 64) { this.width = w; this.height = h; }
    getContext() { return fakeCtx; }
};
globalThis.window = {
    showToast() {},
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    removeEventListener() {},
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 1,
    localStorage: globalThis.localStorage,
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = noop;

const [{ game_system }, { ui_system }, { Enemy }] = await Promise.all([
    import('../src/game_system.js'),
    import('../src/ui_system.js'),
    import('../src/entities/enemy.js'),
]);

function bind(game, system) {
    for (const [name, value] of Object.entries(system)) {
        if (typeof value === 'function') game[name] = value.bind(game);
    }
    return game;
}

// 这些协作者方法在生产里由 meta/ui/spawn 等系统的宿主转发；无头环境下若 game_system
// 自身未提供，则补空实现，保证 sys_loadRunState 的**真实**恢复路径可以跑通。
// 已由 game_system 提供的同名方法不会被覆盖。
const COLLAB_STUBS = [
    'meta_applyUpgrades',
    'combat_recomputeActiveSkills', 'combat_skillCharge_syncLegacyState', 'combat_skillCharge_initUI',
    'phase_switchPhase', 'phase_gathering_initPachinko', 'spawn_generateMarbleOptions',
    'spawn_showMarblePreview', 'spawn_addScore', 'spawn_addSkillPoint',
    'spawn_createExplosion', 'spawn_addDamageNumber', 'spawn_createFloatingText', 'spawn_createParticle',
    'ui_updateRuneCountDisplay', 'ui_updateMetaCurrency', 'ui_refreshSelectionModeUI',
    'ui_initRuneGrid', 'ui_updateRuneGrid', 'ui_updateRoundDamage', 'ui_triggerScreenShake',
    'ui_updateAmmoUI', 'ui_updateRunFragmentDisplay', 'ui_renderMobileCombatDock',
    'ui_openSkillEditor', 'ui_renderSkillEditor', 'ui_updateSkillPoints', 'ui_renderSkillBar',
];

function makeGame(over = {}) {
    const game = bind({
        phase: 'combat',
        round: 1,
        width: 400,
        height: 700,
        canvas: null,
        enemies: [],
        pendingRoundStartRewards: [],
        fieldLootItems: [],
        projectiles: [],
        burstQueue: [],
        pendingShots: [],
        energyOrbs: [],
        dropBalls: [],
        gatheringSessions: [],
        triangleSideWheels: [],
        ammoQueue: [],
        ownedRelics: [],
        activeSkills: [],
        skillLevels: {},
        bossDefeatedLog: [],
        _pauseLeases: new Set(),
        saveData: { temporaryUpgrades: {} },
        ui: { updateSkillPoints: noop, updateSkillBar: noop },
        ...over,
    }, game_system);
    for (const name of COLLAB_STUBS) {
        if (typeof game[name] !== 'function') game[name] = noop;
    }
    // 弹珠盘重建的协作者：即使无头也必须产出可遍历的几何数组
    game.phase_gathering_initPachinko = function () {
        this.pegs = [];
        this.specialSlots = [];
        this.bottomRewardZones = [];
    };
    // round_start 恢复的尾巴会排延时横幅 → 起战斗。无头环境只要状态到位，
    // 这里收掉横幅链路，避免遗留 setTimeout 在汇总后抛错。
    game.sys_startRoundStartResolver = function () {
        this._roundStartResolverActive = false;
    };
    return game;
}

const SAVE_KEY = 'echo_alchemist_run_state';

// ════════════════════════════════════════════════════════════════════
// 公共：写入 v15.4 全量状态
// ════════════════════════════════════════════════════════════════════
function seedV154(game, { withEnemy = true } = {}) {
    game.round = 60;
    // gathering_idle 的存档不变量要求待打弹珠队列非空（至少一颗）
    game.marbleQueue = [{ type: 'iron', collected: [], runeSlots: [] }];
    game.marblesPool = [];
    game.selectedMarbles = [];
    game.pinboardComboMult = 1.42;
    game.pinboardSpChargeBank = 1.5;
    game.pinballCrystalBank = 2;
    game.cblBuildTier = 3;
    game.pinboardResonanceSnapshot = 3.2;
    game.crystalResonance = 9;
    game.crystalResonancePinBank = 2;
    game.crystalSilt = 2;
    game.crystalResonanceShots = 4;
    game.skillOverclock = { charges: 2, gainedThisRound: 1, lastGainRound: 59, jackpotRound: 40 };
    game.skillSynergyTierPeak = 3;
    game.catalystStacks = 4;
    game.resonanceBurst = { active: false, shotsLeft: 0, bonus: 0, openedTurn: 0 };
    game.skillTurnState = { turnId: 7, overclockedCasts: 1, reflectsThisTurn: 2, burstOpened: true };
    game.parryWindow = { remaining: 2, expiresAtEnemyTurnEnd: true };
    game.enemyProjectiles = [{
        archetype: 'alpha_swoop', ownerId: 'living_seed', lane: 2,
        hp: 1, damage: 20, crystalCharge: 1, state: 'telegraph', telegraphFrames: 12,
        x: 120, y: 300, vx: 1.2, vy: 0.8, speed: 1.4, radius: 9, lifeFrames: 600, age: 0,
        shape: 'triangle', color: '#f0abfc', splitOnIntercept: 1, splitOnParry: 2, filled: 0,
        _badField: 'must-not-persist',
    }];
    game.crystalShards = [];
    game.currentModuleLayout = [{
        id: 'module_slot_0',
        instanceId: 'inst_0',
        kind: 'grinder',
        // 机构状态使用工程规范形状（normalizeMechState 只认这三个键）
        mechState: { v: 1, dropTargets: [1, 0, 1], bankCompletions: 2 },
    }];
    game.enemies = [];
    if (withEnemy) {
        const host = { suppressCombatEffects: true, spawn_createFloatingText: noop, spawn_createParticle: noop };
        const e = new Enemy(120, 300, 40, 40, 300, 400, 'normal', [], host);
        e._livingArchetype = 'alpha_swoop';
        e._livingId = 'living_seed';
        e._livingCooldown = 2;
        e._livingShotsFired = 5;
        e._spireCharge = 1;
        e._rxnIds = ['pyro_cryo', 'cryo_lightning'];
        e._rxnEscalation = 2;
        e._cblDotMult = 1.5;
        e._cblLedgerMult = 2.5;
        e.crystalFractureTurns = 2;
        game.enemies = [e];
    }
    return game;
}

function assertRestored(g, labelPrefix) {
    eq(g.round, 60, `${labelPrefix} round`);
    eq(g.pinboardComboMult, 1.42, `${labelPrefix} pinboardComboMult`);
    eq(g.pinboardSpChargeBank, 1.5, `${labelPrefix} pinboardSpChargeBank`);
    eq(g.pinballCrystalBank, 2, `${labelPrefix} pinballCrystalBank`);
    eq(g.cblBuildTier, 3, `${labelPrefix} cblBuildTier`);
    eq(g.pinboardResonanceSnapshot, 3.2, `${labelPrefix} pinboardResonanceSnapshot`);
    eq(g.crystalResonance, 9, `${labelPrefix} crystalResonance`);
    eq(g.crystalResonancePinBank, 2, `${labelPrefix} crystalResonancePinBank`);
    eq(g.crystalSilt, 2, `${labelPrefix} crystalSilt`);
    eq(g.crystalResonanceShots, 4, `${labelPrefix} crystalResonanceShots`);
    deepEq(g.skillOverclock, { charges: 2, gainedThisRound: 1, lastGainRound: 59, jackpotRound: 40 }, `${labelPrefix} skillOverclock`);
    eq(g.skillSynergyTierPeak, 3, `${labelPrefix} skillSynergyTierPeak`);
    eq(g.catalystStacks, 4, `${labelPrefix} catalystStacks`);
    deepEq(g.resonanceBurst, { active: false, shotsLeft: 0, bonus: 0, openedTurn: 0 }, `${labelPrefix} resonanceBurst`);
    deepEq(g.skillTurnState, { turnId: 7, overclockedCasts: 1, reflectsThisTurn: 2, burstOpened: true }, `${labelPrefix} skillTurnState`);
    deepEq(g.parryWindow, { remaining: 2, expiresAtEnemyTurnEnd: true }, `${labelPrefix} parryWindow`);
    eq(g.enemyProjectiles.length, 1, `${labelPrefix} enemyProjectiles 数量`);
    eq(g.enemyProjectiles[0].state, 'telegraph', `${labelPrefix} 晶弹只保留 telegraph 态`);
    eq(g.enemyProjectiles[0].telegraphFrames, 12, `${labelPrefix} telegraphFrames`);
    eq(g.enemyProjectiles[0]._badField, undefined, `${labelPrefix} 未知字段不落库`);
    deepEq(g.crystalShards, [], `${labelPrefix} 晶片清空（在飞不落库）`);
    {
        const slot = (g.currentModuleLayout || []).find(entry => entry && entry.id === 'module_slot_0');
        check(!!slot, `${labelPrefix} moduleLayout 槽 0 存在`);
        eq(slot?.kind, 'grinder', `${labelPrefix} moduleLayout[].kind`);
        deepEq(slot?.mechState, { v: 1, dropTargets: [1, 0, 1], bankCompletions: 2 }, `${labelPrefix} moduleLayout[].mechState`);
    }
    eq(g.enemies.length, 1, `${labelPrefix} 敌人数量`);
    const e = g.enemies[0];
    eq(e._livingArchetype, 'alpha_swoop', `${labelPrefix} v154Living.archetype`);
    eq(e._livingId, 'living_seed', `${labelPrefix} v154Living.id`);
    eq(e._livingCooldown, 2, `${labelPrefix} v154Living.cooldown`);
    eq(e._livingShotsFired, 5, `${labelPrefix} v154Living.shotsFired`);
    eq(e._spireCharge, 1, `${labelPrefix} v154Living.spireCharge`);
    eq(e._rxnEscalation, 2, `${labelPrefix} v154Living.rxnEscalation`);
    deepEq(e._rxnIds, ['pyro_cryo', 'cryo_lightning'], `${labelPrefix} v154Living.rxnIds`);
    eq(e._cblDotMult, 1.5, `${labelPrefix} v154Living.cblDotMult`);
    eq(e._cblLedgerMult, 2.5, `${labelPrefix} v154Living.ledgerMult`);
    eq(e.crystalFractureTurns, 2, `${labelPrefix} v154Living.crystalFractureTurns`);
}

function roundTrip(game, label) {
    localStorage.removeItem(SAVE_KEY);
    const saved = game.sys_saveRunState();
    check(saved === true, `${label} sys_saveRunState 写入成功`);
    const raw = localStorage.getItem(SAVE_KEY);
    check(typeof raw === 'string' && raw.length > 100, `${label} 落库载荷存在`);
    if (!raw) return null;
    const payload = JSON.parse(raw);
    const fresh = makeGame();
    const loaded = fresh.sys_loadRunState();
    check(loaded === true, `${label} sys_loadRunState 还原成功`);
    return { payload, fresh };
}

// ════════════════════════════════════════════════════════════════════
// P1 存档点 1：gathering 起始
// ════════════════════════════════════════════════════════════════════
{
    const game = makeGame({ phase: 'gathering' });
    eq(game.sys_getRunSavePoint(), 'gathering_idle', 'P1 存档点1 = gathering_idle（空场）');
    seedV154(game);
    game.phase = 'gathering';
    game.ammoQueue = [];
    const res = roundTrip(game, 'P1-1');
    if (res) {
        eq(res.payload.resumePoint, 'gathering_idle', 'P1-1 载荷 resumePoint');
        assertRestored(res.fresh, 'P1-1');
    }
}

// ════════════════════════════════════════════════════════════════════
// P1 存档点 2：gathering 落珠后（有弹 + 工坊 idle）
// ════════════════════════════════════════════════════════════════════
{
    const game = makeGame({ phase: 'gathering' });
    seedV154(game);
    game.phase = 'gathering';
    game.ammoQueue = [{ damage: 6, bounce: 1 }];
    game.workshopState = {
        active: true,
        status: 'settled',
        marbleTypes: ['iron'],
        recipes: JSON.parse(JSON.stringify(game.ammoQueue)),
        chargedRecipes: [],
    };
    eq(game.sys_getRunSavePoint(), 'gathering_idle', 'P1 存档点2 = gathering_idle（落珠后）');
    const res = roundTrip(game, 'P1-2');
    if (res) {
        eq(res.payload.resumePoint, 'gathering_idle', 'P1-2 载荷 resumePoint');
        eq(res.fresh.ammoQueue.length, 1, 'P1-2 弹仓还原');
        assertRestored(res.fresh, 'P1-2');
    }
}

// ════════════════════════════════════════════════════════════════════
// P1 存档点 3：回合开始（round_start）
// ════════════════════════════════════════════════════════════════════
{
    const game = makeGame({ phase: 'combat' });
    seedV154(game);
    game.phase = 'combat';
    game.isEnemyTurn = false;
    game.enemyWaveActive = false;
    game._roundStartCheckpointReady = true;
    eq(game.sys_getRunSavePoint(), 'round_start', 'P1 存档点3 = round_start');
    const res = roundTrip(game, 'P1-3');
    if (res) {
        eq(res.payload.resumePoint, 'round_start', 'P1-3 载荷 resumePoint');
        assertRestored(res.fresh, 'P1-3');
    }
}

// ════════════════════════════════════════════════════════════════════
// P1 存档点 4：敌方回合后（combat_idle）
// ════════════════════════════════════════════════════════════════════
{
    const game = makeGame({ phase: 'combat' });
    seedV154(game);
    game.phase = 'combat';
    game.isEnemyTurn = false;
    game.enemyWaveActive = false;
    game._combatCheckpointReady = true;
    game.ammoQueue = [{ damage: 9, pyro: 1 }];
    eq(game.sys_getRunSavePoint(), 'combat_idle', 'P1 存档点4 = combat_idle（敌方回合后）');
    const res = roundTrip(game, 'P1-4');
    if (res) {
        eq(res.payload.resumePoint, 'combat_idle', 'P1-4 载荷 resumePoint');
        assertRestored(res.fresh, 'P1-4');
    }
}

// ════════════════════════════════════════════════════════════════════
// P1 存档点 5：反射窗已架（仍可存，窗属持久状态）
// ════════════════════════════════════════════════════════════════════
{
    const game = makeGame({ phase: 'combat' });
    seedV154(game);
    game.phase = 'combat';
    game.isEnemyTurn = false;
    game.enemyWaveActive = false;
    game._combatCheckpointReady = true;
    game.ammoQueue = [{ damage: 9 }];
    game.parryWindow = { remaining: 3, expiresAtEnemyTurnEnd: true };
    game.skillTurnState = { turnId: 9, overclockedCasts: 0, reflectsThisTurn: 0, burstOpened: false };
    eq(game.sys_getRunSavePoint(), 'combat_idle', 'P1 存档点5 = combat_idle（反射窗已架）');
    const res = roundTrip(game, 'P1-5');
    if (res) {
        deepEq(res.fresh.parryWindow, { remaining: 3, expiresAtEnemyTurnEnd: true }, 'P1-5 parryWindow 还原');
        eq(res.fresh.skillTurnState.turnId, 9, 'P1-5 turnId 还原');
        eq(res.fresh.cblBuildTier, 3, 'P1-5 cblBuildTier 还原');
    }
}

// ════════════════════════════════════════════════════════════════════
// P4 旧档（缺全部 v15.4 字段）→ 默认值
// ════════════════════════════════════════════════════════════════════
{
    const game = makeGame({ phase: 'combat' });
    seedV154(game);
    game._combatCheckpointReady = true;
    game.ammoQueue = [{ damage: 9 }];
    game.sys_saveRunState();
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    const legacyKeys = [
        'pinboardComboMult', 'pinboardSpChargeBank', 'pinballCrystalBank', 'cblBuildTier',
        'pinboardResonanceSnapshot', 'crystalResonance', 'crystalResonancePinBank', 'crystalSilt',
        'crystalResonanceShots', 'skillOverclock', 'skillSynergyTierPeak', 'catalystStacks',
        'resonanceBurst', 'skillTurnState', 'parryWindow', 'enemyProjectiles',
    ];
    for (const k of legacyKeys) delete raw[k];
    raw.enemies = (raw.enemies || []).map(e => { const c = { ...e }; delete c.v154Living; return c; });
    localStorage.setItem(SAVE_KEY, JSON.stringify(raw));

    const legacy = makeGame();
    const ok = legacy.sys_loadRunState();
    check(ok === true, 'P4 旧档可还原（不抛错）');
    eq(legacy.pinboardComboMult, 1, 'P4 旧档 pinboardComboMult 默认 1');
    eq(legacy.pinboardSpChargeBank, 0, 'P4 旧档 pinboardSpChargeBank 默认 0');
    eq(legacy.pinballCrystalBank, 0, 'P4 旧档 pinballCrystalBank 默认 0');
    eq(legacy.cblBuildTier, 0, 'P4 旧档 cblBuildTier 默认 0');
    eq(legacy.pinboardResonanceSnapshot, 1, 'P4 旧档 pinboardResonanceSnapshot 默认 1');
    eq(legacy.crystalResonance, 0, 'P4 旧档 crystalResonance 默认 0');
    eq(legacy.crystalSilt, 0, 'P4 旧档 crystalSilt 默认 0');
    deepEq(legacy.skillOverclock, { charges: 0, gainedThisRound: 0, lastGainRound: 0, jackpotRound: 0 }, 'P4 旧档 skillOverclock 全零');
    eq(legacy.catalystStacks, 0, 'P4 旧档 catalystStacks 默认 0');
    eq(legacy.resonanceBurst.active, false, 'P4 旧档 burst 关闭');
    eq(legacy.parryWindow, null, 'P4 旧档 parryWindow = null');
    deepEq(legacy.enemyProjectiles, [], 'P4 旧档无晶弹');
    eq(legacy.skillSynergyTierPeak, 3, 'P4 旧档按 round=60 重派生阶位峰值 3');
    if (legacy.enemies.length) {
        eq(legacy.enemies[0]._rxnIds.length, 0, 'P4 旧档敌人反应链为空');
        eq(legacy.enemies[0]._cblDotMult, 1, 'P4 旧档敌人 DoT 账本默认 1');
        eq(legacy.enemies[0]._livingArchetype, null, 'P4 旧档敌人无活体原型');
    }
}

// ════════════════════════════════════════════════════════════════════
// P5 存在性门禁
// ════════════════════════════════════════════════════════════════════
{
    const base = () => {
        const g = makeGame({ phase: 'combat' });
        g.round = 60;
        g.isEnemyTurn = false;
        g.enemyWaveActive = false;
        g._combatCheckpointReady = true;
        g.ammoQueue = [{ damage: 9 }];
        return g;
    };

    eq(base().sys_getRunSavePoint(), 'combat_idle', 'P5 基线可存');

    const flight = base();
    flight.enemyProjectiles = [{ state: 'flight', x: 1, y: 2 }];
    eq(flight.sys_getRunSavePoint(), null, 'P5 飞行晶弹 → 拒绝存档');

    const reflected = base();
    reflected.enemyProjectiles = [{ state: 'reflected', x: 1, y: 2 }];
    eq(reflected.sys_getRunSavePoint(), null, 'P5 反射中晶弹 → 拒绝存档');

    const telegraphOk = base();
    telegraphOk.enemyProjectiles = [{ state: 'telegraph', x: 1, y: 2 }];
    eq(telegraphOk.sys_getRunSavePoint(), 'combat_idle', 'P5 仅 telegraph 晶弹 → 允许存档');

    const shard = base();
    shard.crystalShards = [{ active: true, x: 1, y: 2 }];
    eq(shard.sys_getRunSavePoint(), null, 'P5 在飞晶片 → 拒绝存档');

    const parrySlow = base();
    parrySlow.crystalParryFrames = 35;
    parrySlow.slowMotionTimer = 8;
    eq(parrySlow.sys_getRunSavePoint(), null, 'P5 格挡慢放中 → 拒绝存档');

    const lock = base();
    lock._skillSynergyLock = true;
    eq(lock.sys_getRunSavePoint(), null, 'P5 技能管线锁 → 拒绝存档');

    const burst = base();
    burst.resonanceBurst = { active: true, shotsLeft: 2, bonus: 0.5, openedTurn: 60 };
    eq(burst.sys_getRunSavePoint(), null, 'P5 共鸣爆发窗开着 → 拒绝存档');

    const held = base();
    held.dropBalls = [{ _mechHold: true }];
    eq(held.sys_getRunSavePoint(), null, 'P5 机构扣留球 → 拒绝存档');

    const raise = base();
    raise._pinballRuntime = { targets: [{ pendingRaise: true }] };
    eq(raise.sys_getRunSavePoint(), null, 'P5 落点待复位 → 拒绝存档');

    const enemyTurn = base();
    enemyTurn.isEnemyTurn = true;
    eq(enemyTurn.sys_getRunSavePoint(), null, 'P5 敌方回合 → 拒绝存档');
}

// ── 汇总 ──
if (failures.length) {
    console.error(`\n❌ validate_v154_save_roundtrip: ${failures.length} failure(s), ${pass} passed`);
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
}
console.log(`\nALL ${pass}/${pass} V15.4 SAVE ROUNDTRIP CHECKS PASSED.`);
