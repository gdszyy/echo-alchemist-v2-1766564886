/**
 * tests/validate_v151_transcendent_codex.mjs — Ver 15.1 真理之书超凡子弹 & 特殊弹珠全图鉴 + 实时预览 + 全站一键直达验收
 *
 * 运行方式：node tests/validate_v151_transcendent_codex.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ── 无头 DOM 与 Spy Canvas 桩 ──
function makeSpyCtx() {
    let drawCalls = 0;
    const mkGrad = () => ({ addColorStop() {} });
    const ctx = new Proxy({}, {
        get(_t, prop) {
            if (prop === '__drawCalls') return drawCalls;
            if (prop === '__reset') return () => { drawCalls = 0; };
            if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return mkGrad;
            if (prop === 'measureText') return (txt) => ({ width: String(txt || '').length * 7 });
            if (prop === 'canvas') return { width: 96, height: 96 };
            if (typeof prop === 'string') {
                return () => { drawCalls++; };
            }
            return undefined;
        },
        set() { return true; },
    });
    return ctx;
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
        this.nextSibling = null;
        this.isConnected = true;
        this._innerHTML = '';
        this._textContent = '';
        this._listeners = new Map();
        this.hidden = false;
        this.value = '';
        this.width = 96;
        this.height = 96;
        this._ctx = tag === 'canvas' ? makeSpyCtx() : null;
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
    }
    set innerHTML(val) {
        this._innerHTML = String(val ?? '');
        // 注册关键节点供 querySelector / getElementById 测试
        if (this._innerHTML.includes('id="truth-orb-preview-canvas"')) {
            const c = new MockElement('canvas', 'truth-orb-preview-canvas');
            c.width = 96;
            c.height = 96;
            elementsById.set('truth-orb-preview-canvas', c);
            this._orbCanvas = c;
        }
    }
    get innerHTML() { return this._innerHTML; }
    set innerText(v) { this._textContent = String(v ?? ''); }
    get innerText() { return this._textContent; }
    set textContent(v) { this._textContent = String(v ?? ''); }
    get textContent() { return this._textContent; }
    setAttribute(k, v) {
        this.attributes.set(k, String(v));
        if (k === 'id') { this.id = String(v); elementsById.set(this.id, this); }
    }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    appendChild(child) {
        if (!child) return child;
        if (child.parentElement && child.parentElement !== this) {
            const idx = child.parentElement.children.indexOf(child);
            if (idx >= 0) child.parentElement.children.splice(idx, 1);
        }
        child.parentElement = this;
        child.parentNode = this;
        this.children.push(child);
        if (child.id) elementsById.set(child.id, child);
        return child;
    }
    get childNodes() { return this.children; }
    get firstChild() { return this.children[0] || null; }
    removeChild(node) {
        const idx = this.children.indexOf(node);
        if (idx >= 0) this.children.splice(idx, 1);
        return node;
    }
    append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
    insertBefore(node, ref) {
        const idx = this.children.indexOf(ref);
        if (idx >= 0) {
            node.parentElement = this;
            node.parentNode = this;
            this.children.splice(idx, 0, node);
        } else {
            this.appendChild(node);
        }
        if (node.id) elementsById.set(node.id, node);
        return node;
    }
    insertAdjacentElement(pos, el) {
        if (pos === 'afterend' && this.parentElement) {
            const idx = this.parentElement.children.indexOf(this);
            el.parentElement = this.parentElement;
            el.parentNode = this.parentElement;
            this.parentElement.children.splice(idx + 1, 0, el);
            if (el.id) elementsById.set(el.id, el);
            return el;
        }
        return this.appendChild(el);
    }
    remove() {
        if (this.parentElement) {
            const idx = this.parentElement.children.indexOf(this);
            if (idx >= 0) this.parentElement.children.splice(idx, 1);
            this.parentElement = null;
            this.parentNode = null;
        }
    }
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
    dispatchClick() {
        const ev = { preventDefault() {}, stopPropagation() {}, target: this, currentTarget: this };
        if (typeof this.onclick === 'function') this.onclick(ev);
        for (const fn of (this._listeners.get('click') || [])) fn(ev);
    }
    getContext() { return this._ctx; }
    toDataURL() { return 'data:image/png;base64,MOCK_ORB'; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 360, bottom: 260, width: 360, height: 260 }; }
    querySelector(sel) {
        if (sel === '#truth-orb-preview-canvas') return this._orbCanvas || elementsById.get('truth-orb-preview-canvas') || null;
        if (sel.startsWith('#')) return elementsById.get(sel.slice(1)) || null;
        if (sel === '.enemy-info-tabs') return this.children.find(c => c.className.includes('enemy-info-tabs')) || null;
        return this.querySelectorAll(sel)[0] || null;
    }
    querySelectorAll(sel) {
        if (sel === '[data-ttc-rank]') return [];
        if (sel === '[data-ttc-tier-row]') return [];
        const out = [];
        const walk = (node) => {
            for (const c of (node.children || [])) {
                if (sel.startsWith('.') && c.className && c.className.includes(sel.slice(1))) out.push(c);
                walk(c);
            }
        };
        walk(this);
        return out;
    }
    focus() {}
}

const elementsById = new Map();
const headEl = new MockElement('head');
const bodyEl = new MockElement('body');
const docEl = new MockElement('html');

function registerEl(tag, id, parent = null) {
    const el = new MockElement(tag, id);
    if (id) elementsById.set(id, el);
    if (parent) parent.appendChild(el);
    return el;
}

// 搭建 TruthBook / InfoDrawer / RuneLauncher 最小真实 DOM 骨架
const truthRoot = registerEl('div', 'phase-truth-book', bodyEl);
registerEl('button', 'truth-book-close', truthRoot);
registerEl('div', 'truth-category-tabs', truthRoot);
registerEl('input', 'truth-search', truthRoot);
registerEl('div', 'truth-entry-count', truthRoot);
const truthEntryList = registerEl('div', 'truth-entry-list', truthRoot);
const truthDetail = registerEl('div', 'truth-detail-panel', truthRoot);
registerEl('div', 'truth-empty-state', truthDetail);
const truthContent = registerEl('div', 'truth-content', truthDetail);
const truthHeader = registerEl('div', 'truth-header-box', truthContent);
registerEl('span', 'truth-item-icon', truthHeader);
registerEl('h3', 'truth-item-name', truthHeader);
registerEl('div', 'truth-item-tags', truthHeader);
registerEl('p', 'truth-item-desc', truthHeader);
registerEl('button', 'truth-entry-action', truthHeader);
const truthDemoWrap = registerEl('div', 'truth-demo-wrap', truthContent);
registerEl('canvas', 'truth-demo-canvas', truthDemoWrap);
registerEl('div', 'truth-demo-log', truthDemoWrap);
registerEl('div', 'truth-sim-time', truthDemoWrap);

const infoDrawer = registerEl('div', 'info-drawer', bodyEl);
const infoCloseBtn = registerEl('button', 'info-close-btn', infoDrawer);
infoCloseBtn.className = 'enemy-info-close';
const infoTabs = registerEl('div', '', infoDrawer);
infoTabs.className = 'enemy-info-tabs';
const tabRecipe = registerEl('div', 'tab-recipe', infoDrawer);

const runeLauncher = registerEl('div', 'phase-rune-launcher', bodyEl);
const rlHeader = registerEl('div', '', runeLauncher);
rlHeader.className = 'flex justify-between';
registerEl('div', 'launcher-shard-display', rlHeader);

globalThis.document = {
    head: headEl,
    body: bodyEl,
    documentElement: docEl,
    activeElement: null,
    getElementById: (id) => elementsById.get(id) || null,
    createElement: (tag) => new MockElement(tag),
    createTextNode: (t) => ({ textContent: String(t ?? '') }),
    querySelector: (sel) => {
        if (sel.startsWith('#')) return elementsById.get(sel.slice(1)) || null;
        return null;
    },
    querySelectorAll: (sel) => {
        if (sel === '.truth-list-btn') return truthEntryList.children.slice();
        return [];
    },
};
globalThis.window = {
    devicePixelRatio: 1,
    innerWidth: 375,
    innerHeight: 667,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => setTimeout(fn, 16),
    cancelAnimationFrame: (id) => clearTimeout(id),
    localStorage: {
        _m: new Map(),
        getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
        setItem(k, v) { this._m.set(k, String(v)); },
        removeItem(k) { this._m.delete(k); },
    },
};
globalThis.localStorage = globalThis.window.localStorage;
globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
globalThis.performance = globalThis.performance || { now: () => Date.now() };
globalThis.HTMLCanvasElement = MockElement;

// ── 导入真实生产模块 ──
const refMod = await import('../src/combat/ammo_refinement.js');
const sysMod = await import('../src/systems.js');
const vaultMod = await import('../src/combat/ammo_vault.js');
const { ui_system } = await import('../src/ui_system.js');
const { Z_INDEX } = await import('../src/ui/kit/tokens.js');

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

// ── 1. 一级大类「✦ 超凡子弹」与目录前置性校验 ──
{
    const cats = sysMod.TRUTH_BOOK_CATEGORIES;
    assert.ok(Array.isArray(cats), 'TRUTH_BOOK_CATEGORIES 必须是数组');
    const idx = cats.findIndex(c => c.id === 'transcendent');
    assert.ok(idx >= 0 && idx <= 1, `transcendent 必须位于 TRUTH_BOOK_CATEGORIES 最前排（实测 index=${idx}）`);
    assert.ok(cats[idx].name.includes('超凡子弹'), `transcendent 大类名称应含「超凡子弹」（实测 ${cats[idx].name}）`);
    for (const legacy of ['boss', 'enemy_affix', 'enemy_v2', 'attribute', 'skill', 'core']) {
        assert.ok(cats.some(c => c.id === legacy), `既有大类 ${legacy} 不得丢失`);
    }
    ok(`1/7 TRUTH_BOOK_CATEGORIES 已新增一级大类「${cats[idx].name}」（index=${idx}），且全部 6 个既有大类完好`);
}

// ── 2. 8 大超凡形态条目全覆盖 + 动态同步 REFINEMENT_RECIPES 门槛与 Ⅰ/Ⅱ/Ⅲ 阶结构化内容 ──
const EXPECTED_FORMS = ['wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism'];
{
    const allEntries = sysMod.TRUTH_BOOK_DATA.entries;
    const transEntries = sysMod.TRUTH_BOOK_TRANSCENDENT_ENTRIES;
    assert.equal(transEntries.length, 15, `TRUTH_BOOK_TRANSCENDENT_ENTRIES 应精确包含 15 条目（8 超凡 + 7 特殊弹珠），实测 ${transEntries.length}`);

    // 全书零重复 ID
    const idSet = new Set(allEntries.map(e => e.id));
    assert.equal(idSet.size, allEntries.length, 'TRUTH_BOOK_DATA.entries 存在重复条目 ID');

    for (const formKey of EXPECTED_FORMS) {
        const id = `truth_transcendent_${formKey}`;
        const entry = allEntries.find(e => e.id === id);
        assert.ok(entry, `缺少超凡形态图鉴条目 ${id}`);
        assert.equal(entry.categoryId, 'transcendent', `${id} 必须归属 transcendent 大类`);
        assert.equal(entry.subGroup, 'refined_form');

        const def = refMod.REFINEMENT_RECIPES[formKey];
        assert.ok(def, `REFINEMENT_RECIPES 缺少 ${formKey}`);
        const card = entry.transcendentCard;
        assert.ok(card && card.kind === 'refined_form', `${id} 缺少结构化 transcendentCard`);
        assert.equal(card.tiers.length, 3, `${id} 必须包含 Ⅰ/Ⅱ/Ⅲ 三阶结构化行`);
        assert.equal(card.tiers[0].roman, 'Ⅰ');
        assert.equal(card.tiers[1].roman, 'Ⅱ');
        assert.equal(card.tiers[2].roman, 'Ⅲ');

        // 动态阈值严格对齐 ammo_refinement.js 单一事实源
        for (let r = 1; r <= 3; r++) {
            const tierRow = card.tiers[r - 1];
            const srcTier = def.tiers[r];
            assert.equal(tierRow.minReq, srcTier.minReq, `${id} rank ${r} minReq 必须动态对齐 REFINEMENT_RECIPES`);
            assert.equal(tierRow.fullReq, srcTier.fullReq, `${id} rank ${r} fullReq 必须动态对齐 REFINEMENT_RECIPES`);
            assert.equal(tierRow.cost, srcTier.cost, `${id} rank ${r} cost 必须动态对齐 REFINEMENT_RECIPES`);
            assert.ok(tierRow.detail && tierRow.detail.length >= 12, `${id} rank ${r} 必须包含人话机制说明`);
        }
        assert.ok(card.thresholdBanner.includes(String(def.tiers[1].minReq)), `${id} 门槛横幅必须含 Ⅰ 阶起炼层数`);
        assert.ok(card.contractNote.includes('不锁连射') && card.contractNote.includes('换弹'), `${id} 必须明确标注不锁连射与换弹传承`);
        assert.ok(typeof entry.setup === 'function' && Array.isArray(entry.loop) && entry.loop.length >= 3, `${id} 必须含实战演示 setup + loop`);
        assert.ok(typeof entry.buildPreviewRecipe === 'function', `${id} 必须提供按阶位构造预览配方`);
    }
    ok('2/7 全部 8 大超凡形态（wind/sword/cluster/solar/permafrost/tesla/plague/prism）均动态对齐 REFINEMENT_RECIPES 门槛与 Ⅰ/Ⅱ/Ⅲ 阶结构化内容');
}

// ── 3. 7 种特殊/传奇弹珠全覆盖（1–5 层规则 + 获取方式 + 连招搭配 + 实时演示） ──
const EXPECTED_SPECIALS = ['laser', 'explosive', 'rainbow', 'matryoshka', 'resonance', 'overcharge', 'echo'];
{
    const allEntries = sysMod.TRUTH_BOOK_DATA.entries;
    for (const key of EXPECTED_SPECIALS) {
        const id = `truth_transcendent_${key}`;
        const entry = allEntries.find(e => e.id === id);
        assert.ok(entry, `缺少特殊/传奇弹珠图鉴条目 ${id}`);
        assert.equal(entry.categoryId, 'transcendent');
        assert.equal(entry.subGroup, 'special_marble');
        const card = entry.transcendentCard;
        assert.ok(card && card.kind === 'special_marble', `${id} 缺少 special_marble 结构化卡片`);
        assert.equal(card.tiers.length, 3, `${id} 必须包含 3 行结构化规则卡（自带1-5层/获取/连招）`);
        assert.ok(entry.content.includes('1–5') || card.costLine.includes('5 档'), `${id} 必须写明自带 1–5 层属性规则`);
        assert.ok(card.tiers[1].detail.includes('分馏仪') || card.tiers[1].detail.includes('遗物') || card.tiers[1].detail.includes('熔炉') || card.tiers[1].detail.includes('分栏'),
            `${id} 必须写明获取途径`);
        assert.ok(card.bestSynergy && card.bestSynergy.length >= 8, `${id} 必须写明核心连招搭配`);
        assert.ok(typeof entry.setup === 'function' && Array.isArray(entry.loop) && entry.loop.length >= 3, `${id} 必须含实战演示 setup + loop`);
    }
    ok('3/7 全部 7 种特殊/传奇弹珠（laser/explosive/rainbow/matryoshka/resonance/overcharge/echo）图鉴条目与 1–5 层/获取/连招规则完备');
}

// ── 4. 实时动态 Canvas 球体预览（drawCompositeAmmo 挂钩）与结构化详情卡实跑验证 ──
{
    const systemsSrc = readText('src/systems.js');
    assert.ok(systemsSrc.includes("import { drawCompositeAmmo } from './render/composite_ammo_visuals.js'"), 'systems.js 必须只读导入 drawCompositeAmmo');
    assert.ok(systemsSrc.includes('renderOrbPreviewCanvas(') && systemsSrc.includes('truth-orb-preview-canvas'), 'TruthBook 必须内置实时球体预览 Canvas 管线');

    const mockMainGame = { perfQualityLevel: 'high', width: 375, height: 667 };
    const book = new sysMod.TruthBook(mockMainGame);
    let totalOrbDraws = 0;

    for (const entry of sysMod.TRUTH_BOOK_TRANSCENDENT_ENTRIES) {
        const selected = book.selectEntryById(entry.id);
        assert.equal(selected, true, `selectEntryById(${entry.id}) 应返回 true`);
        assert.equal(book.selectedCategoryId, 'transcendent');
        assert.equal(book.currentEntry?.id, entry.id);

        const cardEl = document.getElementById('truth-transcendent-card');
        assert.ok(cardEl && !cardEl.classList.contains('hidden'), `${entry.id} 选中后必须展示结构化详情卡`);
        assert.ok(cardEl.innerHTML.includes('truth-orb-preview-canvas'), `${entry.id} 详情卡必须包含实时预览 Canvas`);

        const orbCanvas = document.getElementById('truth-orb-preview-canvas');
        assert.ok(orbCanvas, `${entry.id} 未创建 #truth-orb-preview-canvas`);
        const spyCtx = orbCanvas.getContext('2d');
        const maxRank = entry.subGroup === 'refined_form' ? 3 : 5;
        for (let rk = 1; rk <= maxRank; rk++) {
            book._selectedPreviewRank = rk;
            spyCtx.__reset();
            book.renderOrbPreviewCanvas(0.25 * rk);
            assert.ok(spyCtx.__drawCalls > 15, `${entry.id} @${rk} drawCompositeAmmo 实时预览应产生有效绘制调用（实测 ${spyCtx.__drawCalls}）`);
            totalOrbDraws += spyCtx.__drawCalls;
        }
    }

    // 切回非超凡条目（如 Boss）时必须自动隐藏结构化超凡卡
    assert.equal(book.selectEntryById('truth_boss_ignis'), true);
    assert.ok(document.getElementById('truth-transcendent-card')?.classList.contains('hidden'), '切回 Boss 条目后应隐藏 #truth-transcendent-card');
    ok(`4/7 全部 15 条目 × 全阶位实时 drawCompositeAmmo Canvas 预览零报错实跑通过（累计 ${totalOrbDraws} 次 Canvas 绘制调用）`);
}

// ── 5. 左侧信息抽屉 UIManager.renderRecipeVisualCodex 超凡 8 形态可视化网格校验 ──
{
    const openCalls = [];
    globalThis.window.game = {
        ui_openTruthBook(opts) { openCalls.push(opts); return true; },
    };
    const uiMgr = new sysMod.UIManager();
    uiMgr.renderRecipeVisualCodex();
    assert.ok(tabRecipe.innerHTML.includes('超凡形态速览'), '配方图鉴必须新增「✦ 超凡形态速览（8 种）」区');
    assert.ok(tabRecipe.innerHTML.includes('data-open-truth-transcendent'), '配方图鉴必须含 📖 超凡全图鉴按钮');
    for (const fk of EXPECTED_FORMS) {
        assert.ok(tabRecipe.innerHTML.includes(`data-recipe-transcendent-id="truth_transcendent_${fk}"`), `配方图鉴缺少超凡微缩格 ${fk}`);
    }
    ok('5/7 信息抽屉 UIManager.renderRecipeVisualCodex 已渲染 8 大超凡形态可视化微缩网格与一键直达挂钩');
}

// ── 6. 弹药库 & 淬火工作台（ammo_vault.js）：保留 Ver 13.3 ？？？契约 + 直达超凡图鉴 ──
{
    const vaultSrc = readText('src/combat/ammo_vault.js');
    assert.ok(vaultSrc.includes('data-refine-form-codex') && vaultSrc.includes('data-av-transcendent-codex') && vaultSrc.includes('data-av-form-codex'),
        'ammo_vault.js 必须具备形态直达 data-refine-form-codex / data-av-transcendent-codex / data-av-form-codex 入口');

    // A. 未觉醒前严格保持 ？？？ 零剧透，但右上 📖 始终可直达超凡总览
    const hiddenGame = {
        round: 3, runRefineCount: 0, firstRefineTicket: false,
        _ignorePersistedRefinementDiscovery: true, discoveredRefinementForms: [],
        ammoQueue: [{ damage: 5, bounce: 28, multicast: 1 }], ammoVault: [],
    };
    const mysteryHtml = vaultMod.renderRefinementWorkspaceHtml(hiddenGame, { targetIdx: 0 });
    assert.ok(mysteryHtml.includes('？？？ 形态') && mysteryHtml.includes('data-refine-codex'), '未觉醒前必须保留 ？？？ 形态且提供 📖 图鉴总览入口');
    assert.equal(mysteryHtml.includes('data-refine-form-codex='), false, '未觉醒前不得提前暴露形态直达 key');
    assert.equal(mysteryHtml.includes('疾风'), false, '未觉醒前严禁剧透形态名');

    // B. 已觉醒形态卡片与详情区展示对应 formKey 的 📖 直达图鉴挂钩
    const revealedGame = {
        round: 3, runRefineCount: 1, firstRefineTicket: false,
        _ignorePersistedRefinementDiscovery: true, discoveredRefinementForms: ['wind'],
        ammoQueue: [{ damage: 5, bounce: 6, _refine: { forms: { wind: { rank: 1 } } } }], ammoVault: [],
    };
    const revealedHtml = vaultMod.renderRefinementWorkspaceHtml(revealedGame, { targetIdx: 0, recipeId: 'wind' });
    assert.ok(revealedHtml.includes('data-refine-form-codex="wind"'), '已觉醒疾风形态必须挂好 data-refine-form-codex="wind" 直达真理之书');
    ok('6/7 ammo_vault.js 完整保留 Ver 13.3 ？？？ 零剧透契约，并在右上总览与已觉醒形态徽章接入 truth_transcendent_<formKey> 直达');
}

// ── 7. ui_system.js 跨浮层 categoryId / entryId 直达 + Pause Lease + L7 顶置 + 全站快捷入口 ──
{
    const uiSrc = readText('src/ui_system.js');
    assert.ok(uiSrc.includes('data-nwd-transcendent-codex'), '工坊整备缺少 ✦ 超凡图鉴 快捷入口');
    assert.ok(uiSrc.includes('ui_mountTranscendentCodexShortcuts'), 'ui_system.js 缺少全站 ✦ 超凡图鉴 挂载器');

    let leaseCounter = 0;
    const activeLeases = new Set();
    const book = new sysMod.TruthBook({ perfQualityLevel: 'high', width: 375, height: 667 });
    const mockGame = {
        phase: 'combat',
        truthBook: book,
        sys_acquirePauseLease(reason) { const tok = `lease_${++leaseCounter}_${reason}`; activeLeases.add(tok); return tok; },
        sys_releasePauseLease(tok) { activeLeases.delete(tok); },
        _ui_navigateTruthBookTarget: ui_system._ui_navigateTruthBookTarget,
        ui_openTruthBook: ui_system.ui_openTruthBook,
        ui_closeTruthBook: ui_system.ui_closeTruthBook,
        ui_mountTranscendentCodexShortcuts: ui_system.ui_mountTranscendentCodexShortcuts,
    };

    // 挂载信息抽屉与炼金台快捷入口并实测点击触发
    mockGame.ui_mountTranscendentCodexShortcuts();
    const drawerBtn = document.getElementById('info-drawer-transcendent-codex-btn');
    const alchemyBtn = document.getElementById('alchemy-transcendent-codex-btn');
    assert.ok(drawerBtn && alchemyBtn, '信息抽屉与炼金台必须成功挂载 ✦ 超凡图鉴 快捷按钮');
    assert.equal(infoDrawer.children[0], infoCloseBtn, '信息抽屉关闭按钮仍须保持 :first-child，不得被覆盖');
    assert.equal(drawerBtn.className.includes('tab-btn'), false, '信息抽屉超凡按钮不得混入 .tab-btn 索引');

    // 点击炼金台快捷按钮直接叠开超凡大类
    alchemyBtn.dispatchClick();
    assert.equal(mockGame._overlayTruthBookOpen, true);
    assert.equal(book.selectedCategoryId, 'transcendent');
    assert.equal(book.currentEntry?.id, 'truth_transcendent_wind');
    assert.equal(mockGame.ui_closeTruthBook(), true);

    // A. 只传 categoryId: 'transcendent' 跨浮层直达
    assert.equal(mockGame.ui_openTruthBook({ fromOverlay: true, categoryId: 'transcendent' }), true);
    assert.equal(mockGame._overlayTruthBookOpen, true);
    assert.equal(activeLeases.size, 1, '跨浮层叠开必须申请 Pause Lease');
    assert.equal(truthRoot.style.zIndex, String(Z_INDEX.TRUTH_BOOK_OVERLAY), `叠开 Z 序必须为 L7 (${Z_INDEX.TRUTH_BOOK_OVERLAY})`);
    assert.equal(book.selectedCategoryId, 'transcendent', '应自动切换至 transcendent 大类');
    assert.equal(book.currentEntry?.id, 'truth_transcendent_wind', '仅传 categoryId 应自动选中首位超凡条目');

    // B. 叠开状态下直接精准跳转到另一超凡条目
    assert.equal(mockGame.ui_openTruthBook({ fromOverlay: true, categoryId: 'transcendent', entryId: 'truth_transcendent_prism' }), true);
    assert.equal(book.currentEntry?.id, 'truth_transcendent_prism', '精准 entryId 应直接切换高亮到棱镜反应核');

    // C. 无损关闭：释放 Pause Lease 且不切 phase
    assert.equal(mockGame.ui_closeTruthBook(), true);
    assert.equal(mockGame._overlayTruthBookOpen, false);
    assert.equal(activeLeases.size, 0, '关闭后必须彻底释放 Pause Lease');
    assert.equal(mockGame.phase, 'combat', '跨浮层关闭后底层 combat phase 必须无损保持');

    // D. 直接精准 entryId 直达任意特殊传奇弹珠
    assert.equal(mockGame.ui_openTruthBook({ fromOverlay: true, entryId: 'truth_transcendent_matryoshka' }), true);
    assert.equal(book.selectedCategoryId, 'transcendent');
    assert.equal(book.currentEntry?.id, 'truth_transcendent_matryoshka');
    assert.equal(mockGame.ui_closeTruthBook(), true);
    ok('7/7 ui_openTruthBook 跨浮层 categoryId/entryId 直达 + L7(6100) + Pause Lease + 全站快捷入口验证通过');
}

console.log(`\nALL ${passed}/7 VER 15.1 TRANSCENDENT CODEX CHECKS PASSED.`);
