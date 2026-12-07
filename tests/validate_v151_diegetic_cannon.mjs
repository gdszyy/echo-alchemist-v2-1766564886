/**
 * tests/validate_v151_diegetic_cannon.mjs — Ver 15.1 沉浸式机械炮台弹匣 UI 全链路验收
 *
 * 覆盖：
 *  1. 6 视口炮台零遮挡安全区 + 双股黄铜供弹导轨带 + 嵌入式 7 段 LCD 安全边界
 *  2. 7 段 LCD 连射计数公式 `1 + extraMulticast`（含单发/连射/超凡精炼不锁连射/空槽）与 7 段绘制调用
 *  3. 画布端 Slot 0 琉璃炮膛视窗（drawCompositeAmmo）+ 双股黄铜导轨 + 微型啮合齿轮 + 260ms 换弹弧线渲染
 *  4. 底部机械换弹座 DOM（#combat-marble-dock.cmd-mech-dock）：仅含 2 个候补换弹槽（零 Slot 0 重复）、
 *     复古 LCD 计数器、<=3 纯 ICON 指示灯、+N 铜牌、中央旋转齿轮与主膛 LCD 联锁按钮
 *  5. combat_swapAmmoSlot 写入 `_mechSwapAnim` (durationMs=260)，260ms 内平滑插值并自动收口 active=false，
 *     同步 DOM `.is-mech-swapping` 与齿轮 ±120° 旋动
 *  6. 手势铁律：轻点 (<360ms) 切换、长按 (>=360ms) / 右键开详情绝不误换、炮膛热区拖拽 >=8px 不干扰瞄准
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ── 轻量可交互 DOM 桩（支持 classList / dataset / style / querySelectorAll / 事件分发） ──
function createMockCanvasCtx(width = 375, height = 667) {
    let drawOps = 0;
    const mkGrad = () => ({ addColorStop() {} });
    const ctx = new Proxy({
        canvas: { width, height },
        getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    }, {
        get(target, prop) {
            if (prop in target) return target[prop];
            if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return mkGrad;
            if (typeof prop === 'string') {
                return (..._args) => { drawOps++; };
            }
            return undefined;
        },
        set(target, prop, val) {
            target[prop] = val;
            return true;
        },
    });
    return { ctx, getOps: () => drawOps };
}

function makeClassList(el) {
    const set = new Set();
    const sync = () => { el._className = Array.from(set).join(' '); };
    return {
        _set: set,
        _syncFromString(str) {
            set.clear();
            String(str || '').split(/\s+/).filter(Boolean).forEach(c => set.add(c));
            sync();
        },
        add(...cls) { cls.filter(Boolean).forEach(c => set.add(c)); sync(); },
        remove(...cls) { cls.forEach(c => set.delete(c)); sync(); },
        toggle(c, force) {
            const on = force === undefined ? !set.has(c) : Boolean(force);
            if (on) set.add(c); else set.delete(c);
            sync();
            return on;
        },
        contains(c) { return set.has(c); },
    };
}

function matchesSimpleSelector(el, sel) {
    const s = sel.trim();
    if (!s) return false;
    if (s.includes(' ')) {
        const parts = s.split(/\s+/);
        if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;
        let p = el.parentNode;
        for (let i = parts.length - 2; i >= 0; i--) {
            let found = false;
            while (p) {
                if (matchesSimpleSelector(p, parts[i])) { found = true; p = p.parentNode; break; }
                p = p.parentNode;
            }
            if (!found) return false;
        }
        return true;
    }
    let rem = s;
    const tagM = rem.match(/^([a-zA-Z][a-zA-Z0-9-]*)/);
    if (tagM) {
        if (el.tagName.toLowerCase() !== tagM[1].toLowerCase()) return false;
        rem = rem.slice(tagM[0].length);
    }
    const idM = rem.match(/#([a-zA-Z0-9_-]+)/);
    if (idM) {
        if (el.id !== idM[1]) return false;
        rem = rem.replace(idM[0], '');
    }
    for (const am of rem.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)) {
        const attr = am[1];
        const expected = am[2];
        const actual = el.getAttribute(attr);
        if (actual === null) return false;
        if (expected !== undefined && actual !== expected) return false;
        rem = rem.replace(am[0], '');
    }
    for (const cm of rem.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
        if (!el.classList.contains(cm[1])) return false;
    }
    return true;
}

function makeElement(tagName = 'div') {
    const listeners = new Map();
    const attrs = new Map();
    const styleProps = new Map();
    const el = {
        tagName: String(tagName).toUpperCase(),
        id: '',
        _className: '',
        children: [],
        parentNode: null,
        isConnected: true,
        disabled: false,
        textContent: '',
        _innerHTML: '',
        offsetWidth: 40,
        dataset: new Proxy({}, {
            get(t, k) { return t[k]; },
            set(t, k, v) {
                t[k] = String(v);
                const attrName = 'data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
                attrs.set(attrName, String(v));
                return true;
            },
        }),
        style: new Proxy({
            setProperty(k, v) { styleProps.set(k, String(v)); },
            getPropertyValue(k) { return styleProps.get(k) || ''; },
        }, {
            get(t, k) { return k in t ? t[k] : (styleProps.get(k) || ''); },
            set(t, k, v) { styleProps.set(k, String(v)); return true; },
        }),
        get className() { return this._className; },
        set className(v) { this.classList._syncFromString(v); },
        get innerHTML() { return this._innerHTML; },
        set innerHTML(v) {
            this._innerHTML = String(v || '');
            this.children.length = 0;
        },
        setAttribute(k, v) {
            attrs.set(k, String(v));
            if (k === 'id') this.id = String(v);
            if (k === 'class') this.className = String(v);
        },
        getAttribute(k) {
            if (k === 'id' && this.id) return this.id;
            return attrs.has(k) ? attrs.get(k) : null;
        },
        removeAttribute(k) { attrs.delete(k); },
        appendChild(child) {
            if (!child) return child;
            child.parentNode = this;
            child.isConnected = this.isConnected;
            this.children.push(child);
            return child;
        },
        append(...nodes) { nodes.forEach(n => this.appendChild(n)); },
        insertBefore(child, ref) {
            child.parentNode = this;
            const idx = this.children.indexOf(ref);
            if (idx >= 0) this.children.splice(idx, 0, child);
            else this.children.push(child);
            return child;
        },
        removeChild(child) {
            const idx = this.children.indexOf(child);
            if (idx >= 0) this.children.splice(idx, 1);
            if (child) child.parentNode = null;
            return child;
        },
        remove() { this.parentNode?.removeChild(this); this.isConnected = false; },
        addEventListener(type, fn, opts) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push({ fn, capture: Boolean(opts === true || opts?.capture) });
        },
        removeEventListener(type, fn) {
            const arr = listeners.get(type);
            if (!arr) return;
            listeners.set(type, arr.filter(x => x.fn !== fn));
        },
        dispatchEvent(ev) {
            const event = {
                type: ev.type,
                clientX: ev.clientX || 0,
                clientY: ev.clientY || 0,
                pointerType: ev.pointerType || 'touch',
                pointerId: ev.pointerId ?? 1,
                button: ev.button ?? 0,
                key: ev.key || '',
                target: this,
                currentTarget: this,
                defaultPrevented: false,
                _stopImmediate: false,
                preventDefault() { this.defaultPrevented = true; },
                stopPropagation() {},
                stopImmediatePropagation() { this._stopImmediate = true; },
            };
            const list = (listeners.get(ev.type) || []).slice().sort((a, b) => (b.capture ? 1 : 0) - (a.capture ? 1 : 0));
            for (const entry of list) {
                if (event._stopImmediate) break;
                entry.fn(event);
            }
            return !event.defaultPrevented;
        },
        querySelectorAll(selector) {
            const sels = selector.split(',').map(s => s.trim()).filter(Boolean);
            const out = [];
            const walk = (node) => {
                for (const c of node.children || []) {
                    if (sels.some(s => matchesSimpleSelector(c, s))) out.push(c);
                    walk(c);
                }
            };
            walk(this);
            return out;
        },
        querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
        getBoundingClientRect() { return { left: 0, top: 0, right: 375, bottom: 667, width: 375, height: 667 }; },
        getContext() { return createMockCanvasCtx(104, 104).ctx; },
    };
    el.classList = makeClassList(el);
    return el;
}

const mockHead = makeElement('head');
const mockBody = makeElement('body');
const mockDocRoot = makeElement('html');
mockDocRoot.append(mockHead, mockBody);

const phaseCombat = makeElement('div');
phaseCombat.id = 'phase-combat';
mockBody.appendChild(phaseCombat);

const hotspotsRoot = makeElement('div');
hotspotsRoot.id = 'px-hud-hotspots';
const chamberHotspot = makeElement('button');
chamberHotspot.dataset.hotspot = 'chamberGlass';
hotspotsRoot.appendChild(chamberHotspot);
mockBody.appendChild(hotspotsRoot);

if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class ImageData {
        constructor(data, width, height) {
            this.data = data;
            this.width = width;
            this.height = height;
        }
    };
}

globalThis.window = {
    devicePixelRatio: 1,
    innerWidth: 375,
    innerHeight: 667,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};
globalThis.document = {
    documentElement: mockDocRoot,
    head: mockHead,
    body: mockBody,
    createElement: (tag) => makeElement(tag),
    getElementById(id) {
        if (mockDocRoot.id === id) return mockDocRoot;
        return mockDocRoot.querySelector(`#${id}`);
    },
    querySelector(sel) { return mockDocRoot.querySelector(sel); },
    querySelectorAll(sel) { return mockDocRoot.querySelectorAll(sel); },
    addEventListener() {},
    removeEventListener() {},
};

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

// ── 1. 6 视口炮台零遮挡 + 双股供弹导轨带 + 嵌入式 LCD 安全边界 ──
{
    const { getCombatPlayfieldMetrics, computeGameSpatialBounds } = await import('../src/utils/emitter_geometry.js');
    const viewports = [[375, 667], [390, 844], [480, 853], [405, 720], [320, 568], [768, 1024]];
    for (const [w, h] of viewports) {
        const m = getCombatPlayfieldMetrics(w, h);
        assert.ok(m.cannonRect.bottom <= m.dockRect.top - 8, `${w}×${h}: 炮台底 ${m.cannonRect.bottom} 必须 <= 底栏顶 ${m.dockRect.top} - 8`);
        assert.ok(m.breechWindow.lcdBottom <= m.cannonRect.bottom, `${w}×${h}: 炮膛 7 段 LCD 必须严格收纳在 cannonRect 内`);
        assert.ok(m.feedRailBand.gapPx >= 8, `${w}×${h}: 导轨衔接净空必须 >= 8px`);
        assert.ok(m.feedRailBand.leftRailX < m.cannonX && m.feedRailBand.rightRailX > m.cannonX, `${w}×${h}: 双股导轨左右对称`);
        const bounds = computeGameSpatialBounds({ width: w, height: h, phase: 'combat' });
        assert.equal(bounds.assertions.cannonAboveDockLogical, true, `${w}×${h}: 逻辑净空必须通过`);
        assert.equal(bounds.assertions.cannonAboveDockCss, true, `${w}×${h}: CSS 净空必须通过`);
        assert.equal(bounds.assertions.breechLcdInsideCannon, true, `${w}×${h}: LCD 内嵌安全边界必须通过`);
    }
    ok('1/6 6 视口炮台零遮挡 + 双股供弹导轨 + 嵌入式 LCD 安全边界 100% 绿灯');
}

// ── 2. 7 段 LCD 连射计数公式 `1 + extraMulticast` 与绘制引擎 ──
{
    const { computeCannonLcdShotCount, drawSevenSegLcd, drawBrassGear } = await import('../src/pixel/emplacement.js');
    assert.equal(computeCannonLcdShotCount(null), 0, '空槽必须返回 0');
    assert.equal(computeCannonLcdShotCount({ damage: 5 }), 1, '普通单发应为 1');
    assert.equal(computeCannonLcdShotCount({ damage: 5, multicast: 0 }), 1, 'multicast=0 应为 1');
    assert.equal(computeCannonLcdShotCount({ damage: 5, multicast: 2 }), 3, 'multicast=2 应为 1+2=3');
    assert.equal(computeCannonLcdShotCount({ damage: 9, multicast: 5 }), 6, 'multicast=5 应为 1+5=6');
    assert.equal(computeCannonLcdShotCount({ damage: 4, multicast: 11 }), 12, 'multicast=11 应为 1+11=12');
    assert.equal(
        computeCannonLcdShotCount({ damage: 6, multicast: 3, _refine: { forms: { wind: { rank: 2 } } } }),
        4,
        '超凡精炼形态绝不锁连射，应为 1+3=4'
    );
    assert.equal(computeCannonLcdShotCount({ damage: 4, multicast: 3, wind: 1 }), 1, '原生单发风弹应为 1');

    const { ctx, getOps } = createMockCanvasCtx(375, 667);
    drawSevenSegLcd(ctx, 160, 540, 32, 11, '×6', { isMulti: true, flash: 0.4 });
    drawBrassGear(ctx, 140, 545, 7, 8, 1.05, { activeGlow: 0.8 });
    assert.ok(getOps() > 30, `7 段 LCD + 黄铜齿轮应产生足量真实绘制调用（实测 ${getOps()}）`);
    ok('2/6 7 段 LCD 连射计数公式 `1 + extraMulticast`（8 组边界用例）与渲染引擎验证通过');
}

// ── 3. 画布端 Slot 0 琉璃炮膛视窗 + 双股黄铜导轨 + 260ms 换弹弧线 ──
{
    const { paintEmplacement, drawBreechWindowAndLcd, getEmplacementHotspots } = await import('../src/pixel/emplacement.js');
    const { pxDrawLauncher } = await import('../src/pixel/launcher_render.js');
    const { beginMechSwapAnim, readMechSwapAnim } = await import('../src/pixel/emplacement_reload.js');

    const { ctx, getOps } = createMockCanvasCtx(375, 667);
    const mockGame = {
        phase: 'combat',
        width: 375,
        height: 667,
        canvas: { width: 375, height: 667 },
        pixelLayout: { sx: 1, sy: 1 },
        runeGrid: Array(9).fill(null),
        ammoQueue: [
            { damage: 8, pyro: 3, multicast: 2 },
            { damage: 6, cryo: 2, pierce: 1, multicast: 4 },
            { damage: 5, lightning: 2, bounce: 2, multicast: 0 },
        ],
    };

    const head = paintEmplacement(ctx, mockGame, 187, 525, 1000);
    drawBreechWindowAndLcd(ctx, mockGame, head, 187, 525, -Math.PI / 2, 0, 1000);
    const hotspots = getEmplacementHotspots(mockGame);
    assert.ok(hotspots.some(h => h.id === 'chamberGlass'), '必须保留炮膛中心热区 chamberGlass');

    // 启动 260ms 换弹动画并验证中段渲染 + pxDrawLauncher 全链路无错
    beginMechSwapAnim(mockGame, {
        fromSlot: 1,
        fromRecipe: mockGame.ammoQueue[0],
        toRecipe: mockGame.ammoQueue[1],
        startMs: 2000,
        durationMs: 260,
    });
    const mid = readMechSwapAnim(mockGame, 2130);
    assert.ok(mid && mid.active === true && Math.abs(mid.progress - 0.5) < 0.01, '130ms 时进度应精确为 0.5');
    pxDrawLauncher(ctx, 187, 525, false, 0, 0, -Math.PI / 2, mockGame, [], 2130);
    assert.ok(getOps() > 120, `沉浸式机械炮台完整一帧应产生充足绘制调用（实测 ${getOps()}）`);

    const empSrc = readText('src/pixel/emplacement.js');
    const lrSrc = readText('src/pixel/launcher_render.js');
    assert.ok(empSrc.includes('drawTwinBrassFeedRails') && empSrc.includes('drawSevenSegLcd') && empSrc.includes('drawCompositeAmmo'));
    assert.ok(lrSrc.includes('drawBreechWindowAndLcd'));
    ok(`3/6 画布端 Slot 0 琉璃炮膛视窗 + 双股黄铜导轨 + 微型齿轮 + 260ms 换弹曲线渲染验证通过（${getOps()} ops）`);
}

// ── 4 & 5 & 6. DOM 2 候补槽机械底栏 + combat_swapAmmoSlot 260ms 动画 + 手势铁律 ──
{
    const { hud_system } = await import('../src/ui/hud.js');
    const { combat_system } = await import('../src/combat_system.js');
    const { readMechSwapAnim, MECH_SWAP_DURATION_MS } = await import('../src/pixel/emplacement_reload.js');

    const r0 = { damage: 10, pyro: 3, multicast: 2 };      // Slot 0 -> 3 连发
    const r1 = { damage: 6, cryo: 2, pierce: 2, multicast: 4 }; // Slot 1 -> 5 连发
    const r2 = { damage: 4, lightning: 3, bounce: 1, multicast: 0 }; // Slot 2 -> 1 发
    const r3 = { damage: 7, venom: 2, multicast: 1 };      // Extra (+1)

    const anatomyOpened = [];
    let swapCallCount = 0;

    const game = {
        phase: 'combat',
        width: 375,
        height: 667,
        isPaused: false,
        gameOver: false,
        isEnemyTurn: false,
        enemyWaveActive: false,
        isDragging: false,
        isChargingShot: false,
        projectiles: [],
        burstQueue: [],
        pendingShots: [],
        ammoQueue: [r0, r1, r2, r3],
        _openBulletAnatomyModal(slotIdx) {
            anatomyOpened.push(slotIdx);
            return true;
        },
        ui_updateAmmoUI() {},
        ui_renderRecipeHUD() {
            this.hud_renderAmmoQueue();
        },
    };
    game.hud_renderAmmoQueue = hud_system.hud_renderAmmoQueue.bind(game);
    game._hud_stopMarbleDockAnim = hud_system._hud_stopMarbleDockAnim.bind(game);
    const realSwap = combat_system.combat_swapAmmoSlot.bind(game);
    game.combat_swapAmmoSlot = (idx) => {
        swapCallCount++;
        return realSwap(idx);
    };

    // 4. 首次渲染检查 DOM 契约
    assert.equal(game.hud_renderAmmoQueue(), true);
    const dock = document.getElementById('combat-marble-dock');
    assert.ok(dock && dock.classList.contains('cmd-mech-dock') && dock.classList.contains('is-active'), '底栏必须挂载 .cmd-mech-dock.is-active');

    const allSlots = dock.querySelectorAll('.cmd-slot');
    const reserveSlots = dock.querySelectorAll('.cmd-reserve-slot');
    const canvases = dock.querySelectorAll('canvas.cmd-marble-canvas');
    assert.equal(allSlots.length, 2, `底部机械座只能含 2 个候补槽（严禁重复渲染 Slot 0），实测 ${allSlots.length}`);
    assert.equal(reserveSlots.length, 2, '必须恰好渲染 2 个 .cmd-reserve-slot');
    assert.equal(canvases.length, 2, '底部只允许渲染 2 颗候补弹珠 Canvas（Slot 0 在炮膛内）');
    assert.deepEqual(reserveSlots.map(s => s.dataset.cmdSlot), ['1', '2'], '2 个候补槽必须对应 ammoQueue[1] 与 ammoQueue[2]');
    assert.equal(dock.querySelector('[data-cmd-canvas="0"]'), null, '严禁在底部渲染 Slot 0 Canvas');

    // 检查复古 LCD 计数与纯 ICON 指示灯
    const slot1Lcd = reserveSlots[0].querySelector('.cmd-lcd-counter');
    const slot2Lcd = reserveSlots[1].querySelector('.cmd-lcd-counter');
    assert.equal(slot1Lcd?.dataset.shotCount, '5', 'Slot 1 (multicast=4) LCD 应显示 5 连发');
    assert.equal(slot1Lcd?.querySelector('.cmd-lcd-digits')?.textContent, '05');
    assert.equal(slot2Lcd?.dataset.shotCount, '1', 'Slot 2 (multicast=0) LCD 应显示 01');
    assert.equal(slot2Lcd?.querySelector('.cmd-lcd-digits')?.textContent, '01');

    const slot1Leds = reserveSlots[0].querySelectorAll('.cmd-attr-led');
    const slot2Leds = reserveSlots[1].querySelectorAll('.cmd-attr-led');
    assert.ok(slot1Leds.length >= 1 && slot1Leds.length <= 3, `Slot 1 纯 ICON 指示灯必须 1..3 个（实测 ${slot1Leds.length}）`);
    assert.ok(slot2Leds.length >= 1 && slot2Leds.length <= 3, `Slot 2 纯 ICON 指示灯必须 1..3 个（实测 ${slot2Leds.length}）`);
    for (const led of [...slot1Leds, ...slot2Leds]) {
        assert.equal(led.textContent.trim(), '', '纯 ICON 指示灯严禁堆砌文字');
    }

    // 检查 +N 铜牌、中央齿轮与主膛 LCD 联锁按钮
    assert.equal(reserveSlots[1].querySelector('.cmd-slot-extra')?.textContent, '+1', '队列 4 颗时槽 2 右上必须显示 +1 铜牌');
    const breechBtn = dock.querySelector('.cmd-breech-btn');
    const gearEl = dock.querySelector('.cmd-mech-gear');
    assert.ok(breechBtn, '中央机械柱必须包含主膛详情快查按钮 .cmd-breech-btn');
    assert.ok(gearEl, '中央机械柱必须包含旋转齿轮 .cmd-mech-gear');
    assert.equal(breechBtn.dataset.shotCount, '3', '主膛 Slot 0 (multicast=2) 联锁 LCD 应同步显示 3 发');
    ok('4/6 底部机械换弹座 DOM 契约（2 候补槽零 Slot 0 重复 + 复古 LCD + ≤3 纯 ICON 灯 + +N 铜牌 + 中央齿轮/主膛窗）验证通过');

    // 5. combat_swapAmmoSlot 触发 260ms 机械切换动画 + 完整插值收口 + DOM 联动
    assert.equal(MECH_SWAP_DURATION_MS, 260);
    const swappedOk = game.combat_swapAmmoSlot(1);
    assert.equal(swappedOk, true, 'combat_swapAmmoSlot(1) 必须返回 true');
    assert.equal(game.ammoQueue[0], r1, '换弹后 Slot 0 必须变为原候补 1');
    assert.equal(game.ammoQueue[1], r0, '换弹后候补 1 必须变为原 Slot 0');
    assert.ok(game._mechSwapAnim && game._mechSwapAnim.active === true, '必须写入 active=true 的 _mechSwapAnim');
    assert.equal(game._mechSwapAnim.fromSlot, 1);
    assert.equal(game._mechSwapAnim.fromRecipe, r0);
    assert.equal(game._mechSwapAnim.toRecipe, r1);
    assert.equal(game._mechSwapAnim.durationMs, 260);

    const t0 = game._mechSwapAnim.startMs;
    const sMid = readMechSwapAnim(game, t0 + 130);
    const sLate = readMechSwapAnim(game, t0 + 215);
    assert.ok(sMid && sMid.active && sMid.progress > 0.45 && sMid.progress < 0.55, '中段插值进度必须平滑');
    assert.ok(sLate && sLate.active && sLate.lockFlash > 0 && sLate.lcdFlash > 0, '末段必须触发暖金锁扣光与 LCD 刷新闪烁');
    const sEnd = readMechSwapAnim(game, t0 + 260);
    assert.equal(sEnd, null, '260ms 到达后必须结束动画返回 null');
    assert.equal(game._mechSwapAnim.active, false, '260ms 结束后 _mechSwapAnim.active 必须自动归零 false');

    // DOM 侧验证 `.is-mech-swapping`、齿轮 120° 旋动与 LCD 同步刷新
    assert.equal(dock.classList.contains('is-mech-swapping'), true, '换弹后底栏必须挂 .is-mech-swapping');
    assert.equal(dock.classList.contains('is-swap-left'), true, '左槽换弹必须挂 .is-swap-left');
    assert.equal(game._mechGearDeg, 120, '左槽换弹必须让中央齿轮顺时针旋动 +120°');
    const postSlots = dock.querySelectorAll('.cmd-reserve-slot');
    assert.equal(postSlots[0].classList.contains('is-mech-swapping'), true, '被点击候补槽必须挂 .is-mech-swapping');
    assert.equal(postSlots[0].querySelector('.cmd-lcd-counter')?.dataset.shotCount, '3', '原 Slot 0 退入槽 1 后 LCD 应更新为 03');
    assert.equal(dock.querySelector('.cmd-breech-btn')?.dataset.shotCount, '5', '新主膛 Slot 0 联锁 LCD 应更新为 ×5');
    ok('5/6 combat_swapAmmoSlot 触发 260ms `_mechSwapAnim` 平滑插值/自动收口 + DOM 卡槽动画与齿轮 ±120° 旋动验证通过');

    // 6. 手势铁律：轻点换弹 vs 长按 >=360ms / 右键开详情互不干扰 + 炮膛热区拖拽 >=8px 不干扰瞄准
    const swapsBeforeTap = swapCallCount;
    const slot2El = dock.querySelectorAll('.cmd-reserve-slot')[1];
    // 6A) 轻点 (<360ms) -> 触发切换，不开详情
    slot2El.dispatchEvent({ type: 'pointerdown', clientX: 220, clientY: 620 });
    slot2El.dispatchEvent({ type: 'pointerup', clientX: 220, clientY: 620 });
    slot2El.dispatchEvent({ type: 'click', clientX: 220, clientY: 620 });
    assert.equal(swapCallCount, swapsBeforeTap + 1, '轻点候补槽 2 (<360ms) 必须立即触发切换');
    assert.equal(anatomyOpened.length, 0, '轻点候补槽绝不可误开详情弹窗');
    assert.equal(game._mechGearDeg, 0, '右槽换弹必须逆时针旋回 -120°');

    // 6B) 长按 (>=360ms) -> 仅开详情，紧随的 click 绝不误触发切换！
    const swapsBeforeLong = swapCallCount;
    const freshSlot1 = dock.querySelectorAll('.cmd-reserve-slot')[0];
    freshSlot1.dispatchEvent({ type: 'pointerdown', clientX: 90, clientY: 620 });
    await new Promise(resolve => setTimeout(resolve, 390));
    freshSlot1.dispatchEvent({ type: 'pointerup', clientX: 90, clientY: 620 });
    freshSlot1.dispatchEvent({ type: 'click', clientX: 90, clientY: 620 });
    assert.deepEqual(anatomyOpened, [1], '长按候补槽 1 (>=360ms) 必须打开 Slot 1 详情');
    assert.equal(swapCallCount, swapsBeforeLong, '长按触发详情后绝不可误触发换弹切换');

    // 6C) 右键 contextmenu -> 直接开详情，不切换
    const freshSlot2 = dock.querySelectorAll('.cmd-reserve-slot')[1];
    freshSlot2.dispatchEvent({ type: 'contextmenu', clientX: 220, clientY: 620 });
    assert.deepEqual(anatomyOpened, [1, 2], '右键候补槽 2 必须打开 Slot 2 详情');
    assert.equal(swapCallCount, swapsBeforeLong, '右键绝不可误触发切换');

    // 6D) 主膛联锁按钮点击 -> 开 Slot 0 详情，不切换
    dock.querySelector('.cmd-breech-btn').dispatchEvent({ type: 'click', clientX: 150, clientY: 610 });
    assert.deepEqual(anatomyOpened, [1, 2, 0], '点击主膛联锁按钮必须打开 Slot 0 详情');
    assert.equal(swapCallCount, swapsBeforeLong, '点击主膛联锁按钮绝不可误触发切换');

    // 6E) 画布炮膛热区 chamberGlass：拖拽 >=8px 取消长按不干扰瞄准；静止长按 >=360ms 打开 Slot 0 详情
    chamberHotspot.dispatchEvent({ type: 'pointerdown', clientX: 187, clientY: 525 });
    chamberHotspot.dispatchEvent({ type: 'pointermove', clientX: 187, clientY: 510 }); // 15px >= 8px
    await new Promise(resolve => setTimeout(resolve, 390));
    chamberHotspot.dispatchEvent({ type: 'pointerup', clientX: 187, clientY: 510 });
    assert.deepEqual(anatomyOpened, [1, 2, 0], '炮膛热区拖拽 >=8px 时必须取消长按，绝不干扰瞄准发射');

    chamberHotspot.dispatchEvent({ type: 'pointerdown', clientX: 187, clientY: 525 });
    await new Promise(resolve => setTimeout(resolve, 390));
    chamberHotspot.dispatchEvent({ type: 'pointerup', clientX: 187, clientY: 525 });
    assert.deepEqual(anatomyOpened, [1, 2, 0, 0], '炮膛热区静止长按 >=360ms 必须打开 Slot 0 详情');

    // 清理测试中可能仍在等待的脉冲 timer，避免进程悬挂
    if (game._cmdSwapPulseTimer) clearTimeout(game._cmdSwapPulseTimer);
    ok('6/6 手势铁律（轻点换弹 / 长按≥360ms与右键开详情零误换 / 炮膛热区拖拽≥8px零干扰）全部验证通过');
}

console.log(`\nALL ${passed}/6 VER 15.1 DIEGETIC CANNON MAGAZINE CHECKS PASSED.`);
