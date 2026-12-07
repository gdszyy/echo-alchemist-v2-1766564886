/**
 * tests/validate_v151_anatomy_bubble.mjs — Ver 15.1 子弹详情去文本化双行维度 + 点击说明气泡 + 机械底栏样式专项验收
 *
 * 覆盖：
 *  1) 子弹详情不再直出 vbc-star-rule / 维度下大段规则文字；默认气泡隐藏
 *  2) 严格存在 3 个 .vbc-dim-group（火力 / 弹道 / 元素）：
 *     - 第 1 行 .vbc-dim-head 含维度名 + 五角星条 + ⓘ
 *     - 第 2 行 .vbc-icon-chip 仅含 ICON + 纯数字/倍率（严禁出现中文属性名），空维度显示极简「—」
 *     - 单发弹严禁泄露 ×1 / 连射
 *  3) 点击维度标题行 / 属性 ICON 芯片 / 超凡形态徽章均弹出 #vbc-anatomy-bubble，展示准确中文说明与图鉴入口（超凡直达 truth_transcendent_<key>）
 *  4) 智能边缘防裁切：375×667 视口四角锚点点击后，气泡自动上下翻转并夹紧在可视边界内
 *  5) 气泡关闭全路径：再次点击同一标签 / 点击弹窗空白处 / 按 Esc / 关闭弹窗均可干净消失且零监听残留
 *  6) plinko_fusion.css 样式契约：弹药解剖零外框竖滚 + 机械炮台 2 槽黄铜换弹底栏全类名与动效就位
 *
 * 运行方式：node tests/validate_v151_anatomy_bubble.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ── 轻量真实 HTML 解析迷你 DOM（支持 innerHTML 建树、querySelector/All、closest、事件派发与 getBoundingClientRect） ──
const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'rect', 'polygon', 'stop', 'path', 'circle']);

function decodeEntities(s) {
    return String(s)
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function kebabToCamel(k) {
    return k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function camelToKebab(k) {
    return k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

class MiniStyle {
    constructor() { this._map = new Map(); }
    setProperty(k, v) { this._map.set(k, String(v)); }
    getPropertyValue(k) { return this._map.get(k) || ''; }
}
function createStyleProxy() {
    const raw = new MiniStyle();
    return new Proxy(raw, {
        get(t, prop) {
            if (prop in t) return typeof t[prop] === 'function' ? t[prop].bind(t) : t[prop];
            return t._map.get(camelToKebab(String(prop))) || '';
        },
        set(t, prop, val) {
            t._map.set(camelToKebab(String(prop)), String(val));
            return true;
        },
    });
}

class MiniElement {
    constructor(tagName, ownerDoc) {
        this.tagName = String(tagName || 'div').toUpperCase();
        this.ownerDocument = ownerDoc;
        this.parentNode = null;
        this.children = [];
        this._text = '';
        this.attrs = new Map();
        this._listeners = new Map();
        this.style = createStyleProxy();
        this.hidden = false;
        this._rect = null;
        this.dataset = new Proxy({}, {
            get: (_, prop) => this.attrs.get(`data-${camelToKebab(String(prop))}`),
            set: (_, prop, val) => {
                this.attrs.set(`data-${camelToKebab(String(prop))}`, String(val));
                return true;
            },
            deleteProperty: (_, prop) => {
                this.attrs.delete(`data-${camelToKebab(String(prop))}`);
                return true;
            },
        });
        this.classList = {
            add: (...cls) => {
                const set = new Set(this.className.split(/\s+/).filter(Boolean));
                for (const c of cls) if (c) set.add(c);
                this.className = Array.from(set).join(' ');
            },
            remove: (...cls) => {
                const set = new Set(this.className.split(/\s+/).filter(Boolean));
                for (const c of cls) set.delete(c);
                this.className = Array.from(set).join(' ');
            },
            toggle: (c, force) => {
                const has = this.classList.contains(c);
                const next = force === undefined ? !has : !!force;
                if (next) this.classList.add(c); else this.classList.remove(c);
                return next;
            },
            contains: (c) => this.className.split(/\s+/).filter(Boolean).includes(c),
        };
    }

    get id() { return this.attrs.get('id') || ''; }
    set id(v) { this.attrs.set('id', String(v)); }

    get className() { return this.attrs.get('class') || ''; }
    set className(v) { this.attrs.set('class', String(v)); }

    setAttribute(k, v) {
        const key = String(k).toLowerCase();
        if (key === 'hidden') this.hidden = true;
        this.attrs.set(key, String(v));
    }
    getAttribute(k) {
        const key = String(k).toLowerCase();
        return this.attrs.has(key) ? this.attrs.get(key) : null;
    }
    hasAttribute(k) { return this.attrs.has(String(k).toLowerCase()); }

    appendChild(child) {
        if (!child) return child;
        if (child.parentNode) child.remove();
        child.parentNode = this;
        this.children.push(child);
        return child;
    }
    remove() {
        if (!this.parentNode) return;
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
        this.parentNode = null;
    }
    get textContent() {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map(c => c.textContent).join('');
    }
    set textContent(v) {
        this.children = [];
        this._text = String(v ?? '');
    }
    get innerHTML() { return this._rawHtml || ''; }
    set innerHTML(html) {
        this._rawHtml = String(html ?? '');
        this.children = [];
        this._text = '';
        parseHtmlInto(this, this._rawHtml, this.ownerDocument);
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
    dispatchEvent(event) {
        const e = {
            type: event.type,
            key: event.key,
            target: this,
            currentTarget: this,
            _stopped: false,
            _prevented: false,
            stopPropagation() { this._stopped = true; },
            preventDefault() { this._prevented = true; },
            ...event,
        };
        let cur = this;
        while (cur) {
            e.currentTarget = cur;
            const list = [...(cur._listeners.get(e.type) || [])];
            for (const fn of list) fn(e);
            if (e._stopped) break;
            cur = cur.parentNode;
        }
        return !e._prevented;
    }
    click() { return this.dispatchEvent({ type: 'click' }); }
    matches(selector) { return matchesSelector(this, selector); }
    closest(selector) {
        let cur = this;
        while (cur && cur instanceof MiniElement) {
            if (cur.matches(selector)) return cur;
            cur = cur.parentNode;
        }
        return null;
    }
    querySelectorAll(selector) {
        const out = [];
        const walk = (node) => {
            for (const ch of node.children) {
                if (ch.matches(selector)) out.push(ch);
                walk(ch);
            }
        };
        walk(this);
        return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    getBoundingClientRect() {
        if (this._rect) return this._rect;
        if (this.id === 'vbc-anatomy-bubble') return { left: 0, top: 0, right: 280, bottom: 132, width: 280, height: 132 };
        if (this.classList.contains('vbc-anatomy-sheet')) return { left: 10, top: 44, right: 365, bottom: 560, width: 355, height: 516 };
        return { left: 28, top: 200, right: 120, bottom: 230, width: 92, height: 30 };
    }
    getContext() { return null; }
    toDataURL() { return ''; }
}

function matchesSingleCompound(el, sel) {
    let rem = sel.trim();
    if (!rem) return false;
    // tag prefix
    const tagM = rem.match(/^([a-zA-Z][a-zA-Z0-9-]*)/);
    if (tagM) {
        if (el.tagName !== tagM[1].toUpperCase()) return false;
        rem = rem.slice(tagM[0].length);
    }
    while (rem.length > 0) {
        if (rem[0] === '#') {
            const m = rem.match(/^#([a-zA-Z0-9_-]+)/);
            if (!m || el.id !== m[1]) return false;
            rem = rem.slice(m[0].length);
        } else if (rem[0] === '.') {
            const m = rem.match(/^\.([a-zA-Z0-9_-]+)/);
            if (!m || !el.classList.contains(m[1])) return false;
            rem = rem.slice(m[0].length);
        } else if (rem[0] === '[') {
            const m = rem.match(/^\[([a-zA-Z0-9_-]+)(?:=["']?([^"'\]]*)["']?)?\]/);
            if (!m) return false;
            const attrKey = m[1].toLowerCase();
            if (!el.attrs.has(attrKey)) return false;
            if (m[2] !== undefined && el.attrs.get(attrKey) !== m[2]) return false;
            rem = rem.slice(m[0].length);
        } else {
            return false;
        }
    }
    return true;
}

function matchesSelector(el, selector) {
    return selector.split(',').some((branch) => {
        const parts = branch.trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return false;
        if (!matchesSingleCompound(el, parts[parts.length - 1])) return false;
        let cur = el.parentNode;
        for (let i = parts.length - 2; i >= 0; i--) {
            let matched = false;
            while (cur && cur instanceof MiniElement) {
                if (matchesSingleCompound(cur, parts[i])) {
                    matched = true;
                    cur = cur.parentNode;
                    break;
                }
                cur = cur.parentNode;
            }
            if (!matched) return false;
        }
        return true;
    });
}

function parseHtmlInto(root, html, ownerDoc) {
    const stack = [root];
    const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s/>]+))?)*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(html)) !== null) {
        const cur = stack[stack.length - 1];
        if (m[1]) {
            const closeTag = m[1].toUpperCase();
            for (let i = stack.length - 1; i >= 1; i--) {
                if (stack[i].tagName === closeTag) {
                    stack.length = i;
                    break;
                }
            }
        } else if (m[2]) {
            const tag = m[2].toLowerCase();
            const attrStr = m[3] || '';
            const selfClose = m[4] === '/' || VOID_TAGS.has(tag);
            const node = new MiniElement(tag, ownerDoc);
            const attrRe = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+)))?/g;
            let am;
            while ((am = attrRe.exec(attrStr)) !== null) {
                const k = am[1].toLowerCase();
                const rawVal = am[2] ?? am[3] ?? am[4];
                if (k === 'hidden') {
                    node.hidden = true;
                    node.attrs.set('hidden', '');
                } else {
                    node.attrs.set(k, decodeEntities(rawVal ?? ''));
                }
            }
            cur.appendChild(node);
            if (!selfClose) stack.push(node);
        } else if (m[5]) {
            const txt = decodeEntities(m[5]);
            if (txt.trim()) {
                const textHolder = new MiniElement('#text', ownerDoc);
                textHolder._text = txt;
                cur.appendChild(textHolder);
            }
        }
    }
}

class MiniDocument {
    constructor() {
        this._listeners = new Map();
        this.body = new MiniElement('body', this);
        this.documentElement = new MiniElement('html', this);
    }
    createElement(tag) { return new MiniElement(tag, this); }
    getElementById(id) { return this.body.querySelector(`#${id}`); }
    querySelector(sel) { return this.body.querySelector(sel); }
    querySelectorAll(sel) { return this.body.querySelectorAll(sel); }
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
    dispatchKeydown(key) {
        const e = { type: 'keydown', key, preventDefault() {}, stopPropagation() {} };
        for (const fn of [...(this._listeners.get('keydown') || [])]) fn(e);
    }
    listenerCount(evt) { return (this._listeners.get(evt) || []).length; }
}

const miniDoc = new MiniDocument();
globalThis.document = miniDoc;
globalThis.window = {
    devicePixelRatio: 1,
    innerWidth: 375,
    innerHeight: 667,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: {
        _m: new Map(),
        getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
        setItem(k, v) { this._m.set(k, String(v)); },
        removeItem(k) { this._m.delete(k); },
    },
};
globalThis.localStorage = globalThis.window.localStorage;

const {
    openBulletAnatomyModal,
    buildBulletAnatomyModel,
} = await import('../src/ui/bullet_card.js');

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

const richRecipe = {
    damage: 8,
    multicast: 2, // 额外连射 +2 => 共 3 连发 (×3)
    bounce: 2,
    pierce: 1,
    scatter: 1,
    pyro: 3,
    cryo: 2,
    lightning: 1,
    venom: 1,
    overcharge: 2,
    _refine: {
        forms: {
            wind: { rank: 2 },
            sword: { rank: 1 },
        },
    },
};

const truthCalls = [];
const mockGame = {
    round: 50,
    ammoQueue: [richRecipe],
    ui_openTruthBook(opts) {
        truthCalls.push(opts);
    },
};

// ── 1. 彻底移除维度下方直出文字说明 & 初始隐藏气泡 ──
{
    const opened = openBulletAnatomyModal(mockGame, richRecipe, { depth: 50 });
    assert.equal(opened, true, 'openBulletAnatomyModal 必须返回 true');

    const overlay = miniDoc.getElementById('bullet-anatomy-overlay');
    assert.ok(overlay, '必须挂载 #bullet-anatomy-overlay');

    const sheet = overlay.querySelector('.vbc-anatomy-sheet');
    assert.ok(sheet, '必须存在 .vbc-anatomy-sheet');
    assert.equal(overlay.querySelectorAll('.vbc-star-rule-hint').length, 0, '严禁再直出 .vbc-star-rule-hint 维度说明文字');
    assert.equal(sheet.innerHTML.includes('vbc-star-rule'), false, '弹窗主体严禁残留 vbc-star-rule 类或规则行');
    assert.equal(sheet.textContent.includes('伤害×1'), false, '弹窗主体严禁直接写出火力公式文本');
    assert.equal(sheet.textContent.includes('随关卡自动校准'), false, '弹窗主体严禁直接写出校准说明文字');

    const bodyEl = overlay.querySelector('.vbc-anatomy-body');
    assert.ok(bodyEl && bodyEl.classList.contains('vbc-anatomy-icon-grid') && bodyEl.classList.contains('vbc-anatomy-list'),
        '必须保留 .vbc-anatomy-list 与 .vbc-anatomy-icon-grid 兼容类');

    const bubble = overlay.querySelector('#vbc-anatomy-bubble');
    assert.ok(bubble, '必须存在 #vbc-anatomy-bubble 气泡容器');
    assert.equal(bubble.hidden, true, '初始状态 #vbc-anatomy-bubble 必须隐藏');
    assert.equal(bubble.getAttribute('aria-hidden'), 'true');
    ok('1/6 子弹详情彻底移除维度下直出规则文字（0 个 vbc-star-rule），气泡初始隐藏且兼容类完整');
}

// ── 2. 严格 3 个 .vbc-dim-group（标题行+星条 / 第二行纯 ICON+数量且零中文属性名） ──
{
    const overlay = miniDoc.getElementById('bullet-anatomy-overlay');
    const groups = overlay.querySelectorAll('.vbc-dim-group');
    assert.equal(groups.length, 3, `必须严格存在 3 个 .vbc-dim-group，实测 ${groups.length}`);
    assert.deepEqual(groups.map(g => g.dataset.dim), ['firepower', 'ballistics', 'elements']);

    const expectedNames = ['火力', '弹道', '元素'];
    const expectedChips = {
        firepower: [['damage', '8'], ['multicast', '×3']],
        ballistics: [['bounce', '2'], ['pierce', '1'], ['scatter', '1']],
        elements: [['pyro', '3'], ['cryo', '2'], ['lightning', '1'], ['venom', '1']],
    };

    groups.forEach((group, idx) => {
        const head = group.querySelector('.vbc-dim-head');
        assert.ok(head, `${expectedNames[idx]} 缺少第 1 行 .vbc-dim-head`);
        assert.equal(head.querySelector('.vbc-dim-name')?.textContent.trim(), expectedNames[idx]);
        assert.ok(head.querySelector('.vbc-star-bar-svg'), `${expectedNames[idx]} 标题行必须包含五角星条 SVG`);
        assert.ok(head.querySelector('.vbc-dim-info-dot')?.textContent.includes('ⓘ'), `${expectedNames[idx]} 标题行应含低调 ⓘ 提示点`);

        const chipsRow = group.querySelector('.vbc-dim-chips');
        assert.ok(chipsRow, `${expectedNames[idx]} 缺少第 2 行 .vbc-dim-chips`);
        const chips = chipsRow.querySelectorAll('.vbc-icon-chip');
        const exp = expectedChips[group.dataset.dim];
        assert.equal(chips.length, exp.length, `${group.dataset.dim} 属性芯片数应为 ${exp.length}，实测 ${chips.length}`);

        chips.forEach((chip, ci) => {
            const [expKey, expVal] = exp[ci];
            assert.equal(chip.dataset.attrKey, expKey);
            assert.ok(
                chip.querySelector('.vbc-icon-chip-img') || chip.querySelector('.vbc-icon-chip-emoji'),
                `${expKey} 芯片必须包含 ICON 元素`
            );
            const txt = chip.textContent.trim();
            assert.equal(txt, expVal, `${expKey} 芯片可见文本必须为纯数量 "${expVal}"，实测 "${txt}"`);
            assert.equal(/[\u4e00-\u9fff]/.test(txt), false, `${expKey} 芯片严禁包含中文属性名，实测 "${txt}"`);
            assert.ok(chip.getAttribute('aria-label') && /[\u4e00-\u9fff]/.test(chip.getAttribute('aria-label')),
                `${expKey} 芯片必须保留无障碍 aria-label`);
        });
    });

    // 超凡 / 特殊形态行（独立于 3 个 .vbc-dim-group）
    const specialSection = overlay.querySelector('.vbc-special-section');
    assert.ok(specialSection, '存在超凡/特殊形态时必须渲染 .vbc-special-section');
    const windChip = specialSection.querySelector('[data-refine-form="wind"]');
    assert.ok(windChip && windChip.textContent.trim() === '🌪️Ⅱ', `超凡疾风Ⅱ徽章应呈现 "🌪️Ⅱ"，实测 "${windChip?.textContent?.trim()}"`);
    const swordChip = specialSection.querySelector('[data-refine-form="sword"]');
    assert.ok(swordChip && swordChip.textContent.trim() === '⚔️Ⅰ', `超凡飞剑Ⅰ徽章应呈现 "⚔️Ⅰ"，实测 "${swordChip?.textContent?.trim()}"`);

    ok('2/6 3 维度双行卡（标题+星条 / 纯 ICON+数字零中文文本）与超凡徽章行校验通过');
}

// ── 3. 点击维度标题行、属性 ICON 芯片与超凡徽章均弹出 #vbc-anatomy-bubble + 图鉴直达 ──
{
    const overlay = miniDoc.getElementById('bullet-anatomy-overlay');
    const bubble = overlay.querySelector('#vbc-anatomy-bubble');

    // A) 点击「火力」维度标题行
    const fpHead = overlay.querySelector('.vbc-dim-head[data-dim="firepower"]');
    fpHead.click();
    assert.equal(bubble.hidden, false, '点击火力标题行必须弹出 #vbc-anatomy-bubble');
    assert.equal(bubble.getAttribute('aria-hidden'), 'false');
    assert.equal(fpHead.getAttribute('aria-expanded'), 'true');
    assert.ok(bubble.textContent.includes('火力评级'), '维度气泡应展示维度名称');
    assert.ok(bubble.textContent.includes('伤害×1 + 额外连射×3.5'), '维度气泡应展示完整计算公式');
    assert.ok(bubble.textContent.includes('第 50 关动态校准'), '维度气泡应展示当前关卡缩放校准说明');
    assert.ok(/★/.test(bubble.textContent), '维度气泡应展示星级分数');

    const dimCodexBtn = bubble.querySelector('[data-bubble-codex]');
    assert.ok(dimCodexBtn, '维度气泡应提供图鉴入口按钮');
    truthCalls.length = 0;
    dimCodexBtn.click();
    assert.equal(truthCalls.length, 1);
    assert.equal(truthCalls[0].entryId, 'truth_core_ammo_replace');

    // B) 点击「火焰」属性 ICON 芯片
    const pyroChip = overlay.querySelector('.vbc-icon-chip[data-attr-key="pyro"]');
    pyroChip.click();
    assert.equal(bubble.hidden, false, '点击火焰 ICON 芯片必须弹出气泡');
    assert.equal(fpHead.getAttribute('aria-expanded'), 'false', '切换锚点后原锚点 aria-expanded 必须复位');
    assert.equal(pyroChip.getAttribute('aria-expanded'), 'true');
    assert.ok(bubble.textContent.includes('火焰') && bubble.textContent.includes('3 层'), '属性气泡必须展示中文名称与数值');
    assert.ok(bubble.textContent.includes('灼烧') && bubble.textContent.includes('升温'), '属性气泡必须展示清晰人话机制说明');

    truthCalls.length = 0;
    bubble.querySelector('[data-bubble-codex]')?.click();
    assert.equal(truthCalls.length, 1);
    assert.equal(truthCalls[0].entryId, 'pyro', '点击火焰气泡图鉴按钮必须直达 pyro 条目');

    // C) 点击「疾风Ⅱ」超凡徽章
    const windChip = overlay.querySelector('[data-refine-form="wind"]');
    windChip.click();
    assert.equal(bubble.hidden, false, '点击超凡徽章必须弹出气泡');
    assert.ok(bubble.textContent.includes('疾风') && bubble.textContent.includes('超凡 Ⅱ阶'), '超凡气泡必须展示形态名与阶位');
    assert.ok(bubble.textContent.includes('聚怪'), '超凡气泡必须展示当前阶位核心效果');
    const refineBookBtn = bubble.querySelector('[data-bubble-codex]');
    assert.ok(refineBookBtn?.textContent.includes('超凡图鉴'));
    truthCalls.length = 0;
    refineBookBtn.click();
    assert.equal(truthCalls.length, 1);
    assert.equal(truthCalls[0].entryId, 'truth_transcendent_wind', '超凡气泡图鉴按钮必须直达 truth_transcendent_wind');

    ok('3/6 点击维度标题行 / 属性 ICON 芯片 / 超凡徽章均精准弹出气泡并直达对应真理之书条目');
}

// ── 4. 智能边缘防裁切（375×667 四角锚点自动翻转与夹紧） ──
{
    const overlay = miniDoc.getElementById('bullet-anatomy-overlay');
    const bubble = overlay.querySelector('#vbc-anatomy-bubble');
    const damageChip = overlay.querySelector('.vbc-icon-chip[data-attr-key="damage"]');
    const venomChip = overlay.querySelector('.vbc-icon-chip[data-attr-key="venom"]');

    // 左上角锚点 -> 应向下弹出且左边界夹紧 >= 8
    damageChip._rect = { left: 4, top: 68, right: 56, bottom: 96, width: 52, height: 28 };
    damageChip.click();
    const left1 = parseInt(bubble.style.left, 10);
    const top1 = parseInt(bubble.style.top, 10);
    assert.equal(bubble.dataset.placement, 'bottom', '靠近顶部时气泡应自动向下弹出');
    assert.ok(left1 >= 8 && left1 + 280 <= 375 - 8, `左边缘气泡必须夹紧在 375 视口内，实测 left=${left1}`);
    assert.ok(top1 >= 8 && top1 + 132 <= 667 - 8, `气泡纵坐标必须位于 667 视口内，实测 top=${top1}`);

    // 右下角锚点 -> 应向上弹出且右边界不越出 375
    venomChip._rect = { left: 320, top: 530, right: 368, bottom: 558, width: 48, height: 28 };
    venomChip.click();
    const left2 = parseInt(bubble.style.left, 10);
    const top2 = parseInt(bubble.style.top, 10);
    assert.equal(bubble.dataset.placement, 'top', '靠近底部时气泡应自动向上弹出');
    assert.ok(left2 >= 8 && left2 + 280 <= 375 - 8, `右边缘气泡必须夹紧在 375 视口内，实测 left=${left2}`);
    assert.ok(top2 >= 8 && top2 + 132 <= 667 - 8, `底部翻转后纵坐标必须位于视口内，实测 top=${top2}`);

    ok(`4/6 375×667 智能边缘防裁切通过（顶部→bottom left=${left1},top=${top1}；底部→top left=${left2},top=${top2}）`);
}

// ── 5. 气泡关闭全路径（再点同一标签 / 点空白处 / 按 Esc / 空态白胚验证） ──
{
    const overlay = miniDoc.getElementById('bullet-anatomy-overlay');
    const sheet = overlay.querySelector('.vbc-anatomy-sheet');
    const bubble = overlay.querySelector('#vbc-anatomy-bubble');
    const venomChip = overlay.querySelector('.vbc-icon-chip[data-attr-key="venom"]');
    const pierceChip = overlay.querySelector('.vbc-icon-chip[data-attr-key="pierce"]');
    const bounceChip = overlay.querySelector('.vbc-icon-chip[data-attr-key="bounce"]');

    // A) 再点同一标签关闭
    assert.equal(bubble.hidden, false);
    venomChip.click();
    assert.equal(bubble.hidden, true, '再次点击同一标签必须关闭气泡');
    assert.equal(venomChip.getAttribute('aria-expanded'), 'false');

    // B) 点空白处关闭
    pierceChip.click();
    assert.equal(bubble.hidden, false);
    sheet.click();
    assert.equal(bubble.hidden, true, '点击弹窗空白处必须关闭气泡');

    // C) 按 Esc 先关气泡，再按 Esc 关弹窗并清理全局监听
    bounceChip.click();
    assert.equal(bubble.hidden, false);
    miniDoc.dispatchKeydown('Escape');
    assert.equal(bubble.hidden, true, '首次按 Esc 必须干净关闭气泡');
    assert.ok(miniDoc.getElementById('bullet-anatomy-overlay'), '首次按 Esc 仅关闭气泡，弹窗保持打开');
    miniDoc.dispatchKeydown('Escape');
    assert.equal(miniDoc.getElementById('bullet-anatomy-overlay'), null, '再次按 Esc 应关闭弹窗');
    assert.equal(miniDoc.listenerCount('keydown'), 0, '关闭弹窗后不得残留 document keydown 监听');

    // D) 纯净白胚：单发不显 ×1/连射，0 属性维度展示极简空态槽「—」
    openBulletAnatomyModal(mockGame, { damage: 1, multicast: 0 }, { depth: 1 });
    const blankOverlay = miniDoc.getElementById('bullet-anatomy-overlay');
    const blankGroups = blankOverlay.querySelectorAll('.vbc-dim-group');
    assert.equal(blankGroups.length, 3);
    assert.equal(blankGroups[0].querySelectorAll('.vbc-icon-chip').length, 1, '单发白胚火力行仅含 1 个伤害标签（绝不泄露连射/×1）');
    assert.equal(blankGroups[0].querySelector('.vbc-icon-chip')?.textContent.trim(), '1');
    assert.equal(blankGroups[1].querySelectorAll('.vbc-icon-chip').length, 0);
    assert.equal(blankGroups[1].querySelector('.vbc-dim-empty')?.textContent.trim(), '—');
    assert.equal(blankGroups[2].querySelectorAll('.vbc-icon-chip').length, 0);
    assert.equal(blankGroups[2].querySelector('.vbc-dim-empty')?.textContent.trim(), '—');
    assert.equal(blankOverlay.querySelector('.vbc-special-section'), null, '无特殊/超凡形态时不渲染冗余空行');
    blankOverlay.querySelector('.vbc-anatomy-ok')?.click();
    assert.equal(miniDoc.getElementById('bullet-anatomy-overlay'), null);

    // 导出模型函数直接验证
    const model = buildBulletAnatomyModel(richRecipe, 0, { depth: 50 });
    assert.equal(model.dimensions.length, 3);
    assert.equal(model.specials.length, 3, '应包含 2 超凡（疾风/飞剑）+ 1 特殊（超载）');

    ok('5/6 气泡全路径关闭（再点同签/点空白/Esc零泄漏）与白胚空态占位验证通过');
}

// ── 6. plinko_fusion.css 样式契约（双行维度 + 悬浮气泡 + 机械炮台 2 槽 LCD 底栏） ──
{
    const css = readText('src/styles/plinko_fusion.css');
    const requiredSelectors = [
        '.vbc-dim-group',
        '.vbc-dim-head',
        '.vbc-dim-chips',
        '.vbc-icon-chip',
        '#vbc-anatomy-bubble',
        '.vbc-bubble-codex-btn',
        '.cmd-mech-dock',
        '.cmd-mech-chassis',
        '.cmd-mech-carriage',
        '.cmd-reserve-slot',
        '.cmd-mech-hub',
        '.cmd-breech-btn',
        '.cmd-breech-lcd',
        '.cmd-mech-gear',
        '.cmd-lcd-counter',
        '.cmd-lcd-digits',
        '.cmd-attr-leds',
        '.is-mech-swapping',
        '@keyframes cmdMechSlotLift',
        '@keyframes cmdLcdFlash',
    ];
    for (const sel of requiredSelectors) {
        assert.ok(css.includes(sel), `plinko_fusion.css 缺少必要样式规则：${sel}`);
    }
    assert.ok(
        /\.vbc-anatomy-sheet\s*\{[^}]*max-height:\s*min\(90dvh,\s*580px\)[^}]*overflow:\s*hidden/s.test(css),
        '.vbc-anatomy-sheet 必须锁定 overflow: hidden 且 max-height: min(90dvh, 580px)'
    );
    ok(`6/6 plinko_fusion.css 气泡双行维度与机械炮台 2 槽 LCD 底栏全部 ${requiredSelectors.length} 项样式契约校验通过`);
}

console.log(`\nALL ${passed}/6 VER 15.1 ANATOMY BUBBLE & MECH DOCK CSS CHECKS PASSED.`);
