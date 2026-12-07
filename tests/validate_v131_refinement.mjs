/**
 * tests/validate_v131_refinement.mjs — Echo Alchemist Ver 13.1 概率淬火与八大独立超凡精炼全链路验收套件
 *
 * 覆盖 Ver 13.1 全部 8 大硬验收项（独立无头真实引擎实跑 + 100 组随机敌阵网格压测 + WCAG 2.1 AAA 对比度公式）：
 *   1) V13.1 #1 概率淬火曲线：8 大形态 10%→100% 精确公式 + Ⅱ/Ⅲ 阶递进 + 棱镜绝不吃散射
 *   2) V13.1 #2 失败轻损与垫刀：轻损 <=1 守保底 + 永久 +15% pity + 返 +3 碎片；成功扣层/升阶/清 pity；R3 首炼券免费 100% 升 Ⅰ；防套利硬锁
 *   3) V13.1 #3 P0-1/P0-2/P0-3/P0-4 四雷全拆：连射零损失、隔离 DISSOLVE/SIGNAL、深拷贝不污染、换弹传承 Ⅲ→Ⅱ/Ⅱ→Ⅱ/Ⅰ→Ⅰ、慢动作 bypass 不占冷却、视觉不降级
 *   4) V13.1 #4 疾风网格安全聚怪（100 组随机敌阵硬压测）：0 重叠格 / 0 越界列 / 0 下拉行 / 0 Boss 与多格怪位移 / 100% 精准归格 + 法阵实跑闭环
 *   5) V13.1 #5 疾风/飞剑/集束星雨实战验证：疾风 Ⅰ 落地即爆 & Ⅲ 6锚不错阵 & 减速归格；飞剑 Ⅰ 子剑 / Ⅱ 剑墙 / Ⅲ 万剑归宗；星雨 Ⅰ 二段裂变不递归 / Ⅱ 磁吸 ≤±12° / Ⅲ 最密列陨星雨
 *   6) V13.1 #6 四象升华实战验证：熔核（焦土+十字火环+破盾热浪）、冰棺（冻溅+冰柱路障真阻挡后排/Boss碾碎+极寒斩杀）、磁暴（引雷针限3次+双针电网+破盾）、瘟疫（传染+行动提前毒跳蚀盾+毒囊软上限引爆）+ 战场渲染零 shadowBlur 泄漏
 *   7) V13.1 #7 多元素棱镜反应核实战验证：双元素同帧强触反应、Ⅱ 阶 Boss 破绽自动补齐、Ⅲ 阶双折射，且纯散射白弹/单元素+散射弹绝不触发棱镜
 *   8) V13.1 #8 WCAG 2.1 AAA + 星级弹卡 + 复合视觉 + 伤害统计 + 特效画廊 + 设计定稿
 *
 * 运行方式：node tests/validate_v131_refinement.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readText(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// ── Node 无头浏览器环境垫片（支持直接导入真实战斗/实体/UI/渲染模块） ──
const noop = () => {};
function makeSpyCanvasContext(ops = null, stateSpy = null) {
    const state = { shadowBlur: 0, globalAlpha: 1, stack: [] };
    return new Proxy({}, {
        get(_target, prop) {
            if (prop === 'shadowBlur') return state.shadowBlur;
            if (prop === 'globalAlpha') return state.globalAlpha;
            if (prop === 'save') {
                return () => {
                    state.stack.push({ shadowBlur: state.shadowBlur, globalAlpha: state.globalAlpha });
                    if (Array.isArray(ops)) ops.push('save');
                };
            }
            if (prop === 'restore') {
                return () => {
                    const prev = state.stack.pop();
                    if (prev) {
                        state.shadowBlur = prev.shadowBlur;
                        state.globalAlpha = prev.globalAlpha;
                    }
                    if (Array.isArray(ops)) ops.push('restore');
                };
            }
            if (prop === 'measureText') return (t) => ({ width: String(t ?? '').length * 7 });
            if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
                return () => ({ addColorStop: noop });
            }
            if (prop === 'getImageData') return (_x, _y, w, h) => new globalThis.ImageData(w || 1, h || 1);
            return (..._args) => {
                if (Array.isArray(ops)) ops.push(String(prop));
                return undefined;
            };
        },
        set(_target, prop, value) {
            if (prop === 'shadowBlur') {
                state.shadowBlur = Number(value) || 0;
                if (stateSpy && state.shadowBlur > stateSpy.maxShadowBlur) {
                    stateSpy.maxShadowBlur = state.shadowBlur;
                }
            } else if (prop === 'globalAlpha') {
                state.globalAlpha = Number(value);
            }
            return true;
        },
    });
}
const mockCtx = makeSpyCanvasContext();

if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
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
if (typeof globalThis.localStorage === 'undefined') {
    globalThis.localStorage = globalThis.window.localStorage;
}
if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class {
        constructor(dataOrWidth, widthOrHeight, maybeHeight) {
            if (dataOrWidth instanceof Uint8ClampedArray) {
                this.data = dataOrWidth;
                this.width = widthOrHeight;
                this.height = maybeHeight;
            } else {
                this.width = Number(dataOrWidth) || 1;
                this.height = Number(widthOrHeight) || 1;
                this.data = new Uint8ClampedArray(this.width * this.height * 4);
            }
        }
    };
}
if (typeof globalThis.OffscreenCanvas === 'undefined') {
    globalThis.OffscreenCanvas = class {
        constructor(w = 32, h = 32) { this.width = w; this.height = h; }
        getContext() { return mockCtx; }
        toDataURL() { return 'data:image/png;base64,MOCK'; }
    };
}
if (typeof globalThis.HTMLCanvasElement === 'undefined') {
    globalThis.HTMLCanvasElement = class {
        constructor(w = 32, h = 32) { this.width = w; this.height = h; }
        getContext() { return mockCtx; }
        toDataURL() { return 'data:image/png;base64,MOCK'; }
    };
}
if (typeof globalThis.Image === 'undefined') {
    globalThis.Image = class {};
}
if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
        createElement(tag) {
            if (tag === 'canvas') return new globalThis.HTMLCanvasElement(48, 48);
            return {
                style: {},
                classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
                dataset: {},
                addEventListener: noop,
                querySelector: () => null,
                querySelectorAll: () => [],
                appendChild: noop,
                remove: noop,
            };
        },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        documentElement: { classList: { contains: () => false } },
        body: { appendChild: noop },
    };
}

// ── WCAG 2.1 AAA 对比度公式 ──
function parseCssColor(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase();
    const hexMatch = s.match(/#([0-9a-f]{3,8})\b/);
    if (hexMatch) {
        const h = hexMatch[1];
        if (h.length === 3 || h.length === 4) {
            return {
                r: parseInt(h[0] + h[0], 16),
                g: parseInt(h[1] + h[1], 16),
                b: parseInt(h[2] + h[2], 16),
                a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1,
            };
        }
        if (h.length === 6 || h.length === 8) {
            return {
                r: parseInt(h.slice(0, 2), 16),
                g: parseInt(h.slice(2, 4), 16),
                b: parseInt(h.slice(4, 6), 16),
                a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
            };
        }
    }
    const rgbMatch = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (rgbMatch) {
        return {
            r: Math.max(0, Math.min(255, Number(rgbMatch[1]))),
            g: Math.max(0, Math.min(255, Number(rgbMatch[2]))),
            b: Math.max(0, Math.min(255, Number(rgbMatch[3]))),
            a: rgbMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbMatch[4]))) : 1,
        };
    }
    return null;
}

function compositeOver(fg, bg = { r: 9, g: 13, b: 22, a: 1 }) {
    const a = fg.a ?? 1;
    return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
    };
}

function relativeLuminance(rgb) {
    const lin = (v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

function wcagContrastRatio(fgInput, bgInput, backdrop = { r: 9, g: 13, b: 22, a: 1 }) {
    const fgRaw = typeof fgInput === 'string' ? parseCssColor(fgInput) : fgInput;
    const bgRaw = typeof bgInput === 'string' ? parseCssColor(bgInput) : bgInput;
    if (!fgRaw || !bgRaw) return 0;
    const resolvedBg = compositeOver(bgRaw, backdrop);
    const resolvedFg = compositeOver(fgRaw, resolvedBg);
    const l1 = relativeLuminance(resolvedFg);
    const l2 = relativeLuminance(resolvedBg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseCssBlocks(cssText) {
    const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
    const out = [];
    let i = 0;
    while (i < cleaned.length) {
        const open = cleaned.indexOf('{', i);
        if (open === -1) break;
        const header = cleaned.slice(i, open).trim();
        let depth = 1;
        let j = open + 1;
        while (j < cleaned.length && depth > 0) {
            if (cleaned[j] === '{') depth++;
            else if (cleaned[j] === '}') depth--;
            j++;
        }
        const body = cleaned.slice(open + 1, j - 1);
        if (header.startsWith('@media') || header.startsWith('@supports')) {
            out.push(...parseCssBlocks(body));
        } else if (!header.startsWith('@keyframes')) {
            const decls = {};
            for (const part of body.split(';')) {
                const idx = part.indexOf(':');
                if (idx === -1) continue;
                const prop = part.slice(0, idx).trim().toLowerCase();
                const val = part.slice(idx + 1).replace(/!important/gi, '').trim();
                if (prop) decls[prop] = val;
            }
            out.push({ selector: header, decls });
        }
        i = j;
    }
    return out;
}

function createSeededRng(seed = 1) {
    let s = (Math.floor(Math.abs(Number(seed) || 1)) * 2654435761) >>> 0;
    if (s === 0) s = 0x9e3779b9;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function approxEq(actual, expected, msg, eps = 1e-4) {
    assert.ok(
        Math.abs(Number(actual) - Number(expected)) <= eps,
        `${msg}: expected ${expected}, got ${actual}`
    );
}

const passes = [];
const failures = [];

async function verifyAsync(item, label, fn) {
    try {
        await fn();
        passes.push(`[PASS][${item}] ${label}`);
    } catch (err) {
        failures.push(`[FAIL][${item}] ${label} — ${err?.stack || err?.message || err}`);
    }
}

// ── 真实模块导入 ──
const refMod = await import('../src/combat/ammo_refinement.js');
const plinkoMod = await import('../src/plinko_fusion.js');
const workshopFlowMod = await import('../src/workshop_flow.js');
const readMod = await import('../src/utils/ammo_readability.js');
const compMod = await import('../src/render/composite_ammo_visuals.js');
const cardMod = await import('../src/ui/bullet_card.js');
const vaultMod = await import('../src/combat/ammo_vault.js');
const damageCalcMod = await import('../src/combat/damage_calc.js');
const enemyMod = await import('../src/entities/enemy.js');
const projMod = await import('../src/entities/projectile.js');
const { combat_system } = await import('../src/combat_system.js');
const { game_system } = await import('../src/game_system.js');
const { render_system } = await import('../src/render_system.js');
const { Vec2 } = await import('../src/utils/math_utils.js');

const {
    Enemy,
    isGridPullEligibleEnemy,
    allocateVortexGridSlots,
    applyVortexPullVisual,
    commitVortexGridSnap,
} = enemyMod;
const { Projectile } = projMod;

// ── 构造与真实战斗一致的 Combat Host 工厂 ──
function makeCombatHost(extra = {}) {
    const recordedDamages = [];
    const slowMoCalls = [];
    const addedSons = [];
    const host = {
        width: 360,
        height: 640,
        round: 5,
        phase: 'combat',
        isEnemyTurn: false,
        enemyWidth: 60,
        enemyHeight: 50,
        combatGridTopY: 100,
        defeatLineY: 450,
        windMatrixDuration: 12,
        suppressCombatEffects: true,
        showDamageNumbers: false,
        perfQualityLevel: 'high',
        enemies: [],
        projectiles: [],
        sonSwords: [],
        windAnchors: [],
        activeWindMatrices: [],
        windTunnels: [],
        stormCores: [],
        scorchedCells: [],
        icePillars: [],
        swordWalls: [],
        lightningRods: [],
        fireWaves: [],
        iceWaves: [],
        lightningBolts: [],
        particles: [],
        ownedRelics: [],
        activeRunewordEffects: {},
        _activeRunewordIds: new Set(),
        activeElementResonances: {},
        _lastBigSlowMoAt: 0,
        _slowMoScale: 1,
        _slowMoDuration: 0,
        _slowMoTimer: 0,
        _recordedDamages: recordedDamages,
        _slowMoCalls: slowMoCalls,
        _addedSons: addedSons,
        sys_getCombatColumnCenterX(col) {
            return col * this.enemyWidth + this.enemyWidth / 2;
        },
        calc_isAreaOccupied(x, y, w, h, ignoreEnemy = null) {
            for (const e of this.enemies) {
                if (!e || !e.active || e === ignoreEnemy || !e.pos) continue;
                const ey = Number.isFinite(e.dropTargetY) ? e.dropTargetY : e.pos.y;
                if (Math.abs(e.pos.x - x) < ((e.width || 60) + w) * 0.45 &&
                    Math.abs(ey - y) < ((e.height || 50) + h) * 0.45) {
                    return true;
                }
            }
            return false;
        },
        combat_recordDamage(amount, attrType, sourceType, shotId) {
            recordedDamages.push({ amount, attrType, sourceType, shotId });
        },
        combat_triggerBigDamageSlowMo(dmg, type, label, opts) {
            slowMoCalls.push({ dmg, type, label, opts });
            return game_system.combat_triggerBigDamageSlowMo.call(this, dmg, type, label, opts);
        },
        combat_flyingSword_addSon(x, y, mother, level, config, delay = 0) {
            const son = { x, y, mother, level, config, delay, active: true };
            this.sonSwords.push(son);
            addedSons.push(son);
            return son;
        },
        spawn_smallWhirlwind: noop,
        spawn_createParticle: noop,
        spawn_createShockwave: noop,
        spawn_createFloatingText: noop,
        spawn_pushParticleWithLimit: noop,
        spawn_createFloatingNumber: noop,
        triggerScreenShake: noop,
        triggerChromaticAberration: noop,
        combat_triggerHitStop: noop,
        combat_addSkillCharge: noop,
        combat_triggerLightningChain: noop,
        combat_finalizeEnemyKill(enemy) {
            if (!enemy) return;
            enemy.active = false;
            enemy.hp = 0;
            if ((enemy._plagueRank || 0) >= 1 && (enemy.venomStacks || 0) > 0 && !enemy._plagueSpreadTriggered) {
                this.combat_refine_spreadPlagueContagion(enemy, enemy._plagueRank);
            }
        },
        combat_spreadVenomStacks(source, neighbors, stacks) {
            let count = 0;
            for (const n of neighbors) {
                if (!n || !n.active) continue;
                n.venomStacks = (Number(n.venomStacks) || 0) + stacks;
                count++;
            }
            return count;
        },
        ...extra,
    };
    // 绑定真实 combat_system 与 render_system 方法
    for (const [k, v] of Object.entries(combat_system)) {
        if (typeof v === 'function' && !(k in host)) {
            host[k] = v.bind(host);
        }
    }
    for (const [k, v] of Object.entries(render_system)) {
        if (typeof v === 'function' && !(k in host)) {
            host[k] = v.bind(host);
        }
    }
    return host;
}

function makeGridEnemy(host, col, row, hp = 40, type = 'normal', affixes = [], extra = {}) {
    const w = host.enemyWidth || 60;
    const h = host.enemyHeight || 50;
    const gridCols = extra.gridCols || (type === 'boss' ? 3 : 1);
    const gridRows = extra.gridRows || (type === 'boss' ? 3 : 1);
    const x = col * w + (gridCols * w) / 2;
    const y = host.combatGridTopY + row * h + ((gridRows - 1) * h) / 2;
    const e = new Enemy(x, y, gridCols * w, gridRows * h, hp, hp, type, affixes, host);
    e.gridCols = gridCols;
    e.gridRows = gridRows;
    e.dropTargetY = y;
    e._spawnColIndex = col;
    if (extra.isLarge) e.isLarge = true;
    if (extra.bossType) e.bossType = extra.bossType;
    if (extra.shieldCharges) e.shieldCharges = extra.shieldCharges;
    if (extra.temp !== undefined) e.temp = extra.temp;
    if (extra.venomStacks !== undefined) e.venomStacks = extra.venomStacks;
    return e;
}

// ============================================================================
// V13.1 #1 概率淬火曲线（8 大形态 10%→100% + Ⅱ/Ⅲ 阶递进 + 棱镜拒吃散射）
// ============================================================================
await verifyAsync('V13.1#1', '8 大独立超凡概率淬火曲线（10%→100% 精确公式、Ⅱ/Ⅲ 阶递进、棱镜严禁吃散射）', async () => {
    const keys = Object.keys(refMod.REFINEMENT_RECIPES);
    assert.deepEqual(
        keys,
        ['wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism'],
        `REFINEMENT_RECIPES 可枚举键应精确为 8 大形态，实际=${keys.join(',')}`
    );
    assert.equal(refMod.REFINEMENT_RECIPE_LIST.length, 8);

    // 1. 疾风与四元素：Ⅰ 3→12(+10%) / Ⅱ 6→15 / Ⅲ 9→18
    const step10Forms = [
        ['wind', 'bounce'],
        ['solar', 'pyro'],
        ['permafrost', 'cryo'],
        ['tesla', 'lightning'],
        ['plague', 'venom'],
    ];
    for (const [formKey, attr] of step10Forms) {
        // Ⅰ 阶
        assert.equal(refMod.calcRefinementChance({ damage: 3, [attr]: 2 }, formKey), 0, `${formKey} Ⅰ layers=2 应不可炼`);
        for (let lv = 3; lv <= 12; lv++) {
            const expected = Math.min(1.0, 0.10 + (lv - 3) * 0.10);
            approxEq(refMod.calcRefinementChance({ damage: 3, [attr]: lv }, formKey), expected, `${formKey} Ⅰ layers=${lv}`);
        }
        approxEq(refMod.calcRefinementChance({ damage: 3, [attr]: 16 }, formKey), 1.0, `${formKey} Ⅰ overflow`);

        // Ⅱ 阶
        const r1 = { damage: 3, [attr]: 5, _refine: { forms: { [formKey]: { rank: 1 } }, pity: {} } };
        assert.equal(refMod.calcRefinementChance(r1, formKey), 0, `${formKey} Ⅱ layers=5 应不可炼`);
        approxEq(refMod.calcRefinementChance({ ...r1, [attr]: 6 }, formKey), 0.10, `${formKey} Ⅱ layers=6`);
        approxEq(refMod.calcRefinementChance({ ...r1, [attr]: 10 }, formKey), 0.50, `${formKey} Ⅱ layers=10`);
        approxEq(refMod.calcRefinementChance({ ...r1, [attr]: 15 }, formKey), 1.00, `${formKey} Ⅱ layers=15`);

        // Ⅲ 阶
        const r2 = { damage: 3, [attr]: 8, _refine: { forms: { [formKey]: { rank: 2 } }, pity: {} } };
        assert.equal(refMod.calcRefinementChance(r2, formKey), 0, `${formKey} Ⅲ layers=8 应不可炼`);
        approxEq(refMod.calcRefinementChance({ ...r2, [attr]: 9 }, formKey), 0.10, `${formKey} Ⅲ layers=9`);
        approxEq(refMod.calcRefinementChance({ ...r2, [attr]: 14 }, formKey), 0.60, `${formKey} Ⅲ layers=14`);
        approxEq(refMod.calcRefinementChance({ ...r2, [attr]: 18 }, formKey), 1.00, `${formKey} Ⅲ layers=18`);

        // 满 Ⅲ 阶不可再炼
        const r3 = { damage: 3, [attr]: 25, _refine: { forms: { [formKey]: { rank: 3 } }, pity: {} } };
        assert.equal(refMod.calcRefinementChance(r3, formKey), 0, `${formKey} 满 Ⅲ 阶应返回 0`);
    }

    // 2. 飞剑与集束星雨：Ⅰ 2→8(+15%) / Ⅱ 4→10 / Ⅲ 6→12
    for (const [formKey, attr] of [['sword', 'pierce'], ['cluster', 'scatter']]) {
        assert.equal(refMod.calcRefinementChance({ damage: 3, [attr]: 1 }, formKey), 0, `${formKey} Ⅰ layers=1 应不可炼`);
        for (let lv = 2; lv <= 8; lv++) {
            const expected = Math.min(1.0, 0.10 + (lv - 2) * 0.15);
            approxEq(refMod.calcRefinementChance({ damage: 3, [attr]: lv }, formKey), expected, `${formKey} Ⅰ layers=${lv}`);
        }
        const r1 = { damage: 3, [attr]: 3, _refine: { forms: { [formKey]: { rank: 1 } }, pity: {} } };
        assert.equal(refMod.calcRefinementChance(r1, formKey), 0, `${formKey} Ⅱ layers=3`);
        approxEq(refMod.calcRefinementChance({ ...r1, [attr]: 4 }, formKey), 0.10, `${formKey} Ⅱ layers=4`);
        approxEq(refMod.calcRefinementChance({ ...r1, [attr]: 6 }, formKey), 0.40, `${formKey} Ⅱ layers=6`);
        approxEq(refMod.calcRefinementChance({ ...r1, [attr]: 10 }, formKey), 1.00, `${formKey} Ⅱ layers=10`);

        const r2 = { damage: 3, [attr]: 5, _refine: { forms: { [formKey]: { rank: 2 } }, pity: {} } };
        assert.equal(refMod.calcRefinementChance(r2, formKey), 0, `${formKey} Ⅲ layers=5`);
        approxEq(refMod.calcRefinementChance({ ...r2, [attr]: 6 }, formKey), 0.10, `${formKey} Ⅲ layers=6`);
        approxEq(refMod.calcRefinementChance({ ...r2, [attr]: 9 }, formKey), 0.55, `${formKey} Ⅲ layers=9`);
        approxEq(refMod.calcRefinementChance({ ...r2, [attr]: 12 }, formKey), 1.00, `${formKey} Ⅲ layers=12`);
    }

    // 3. 棱镜反应核：Ⅰ 4→12(+10%) / Ⅱ 7→15 / Ⅲ 10→18，仅限 >=2 元素，严禁吃散射！
    assert.equal(refMod.calcRefinementChance({ damage: 5, scatter: 12 }, 'prism'), 0, '纯散射白弹严禁触及棱镜');
    assert.equal(refMod.calcRefinementChance({ damage: 5, pyro: 14, scatter: 8 }, 'prism'), 0, '单元素+高散射严禁触及棱镜');
    assert.equal(refMod.calcRefinementChance({ damage: 5, pyro: 2, cryo: 1 }, 'prism'), 0, '双元素仅 3 层未达 4 层起炼线');
    approxEq(refMod.calcRefinementChance({ damage: 5, pyro: 2, cryo: 2 }, 'prism'), 0.10, '棱镜 Ⅰ 4 层起点 10%');
    approxEq(
        refMod.calcRefinementChance({ damage: 5, pyro: 2, cryo: 2, scatter: 10 }, 'prism'),
        0.10,
        '加 10 层散射不得提升棱镜成功率（绝不吃散射）'
    );
    approxEq(refMod.calcRefinementChance({ damage: 5, pyro: 4, cryo: 4 }, 'prism'), 0.50, '棱镜 Ⅰ 8 层 50%');
    approxEq(refMod.calcRefinementChance({ damage: 5, pyro: 6, cryo: 6 }, 'prism'), 1.00, '棱镜 Ⅰ 12 层满额 100%');

    const pr1 = { damage: 5, pyro: 3, cryo: 3, _refine: { forms: { prism: { rank: 1 } }, pity: {} } };
    assert.equal(refMod.calcRefinementChance(pr1, 'prism'), 0, '棱镜 Ⅱ 6 层未达 7 层');
    approxEq(refMod.calcRefinementChance({ ...pr1, pyro: 4, cryo: 3 }, 'prism'), 0.10, '棱镜 Ⅱ 7 层 10%');
    approxEq(refMod.calcRefinementChance({ ...pr1, pyro: 8, cryo: 7 }, 'prism'), 1.00, '棱镜 Ⅱ 15 层 100%');

    const pr2 = { damage: 5, pyro: 5, cryo: 4, _refine: { forms: { prism: { rank: 2 } }, pity: {} } };
    assert.equal(refMod.calcRefinementChance(pr2, 'prism'), 0, '棱镜 Ⅲ 9 层未达 10 层');
    approxEq(refMod.calcRefinementChance({ ...pr2, pyro: 5, cryo: 5 }, 'prism'), 0.10, '棱镜 Ⅲ 10 层 10%');
    approxEq(refMod.calcRefinementChance({ ...pr2, pyro: 9, cryo: 9 }, 'prism'), 1.00, '棱镜 Ⅲ 18 层 100%');
});

// ============================================================================
// V13.1 #2 失败轻损、永久 +15% 垫刀、返 +3 碎片、成功扣层清 pity、防套利硬锁与 R3 首炼券
// ============================================================================
await verifyAsync('V13.1#2', '失败轻损(<=1守保底)/+15%垫刀/+3碎片、成功扣层升阶清pity、防套利锁与 R3 首炼券免费100%', async () => {
    const game = {
        round: 4,
        runFragments: 10,
        runRefineCount: 0,
        firstRefineTicket: false,
        ammoQueue: [
            { damage: 5, bounce: 5, multicast: 2 },
            { damage: 4, pyro: 3, cryo: 2 },
            { damage: 4, pierce: 2 },
        ],
        ammoVault: [{ damage: 5, bounce: 3 }],
        workshopRun: {
            baseMagazine: [
                { damage: 5, bounce: 5, multicast: 2 },
                { damage: 4, pyro: 3, cryo: 2 },
                { damage: 4, pierce: 2 },
            ],
        },
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        sys_saveRunState: noop,
    };

    // 1. 失败轻损：bounce 5 -> 4 (扣1), pity 0 -> 0.15, fragments 10 -> 13, runRefineCount 仍 0
    const fail1 = refMod.applyRefinementToBullet(game, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.99 });
    assert.equal(fail1.ok, true);
    assert.equal(fail1.succeeded, false);
    assert.equal(fail1.lostLayers, 1);
    assert.equal(game.ammoQueue[0].bounce, 4);
    approxEq(fail1.newPity, 0.15, '首次失败 pity 应为 0.15');
    approxEq(refMod.getRefinePity(game.ammoQueue[0], 'wind'), 0.15, '弹药 _refine.pity 持久化');
    assert.equal(fail1.refundedFragments, 3);
    assert.equal(game.runFragments, 13);
    assert.equal(game.runRefineCount, 0);

    // 二次失败：bounce 4 -> 3, pity -> 0.30, fragments -> 16
    const fail2 = refMod.applyRefinementToBullet(game, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.99 });
    assert.equal(fail2.succeeded, false);
    assert.equal(game.ammoQueue[0].bounce, 3);
    approxEq(fail2.newPity, 0.30, '二次失败 pity 累加为 0.30');
    assert.equal(game.runFragments, 16);
    // 验证垫刀实时叠加进概率公式：bounce=3 基础 0.10 + pity 0.30 = 0.40
    approxEq(refMod.calcRefinementChance(game.ammoQueue[0], 'wind'), 0.40, '垫刀 +30% 精准叠加进概率');

    // 2. 保底铁律：vault 弹 bounce=3 失败仅扣至 2（严守保底 2）；棱镜 {pyro:3, cryo:2} 失败只扣最高且>1 的 1 层
    const failFloor = refMod.applyRefinementToBullet(game, { source: 'vault', index: 0 }, 'wind', { rng: () => 0.99 });
    assert.equal(failFloor.succeeded, false);
    assert.equal(game.ammoVault[0].bounce, 2, 'wind 失败严守保底 bounce >= 2');
    const failPrism = refMod.applyRefinementToBullet(game, { source: 'mag', index: 1 }, 'prism', { rng: () => 0.99 });
    assert.equal(failPrism.succeeded, false);
    assert.equal(failPrism.lostLayers, 1);
    assert.equal(game.ammoQueue[1].pyro, 2, 'prism 失败扣最高元素 1 层 (3->2)');
    assert.equal(game.ammoQueue[1].cryo, 2, 'prism 失败不扣另一元素');
    assert.ok(game.ammoQueue[1].pyro >= 1 && game.ammoQueue[1].cryo >= 1, 'prism 各元素保底 >= 1');

    // 3. 成功升阶：补回足够层数，按 min(cost=2, cur-floor) 扣层，rank 0->1，pity 清零，runRefineCount++
    game.ammoQueue[0].bounce = 6;
    game.workshopRun.baseMagazine[0].bounce = 6;
    const succ1 = refMod.applyRefinementToBullet(game, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.0 });
    assert.equal(succ1.ok, true);
    assert.equal(succ1.succeeded, true);
    assert.equal(succ1.rank, 1);
    assert.equal(game.ammoQueue[0].bounce, 4, '成功按 cost=2 扣层 (6->4)');
    assert.equal(refMod.getRefineRank(game.ammoQueue[0], 'wind'), 1);
    assert.equal(refMod.getRefinePity(game.ammoQueue[0], 'wind'), 0, '成功后该形态 pity 清零');
    assert.equal(game.runRefineCount, 1);

    // 4. 同回合精炼硬锁（不可再次精炼，且倍率熔炉不可拆解/融合）
    game.ammoQueue[0].bounce = 12;
    game.workshopRun.baseMagazine[0].bounce = 12;
    const sameRoundBlocked = refMod.applyRefinementToBullet(game, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.0 });
    assert.equal(sameRoundBlocked.ok, false, '同回合刚精炼成功的子弹严禁再次精炼');

    const lockCtx = {
        comparing: false,
        standalone: true,
        slots: [
            { recipe: game.ammoQueue[0], oldIndex: 0 },
            { recipe: game.ammoQueue[1], oldIndex: 1 },
        ],
    };
    const fuseStatus = plinkoMod.commitPlinkoFusion(
        game,
        lockCtx,
        { source: 'mag', index: 0 },
        { source: 'mag', index: 1 },
        { product: { damage: 6 }, refundedFragments: 0, critBonusSp: 0 }
    );
    assert.equal(fuseStatus, 'refined_locked', '同回合刚精炼弹在倍率台必须锁定返回 refined_locked');

    // 5. MAX_REFINE_PER_RUN = 6 上限硬拦
    game.round = 5;
    game.runRefineCount = refMod.MAX_REFINE_PER_RUN;
    const capBlocked = refMod.applyRefinementToBullet(game, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.0 });
    assert.equal(capBlocked.ok, false, '达到 MAX_REFINE_PER_RUN=6 后必须拒绝精炼');

    // 6. R3 首炼券发放 + 免费 100% 升 Ⅰ（不耗层）+ 不可用于 Ⅱ 阶
    const gameSysSrc = readText('src/game_system.js');
    assert.ok(gameSysSrc.includes("showToast('✨ 获得首炼券！可免费 100% 精炼 1 枚超凡Ⅰ阶弹')"), 'sys_checkGrantFirstRefineTicket 必须调用 showToast 告知首炼券');
    const r3Host = {
        round: 3,
        firstRefineTicket: false,
        _firstRefineTicketGranted: false,
    };
    assert.equal(game_system.sys_checkGrantFirstRefineTicket.call(r3Host), false, 'R3 战斗中尚未通过不应发放');
    r3Host.round = 4;
    assert.equal(game_system.sys_checkGrantFirstRefineTicket.call(r3Host), true, '通过 R3 进入 R4 应发放首炼券');
    assert.equal(r3Host.firstRefineTicket, true);
    assert.equal(game_system.sys_checkGrantFirstRefineTicket.call(r3Host), false, '首炼券不可重复发放');

    game.runRefineCount = 1;
    game.firstRefineTicket = true;
    // Ⅱ 阶不可用首炼券
    const stRank2 = refMod.evaluateRefinementStatus(game.ammoQueue[0], 'wind', { game });
    assert.equal(stRank2.ticketApplied, false, 'R3 首炼券仅限 Ⅰ 阶，不可用于 Ⅱ 阶');

    // Ⅰ 阶（mag[2] 只有 pierce=2，基础仅 10%）持有首炼券 → 100% 且 0 消耗，即使 rng=0.999 也必成！
    const ticketRes = refMod.applyRefinementToBullet(game, { source: 'mag', index: 2 }, 'sword', { rng: () => 0.999 });
    assert.equal(ticketRes.ok, true);
    assert.equal(ticketRes.succeeded, true);
    assert.equal(ticketRes.ticketUsed, true);
    assert.equal(ticketRes.chance, 1.0);
    assert.equal(game.ammoQueue[2].pierce, 2, '首炼券免费淬火必须 0 消耗层数');
    assert.equal(refMod.getRefineRank(game.ammoQueue[2], 'sword'), 1);
    assert.equal(game.firstRefineTicket, false, '首炼券使用后自动消耗');
});

// ============================================================================
// V13.1 #3 P0-1 / P0-2 / P0-3 / P0-4 四雷全拆
// ============================================================================
await verifyAsync('V13.1#3', 'P0-1 连射零损失 + P0-2 隔离/深拷贝/换弹传承 + P0-3 慢动作 bypass 不占冷却 + P0-4 视觉不降级', async () => {
    // P0-1: 精炼后绝不覆写 recipe.wind / type='flying_sword' / _replaceWithSonSword，multicast 零损失
    const multiBullet = {
        damage: 6,
        multicast: 3,
        bounce: 12,
        pierce: 8,
        scatter: 8,
        pyro: 12,
        cryo: 12,
        lightning: 12,
        venom: 12,
    };
    const p0Game = {
        round: 1,
        runRefineCount: 0,
        firstRefineTicket: false,
        ammoQueue: [workshopFlowMod.workshopCloneRecipes([multiBullet])[0]],
        workshopRun: { baseMagazine: [workshopFlowMod.workshopCloneRecipes([multiBullet])[0]] },
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        sys_saveRunState: noop,
    };
    for (const formKey of ['wind', 'sword', 'cluster', 'solar', 'prism']) {
        p0Game.round += 1;
        const r = refMod.applyRefinementToBullet(p0Game, { source: 'mag', index: 0 }, formKey, { rng: () => 0.0 });
        assert.equal(r.ok && r.succeeded, true, `P0-1 精炼 ${formKey} 应成功`);
        const cur = p0Game.ammoQueue[0];
        assert.equal(cur.wind, undefined, `精炼 ${formKey} 严禁覆写原生 recipe.wind`);
        assert.notEqual(cur.type, 'flying_sword', `精炼 ${formKey} 严禁覆写原生 type='flying_sword'`);
        assert.equal(cur._replaceWithSonSword, undefined, `精炼 ${formKey} 严禁写入 _replaceWithSonSword`);
        assert.equal(readMod.isSingleShotLockedRecipe(cur), false, `精炼 ${formKey} 后 isSingleShotLockedRecipe 必须仍为 false`);
        assert.equal(readMod.getExtraMulticast(cur, { respectSingleLock: true }), 3, 'multicast 必须零损失');
        assert.equal(readMod.getTotalShotCount(cur), 4, '总发数必须保持 1+3=4');
    }

    // P0-2a: _refine 不进 DISSOLVE_ATTR_KEYS 与 getAmmoSignalEntries
    for (const forbidden of ['_refine', 'wind', 'flying_sword', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism']) {
        assert.equal(plinkoMod.DISSOLVE_ATTR_KEYS.includes(forbidden), false, `DISSOLVE_ATTR_KEYS 严禁包含 ${forbidden}`);
    }
    const sigEntries = readMod.getAmmoSignalEntries(p0Game.ammoQueue[0]);
    assert.equal(sigEntries.some(e => e.key === '_refine' || e.key === 'wind' || e.key === 'flying_sword' || e.key === 'prism'), false, 'getAmmoSignalEntries 严禁混入 _refine 形态');

    // P0-2b: workshopCloneRecipes 深拷贝 _refine 互不污染
    const origin = {
        damage: 5,
        bounce: 4,
        _refine: { forms: { wind: { rank: 3 }, solar: { rank: 2 } }, pity: { sword: 0.3 }, lastRefinedRound: 4 },
    };
    const [cloned] = workshopFlowMod.workshopCloneRecipes([origin]);
    cloned._refine.forms.wind.rank = 1;
    cloned._refine.forms.cluster = { rank: 2 };
    cloned._refine.pity.sword = 0.9;
    assert.equal(origin._refine.forms.wind.rank, 3, '深拷贝修改 rank 不得污染母弹');
    assert.equal(origin._refine.forms.cluster, undefined, '深拷贝新增 form 不得污染母弹');
    approxEq(origin._refine.pity.sword, 0.3, '深拷贝修改 pity 不得污染母弹');

    // P0-2c: 换弹传承 Ⅲ→Ⅱ / Ⅱ→Ⅱ / Ⅰ→Ⅰ + pity 减半，且实测 sys_confirmReplaceAmmo 剥离入库旧弹 _refine 防复制套利
    const oldHigh = {
        damage: 4,
        _refine: {
            forms: { wind: { rank: 3 }, sword: { rank: 2 }, solar: { rank: 1 } },
            pity: { cluster: 0.30 },
            lastRefinedRound: 5,
        },
    };
    const newBlank = { damage: 8, bounce: 3 };
    refMod.inheritRefinementOnReplace(oldHigh, newBlank);
    assert.equal(refMod.getRefineRank(newBlank, 'wind'), 2, '换弹传承 Ⅲ → Ⅱ');
    assert.equal(refMod.getRefineRank(newBlank, 'sword'), 2, '换弹传承 Ⅱ → Ⅱ');
    assert.equal(refMod.getRefineRank(newBlank, 'solar'), 1, '换弹传承 Ⅰ → Ⅰ');
    approxEq(refMod.getRefinePity(newBlank, 'cluster'), 0.15, '换弹传承 pity 减半');
    newBlank._refine.forms.wind.rank = 1;
    assert.equal(oldHigh._refine.forms.wind.rank, 3, '传承后新旧 _refine 互不共享引用');

    // 实调 game_system.sys_confirmReplaceAmmo
    const replaceOld = { damage: 4, bounce: 3, _refine: { forms: { wind: { rank: 3 } }, pity: { solar: 0.3 }, lastRefinedRound: 4 } };
    const replaceNew = { damage: 9, pyro: 4 };
    const keepOld1 = { damage: 3, cryo: 2 };
    const keepOld2 = { damage: 3, lightning: 2 };
    const replaceHost = {
        round: 5,
        phase: 'selection',
        ammoVault: [],
        ammoQueue: [replaceOld, keepOld1, keepOld2],
        replaceAmmoContext: {
            active: true,
            newRecipes: [replaceNew],
            chargedRecipes: [replaceOld, keepOld1, keepOld2],
            selectedIndices: [0, 2, 3], // 选 new[0] 替换掉 old[0] (index 1 未选)，保留 old[1], old[2]
        },
        toasts: [],
        ui_showToast(msg) { this.toasts.push(msg); },
        workshop_syncCombatMagazineFromRecipes(arr) { this.ammoQueue = workshopFlowMod.workshopCloneRecipes(arr); },
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        phase_startCombatPhase: noop,
        sys_saveRunState: noop,
    };
    game_system.sys_confirmReplaceAmmo.call(replaceHost);
    assert.equal(refMod.getRefineRank(replaceHost.ammoQueue[0], 'wind'), 2, 'sys_confirmReplaceAmmo 应将旧弹 wind Ⅲ 传承为新弹 wind Ⅱ');
    assert.equal(replaceHost.ammoVault.length, 1, '被换下旧弹应存入 ammoVault');
    assert.equal(refMod.hasAnyRefinement(replaceHost.ammoVault[0]), false, '已传承入库旧弹必须剥离 _refine 防复制套利');
    assert.ok(readText('src/game_system.js').includes('showToast(`✨ 精炼传承：新弹继承'), '换弹传承必须调用 showToast 告知');

    // P0-3: 慢动作 refineFormationBypass 放行且不占普通 2200ms 冷却
    const nowTs = 50000;
    const normalBlocked = damageCalcMod.evaluateSlowMotionGate({
        damage: 4,
        targetMaxHp: 5,
        round: 5,
        now: nowTs,
        lastSlowMoAt: nowTs - 100,
    });
    assert.equal(normalBlocked.allowed, false, '普通低伤冷却内慢动作应拦截');

    const bypassGate = damageCalcMod.evaluateSlowMotionGate({
        damage: 4,
        targetMaxHp: 5,
        round: 5,
        now: nowTs,
        lastSlowMoAt: nowTs - 100,
        refineFormationBypass: true,
    });
    assert.equal(bypassGate.allowed, true);
    assert.equal(bypassGate.reason, 'refine_formation_bypass');
    assert.equal(bypassGate.consumeNormalCooldown, false);

    const slowHost = makeCombatHost({
        suppressCombatEffects: false,
        _lastBigSlowMoAt: nowTs - 100,
        _slowMoScale: 1,
        _slowMoDuration: 0,
        _slowMoTimer: 0,
    });
    const prevLast = slowHost._lastBigSlowMoAt;
    const triggered = game_system.combat_triggerBigDamageSlowMo.call(slowHost, 5, 'wind', '🌪️ 疾风成阵！', {
        refineFormationBypass: true,
        bypassCooldown: true,
        singleHitDamage: 5,
        now: nowTs,
    });
    assert.equal(triggered, true, 'combat_triggerBigDamageSlowMo 应对 refineFormationBypass=true 放行');
    assert.equal(slowHost._lastBigSlowMoAt, prevLast, 'refineFormationBypass 严禁覆写 _lastBigSlowMoAt 占用普通冷却');

    // P0-4: 视觉不降级（保留原 kind/tier 与星级不下降）
    const beforeLaserCryo = { damage: 6, isLaser: true, laser: 2, cryo: 6, multicast: 1 };
    const afterLaserPerma = {
        ...beforeLaserCryo,
        cryo: 4,
        _refine: { forms: { permafrost: { rank: 1 } }, pity: {} },
    };
    const appBefore = readMod.getAmmoAppearance(beforeLaserCryo);
    const appAfter = readMod.getAmmoAppearance(afterLaserPerma);
    assert.equal(appBefore.kind, 'laser');
    assert.equal(appAfter.kind, 'laser', '精炼冰棺不得把激光弹 kind 降级');
    assert.ok(appAfter.tier >= appBefore.tier, `精炼不得降低视觉 tier (${appBefore.tier} -> ${appAfter.tier})`);
    const starBefore = cardMod.computeBulletStarProfile(beforeLaserCryo);
    const starAfter = cardMod.computeBulletStarProfile(afterLaserPerma);
    assert.ok(starAfter.overallStars >= starBefore.overallStars, `精炼不得降低综合星级 (${starBefore.overallStars} -> ${starAfter.overallStars})`);
});

// ============================================================================
// V13.1 #4 疾风网格安全聚怪（100 组随机敌阵硬压测 + 真实风阵端到端闭环）
// ============================================================================
await verifyAsync('V13.1#4', '疾风网格安全聚怪 100 组随机敌阵硬测（0叠格/0越界/0下拉/0 Boss多格位移/100%精准归格）', async () => {
    const rng = createSeededRng(20261207);
    const COLS = 6;
    const CELL_W = 60;
    const CELL_H = 50;
    const TOP_Y = 100;
    const MAX_ROW = 6; // rows 0..6 (row 6 靠近底线)

    let totalEligible = 0;
    let totalMoved = 0;
    let totalImmovable = 0;

    for (let trial = 0; trial < 100; trial++) {
        const host = makeCombatHost({
            width: COLS * CELL_W,
            enemyWidth: CELL_W,
            enemyHeight: CELL_H,
            combatGridTopY: TOP_Y,
            defeatLineY: TOP_Y + (MAX_ROW + 1) * CELL_H,
        });

        const occ = new Set();
        const markRect = (c0, r0, cw, ch) => {
            for (let r = r0; r < r0 + ch; r++) {
                for (let c = c0; c < c0 + cw; c++) occ.add(`${c},${r}`);
            }
        };
        const isRectFree = (c0, r0, cw, ch) => {
            if (c0 < 0 || c0 + cw > COLS || r0 < 0 || r0 + ch > MAX_ROW + 1) return false;
            for (let r = r0; r < r0 + ch; r++) {
                for (let c = c0; c < c0 + cw; c++) {
                    if (occ.has(`${c},${r}`)) return false;
                }
            }
            return true;
        };

        const immovableSnapshots = [];

        // 1. 放 1 只 3×3 或 3×2 Boss（约 75% 局带 Boss）
        if (trial % 4 !== 3) {
            const bCols = 3;
            const bRows = trial % 2 === 0 ? 3 : 2;
            const bc = Math.floor(rng() * (COLS - bCols + 1));
            const br = Math.floor(rng() * 2);
            if (isRectFree(bc, br, bCols, bRows)) {
                markRect(bc, br, bCols, bRows);
                const boss = makeGridEnemy(host, bc, br, 300, 'boss', [], { gridCols: bCols, gridRows: bRows, bossType: 'ignis' });
                host.enemies.push(boss);
                immovableSnapshots.push({ enemy: boss, x: boss.pos.x, y: boss.pos.y, dropY: boss.dropTargetY });
            }
        }

        // 2. 放 1~2 只多格大型怪（2×1 / 2×2）
        const largeCount = 1 + (trial % 2);
        for (let k = 0; k < largeCount; k++) {
            const lw = 2;
            const lh = (trial + k) % 2 === 0 ? 1 : 2;
            for (let attempt = 0; attempt < 15; attempt++) {
                const lc = Math.floor(rng() * (COLS - lw + 1));
                const lr = Math.floor(rng() * (MAX_ROW - lh + 1));
                if (isRectFree(lc, lr, lw, lh)) {
                    markRect(lc, lr, lw, lh);
                    const big = makeGridEnemy(host, lc, lr, 100, 'elite', [], { gridCols: lw, gridRows: lh, isLarge: true });
                    host.enemies.push(big);
                    immovableSnapshots.push({ enemy: big, x: big.pos.x, y: big.pos.y, dropY: big.dropTargetY });
                    break;
                }
            }
        }

        // 3. 放 0~2 根存活冰柱路障
        const pillarCells = new Set();
        const pillarCount = trial % 3;
        for (let k = 0; k < pillarCount; k++) {
            const pc = Math.floor(rng() * COLS);
            const pr = 1 + Math.floor(rng() * (MAX_ROW - 1));
            if (isRectFree(pc, pr, 1, 1)) {
                markRect(pc, pr, 1, 1);
                pillarCells.add(`${pc},${pr}`);
                host.icePillars.push({
                    col: pc,
                    row: pr,
                    x: pc * CELL_W + CELL_W / 2,
                    y: TOP_Y + pr * CELL_H,
                    width: CELL_W,
                    height: CELL_H,
                    turnsLeft: 1,
                    active: true,
                });
            }
        }

        // 4. 放 5~12 只 1×1 普通/精英怪（刻意覆盖贴近底线 row = MAX_ROW）
        const smallCount = 5 + Math.floor(rng() * 8);
        const origByEnemy = new Map();
        for (let k = 0; k < smallCount; k++) {
            const targetRow = k === 0 ? MAX_ROW : Math.floor(rng() * (MAX_ROW + 1));
            const targetCol = Math.floor(rng() * COLS);
            if (!isRectFree(targetCol, targetRow, 1, 1)) continue;
            markRect(targetCol, targetRow, 1, 1);
            const e = makeGridEnemy(host, targetCol, targetRow, 40, k % 3 === 0 ? 'elite' : 'normal');
            host.enemies.push(e);
            origByEnemy.set(e, { col: targetCol, row: targetRow, x: e.pos.x, y: e.pos.y });
        }

        // 随机挑选待聚怪子集（包含刻意塞入的 Boss/多格怪以验免疫）
        const pullCandidates = host.enemies.filter((_e, idx) => (idx % 5 !== 4) || rng() < 0.75);
        // 极端旋涡中心（含底线下方 cy = defeatLineY + 80 以验证绝对不下推）
        const cx = trial % 5 === 0 ? (trial % 2 === 0 ? -20 : COLS * CELL_W + 20) : rng() * COLS * CELL_W;
        const cy = trial % 4 === 0 ? host.defeatLineY + 80 : TOP_Y + rng() * (MAX_ROW * CELL_H);

        const slots = allocateVortexGridSlots(host, pullCandidates, cx, cy);

        // 视觉拉扯阶段断言
        for (const im of immovableSnapshots) {
            assert.equal(isGridPullEligibleEnemy(im.enemy), false, `Trial ${trial}: Boss/多格怪不应 eligible`);
            assert.equal(slots.has(im.enemy), false, `Trial ${trial}: Boss/多格怪严禁进入 allocateVortexGridSlots Map`);
            assert.equal(applyVortexPullVisual(im.enemy, cx, cy, 0.5), false);
            assert.equal(im.enemy._vortexPullX, 0);
            assert.equal(im.enemy._vortexPullY, 0);
        }

        for (const [e, slot] of slots.entries()) {
            totalEligible++;
            if (slot.moved) totalMoved++;
            const orig = origByEnemy.get(e);
            assert.ok(orig, `Trial ${trial}: Map 中应仅包含 1×1 合法敌军`);

            // 视觉拉扯绝不向底线下方拉扯
            assert.equal(applyVortexPullVisual(e, cx, cy, 0.55), true);
            assert.ok(e._vortexPullY <= 1e-6, `Trial ${trial}: 视觉拉扯 _vortexPullY 严禁 > 0，实际=${e._vortexPullY}`);

            // 严格列边界 [0..COLS-1]
            assert.ok(Number.isInteger(slot.col) && slot.col >= 0 && slot.col < COLS, `Trial ${trial}: 越界列 col=${slot.col}`);
            // 严格不拉到比原行更靠下的行
            assert.ok(Number.isInteger(slot.row) && slot.row >= 0 && slot.row <= orig.row, `Trial ${trial}: 敌军被拉向下排 origRow=${orig.row} -> slot.row=${slot.row}`);

            // 精准网格中心
            const expectedX = slot.col * CELL_W + CELL_W / 2;
            const expectedY = TOP_Y + slot.row * CELL_H;
            approxEq(slot.x, expectedX, `Trial ${trial}: slot.x 必须精准对齐列中心`);
            approxEq(slot.y, expectedY, `Trial ${trial}: slot.y 必须精准对齐行中心`);

            // 不得落入存活冰柱格
            assert.equal(pillarCells.has(`${slot.col},${slot.row}`), false, `Trial ${trial}: 敌军落入冰柱格 ${slot.col},${slot.row}`);

            // 提交归位
            assert.equal(commitVortexGridSnap(e, slot), true);
            assert.equal(e._vortexPullX, 0, 'commit 后 _vortexPullX 必须清零');
            assert.equal(e._vortexPullY, 0, 'commit 后 _vortexPullY 必须清零');
            approxEq(e.pos.x, expectedX, `Trial ${trial}: commit 后 pos.x 精准落格`);
            approxEq(e.pos.y, expectedY, `Trial ${trial}: commit 后 pos.y 精准落格`);
            approxEq(e.dropTargetY, expectedY, `Trial ${trial}: commit 后 dropTargetY 精准落格`);
            assert.ok(e.pos.y <= orig.y + 1e-6, `Trial ${trial}: commit 后严禁比原位置更靠下`);
        }

        // Boss/多格怪 0 位移断言
        for (const im of immovableSnapshots) {
            totalImmovable++;
            assert.equal(im.enemy.pos.x, im.x, `Trial ${trial}: Boss/多格怪 pos.x 不得移动`);
            assert.equal(im.enemy.pos.y, im.y, `Trial ${trial}: Boss/多格怪 pos.y 不得移动`);
            assert.equal(im.enemy.dropTargetY, im.dropY, `Trial ${trial}: Boss/多格怪 dropTargetY 不得移动`);
        }

        // 全局 0 重叠格断言（检查场上任意两只存活敌军的占格 AABB 绝不重叠！）
        for (let i = 0; i < host.enemies.length; i++) {
            for (let j = i + 1; j < host.enemies.length; j++) {
                const a = host.enemies[i];
                const b = host.enemies[j];
                const dx = Math.abs(a.pos.x - b.pos.x);
                const dy = Math.abs(a.pos.y - b.pos.y);
                const overlapX = dx < (a.width + b.width) * 0.5 - 2;
                const overlapY = dy < (a.height + b.height) * 0.5 - 2;
                assert.equal(
                    overlapX && overlapY,
                    false,
                    `Trial ${trial}: 发现重叠格! A(${a.pos.x},${a.pos.y},${a.width}x${a.height}) vs B(${b.pos.x},${b.pos.y},${b.width}x${b.height})`
                );
            }
        }
    }
    assert.ok(totalEligible >= 400 && totalMoved >= 100 && totalImmovable >= 150, `100 组压测样本量异常: eligible=${totalEligible}, moved=${totalMoved}, immovable=${totalImmovable}`);

    // 真实风阵 Ⅱ 阶端到端闭环（combat_wind_triggerMagicCircle -> onComplete）
    const windHost = makeCombatHost();
    const boss = makeGridEnemy(windHost, 2, 0, 200, 'boss', [], { gridCols: 3, gridRows: 2 });
    const mobA = makeGridEnemy(windHost, 0, 3, 50, 'normal');
    const mobB = makeGridEnemy(windHost, 5, 3, 50, 'normal');
    windHost.enemies.push(boss, mobA, mobB);
    const bossOrigX = boss.pos.x;
    const bossOrigY = boss.pos.y;
    const wind2Cfg = { damage: 6, bounce: 6, _refine: { forms: { wind: { rank: 2 } }, pity: {} } };
    windHost.windAnchors = [
        { x: 90, y: 180, bulletDamage: 6, bulletConfig: wind2Cfg, refineRank: 2 },
        { x: 270, y: 180, bulletDamage: 6, bulletConfig: wind2Cfg, refineRank: 2 },
        { x: 270, y: 270, bulletDamage: 6, bulletConfig: wind2Cfg, refineRank: 2 },
        { x: 90, y: 270, bulletDamage: 6, bulletConfig: wind2Cfg, refineRank: 2 },
    ];
    windHost.combat_wind_triggerMagicCircle({ refineRank: 2 });
    assert.equal(windHost.activeWindMatrices.length, 1, '风阵 Ⅱ 应创建活跃法阵');
    assert.ok(boss._windSlowTurns >= 1, 'Boss 在范围内应吃 _windSlowTurns 减速');
    assert.ok(mobA._windSlowTurns >= 1 && mobB._windSlowTurns >= 1, '普通怪应吃 _windSlowTurns 减速');
    windHost.activeWindMatrices[0].onComplete();
    assert.equal(boss.pos.x, bossOrigX, '风阵结束 Boss X 零位移');
    assert.equal(boss.pos.y, bossOrigY, '风阵结束 Boss Y 零位移');
    assert.equal(mobA._vortexPullX, 0);
    assert.equal(mobB._vortexPullX, 0);
    assert.ok(mobA.pos.y <= TOP_Y + 3 * CELL_H + 1e-6 && mobB.pos.y <= TOP_Y + 3 * CELL_H + 1e-6, '风阵归位不下拉');
    assert.notEqual(`${mobA.pos.x},${mobA.pos.y}`, `${mobB.pos.x},${mobB.pos.y}`, '风阵归位 0 叠格');
});

// ============================================================================
// V13.1 #5 疾风 / 飞剑 / 集束星雨实战验证
// ============================================================================
await verifyAsync('V13.1#5', '疾风(Ⅰ即爆/Ⅲ6锚/减速归格)、飞剑(Ⅰ子剑/Ⅱ剑墙/Ⅲ万剑归宗)、星雨(Ⅰ裂变不递归/Ⅱ磁吸≤±12°/Ⅲ最密列陨星)', async () => {
    // ── A. 疾风 Ⅰ 落地即爆 + Ⅲ 阶 6 锚上限不错阵 + 减速归格 ──
    {
        const host = makeCombatHost();
        const e1 = makeGridEnemy(host, 2, 2, 60, 'normal');
        host.enemies.push(e1);
        const wind1Cfg = { damage: 18, bounce: 4, _refine: { forms: { wind: { rank: 1 } }, pity: {} } };
        host.combat_wind_addAnchor(e1.pos.x, e1.pos.y, 18, wind1Cfg, { refineRank: 1, instantPop: true, shotId: 'w1' });
        assert.equal(host.windAnchors.length, 1, '疾风 Ⅰ 锚点落地即爆后仍计入锚点列表');
        assert.equal(e1.hp, 48, '疾风 Ⅰ 落地即爆伤害应守恒为 1.0 × min(18, 12) = 12 (60->48)');
        assert.ok(host._recordedDamages.some(d => d.attrType === 'wind' && d.amount > 0), '疾风 Ⅰ 伤害归因 wind');

        // 疾风 Ⅲ 上限 6（4/5 锚不触发，第 6 锚精准成阵）
        host.windAnchors = [];
        host.activeWindMatrices = [];
        host._slowMoCalls.length = 0;
        const wind3Cfg = { damage: 8, bounce: 10, _refine: { forms: { wind: { rank: 3 } }, pity: {} } };
        const pts = [[60, 140], [180, 140], [300, 140], [300, 260], [180, 260], [60, 260]];
        for (let i = 0; i < 5; i++) {
            host.combat_wind_addAnchor(pts[i][0], pts[i][1], 8, wind3Cfg, { refineRank: 3, anchorCap: 6, shotId: 'w3' });
            assert.equal(host.activeWindMatrices.length, 0, `疾风 Ⅲ 第 ${i + 1} 锚不得提前成阵`);
        }
        assert.equal(host.windAnchors.length, 5);
        host.combat_wind_addAnchor(pts[5][0], pts[5][1], 8, wind3Cfg, { refineRank: 3, anchorCap: 6, shotId: 'w3' });
        assert.equal(host.activeWindMatrices.length, 1, '疾风 Ⅲ 第 6 锚精准成阵');
        assert.equal(host.activeWindMatrices[0].anchors.length, 6, '六锚法阵应保留全部 6 锚');
        assert.ok(host._slowMoCalls.some(c => c.opts?.refineFormationBypass === true), '疾风 Ⅲ 成阵应触发 refineFormationBypass 慢动作');

        // 疾风 30% 减速 + 下一回合对齐合法整数格行不悬空
        const slowMob = makeGridEnemy(host, 1, 1, 50, 'normal');
        const y0 = slowMob.dropTargetY;
        slowMob._windSlowTurns = 1;
        slowMob.advance(50, host);
        assert.equal(slowMob.dropTargetY, y0 + 35, '疾风减速 30% 应前进 35px (70%)');
        assert.equal(slowMob._windSlowTurns, 0);
        slowMob.advance(50, host);
        assert.equal((slowMob.dropTargetY - host.combatGridTopY) % host.enemyHeight, 0, '非减速回合应重新对齐整数网格行不悬空');
    }

    // ── B. 飞剑 Ⅰ 子剑 + Ⅱ 剑墙 + Ⅲ 3 剑痕万剑归宗 ──
    {
        const host = makeCombatHost();
        const target = makeGridEnemy(host, 2, 2, 120, 'elite');
        const near1 = makeGridEnemy(host, 3, 2, 80, 'normal');
        host.enemies.push(target, near1);

        // Ⅰ 阶：Projectile 穿透/命中唤子剑 + 剑痕斩
        const sw1Cfg = { damage: 10, pierce: 4, _refine: { forms: { sword: { rank: 1 } }, pity: {} } };
        const p1 = new Projectile(target.pos.x, target.pos.y, new Vec2(0, -10), sw1Cfg, false, 'sw1', false, host);
        p1._triggerRefinedSwordOnHit(target, host, () => 0.5);
        assert.equal(host._addedSons.length, 1, '飞剑 Ⅰ 首击应召唤 1 把自动索敌子剑');
        assert.equal(target._swordScars, 1, '飞剑 Ⅰ 应叠加 1 层剑痕');
        assert.ok(target.hp < 120, '剑痕斩应造成 0.6×min(dmg,12) 伤害');
        assert.ok(host._recordedDamages.some(d => d.attrType === 'flying_sword'), '飞剑伤害归因 flying_sword');

        // Ⅱ 阶：穿透生成 1.2s 驻留剑墙并持续切割穿线敌军
        const sw2Cfg = { damage: 10, pierce: 4, _refine: { forms: { sword: { rank: 2 } }, pity: {} } };
        const p2 = new Projectile(target.pos.x, target.pos.y, new Vec2(10, 0), sw2Cfg, false, 'sw2', false, host);
        p2._triggerRefinedSwordWallOnPierce(target, host);
        assert.equal(host.swordWalls.length, 1, '飞剑 Ⅱ 穿透应生成 1 道驻留剑墙');
        assert.equal(host.swordWalls[0].duration, 1.2);
        const hpBeforeWall = target.hp;
        host.combat_refine_updateSwordWalls(1);
        assert.ok(target.hp < hpBeforeWall, '剑墙更新应切割穿线敌军');

        // Ⅲ 阶：3 层剑痕清零引爆万剑归宗 + refineFormationBypass 慢动作
        host._slowMoCalls.length = 0;
        const sw3Cfg = { damage: 10, pierce: 6, _refine: { forms: { sword: { rank: 3 } }, pity: {} } };
        const fakeProj = { config: sw3Cfg, shotId: 'sw3' };
        target._swordScars = 2;
        const hpBeforeBurst = near1.hp;
        const r3 = host.combat_refine_onSwordPierce(target, fakeProj, 3);
        assert.equal(r3.wanJianGuiZong, true, '第 3 层剑痕必须引爆万剑归宗');
        assert.equal(target._swordScars, 0, '万剑归宗后剑痕应清零');
        assert.ok(near1.hp < hpBeforeBurst, '万剑归宗齐射应打击邻近敌军');
        assert.ok(host._slowMoCalls.some(c => c.opts?.refineFormationBypass === true), '万剑归宗应触发 refineFormationBypass 慢动作');
    }

    // ── C. 集束星雨 Ⅰ 二段裂变不递归 + Ⅱ 磁吸偏角 ≤ ±12° + Ⅲ 陨星砸最密列 ──
    {
        const host = makeCombatHost();
        const eCenter = makeGridEnemy(host, 2, 2, 100, 'normal');
        host.enemies.push(eCenter);

        // Ⅰ 阶二段裂变不递归
        const cl1Cfg = { damage: 10, scatter: 4, _refine: { forms: { cluster: { rank: 1 } }, pity: {} } };
        const parentProj = new Projectile(eCenter.pos.x, eCenter.pos.y, new Vec2(0, -10), cl1Cfg, false, 'cl1', false, host);
        parentProj._triggerRefinedClusterSplit(eCenter, host);
        assert.equal(host.projectiles.length, 2, '集束星雨 Ⅰ 首击应迸裂精确 2 枚子破片');
        for (const child of host.projectiles) {
            assert.equal(child._isClusterChild, true);
            assert.equal(child.config.scatter, 0);
            assert.equal(child.config.damage, 6, '子破片伤害 Math.round(10 * 0.55) = 6');
            // 子破片再次命中绝不递归分裂
            child._triggerRefinedClusterSplit(eCenter, host);
        }
        assert.equal(host.projectiles.length, 2, '子破片严禁递归分裂');

        // Ⅱ 阶磁吸转向累计偏角 ≤ ±12°
        const cl2Cfg = { damage: 8, scatter: 4, isScatterChild: true, _refine: { forms: { cluster: { rank: 2 } }, pity: {} } };
        const magTarget = makeGridEnemy(host, 4, 1, 100, 'normal');
        host.enemies = [magTarget];
        const homingProj = new Projectile(150, 320, new Vec2(0, -12), cl2Cfg, true, 'cl2', false, host);
        const initAngle = Math.atan2(homingProj.vel.y, homingProj.vel.x);
        for (let f = 0; f < 40; f++) {
            homingProj._applyClusterMagneticHoming(host.enemies, 1);
        }
        const finalAngle = Math.atan2(homingProj.vel.y, homingProj.vel.x);
        let deltaDeg = Math.abs((finalAngle - initAngle) * 180 / Math.PI);
        if (deltaDeg > 180) deltaDeg = 360 - deltaDeg;
        assert.ok(deltaDeg > 1.0 && deltaDeg <= 12.15, `集束星雨 Ⅱ 磁吸应有转向且严格不超过 ±12°，实际=${deltaDeg.toFixed(2)}°`);

        // Ⅲ 阶陨星雨砸击最密列（且按 shotId 去重）
        const mHost = makeCombatHost();
        const col1Mob = makeGridEnemy(mHost, 1, 2, 80, 'normal');
        const col4A = makeGridEnemy(mHost, 4, 1, 80, 'normal');
        const col4B = makeGridEnemy(mHost, 4, 2, 80, 'normal');
        const col4C = makeGridEnemy(mHost, 4, 3, 80, 'normal');
        mHost.enemies.push(col1Mob, col4A, col4B, col4C);

        const cl3Cfg = { damage: 10, scatter: 6, _refine: { forms: { cluster: { rank: 3 } }, pity: {} } };
        const s1 = mHost.combat_refine_scheduleClusterMeteor(cl3Cfg, 'meteor_shot_1');
        const sDup = mHost.combat_refine_scheduleClusterMeteor(cl3Cfg, 'meteor_shot_1');
        assert.equal(s1.scheduled, true);
        assert.equal(sDup.scheduled, false, '同 shotId 陨星雨应幂等去重');

        // 推进 0.36s（22 帧 @ 60fps）触发陨星雨
        for (let f = 0; f < 22; f++) mHost.combat_refine_updateClusterMeteors(1);
        assert.equal(col1Mob.hp, 80, '非最密列敌军不受陨星雨伤害');
        assert.ok(col4A.hp < 80 && col4B.hp < 80 && col4C.hp < 80, '最密列 col=4 全部 3 名敌军应受 3 道陨星雨打击');
        assert.ok(mHost._recordedDamages.some(d => d.attrType === 'scatter'), '陨星雨伤害归因 scatter');
    }
});

// ============================================================================
// V13.1 #6 四象升华实战验证（熔核 / 冰棺 / 磁暴 / 瘟疫 + 战场渲染）
// ============================================================================
await verifyAsync('V13.1#6', '四象升华实战验证（熔核焦土/十字爆/破盾热浪、冰棺冻溅/冰柱真阻挡/Boss碾碎/斩杀、磁暴引雷/电网/破盾、瘟疫传染/行动毒跳/毒爆）', async () => {
    // ── 1. 🌋 熔核 solar ──
    {
        const host = makeCombatHost();
        const center = makeGridEnemy(host, 2, 2, 20, 'normal', [], { temp: 65, shieldCharges: 2 });
        const up = makeGridEnemy(host, 2, 1, 60, 'normal');
        const right = makeGridEnemy(host, 3, 2, 60, 'normal');
        const diag = makeGridEnemy(host, 3, 1, 60, 'normal');
        const far = makeGridEnemy(host, 5, 4, 60, 'normal');
        host.enemies.push(center, up, right, diag, far);

        // Ⅰ 阶留 2 回合焦土 + 停留吃火伤
        const solar1 = { damage: 8, pyro: 6, _refine: { forms: { solar: { rank: 1 } }, pity: {} } };
        host.combat_refine_onDamageResolved(center, { config: solar1, shotId: 's1' }, solar1, { killed: false, shotId: 's1' });
        assert.equal(host.scorchedCells.length, 1, '熔核 Ⅰ 应生成焦土格');
        assert.equal(host.scorchedCells[0].turnsLeft, 2, '焦土格应持续 2 回合');
        const hpBeforeScorch = center.hp;
        const turnRes = host.combat_refine_onEnemyTurnAction(center);
        assert.equal(turnRes.scorched, true, '敌军停留焦土格应触发焦土灼烧');
        assert.ok(center.hp < hpBeforeScorch);

        // Ⅱ 阶击杀过热(temp>=50)引爆十字邻格火环（对角格不吃）
        const solar2 = { damage: 8, pyro: 8, _refine: { forms: { solar: { rank: 2 } }, pity: {} } };
        center.temp = 65;
        host.combat_refine_onDamageResolved(center, { config: solar2, shotId: 's2' }, solar2, { killed: true, preHitTemp: 65, shotId: 's2' });
        assert.ok(up.hp < 60 && right.hp < 60, '熔核 Ⅱ 十字火环应伤及上下左右邻格');
        assert.equal(diag.hp, 60, '熔核 Ⅱ 十字火环不应伤及对角格');

        // Ⅲ 阶火伤剥盾 + 全场热浪波（先破 1 盾 + 全场热浪命中再消耗 1 盾；同 shotId 再次命中不重复热浪、精准仅剥 1 盾）
        const shielded = makeGridEnemy(host, 0, 2, 80, 'elite', ['shield'], { shieldCharges: 3 });
        host.enemies.push(shielded);
        const farBefore = far.hp;
        const solar3 = { damage: 8, pyro: 10, _refine: { forms: { solar: { rank: 3 } }, pity: {} } };
        host.combat_refine_onDamageResolved(shielded, { config: solar3, shotId: 's3' }, solar3, { killed: false, shotId: 's3' });
        assert.equal(shielded.shieldCharges, 1, '熔核 Ⅲ 应剥离 1 层护盾 (3->2) 且全场热浪再命中消耗 1 层 (2->1)');
        assert.ok(far.hp < farBefore, '熔核 Ⅲ 全场热浪波应波及远端存活敌军');
        host.combat_refine_onDamageResolved(shielded, { config: solar3, shotId: 's3' }, solar3, { killed: false, shotId: 's3' });
        assert.equal(shielded.shieldCharges, 0, '熔核 Ⅲ 同发再次命中（无重复热浪）精准剥离 1 层护盾 (1->0)');
    }

    // ── 2. 🧊 冰棺 permafrost ──
    {
        const host = makeCombatHost();
        const frozenMob = makeGridEnemy(host, 2, 2, 30, 'normal', [], { temp: -100 });
        const adjMob = makeGridEnemy(host, 3, 2, 60, 'normal', [], { temp: 0 });
        const behindMob = makeGridEnemy(host, 2, 1, 60, 'normal', [], { temp: 0 });
        host.enemies.push(frozenMob, adjMob, behindMob);

        // Ⅰ 阶邻格冻溅 + Ⅱ 阶击杀冻结目标生成 1 回合冰棱柱路障
        const cryo2 = { damage: 8, cryo: 6, _refine: { forms: { permafrost: { rank: 2 } }, pity: {} } };
        host.combat_refine_onDamageResolved(frozenMob, { config: cryo2, shotId: 'c2' }, cryo2, { killed: true, preHitFrozen: true, shotId: 'c2' });
        assert.ok(adjMob.temp < 0 && adjMob.hp < 60, '冰棺 Ⅰ 应向邻格溅射低温与冰伤');
        assert.equal(host.icePillars.length, 1, '冰棺 Ⅱ 击杀冻结目标应生成冰棱柱路障');
        assert.equal(host.icePillars[0].turnsLeft, 1);

        // 真阻挡同列后排下移 1 回合！
        const behindOrigY = behindMob.dropTargetY;
        behindMob.advance(host.enemyHeight, host);
        assert.equal(behindMob.dropTargetY, behindOrigY, '冰棱柱路障必须真阻挡同列后排普通怪下移！');

        // Boss 同列直接碾碎冰柱并继续下移
        const colBoss = makeGridEnemy(host, 1, 0, 300, 'boss', [], { gridCols: 3, gridRows: 2 });
        host.enemies.push(colBoss);
        const bossOrigY = colBoss.dropTargetY;
        colBoss.advance(host.enemyHeight, host);
        assert.equal(colBoss.dropTargetY, bossOrigY + host.enemyHeight, 'Boss 必须免疫冰柱路障继续下移');
        assert.equal(host.icePillars[0].turnsLeft, 0, 'Boss 推进必须碾碎冰柱 (turnsLeft=0)');

        // Ⅲ 阶极寒斩杀 <15% 冻结非 Boss；对冻结 Boss 造成 5% 碎冰爆伤
        const lowFrozen = makeGridEnemy(host, 0, 2, 100, 'normal', [], { temp: -100 });
        lowFrozen.hp = 12; // 12% < 15%
        const frozenBoss = makeGridEnemy(host, 2, 0, 200, 'boss', [], { temp: -100 });
        host.enemies.push(lowFrozen, frozenBoss);
        const cryo3 = { damage: 4, cryo: 10, _refine: { forms: { permafrost: { rank: 3 } }, pity: {} } };
        const execOut = host.combat_refine_onDamageResolved(lowFrozen, { config: cryo3, shotId: 'c3a' }, cryo3, { killed: false, shotId: 'c3a' });
        assert.equal(execOut.killed, true, '冰棺 Ⅲ 应极寒斩杀 <15% 血量冻结非 Boss');
        assert.equal(lowFrozen.active, false);

        const bossHpBefore = frozenBoss.hp;
        host.combat_refine_onDamageResolved(frozenBoss, { config: cryo3, shotId: 'c3b' }, cryo3, { killed: false, shotId: 'c3b' });
        const bossShatterLoss = bossHpBefore - frozenBoss.hp;
        assert.ok(bossShatterLoss >= 10 && bossShatterLoss <= 20, `冰棺 Ⅲ 对冻结 Boss 应造成 5% maxHp 基础碎冰爆伤(10, 含冻结易伤 15)，实际=${bossShatterLoss}`);
        assert.equal(frozenBoss.active, true, '冰棺 Ⅲ 不应秒杀满血 Boss');
    }

    // ── 3. 🌩️ 磁暴 tesla ──
    {
        const host = makeCombatHost();
        const tank = makeGridEnemy(host, 0, 2, 150, 'elite', ['shield'], { shieldCharges: 2 });
        const mid = makeGridEnemy(host, 2, 2, 100, 'normal');
        const rightTank = makeGridEnemy(host, 4, 2, 140, 'elite');
        host.enemies.push(tank, mid, rightTank);

        // Ⅰ 阶：命中挂最高血 2 回合引雷针；任意子弹打他目标导弧且每发硬限 3 次防死循环
        const tesla1 = { damage: 8, lightning: 6, _refine: { forms: { tesla: { rank: 1 } }, pity: {} } };
        host.combat_refine_onDamageResolved(mid, { config: tesla1, shotId: 't1' }, tesla1, { killed: false, shotId: 't1' });
        assert.equal(tank._lightningRodTurns, 2, '磁暴 Ⅰ 应给最高血目标挂 2 回合引雷针');

        const plainBullet = { damage: 6 };
        const tankHp0 = tank.hp;
        for (let hit = 0; hit < 5; hit++) {
            host.combat_refine_onDamageResolved(mid, { config: plainBullet, shotId: 'plain_arc_cap' }, plainBullet, { killed: false, shotId: 'plain_arc_cap' });
        }
        assert.equal(host._teslaRodArcCountByShot.get('plain_arc_cap'), 3, '单发子弹导弧严守上限 3 次防死循环');
        assert.ok(tank.hp < tankHp0, '普通子弹命中他目标应导弧劈向引雷针目标');

        // Ⅱ 阶：双引雷针形成高压电网电击穿线敌军
        const tesla2 = { damage: 8, lightning: 8, _refine: { forms: { tesla: { rank: 2 } }, pity: {} } };
        const midBeforeFence = mid.hp;
        host.combat_refine_onDamageResolved(rightTank, { config: tesla2, shotId: 't2' }, tesla2, { killed: false, shotId: 't2' });
        assert.ok(host.lightningRods.length >= 2 && host._lightningFencePairs.length >= 1, '磁暴 Ⅱ 双引雷针应形成高压电网线');
        assert.ok(mid.hp < midBeforeFence, '高压电网线应电击连线穿过的中间敌军 mid');

        // Ⅲ 阶：磁暴命中/导弧剥盾（重置 2 层护盾验证磁暴 Ⅲ 精准剥离 1 层）
        tank.shieldCharges = 2;
        const shieldBefore = tank.shieldCharges;
        const tesla3 = { damage: 8, lightning: 10, _refine: { forms: { tesla: { rank: 3 } }, pity: {} } };
        host.combat_refine_onDamageResolved(tank, { config: tesla3, shotId: 't3' }, tesla3, { killed: false, shotId: 't3' });
        assert.equal(tank.shieldCharges, shieldBefore - 1, '磁暴 Ⅲ 应剥离 1 层护盾');
    }

    // ── 4. ☣️ 瘟疫 plague ──
    {
        const host = makeCombatHost();
        const poisoned = makeGridEnemy(host, 2, 2, 20, 'normal', [], { venomStacks: 10 });
        const ortho = makeGridEnemy(host, 2, 1, 80, 'elite', ['shield'], { shieldCharges: 2, venomStacks: 0 });
        const otherVenom = makeGridEnemy(host, 5, 4, 100, 'normal', [], { venomStacks: 12 });
        host.enemies.push(poisoned, ortho, otherVenom);

        // Ⅰ 阶：击杀中毒目标 100% 毒层传染上下左右邻格
        const plg1 = { damage: 6, venom: 6, _refine: { forms: { plague: { rank: 1 } }, pity: {} } };
        host.combat_refine_onDamageResolved(poisoned, { config: plg1, shotId: 'p1' }, plg1, { killed: true, preHitPlagueRank: 1, shotId: 'p1' });
        assert.equal(ortho.venomStacks, 10, '瘟疫 Ⅰ 击杀应 100% 传染剩余 10 层毒给十字邻格');

        // Ⅱ 阶：敌军行动时提前跳毒并蚀穿 1 层盾/护甲
        ortho._plagueRank = 2;
        const orthoHp0 = ortho.hp;
        const actRes = host.combat_refine_onEnemyTurnAction(ortho);
        assert.equal(actRes.plagueTicked, true);
        assert.equal(actRes.shieldStripped, true, '瘟疫 Ⅱ 行动跳毒应蚀穿 1 层护盾');
        assert.equal(ortho.shieldCharges, 1);
        assert.ok(ortho.hp < orthoHp0, '瘟疫 Ⅱ 行动应提前结算毒伤');

        // Ⅲ 阶：全场毒囊按软上限引爆
        const plg3 = { damage: 8, venom: 10, _refine: { forms: { plague: { rank: 3 } }, pity: {} } };
        const otherBefore = otherVenom.hp;
        host.combat_refine_onDamageResolved(ortho, { config: plg3, shotId: 'p3' }, plg3, { killed: false, shotId: 'p3' });
        assert.ok(otherVenom.hp < otherBefore, '瘟疫 Ⅲ 应引爆全场中毒目标毒囊');
        assert.ok(host._recordedDamages.some(d => d.attrType === 'venom'), '瘟疫毒爆伤害归因 venom');
    }

    // ── 5. 战场渲染验证（scorchedCells / icePillars / swordWalls / lightningRods / vortex，零 shadowBlur 泄漏） ──
    {
        const rHost = makeCombatHost();
        const rA = makeGridEnemy(rHost, 1, 2, 50, 'normal');
        const rB = makeGridEnemy(rHost, 4, 2, 50, 'normal');
        rA._lightningRodTurns = 2;
        rA._lightningRodRank = 2;
        rB._lightningRodTurns = 2;
        rB._lightningRodRank = 2;
        rHost.enemies.push(rA, rB);
        rHost.combat_refine_syncLightningRods();
        rHost.scorchedCells.push({ col: 2, row: 2, x: 150, y: 200, width: 60, height: 50, turnsLeft: 2, maxTurns: 2 });
        rHost.icePillars.push({ col: 3, row: 2, x: 210, y: 200, width: 60, height: 50, turnsLeft: 1, maxTurns: 1, active: true });
        rHost.combat_refine_spawnSwordWall(80, 180, 260, 220, 8, 'sw_render');
        rHost.activeWindMatrices.push({
            active: true,
            timer: 10,
            maxTimer: 20,
            vortex: { cx: 180, cy: 200, radius: 120, committed: false, slots: new Map([[rA, { x: 150, y: 200 }]]) },
        });

        const ops = [];
        const spy = { maxShadowBlur: 0 };
        const ctx = makeSpyCanvasContext(ops, spy);
        rHost.render_refineGroundEffects(ctx);
        rHost.render_refineOverlayEffects(ctx);
        assert.ok(ops.length >= 20, `超凡战场渲染指令过少: ${ops.length}`);
        assert.equal(spy.maxShadowBlur, 0, `超凡战场渲染严禁使用重度 shadowBlur，实际 max=${spy.maxShadowBlur}`);
        assert.equal(ctx.shadowBlur, 0, '渲染后 shadowBlur 必须为 0 零泄漏');
    }
});

// ============================================================================
// V13.1 #7 多元素棱镜反应核实战验证（强触反应 / Boss破绽补齐 / 双折射 / 纯散射拒触）
// ============================================================================
await verifyAsync('V13.1#7', '多元素棱镜反应核：双元素同帧强触、Ⅱ 阶 Boss 破绽补齐、Ⅲ 阶双折射，且纯散射绝不触发', async () => {
    const host = makeCombatHost();
    const target = makeGridEnemy(host, 2, 2, 200, 'elite', ['shield'], { shieldCharges: 2 });
    const n1 = makeGridEnemy(host, 1, 2, 100, 'normal');
    const n2 = makeGridEnemy(host, 3, 2, 100, 'normal');
    const n3 = makeGridEnemy(host, 2, 1, 100, 'normal');
    const n4 = makeGridEnemy(host, 2, 3, 100, 'normal');
    host.enemies.push(target, n1, n2, n3, n4);

    // 1. 负例铁律：纯散射白弹 / 单元素+高散射即使强行挂 prism Ⅲ 也绝不触发！
    const pureScatter = { damage: 8, scatter: 10, _refine: { forms: { prism: { rank: 3 } }, pity: {} } };
    const hpT0 = target.hp;
    host.combat_refine_onDamageResolved(target, { config: pureScatter, shotId: 'neg1' }, pureScatter, { killed: false, shotId: 'neg1' });
    assert.equal(target.hp, hpT0, '纯散射白弹严禁触发棱镜伤害');
    assert.equal(target._lastPrismReactions, undefined, '纯散射白弹严禁触发棱镜反应');
    assert.equal(host._recordedDamages.some(d => d.attrType === 'prism'), false, '纯散射白弹严禁记录 prism 伤害');

    const singleElemScatter = { damage: 8, pyro: 5, scatter: 10, _refine: { forms: { prism: { rank: 3 } }, pity: {} } };
    host.combat_refine_onDamageResolved(target, { config: singleElemScatter, shotId: 'neg2' }, singleElemScatter, { killed: false, shotId: 'neg2' });
    assert.equal(target._lastPrismReactions, undefined, '单元素+散射弹严禁触发棱镜反应');

    // 2. Ⅰ 阶：4 组双元素同帧强制反应（火+冰热震 / 冰+雷超导 / 火+毒燃爆 / 雷+毒电蚀）
    const pairs = [
        [{ damage: 8, pyro: 3, cryo: 3, _refine: { forms: { prism: { rank: 1 } } } }, 'thermal_shock'],
        [{ damage: 8, cryo: 3, lightning: 3, _refine: { forms: { prism: { rank: 1 } } } }, 'superconduct'],
        [{ damage: 8, pyro: 3, venom: 3, _refine: { forms: { prism: { rank: 1 } } } }, 'combustion'],
        [{ damage: 8, lightning: 3, venom: 3, _refine: { forms: { prism: { rank: 1 } } } }, 'electro_corrosion'],
    ];
    for (let i = 0; i < pairs.length; i++) {
        const [cfg, expId] = pairs[i];
        target._lastPrismReactions = null;
        const hpBefore = target.hp;
        host.combat_refine_onDamageResolved(target, { config: cfg, shotId: `pr1_${i}` }, cfg, { killed: false, shotId: `pr1_${i}` });
        assert.ok(Array.isArray(target._lastPrismReactions) && target._lastPrismReactions.includes(expId), `棱镜 Ⅰ 应强触反应 ${expId}，实际=${target._lastPrismReactions}`);
        assert.ok(target.hp < hpBefore, `棱镜 Ⅰ ${expId} 应造成反应伤害`);
    }
    assert.ok(host._recordedDamages.some(d => d.attrType === 'prism'), '棱镜伤害必须归因 prism');

    // 3. Ⅱ 阶：命中 Boss 自动按 bossVulnerabilityProfile 补齐 +1 层破绽属性（即使子弹本身不含 Boss 弱点）
    const boss = makeGridEnemy(host, 2, 0, 500, 'boss', [], { bossType: 'ignis' });
    const profile = host.combat_getBossVulnerabilityProfile(boss);
    assert.ok(profile && profile.attrs.length > 0, 'ignis Boss 应有有效 bossVulnerabilityProfile');
    // 构造不含 ignis 破绽（ignis 弱 cryo/bounce 等，这里避开 profile.attrs 选 2 个非破绽元素；若都含也验 prismBonusLayer）
    const nonVulnElems = ['pyro', 'cryo', 'lightning', 'venom'].filter(e => !profile.attrs.includes(e));
    const chosen = nonVulnElems.length >= 2 ? nonVulnElems.slice(0, 2) : ['pyro', 'venom'];
    const prism2Cfg = {
        damage: 8,
        [chosen[0]]: 3,
        [chosen[1]]: 3,
        _refine: { forms: { prism: { rank: 2 } } },
    };
    const vulnRes = host.combat_applyBossVulnerability(boss, prism2Cfg, { config: prism2Cfg }, 8);
    assert.equal(vulnRes.prismAutoMatched, true, '棱镜 Ⅱ 命中 Boss 必须触发 prismAutoMatched 自动补齐破绽');
    assert.ok(profile.attrs.includes(vulnRes.matchedAttr), `自动补齐的破绽属性应在 Boss profile 中，实际=${vulnRes.matchedAttr}`);
    const progBefore = boss._bossVulnerabilityProgress || 0;
    host.combat_updateBossVulnerabilityProgress(boss, vulnRes, 8);
    assert.ok((boss._bossVulnerabilityProgress || 0) > progBefore, '棱镜 Ⅱ 应推进 Boss 破绽条');

    // 纯散射弹挂 prism Ⅱ 命中 Boss 绝不自动补齐破绽
    const badVuln = host.combat_applyBossVulnerability(boss, pureScatter, { config: pureScatter }, 8);
    assert.ok(!badVuln.prismAutoMatched, '纯散射弹绝不得触发棱镜 Ⅱ Boss 破绽补齐');

    // 4. Ⅲ 阶：双折射（场上有 4 名邻敌时严格折射 <= 2 名，扩散元素状态且不无限递归）
    const prism3Cfg = { damage: 8, pyro: 3, venom: 3, _refine: { forms: { prism: { rank: 3 } } } };
    const neighbors = [n1, n2, n3, n4];
    const hpBeforeMap = new Map(neighbors.map(n => [n, n.hp]));
    host.combat_refine_onDamageResolved(target, { config: prism3Cfg, shotId: 'pr3', _prismRefractDepth: 0 }, prism3Cfg, { killed: false, shotId: 'pr3' });
    const hitNeighbors = neighbors.filter(n => n.hp < hpBeforeMap.get(n));
    assert.equal(hitNeighbors.length, 2, `棱镜 Ⅲ 应精准折射至多 2 名邻近敌军，实际=${hitNeighbors.length}`);
    for (const hn of hitNeighbors) {
        assert.ok((hn.venomStacks || 0) > 0, '棱镜 Ⅲ 折射应扩散元素状态（venom）');
    }
});

// ============================================================================
// V13.1 #8 WCAG 2.1 AAA + 星级弹卡 + 复合视觉 + 伤害统计 + 特效画廊 + 设计定稿
// ============================================================================
await verifyAsync('V13.1#8', 'WCAG 2.1 AAA（CSS+内联+8形态动态色值 ≥7.0:1）、8 形态金框徽章/复合视觉/画廊与设计定稿', async () => {
    const ALL_8_FORMS = ['wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism'];

    // 1. CSS 新增 Ver 13.1 类 WCAG 2.1 AAA 全量校验（>= 7.0:1，禁用态无 opacity < 0.85）
    const plinkoCss = readText('src/styles/plinko_fusion.css');
    for (const cls of ['.rf-prob-bar', '.rf-pity-pill', '.rf-ticket-badge', '.rf-action-btn', '.vbc-refine-chip']) {
        assert.ok(plinkoCss.includes(cls), `plinko_fusion.css 缺少 Ver 13.1 样式 ${cls}`);
    }
    const blocks = parseCssBlocks(plinkoCss);
    const cssViolations = [];
    for (const b of blocks) {
        if (!/(\.rf-|\.vbc-refine|\.refine-|button|\bbtn\b|-btn\b|-cta\b|-pill\b|-badge\b)/i.test(b.selector)) continue;
        if (/(:disabled|\[aria-disabled|is-disabled)/i.test(b.selector) && b.decls.opacity !== undefined && Number(b.decls.opacity) < 0.85) {
            cssViolations.push(`low-opacity disabled: ${b.selector} (${b.decls.opacity})`);
        }
        const fg = parseCssColor(b.decls.color);
        const bg = parseCssColor(b.decls['background-color'] || b.decls.background);
        if (fg && bg) {
            const ratio = wcagContrastRatio(fg, bg);
            if (ratio < 7.0) {
                cssViolations.push(`${b.selector.replace(/\s+/g, ' ').slice(0, 70)} => ${ratio.toFixed(2)}:1`);
            }
        }
    }
    assert.deepEqual(cssViolations, [], `Ver 13.1 CSS 存在 WCAG 2.1 AAA 违规: ${cssViolations.join('; ')}`);

    // 2. 动态 8 形态色值（REFINE_FORM_META 与 REFINEMENT_RECIPE_LIST）在实际按钮/徽章背景上的 AAA 审计（>= 7.0:1）
    const colorViolations = [];
    for (const key of ALL_8_FORMS) {
        const meta = readMod.REFINE_FORM_META[key];
        assert.ok(meta && meta.icon && meta.color, `REFINE_FORM_META 缺少 ${key}`);
        const chipR1 = wcagContrastRatio(meta.color, '#1a1305');
        const chipR3 = wcagContrastRatio(meta.color, '#261a06');
        if (chipR1 < 7.0) colorViolations.push(`REFINE_FORM_META.${key}(${meta.color}) on #1a1305 = ${chipR1.toFixed(2)}:1`);
        if (chipR3 < 7.0) colorViolations.push(`REFINE_FORM_META.${key}(${meta.color}) on #261a06 = ${chipR3.toFixed(2)}:1`);

        const rec = refMod.REFINEMENT_RECIPES[key];
        const cardActiveR = wcagContrastRatio(rec.color, '#1e293b');
        const cardIdleR = wcagContrastRatio(rec.color, '#0f172a');
        if (cardActiveR < 7.0) colorViolations.push(`REFINEMENT_RECIPES.${key}(${rec.color}) on #1e293b = ${cardActiveR.toFixed(2)}:1`);
        if (cardIdleR < 7.0) colorViolations.push(`REFINEMENT_RECIPES.${key}(${rec.color}) on #0f172a = ${cardIdleR.toFixed(2)}:1`);
    }
    assert.deepEqual(colorViolations, [], `8 大超凡形态色值存在 WCAG 2.1 AAA (<7.0:1) 违规: ${colorViolations.join('; ')}`);

    // 3. 8 形态徽章、星级弹卡、复合视觉 rank 1/2/3 与画廊实测
    for (const key of ALL_8_FORMS) {
        const r1 = { damage: 6, bounce: 3, pyro: 2, cryo: 2, _refine: { forms: { [key]: { rank: 1 } } } };
        const r3 = { damage: 6, bounce: 3, pyro: 2, cryo: 2, _refine: { forms: { [key]: { rank: 3 } } } };

        const badges = readMod.getRefinedFormBadges(r3);
        assert.equal(badges.length, 1);
        assert.equal(badges[0].key, key);
        assert.equal(badges[0].rank, 3);
        assert.equal(badges[0].rankRoman, 'Ⅲ');
        assert.equal(readMod.getAmmoReadabilityProfile(r3).refinedForms.length, 1);

        const star = cardMod.computeBulletStarProfile(r3);
        assert.ok(star.specials.some(s => s.isRefine && s.key === key && s.rank === 3), `星级弹卡缺少 ${key}Ⅲ 金框徽章`);
        const cardHtml = cardMod.renderBulletCardHtml(r3);
        assert.ok(cardHtml.includes('vbc-refine-chip') && cardHtml.includes(`data-refine-form="${key}"`), `弹卡 HTML 未输出 ${key} 金框徽章`);

        const p1 = compMod.extractCompositeProfile(r1);
        const p3 = compMod.extractCompositeProfile(r3);
        assert.equal(p1.maxRefineRank, 1);
        assert.equal(p3.maxRefineRank, 3);
        const ops1 = [];
        const ops3 = [];
        compMod.drawCompositeAmmo(makeSpyCanvasContext(ops1), r1, { x: 24, y: 24, radius: 14, time: 0.8, animated: true });
        compMod.drawCompositeAmmo(makeSpyCanvasContext(ops3), r3, { x: 24, y: 24, radius: 14, time: 0.8, animated: true });
        assert.ok(ops1.length >= 14, `composite_ammo_visuals(${key} Ⅰ) 绘制指令过少: ${ops1.length}`);
        assert.ok(ops3.length >= ops1.length, `composite_ammo_visuals(${key} Ⅲ) 视觉光环不得弱于 Ⅰ 阶 (${ops3.length} < ${ops1.length})`);
    }

    // 4. BULLET_VISUAL_DEMO_PRESETS 画廊覆盖全部 8 大超凡形态
    assert.ok(Array.isArray(cardMod.BULLET_VISUAL_DEMO_PRESETS) && cardMod.BULLET_VISUAL_DEMO_PRESETS.length >= 9);
    const coveredPresetForms = new Set();
    for (const preset of cardMod.BULLET_VISUAL_DEMO_PRESETS) {
        const forms = readMod.getRefinedFormBadges(preset.recipe);
        for (const f of forms) coveredPresetForms.add(f.key);
        const html = cardMod.renderBulletCardHtml(preset.recipe);
        assert.ok(html.includes('vbc-star-card'), `画廊样例 ${preset.title} 弹卡渲染异常`);
    }
    for (const key of ALL_8_FORMS) {
        assert.ok(coveredPresetForms.has(key), `BULLET_VISUAL_DEMO_PRESETS 缺少超凡形态展示样例: ${key}`);
    }

    // 5. [Ver 13.3 更新] renderRefinementWorkspaceHtml 按需仅展示符合条件形态（未觉醒遮罩为「？？？ 形态 + 概率」，已觉醒展示真名）、统一子弹卡、概率条/垫刀/首炼券角标
    const wsGame = {
        round: 4,
        runRefineCount: 1,
        firstRefineTicket: true,
        _ignorePersistedRefinementDiscovery: true,
        discoveredRefinementForms: ['wind'],
        ammoQueue: [{ damage: 5, bounce: 5, pyro: 4, cryo: 4, _refine: { forms: {}, pity: { wind: 0.15 } } }],
        ammoVault: [],
    };
    const wsHtml = vaultMod.renderRefinementWorkspaceHtml(wsGame, { targetIdx: 0, recipeId: 'wind' });
    // 该弹仅满足 wind / solar / permafrost / prism 四项，其余 4 项未满足条件绝不提前铺屏
    for (const eligKey of ['wind', 'solar', 'permafrost', 'prism']) {
        assert.ok(wsHtml.includes(`data-refine-recipe="${eligKey}"`), `精炼工作台应展示符合条件的形态 ${eligKey}`);
    }
    for (const lockedKey of ['sword', 'cluster', 'tesla', 'plague']) {
        assert.equal(wsHtml.includes(`data-refine-recipe="${lockedKey}"`), false, `未满足条件的形态 ${lockedKey} 不应提前铺屏`);
    }
    assert.ok(wsHtml.includes('？？？ 形态'), '未首次觉醒的符合条件形态必须以「？？？ 形态」遮罩');
    assert.ok(wsHtml.includes('vbc-star-card') && wsHtml.includes('vbc-rail'), '精炼选弹区必须复用全站统一紧凑四维子弹卡');
    assert.ok(wsHtml.includes('rf-prob-bar') && wsHtml.includes('rf-pity-pill') && wsHtml.includes('rf-ticket-badge'), '精炼工作台缺少概率条/垫刀/首炼券 UI');

    const hudSrc = readText('src/ui/hud.js');
    assert.ok(hudSrc.includes('prism') && hudSrc.includes('棱镜') && hudSrc.includes('cluster') && hudSrc.includes('星雨'), 'hud.js 伤害统计缺少 prism/cluster 配色与中文名');

    const domCardsSrc = readText('src/pixel/dom_cards.js');
    assert.ok(domCardsSrc.includes('vbc-refine-chip'), 'dom_cards.js 缺少 .vbc-refine-chip 渲染');

    const docSrc = readText('docs/design/v13_attribute_refinement_brainstorm.md');
    assert.ok(docSrc.includes('13.1') && docSrc.includes('集束星雨') && docSrc.includes('棱镜反应核') && docSrc.includes('网格安全聚怪'), '设计文档未更新为 Ver 13.1 定稿');
});

console.log(passes.join('\n'));
if (failures.length > 0) {
    console.error('\n' + failures.join('\n'));
    console.error(`\nVER 13.1 REFINEMENT VALIDATION FAILED: ${failures.length} failure(s), ${passes.length} passed.`);
    process.exit(1);
}
console.log(`\nALL ${passes.length} VER 13.1 HARD ACCEPTANCE CHECKS PASSED.`);
