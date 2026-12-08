/**
 * tests/validate_v151_merchant_drawer.mjs
 * Ver 15.1 专项验收：
 *   1. 神秘炼金商半身立绘（Canvas 2D 无报错绘制 + DataURL + HTML）
 *   2. 神秘炼金商到访周期判定 + 1.4s L8 到访演出（轻点即时跳过、自动收束、零阻塞、同回合去重）
 *   3. 炼金工坊三仪殿 + 第 4 席位「神秘炼金商」接入（零 counter_rune、逛摊返回工坊不亏行动、锻铁台赠1炉火、图鉴同步）
 *   4. 全站防穿透拦截守卫 hasBlockingOverlayOpen() 覆盖全部 22+ 浮层/模态框/暂停态 + showEnemyInfo / input_checkEnemyHover 双重拦截 0 误触
 *   5. #info-drawer 非 PC 态自动 Portal 挂至 document.body 脱离 #game-container 裁切 + 视口安全宽防左右黑边截断 + PC 侧栏归位
 *   6. 顶部栏瘦身（彻底隐藏/移除顶部弹珠商店与借磨按钮、不触发 body.regrind-mobile、保留单行回合/碎片与 Ver 15.0 版本锁）
 *
 * 运行方式：node tests/validate_v151_merchant_drawer.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ── 无头 DOM 与 Spy Canvas 桩 ──
const elementsById = new Map();
const windowListeners = new Map();

function makeSpyCtx() {
    let drawCalls = 0;
    const mkGrad = () => ({ addColorStop() {} });
    return new Proxy({}, {
        get(_t, prop) {
            if (prop === '__drawCalls') return drawCalls;
            if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return mkGrad;
            if (prop === 'measureText') return (txt) => ({ width: String(txt || '').length * 7 });
            if (prop === 'canvas') return { width: 96, height: 96 };
            if (typeof prop === 'string') return () => { drawCalls++; };
            return undefined;
        },
        set() { return true; },
    });
}

class MockElement {
    constructor(tag = 'div', id = '') {
        this.tagName = String(tag).toUpperCase();
        this.id = id;
        this.className = '';
        this.style = {};
        this.dataset = {};
        this.attributes = new Map();
        this.children = [];
        this.parentElement = null;
        this.parentNode = null;
        this.isConnected = false;
        this.hidden = false;
        this.disabled = false;
        this.open = false;
        this.inert = false;
        this.width = 96;
        this.height = 96;
        this._innerHTML = '';
        this._textContent = '';
        this._listeners = new Map();
        this._ctx = this.tagName === 'CANVAS' ? makeSpyCtx() : null;
        const self = this;
        this.classList = {
            _set: new Set(),
            add(...cls) { cls.forEach(c => c && this._set.add(c)); self.className = Array.from(this._set).join(' '); },
            remove(...cls) { cls.forEach(c => this._set.delete(c)); self.className = Array.from(this._set).join(' '); },
            toggle(c, force) {
                if (force === true) this._set.add(c);
                else if (force === false) this._set.delete(c);
                else if (this._set.has(c)) this._set.delete(c);
                else this._set.add(c);
                self.className = Array.from(this._set).join(' ');
                return this._set.has(c);
            },
            contains(c) { return this._set.has(c); },
        };
        if (id) {
            this.attributes.set('id', id);
        }
    }
    set innerHTML(val) {
        this._innerHTML = String(val ?? '');
        this.children = [];
        // 解析工坊卡片 data-dispatch-choice 与关键 data-nwd-* 按钮，便于模拟点击
        const btnRegex = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
        let m;
        while ((m = btnRegex.exec(this._innerHTML)) !== null) {
            const attrs = m[1];
            const btn = new MockElement('button');
            const choice = attrs.match(/data-dispatch-choice="([^"]+)"/);
            if (choice) {
                btn.dataset.dispatchChoice = choice[1];
                btn.setAttribute('data-dispatch-choice', choice[1]);
            }
            if (/data-nwd-codex/.test(attrs)) btn.setAttribute('data-nwd-codex', '');
            if (/data-nwd-transcendent-codex/.test(attrs)) btn.setAttribute('data-nwd-transcendent-codex', '');
            if (/data-nwd-vault/.test(attrs)) btn.setAttribute('data-nwd-vault', '');
            this.appendChild(btn);
        }
    }
    get innerHTML() { return this._innerHTML; }
    set innerText(v) { this._textContent = String(v ?? ''); }
    get innerText() { return this._textContent; }
    set textContent(v) { this._textContent = String(v ?? ''); }
    get textContent() { return this._textContent; }
    setAttribute(k, v) {
        const key = String(k);
        const val = String(v);
        this.attributes.set(key, val);
        if (key === 'id') {
            this.id = val;
            if (this.isConnected) elementsById.set(this.id, this);
        } else if (key === 'open') {
            this.open = true;
        } else if (key === 'class') {
            this.className = val;
            val.split(/\s+/).filter(Boolean).forEach(c => this.classList.add(c));
        } else if (key.startsWith('data-')) {
            const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
            this.dataset[camel] = val;
        }
    }
    removeAttribute(k) {
        this.attributes.delete(k);
        if (k === 'open') this.open = false;
    }
    hasAttribute(k) { return this.attributes.has(k); }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    _markConnected(flag) {
        this.isConnected = flag;
        if (this.id) {
            if (flag) elementsById.set(this.id, this);
            else if (elementsById.get(this.id) === this) elementsById.delete(this.id);
        }
        for (const ch of this.children) ch._markConnected(flag);
    }
    appendChild(child) {
        if (!child) return child;
        if (child.parentElement && child.parentElement !== this) {
            const idx = child.parentElement.children.indexOf(child);
            if (idx >= 0) child.parentElement.children.splice(idx, 1);
        }
        child.parentElement = this;
        child.parentNode = this;
        this.children.push(child);
        if (this.isConnected) child._markConnected(true);
        return child;
    }
    get childNodes() { return this.children; }
    get firstChild() { return this.children[0] || null; }
    append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
    after(...nodes) {
        if (!this.parentElement) return;
        const idx = this.parentElement.children.indexOf(this);
        if (idx < 0) return;
        let offset = 1;
        for (const n of nodes) {
            if (!n) continue;
            n.parentElement = this.parentElement;
            n.parentNode = this.parentElement;
            this.parentElement.children.splice(idx + offset, 0, n);
            if (this.parentElement.isConnected) n._markConnected(true);
            offset++;
        }
    }
    replaceChildren(...nodes) {
        for (const ch of this.children) ch._markConnected(false);
        this.children = [];
        nodes.forEach(n => this.appendChild(n));
    }
    remove() {
        if (this.parentElement) {
            const idx = this.parentElement.children.indexOf(this);
            if (idx >= 0) this.parentElement.children.splice(idx, 1);
            this.parentElement = null;
            this.parentNode = null;
        }
        this._markConnected(false);
    }
    showModal() {
        this.open = true;
        this.attributes.set('open', '');
    }
    close() {
        this.open = false;
        this.attributes.delete('open');
    }
    focus() { globalThis.document.activeElement = this; }
    getClientRects() { return this.isConnected ? [{ width: 40, height: 40 }] : []; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 375, bottom: 667, width: 375, height: 667 }; }
    getContext(kind) { return kind === '2d' ? (this._ctx || makeSpyCtx()) : null; }
    toDataURL(mime = 'image/png') { return `data:${mime};base64,MOCK_MERCHANT_PORTRAIT`; }
    addEventListener(evt, fn) {
        if (!this._listeners.has(evt)) this._listeners.set(evt, []);
        this._listeners.get(evt).push(fn);
    }
    removeEventListener(evt, fn) {
        const arr = this._listeners.get(evt);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
    }
    dispatchEvent(evt) {
        const list = (this._listeners.get(evt.type) || []).slice();
        for (const fn of list) fn(evt);
    }
    click() {
        if (this.disabled) return;
        this.dispatchEvent({ type: 'click', detail: 1, target: this, stopPropagation() {}, preventDefault() {} });
    }
    flatten() {
        const out = [this];
        for (const ch of this.children) out.push(...ch.flatten());
        return out;
    }
    matchesSelector(sel) {
        const s = sel.trim();
        if (!s) return false;
        if (s.includes(' ')) {
            const parts = s.split(/\s+/);
            const last = parts[parts.length - 1];
            if (!this.matchesSelector(last)) return false;
            const ancSel = parts.slice(0, -1).join(' ');
            let p = this.parentElement;
            while (p) {
                if (p.matchesSelector(ancSel)) return true;
                p = p.parentElement;
            }
            return false;
        }
        // 解析 id / class / attr
        const idMatch = s.match(/#([\w-]+)/);
        if (idMatch && this.id !== idMatch[1]) return false;
        const tagMatch = s.match(/^([a-z0-9]+)/i);
        if (tagMatch && this.tagName !== tagMatch[1].toUpperCase()) return false;
        const classMatches = [...s.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
        for (const c of classMatches) {
            if (!this.classList.contains(c)) return false;
        }
        const attrMatches = [...s.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
        for (const [, attrName, attrVal] of attrMatches) {
            if (attrName === 'open') {
                if (!this.open && !this.hasAttribute('open')) return false;
            } else if (attrVal !== undefined) {
                if (this.getAttribute(attrName) !== attrVal) return false;
            } else {
                if (!this.hasAttribute(attrName)) return false;
            }
        }
        return true;
    }
    querySelectorAll(sel) {
        return this.flatten().filter(node => node !== this && node.matchesSelector(sel));
    }
    querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
    }
}

const docEl = new MockElement('html');
docEl.isConnected = true;
const headEl = new MockElement('head');
headEl.isConnected = true;
const bodyEl = new MockElement('body');
bodyEl.isConnected = true;

globalThis.document = {
    documentElement: docEl,
    head: headEl,
    body: bodyEl,
    activeElement: null,
    createElement: (tag) => new MockElement(tag),
    getElementById: (id) => elementsById.get(id) || bodyEl.flatten().find(n => n.id === id) || null,
    querySelector: (sel) => bodyEl.querySelector(sel),
    querySelectorAll: (sel) => bodyEl.querySelectorAll(sel),
    addEventListener() {},
    removeEventListener() {},
};

globalThis.window = {
    devicePixelRatio: 1,
    innerWidth: 375,
    innerHeight: 667,
    game: null,
    addEventListener(evt, fn) {
        if (!windowListeners.has(evt)) windowListeners.set(evt, []);
        windowListeners.get(evt).push(fn);
    },
    removeEventListener(evt, fn) {
        const arr = windowListeners.get(evt);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
};
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = globalThis.window.matchMedia;
globalThis.localStorage = {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
};
globalThis.Image = class {};
globalThis.ImageData = class {};

// 注册最小抽屉子 DOM（置于 #game-container 内以模拟旧版裁剪父容器，验证自动 Portal 移挂到 document.body）
const gameContainer = new MockElement('div', 'game-container');
bodyEl.appendChild(gameContainer);
const canvasEl = new MockElement('canvas', 'gameCanvas');
gameContainer.appendChild(canvasEl);
const pcLeftDrawerMount = new MockElement('div', 'pc-left-drawer-mount');
bodyEl.appendChild(pcLeftDrawerMount);
const infoDrawer = new MockElement('div', 'info-drawer');
infoDrawer.classList.add('translate-y-full');
gameContainer.appendChild(infoDrawer);
for (const subId of ['info-enemy-type', 'info-hp', 'info-temp-bar', 'info-temp-text', 'info-status-list', 'info-affix-list']) {
    infoDrawer.appendChild(new MockElement('div', subId));
}

const [
    merchantMod,
    systemsMod,
    { game_system },
    { ui_system },
    { marble_shop_system },
    { run_shop },
    { createRegrindEntry },
    { eventBus },
] = await Promise.all([
    import('../src/ui/merchant_ceremony.js'),
    import('../src/systems.js'),
    import('../src/game_system.js'),
    import('../src/ui_system.js'),
    import('../src/ui/marble_shop.js'),
    import('../src/ui/run_shop.js'),
    import('../src/ui/regrind_entry.js'),
    import('../src/event_bus.js'),
]);

const {
    drawMerchantPortrait,
    renderMerchantPortraitDataUrl,
    renderMerchantPortraitHtml,
    isMerchantVisitingThisRound,
    getMerchantVisitSummary,
    playMerchantArrivalCeremony,
    dismissMerchantArrivalCeremony,
} = merchantMod;
const { UIManager, hasBlockingOverlayOpen, TRUTH_BOOK_DATA } = systemsMod;

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

// ── 1. 神秘炼金商立绘：Canvas 2D 无报错生成 + DataURL + HTML ──
{
    const spyCtx = makeSpyCtx();
    const drawn = drawMerchantPortrait(spyCtx, 96);
    assert.equal(drawn, true, 'drawMerchantPortrait 必须返回 true');
    assert.ok(spyCtx.__drawCalls >= 45, `立绘必须产生足量 Canvas 2D 绘制调用（实测 ${spyCtx.__drawCalls}）`);

    const dataUrl = renderMerchantPortraitDataUrl(96);
    assert.ok(typeof dataUrl === 'string' && dataUrl.startsWith('data:image/'), 'renderMerchantPortraitDataUrl 必须返回合法 data:image/ URL');

    const html = renderMerchantPortraitHtml({ size: 88, showBadge: true, variant: 'card' });
    assert.ok(html.includes('merchant-portrait-frame') && html.includes('<img') && html.includes('data:image/'), 'renderMerchantPortraitHtml 必须包含立绘容器与有效 <img>');
    assert.ok(html.includes('到访'), 'showBadge=true 时必须显示到访徽章');
    ok(`1/6 神秘炼金商立绘 Canvas 2D 无报错生成（${spyCtx.__drawCalls} 次绘制调用 + DataURL + HTML 容器完整）`);
}

// ── 2. 到访周期判定 + 1.4s L8 到访演出（零阻塞 + 轻点即时跳过 + 同回合去重） ──
{
    assert.equal(isMerchantVisitingThisRound({ round: 1 }), false, 'R1 不到访');
    assert.equal(isMerchantVisitingThisRound({ round: 2, _isTutorialRun: true }), false, '教程局不到访');
    assert.equal(isMerchantVisitingThisRound({ round: 2, gameOver: true }), false, '已结束局不到访');
    assert.equal(isMerchantVisitingThisRound({ round: 2 }), false, 'R2 不再高频刷出商人');
    assert.equal(isMerchantVisitingThisRound({ round: 3, sys_getRunShopScheduleState: () => ({ isActive: false }) }), false, 'R3 商店未开不到访');
    assert.equal(isMerchantVisitingThisRound({ round: 3, sys_getRunShopScheduleState: () => ({ isActive: true }) }), true, 'R3 商店激活必到访');
    assert.equal(isMerchantVisitingThisRound({ round: 4 }), false, 'R4 商店未开不到访（禁止每回合刷商人）');

    // 测试点击立即跳过演出（零阻塞）
    const gameA = { round: 2, runFragments: 30, sys_getRunShopScheduleState: () => ({ isActive: true }) };
    let onDoneCalled = false;
    const pSkip = playMerchantArrivalCeremony(gameA, {
        durationMs: 1400,
        onDone: () => { onDoneCalled = true; },
    });
    const overlay = document.getElementById('merchant-arrival-overlay');
    assert.ok(overlay && overlay.parentElement === bodyEl, '演出覆层必须挂在 document.body');
    assert.equal(gameA._merchantArrivalActive, true, '播放中必须标记 _merchantArrivalActive');
    assert.equal(hasBlockingOverlayOpen({ phase: 'combat', isPaused: false }), true, '到访演出播放期间 hasBlockingOverlayOpen 必须为 true');
    assert.ok(overlay.innerHTML.includes('余烬行商摊') || overlay.innerHTML.includes('神秘炼金商造访工坊'), '演出必须包含暗黑炼金阶段商摊字幕');

    let stopped = false;
    overlay.dispatchEvent({ type: 'click', stopPropagation() { stopped = true; }, preventDefault() {} });
    const skipRes = await pSkip;
    assert.equal(stopped, true, '点击跳过必须 stopPropagation 防穿透');
    assert.equal(skipRes.played, true);
    assert.equal(skipRes.skipped, true);
    assert.equal(onDoneCalled, true);
    assert.equal(gameA._merchantArrivalActive, false);
    assert.equal(document.getElementById('merchant-arrival-overlay'), null, '跳过后覆层必须干净移除');

    // 同回合再次调用自动去重，不重复阻塞
    const replayRes = await playMerchantArrivalCeremony(gameA);
    assert.equal(replayRes.played, false);
    assert.equal(replayRes.skipped, true);

    // 测试自动计时完成不锁死
    const gameB = { round: 4, runFragments: 20, sys_getRunShopScheduleState: () => ({ isActive: true }) };
    const autoRes = await playMerchantArrivalCeremony(gameB, { durationMs: 190 });
    assert.equal(autoRes.played, true);
    assert.equal(autoRes.skipped, false);
    assert.equal(document.getElementById('merchant-arrival-overlay'), null, '计时结束后覆层必须自动卸载');
    dismissMerchantArrivalCeremony(gameB);
    ok('2/6 神秘炼金商到访周期判定与 1.4s L8 到访演出（轻点跳过/自动收束/零阻塞/去重）全部通过');
}

// ── 3. 工坊三仪殿第 4 席位接入（零 counter_rune + 逛摊返回不亏行动 + 锻铁台免费起炉 + 图鉴同步） ──
{
    const uiSystemSrc = readText('src/ui_system.js');
    assert.equal(/\bcounter_rune\b/.test(uiSystemSrc), false, 'src/ui_system.js 严禁残留旧 counter_rune 选项');
    assert.ok(uiSystemSrc.includes('showAlchemistWorkshopHall'), 'src/ui_system.js 必须接入 showAlchemistWorkshopHall');
    assert.ok(uiSystemSrc.includes('freeWorkshopFuel: true'), '选中 rune_forge 必须传入 freeWorkshopFuel: true');

    const dispatchEntry = (TRUTH_BOOK_DATA.core || []).find(e => e.id === 'truth_core_workshop_dispatch');
    assert.ok(dispatchEntry, '必须保留 truth_core_workshop_dispatch 图鉴条目');
    assert.ok(
        dispatchEntry.content.includes('分馏研磨')
        && dispatchEntry.content.includes('熔炉合成')
        && dispatchEntry.content.includes('符文打造')
        && dispatchEntry.content.includes('神秘炼金商'),
        'truth_core_workshop_dispatch 必须写清三大炼金仪器 + 神秘炼金商第 4 席位'
    );
    assert.equal(dispatchEntry.content.includes('破绽符文'), false, 'truth_core_workshop_dispatch 不得残留旧破绽符文文案');

    // 实战验证 R2 进入工坊：4 席位渲染 + 选神秘炼金商 → 逛完点返回工坊 → 顺利退回工坊三仪殿且不重播演出 → 再选符文打造
    let anvilArgs = null;
    let resolverCalls = 0;
    const shopGame = {
        _runId: 'v151-dispatch-test',
        round: 2,
        chapter: 1,
        phase: 'combat',
        _forceMerchantVisitRound: 2,
        runFragments: 24,
        ammoQueue: [{ damage: 6 }],
        ammoVault: [],
        pendingWorkshopPacks: [],
        pinboardPacks: [],
        pinboardCleaners: 0,
        ownedModuleComponents: [],
        runeInventory: [],
        _pauseLeases: new Map(),
        sys_acquirePauseLease: () => 'lease-1',
        sys_releasePauseLease() {},
        sys_getRunSavePoint: () => 'combat_idle',
        sys_saveRunState: () => true,
        sys_startRoundStartResolver() { resolverCalls++; },
        ui_openRuneAnvilForge(opts) { anvilArgs = opts; return true; },
        ...marble_shop_system,
        ...run_shop,
        ui_showNormalWorkshopDispatch: ui_system.ui_showNormalWorkshopDispatch,
    };

    const opened = shopGame.ui_showNormalWorkshopDispatch('0:2');
    assert.equal(opened, true);
    const hall = document.getElementById('normal-workshop-dispatch-overlay');
    assert.ok(hall, '工坊大厅必须渲染 #normal-workshop-dispatch-overlay');
    assert.equal(hall.dataset.stationCount, '4', 'R2 神秘商到访时必须展示 4 个席位');
    assert.ok(hall.querySelector('[data-dispatch-choice="grind"]'), '必须含 grind 席位');
    assert.ok(hall.querySelector('[data-dispatch-choice="rune_forge"]'), '必须含 rune_forge 席位');
    assert.ok(hall.querySelector('[data-dispatch-choice="merchant_shop"]'), '必须含第 4 席位 merchant_shop');
    assert.equal(hall.querySelector('[data-dispatch-choice="counter_rune"]'), null, '绝不能再出现 counter_rune');
    // 清除同时触发的 L8 到访演出
    dismissMerchantArrivalCeremony(shopGame);

    // 点击第 4 席位：打开阶段纯卖商店（不再弹旧弹珠商店，且无抽卡外链）
    hall.querySelector('[data-dispatch-choice="merchant_shop"]').click();
    const runShopOverlay = document.getElementById('run-shop-overlay');
    assert.ok(runShopOverlay && runShopOverlay.style.display !== 'none', '点击第 4 席位必须打开 #run-shop-overlay');
    assert.equal(document.getElementById('run-shop-arcade-link'), null, '阶段纯卖商店严禁出现弹珠/钉盘抽卡外链');
    assert.ok(runShopOverlay.innerHTML.includes('id="run-shop-close-btn"'), '阶段纯卖商店必须提供返回按钮 #run-shop-close-btn');

    // 关闭商店：关掉商店并丝滑重开 4 席位工坊大厅（且不重播演出）
    shopGame.ui_hideRunShop();
    assert.equal(runShopOverlay.style.display, 'none', '阶段纯卖商店应干净关闭');
    const hallReopened = document.getElementById('normal-workshop-dispatch-overlay');
    assert.ok(hallReopened, '关掉商店后必须退回工坊大厅，玩家不亏本轮行动');
    assert.equal(document.getElementById('merchant-arrival-overlay'), null, '返回工坊不得重复播放到访演出');

    // 再点 rune_forge → 验证免费炉火起炉参数与推进回合回调
    hallReopened.querySelector('[data-dispatch-choice="rune_forge"]').click();
    assert.ok(anvilArgs && anvilArgs.workshopMode === true && anvilArgs.freeWorkshopFuel === true, '必须开启工坊免费炉火模式');
    anvilArgs.onComplete();
    assert.equal(shopGame._lastNormalDispatchRound, 2);
    assert.equal(resolverCalls, 1);
    ok('3/6 工坊三仪殿 + 第 4 席位神秘炼金商（零 counter_rune / 逛摊无损回工坊 / 锻铁台赠1炉火 / 图鉴更新）验证通过');
}

// ── 4. 全站防穿透拦截守卫 hasBlockingOverlayOpen() & showEnemyInfo 双重拦截（0 误触） ──
{
    const ui = new UIManager();
    const combatGame = {
        phase: 'combat',
        isPaused: false,
        gameOver: false,
        isEnemyTurn: false,
        canvas: canvasEl,
        ui,
        enemies: [{
            active: true, type: 'normal', hp: 20, maxHp: 20, temp: 0, affixes: [],
            pos: { x: 100, y: 100 }, width: 60, height: 60,
        }],
        input_checkEnemyHover: game_system.input_checkEnemyHover,
    };
    globalThis.window.game = combatGame;

    // 干净战斗态：未打开任何浮层时为 false
    assert.equal(hasBlockingOverlayOpen(combatGame), false, '干净战斗态 hasBlockingOverlayOpen 必须为 false');

    // 4a. phase !== 'combat' 或 isPaused 必须拦截
    for (const badState of [
        { phase: 'gathering', isPaused: false },
        { phase: 'meta', isPaused: false },
        { phase: 'selection', isPaused: false },
        { phase: 'shop', isPaused: false },
        { phase: 'combat', isPaused: true },
    ]) {
        const probeGame = { ...combatGame, ...badState };
        globalThis.window.game = probeGame;
        assert.equal(hasBlockingOverlayOpen(probeGame), true, `状态 ${JSON.stringify(badState)} 必须被拦截`);
        assert.equal(ui.showEnemyInfo(combatGame.enemies[0]), false, `状态 ${JSON.stringify(badState)} 下 showEnemyInfo 必须返回 false`);
        assert.equal(ui.isOpen, false);
    }
    globalThis.window.game = combatGame;

    // 4b. 全部 22 种浮层/阶段页/模态框打开时 100% 拦截（0 误触）
    const phaseOverlays = [
        'phase-pause', 'phase-truth-book', 'phase-shop', 'phase-selection',
        'phase-relic', 'phase-gameover', 'phase-meta',
    ];
    for (const id of phaseOverlays) {
        const el = new MockElement('div', id);
        el.classList.add('active-phase');
        bodyEl.appendChild(el);
        assert.equal(hasBlockingOverlayOpen(combatGame), true, `#${id}.active-phase 打开时必须拦截`);
        assert.equal(ui.showEnemyInfo(combatGame.enemies[0]), false, `#${id}.active-phase 打开时 showEnemyInfo 必须 0 误触`);
        assert.equal(combatGame.input_checkEnemyHover({ x: 100, y: 100 }, { target: canvasEl }), null, `#${id}.active-phase 打开时战场点击必须被拦截`);
        el.remove();
    }

    // 移动端模态符文发射器（含 aria-modal="true" 拦截；PC 常驻态不含 aria-modal 不误拦）
    const runeLauncher = new MockElement('div', 'phase-rune-launcher');
    bodyEl.appendChild(runeLauncher);
    assert.equal(hasBlockingOverlayOpen(combatGame), false, '非模态符文发射器不得误拦');
    runeLauncher.setAttribute('aria-modal', 'true');
    assert.equal(hasBlockingOverlayOpen(combatGame), true, '#phase-rune-launcher[aria-modal="true"] 必须拦截');
    assert.equal(ui.showEnemyInfo(combatGame.enemies[0]), false);
    runeLauncher.remove();

    const dynamicOverlays = [
        'normal-workshop-dispatch-overlay', 'gacha-draw-overlay', 'plinko-fusion-overlay',
        'rune-anvil-forge-overlay', 'bullet-showcase-overlay', 'ammo-vault-overlay',
        'bullet-anatomy-overlay', 'bullet-visual-demo-overlay', 'mobile-skill-guide-overlay',
        'run-shop-overlay', 'run-shop-offer-overlay', 'merchant-arrival-overlay',
    ];
    for (const id of dynamicOverlays) {
        const el = new MockElement('div', id);
        bodyEl.appendChild(el);
        assert.equal(hasBlockingOverlayOpen(combatGame), true, `#${id} 打开时必须拦截`);
        assert.equal(ui.showEnemyInfo(combatGame.enemies[0]), false, `#${id} 打开时 showEnemyInfo 必须 0 误触`);
        assert.equal(ui.openDrawer(combatGame), false, `#${id} 打开时 openDrawer 必须返回 false`);
        // 隐藏态（display: none）不得误拦
        el.style.display = 'none';
        assert.equal(hasBlockingOverlayOpen(combatGame), false, `#${id}[display:none] 不得误拦`);
        el.remove();
    }

    for (const id of ['marble-shop-dialog', 'emplacement-inspection']) {
        const dlg = new MockElement('dialog', id);
        bodyEl.appendChild(dlg);
        assert.equal(hasBlockingOverlayOpen(combatGame), false, `关闭态 #${id} 不得误拦`);
        dlg.showModal();
        assert.equal(hasBlockingOverlayOpen(combatGame), true, `打开态 #${id}[open] 必须拦截`);
        assert.equal(ui.showEnemyInfo(combatGame.enemies[0]), false);
        dlg.remove();
    }

    // 4c. 来自浮层 DOM（非 canvas）的点击事件必须拦截
    const fakeOverlayNode = new MockElement('div');
    assert.equal(combatGame.input_checkEnemyHover({ x: 100, y: 100 }, { target: fakeOverlayNode }), null, '非 canvas target 点击不得穿透触发敌人抽屉');
    assert.equal(ui.isOpen, false);

    // 4d. 干净战斗态点击真实 canvas 上敌人 → 正常打开抽屉！
    const hit = combatGame.input_checkEnemyHover({ x: 100, y: 100 }, { target: canvasEl });
    assert.equal(hit, combatGame.enemies[0], '干净战斗态点中画布敌人必须正常命中');
    assert.equal(ui.isOpen, true, '干净战斗态点中敌人必须正常打开抽屉');
    ui.closeDrawer();
    ok('4/6 hasBlockingOverlayOpen() 全覆盖 22+ 浮层/模态框/暂停态 + input_checkEnemyHover/showEnemyInfo 双重拦截（0 误触）验证通过');
}

// ── 5. #info-drawer 非 PC 态 Portal 移挂 document.body + 视口宽防左右黑边截断 + PC 归位 ──
{
    // 故意先放回裁剪容器 #game-container，验证 openDrawer/showEnemyInfo 自动 Portal 救出至 document.body
    bodyEl.classList.remove('pc-mode');
    gameContainer.appendChild(infoDrawer);
    assert.equal(infoDrawer.parentElement, gameContainer);

    const ui = new UIManager();
    assert.equal(infoDrawer.parentElement, bodyEl, '非 PC 态下 #info-drawer 必须自动 Portal 挂于 document.body 顶层，不得留在裁剪容器内');
    assert.equal(infoDrawer.dataset.bodyPortal, 'true');

    // 再次模拟放回 #game-container，验证 openDrawer 也会强制 Portal
    gameContainer.appendChild(infoDrawer);
    const cleanGame = { phase: 'combat', isPaused: false, gameOver: false };
    globalThis.window.game = cleanGame;
    assert.equal(ui.openDrawer(cleanGame), true);
    assert.equal(infoDrawer.parentElement, bodyEl, 'openDrawer() 必须确保非 PC 态 #info-drawer 脱离 #game-container 挂于 document.body');
    assert.equal(infoDrawer.classList.contains('translate-y-full'), false);

    // 切到 PC 模式 → 应归位 #pc-left-drawer-mount；切回非 PC → 回到 document.body
    bodyEl.classList.add('pc-mode');
    ui._ensureDrawerPortal();
    assert.equal(infoDrawer.parentElement, pcLeftDrawerMount, 'PC 模式下 #info-drawer 必须归位 #pc-left-drawer-mount');
    assert.equal(infoDrawer.dataset.pcDrawerMigrated, 'true');

    bodyEl.classList.remove('pc-mode');
    ui._ensureDrawerPortal();
    assert.equal(infoDrawer.parentElement, bodyEl, '切回非 PC 模式必须重新挂回 document.body');
    assert.equal(infoDrawer.dataset.pcDrawerMigrated, undefined);
    ui.closeDrawer();

    // 校验 index.html 与 pixel_theme.css 的防左右黑边截断与视口宽度约束
    const indexHtml = readText('index.html');
    const gameContainerCloseIdx = indexHtml.indexOf('</div><!-- /#app-wrapper -->');
    const drawerIdx = indexHtml.indexOf('id="info-drawer"');
    assert.ok(gameContainerCloseIdx > 0 && drawerIdx > gameContainerCloseIdx, 'index.html 中 #info-drawer 必须直接位于 #app-wrapper/#game-container 之外');

    const pixelCss = readText('src/styles/pixel_theme.css');
    const drawerRuleMatch = pixelCss.match(/body:not\(\.pc-mode\)\s+#info-drawer:not\(\.translate-y-full\)\s*\{([\s\S]*?)\}/);
    assert.ok(drawerRuleMatch, 'pixel_theme.css 必须定义非 PC 展开态 #info-drawer 规则');
    const drawerRule = drawerRuleMatch[1];
    assert.ok(drawerRule.includes('position: fixed !important'), '必须 position: fixed !important');
    assert.ok(drawerRule.includes('left: 50% !important') && drawerRule.includes('transform: translateX(-50%) !important'), '必须居中定位');
    assert.ok(drawerRule.includes('width: min(calc(100vw - 12px), 440px) !important'), '宽度必须锁在 min(calc(100vw - 12px), 440px) 防超视口');
    assert.ok(drawerRule.includes('max-width: calc(100vw - 12px) !important'), 'max-width 必须不超过视口');
    assert.ok(drawerRule.includes('overflow: hidden !important') && drawerRule.includes('flex-direction: column !important'), '外框必须 flex 列禁滚，仅内部 Tab 区滚动');
    ok('5/6 #info-drawer 非 PC 态 Portal 顶层挂载 document.body（脱离 #game-container 裁切）+ 视口宽锁死防左右黑边截断验证通过');
}

// ── 6. 顶部栏瘦身（无弹珠商店/借磨入口 + 不占画布上方空间 + 单行碎片/回合信息 + 版本锁完整） ──
{
    const indexHtml = readText('index.html');
    assert.equal(indexHtml.includes('data-regrind-command="marbles"'), false, 'index.html 顶部栏不得再渲染弹珠商店按钮');
    assert.equal(indexHtml.includes('data-regrind-command="toggle"'), false, 'index.html 顶部栏不得再渲染研磨台/借磨按钮');
    assert.ok(/\.regrind-toolbar[\s\S]{0,160}display:\s*none\s*!important/.test(indexHtml), 'index.html 必须强制隐藏旧 .regrind-toolbar');
    assert.ok(indexHtml.includes('id="topbar-fragments-pill"') && indexHtml.includes('id="round-num"'), '顶栏单行必须规整展示碎片与回合进度');
    const swJs = readText('sw.js');
    const htmlV = (indexHtml.match(/\?v=(20\d{6}-v[\w.]+)/) || [])[1];
    const swV = (swJs.match(/CACHE_VERSION\s*=\s*'v(20\d{6}-v[\w.]+)'/) || [])[1];
    assert.ok(/Ver 15\.\d+/.test(indexHtml) && htmlV && swV && htmlV === swV, '必须同步保留 Ver 15.x 与 ?v= 版本号一致');

    // 验证 createRegrindEntry 绝不再展开顶部条或添加 body.regrind-mobile
    const fakeToolbar = new MockElement('div');
    fakeToolbar.setAttribute('data-regrind', 'mobile');
    fakeToolbar.hidden = false;
    bodyEl.appendChild(fakeToolbar);
    bodyEl.classList.add('regrind-mobile');

    const stubGame = {
        phase: 'combat',
        round: 4,
        workshop_getRegrindAvailability: () => ({ canOpen: true, canReserve: true, pendingPacks: 1, canOpenPack: true }),
    };
    const ctrl = createRegrindEntry(stubGame, document, eventBus);
    ctrl.update();
    assert.equal(fakeToolbar.hidden, true, 'regrind_entry.js 必须保持旧顶部工具条永远 hidden');
    assert.equal(bodyEl.classList.contains('regrind-mobile'), false, 'regrind_entry.js 严禁再设置 body.regrind-mobile 挤压画布');
    fakeToolbar.remove();

    const uiSystemSrc = readText('src/ui_system.js');
    assert.ok(uiSystemSrc.includes('this._regrindEntry = null;'), 'ui_system.js 必须置空 _regrindEntry 以让原生像素顶栏绘制单行倍速与暂停钮');
    ok('6/6 顶部栏彻底移除弹珠商店/借磨入口、不占画布上方空间、单行规整展示回合/碎片且 Ver 15.0 版本锁完整');
}

console.log(`\nALL ${passed}/6 VER 15.1 MERCHANT + TOPBAR + DRAWER CHECKS PASSED.`);
