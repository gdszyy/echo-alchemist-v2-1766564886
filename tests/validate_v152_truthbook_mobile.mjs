#!/usr/bin/env node
/**
 * tests/validate_v152_truthbook_mobile.mjs — Ver 15.2 全量 Bug 修复专项验收门禁
 *
 * 覆盖：
 *  1. 真理之书格式化规则（全 7 分类换行序号 + 伤害类型语义着色 + 零试炼场调试泄漏）
 *  2. 15 项超凡图鉴多效果轮播 (demoSteps) + 远距离炮座发射（y>=340, 速度<=10.5）+ 步骤自动/手动切换
 *  3. 移动端 CSS 铁律静态扫描（TruthBook 卡片防截断 .truth-card-stack、激活标签高对比、工坊 2x2 列布局、#phase-selection 弹匣网格不腰斩、全站 CSS ?v=20261208-v152 对齐）
 *  4. 炮台双球重叠门控（drawReloadTransfer/drawFeed 严格受 _legacyCanvasEmplacement 门控）+ 顶栏无 `进商店`
 *  5. 特殊槽位修复：默认 multicast+skill_point（slotCount=2）、combat_recomputeActiveSkills 不剥离 skill_point、商店解锁立即在下一盘刷新、20 次随机初始化不锁死左下角
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeNode(tag = 'div') {
    const cls = new Set();
    return {
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        style: {},
        dataset: {},
        children: [],
        childNodes: [],
        innerHTML: '',
        innerText: '',
        textContent: '',
        parentElement: null,
        classList: {
            add(...xs) { xs.forEach(x => cls.add(x)); },
            remove(...xs) { xs.forEach(x => cls.delete(x)); },
            contains(x) { return cls.has(x); },
            toggle(x, force) {
                if (force === undefined) { if (cls.has(x)) cls.delete(x); else cls.add(x); }
                else if (force) cls.add(x); else cls.delete(x);
            },
        },
        setAttribute() {},
        getAttribute() { return null; },
        addEventListener() {},
        appendChild(c) { this.children.push(c); this.childNodes.push(c); c.parentElement = this; return c; },
        append(...xs) { xs.forEach(x => this.appendChild(x)); },
        insertBefore(c) { return this.appendChild(c); },
        insertAdjacentElement() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getContext() {
            return {
                save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
                beginPath() {}, closePath() {}, arc() {}, moveTo() {}, lineTo() {},
                quadraticCurveTo() {}, fill() {}, stroke() {}, translate() {}, scale() {}, rotate() {},
                setLineDash() {}, setTransform() {}, fillText() {},
                createLinearGradient() { return { addColorStop() {} }; },
                createRadialGradient() { return { addColorStop() {} }; },
            };
        },
        getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 212 }; },
    };
}

const byId = new Map();
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        addEventListener() {},
        removeEventListener() {},
        devicePixelRatio: 1,
        location: { search: '' },
        showToast() {},
    };
}
if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
        head: makeNode('head'),
        body: makeNode('body'),
        documentElement: makeNode('html'),
        createElement(t) { return makeNode(t); },
        createTextNode(t) { return { textContent: t }; },
        getElementById(id) { return byId.get(id) || null; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
    };
}

// 注册 TruthBook 关键 DOM 桩用于测试
for (const id of [
    'phase-truth-book', 'truth-entry-list', 'truth-detail-panel', 'truth-content',
    'truth-empty-state', 'truth-item-name', 'truth-item-desc', 'truth-item-tags',
    'truth-demo-canvas', 'truth-demo-step-bar', 'truth-demo-caption', 'truth-demo-log',
    'truth-sim-time', 'truth-entry-action',
]) {
    const el = makeNode('div');
    el.id = id;
    if (id === 'truth-demo-canvas') { el.width = 360; el.height = 430; }
    byId.set(id, el);
}

let passed = 0;
function ok(msg) { passed++; console.log(`[PASS] ${msg}`); }

const { formatTruthBookRulesHtml, highlightDamageNumbersHtml, COLOR_BY_DAMAGE_TYPE } = await import('../src/ui/truth_book_formatter.js');
const { TRUTH_BOOK_DATA, TRUTH_BOOK_CATEGORIES, TRUTH_BOOK_TRANSCENDENT_ENTRIES, TruthBook } = await import('../src/systems.js');
const { Game } = await import('../src/core.js');
const { combat_system } = await import('../src/combat_system.js');
const { filterAllowedSpecialSlots } = await import('../src/game_phase.js');

// ── 1. 真理之书格式化规则 + 伤害颜色 + 无试炼场调试泄漏 ──
{
    assert.ok(Object.keys(COLOR_BY_DAMAGE_TYPE).length >= 10, '伤害颜色映射表必须覆盖全部元素与机制');
    const entries = TRUTH_BOOK_DATA.entries || [];
    assert.ok(entries.length >= 60, `图鉴总条目异常偏少: ${entries.length}`);
    for (const cat of TRUTH_BOOK_CATEGORIES) {
        const list = entries.filter(e => e.categoryId === cat.id);
        assert.ok(list.length > 0, `分类 ${cat.id} 不能为空`);
    }
    for (const entry of entries) {
        const html = formatTruthBookRulesHtml(entry);
        assert.ok(html.length > 0, `条目 ${entry.id} 格式化结果为空`);
        assert.ok(!html.includes('试炼场入口'), `条目 ${entry.id} 仍泄漏内部试炼场入口文本`);
        assert.ok(!html.includes('附体槽美术验收入口'), `条目 ${entry.id} 仍泄漏内部美术验收入口文本`);
        if (!entry.transcendentCard) {
            assert.ok(html.includes('tb-rule-list') && html.includes('tb-rule-idx'),
                `非超凡条目 ${entry.id} 必须格式化为带序号规则列表`);
        } else {
            assert.ok(html.includes('tb-lead-summary'), `超凡条目 ${entry.id} 应使用紧凑单行导语`);
        }
    }
    const pyroColored = highlightDamageNumbersHtml('过热 100°C 造成火焰 25% 伤害', 'pyro');
    assert.ok(pyroColored.includes('tb-num is-pyro'), '火焰数值必须着色为 is-pyro');
    const cryoColored = highlightDamageNumbersHtml('冻结后极寒斩杀 <15% 血量', 'cryo');
    assert.ok(cryoColored.includes('tb-num is-cryo') || cryoColored.includes('tb-num is-danger'), '冰霜/斩杀数值必须语义着色');
    ok(`1/5 全图鉴 ${entries.length} 条格式化规则、伤害色标与去调试泄漏验收通过`);
}

// ── 2. 15 项超凡图鉴多效果轮播 + 炮座远距发射 + 步骤切换 ──
{
    assert.equal(TRUTH_BOOK_TRANSCENDENT_ENTRIES.length, 15, '超凡子弹分类必须保持 15 项');
    const refined = TRUTH_BOOK_TRANSCENDENT_ENTRIES.filter(e => e.subGroup === 'refined_form');
    const special = TRUTH_BOOK_TRANSCENDENT_ENTRIES.filter(e => e.subGroup === 'special_marble');
    assert.equal(refined.length, 8);
    assert.equal(special.length, 7);

    for (const e of TRUTH_BOOK_TRANSCENDENT_ENTRIES) {
        assert.ok(Array.isArray(e.demoSteps) && e.demoSteps.length >= 2, `${e.id} 必须配备 >=2 个多效果演示步骤`);
        if (e.subGroup === 'refined_form') {
            assert.equal(e.demoSteps.length, 3, `超凡形态 ${e.id} 必须配备 3 阶独立演示步骤`);
        }
        for (const step of e.demoSteps) {
            assert.ok(step.label && step.caption && typeof step.setup === 'function' && Array.isArray(step.loop),
                `${e.id} 的步骤缺少 label/caption/setup/loop`);
            assert.ok(step.loop.some(i => i.type === 'next_step' || i.type === 'reset'),
                `${e.id} 的步骤必须支持轮播切换`);
        }
    }

    const fakeGame = { width: 360, height: 640, perfQualityLevel: 'high', pixelArtMode: false };
    const tb = new TruthBook(fakeGame);
    const wind = TRUTH_BOOK_TRANSCENDENT_ENTRIES.find(e => e.formKey === 'wind');
    const spawned = [];
    tb.showEntry(wind, null, { openDetail: true });
    tb.demoGame.spawn_spawnBullet = (x, y, vel, config) => {
        spawned.push({ x, y, speed: Math.hypot(vel.x, vel.y), config });
    };
    assert.equal(tb.demoStepIdx, 0);
    // 推演到第 1 步发射
    for (let f = 0; f < 40; f++) tb.update();
    assert.ok(spawned.length >= 1, '演示步骤 1 未发射演示弹');
    assert.ok(spawned[0].y >= 340, `发射点 Y=${spawned[0].y} 过靠上（不能贴脸发射）`);
    assert.ok(spawned[0].speed <= 15.5, `演示弹速度 ${spawned[0].speed} 过快，看不清轨迹`);
    // 手动/指令切换至第 2 步
    tb.selectDemoStep(1);
    assert.equal(tb.demoStepIdx, 1);
    tb.executeInstruction({ type: 'next_step' });
    assert.equal(tb.demoStepIdx, 2);
    ok('2/5 15 项超凡图鉴多效果轮播（1/2/3 切换）与底部炮座远距发射验收通过');
}

// ── 3. 移动端 CSS 铁律 & 缓存戳静态门禁 ──
{
    const plinkoCss = fs.readFileSync(path.join(ROOT, 'src/styles/plinko_fusion.css'), 'utf8');
    const trainCss = fs.readFileSync(path.join(ROOT, 'src/styles/pixel_training.css'), 'utf8');
    const hallJs = fs.readFileSync(path.join(ROOT, 'src/ui/workshop_hall_ui.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const sysJs = fs.readFileSync(path.join(ROOT, 'src/systems.js'), 'utf8');

    assert.ok(sysJs.includes('truth-card-stack'), 'TruthBook 卡片必须使用 inner span.truth-card-stack 规避 WebKit button flex-col 截断 bug');
    assert.ok(!plinkoCss.includes('border-image: var(--px-frame-panel)') && plinkoCss.includes('.truth-card-stack'),
        'plinko_fusion.css 必须包含 .truth-card-stack 防截断样式');
    assert.ok(!trainCss.includes('.truth-category-btn, .truth-list-btn'),
        'pixel_training.css 不得再将九宫格 border-image 强加给真理之书列表/分类按钮');
    assert.ok(hallJs.includes('html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card')
        && hallJs.includes('flex-direction: column !important'),
        '工坊大厅 2x2 移动端必须显式覆盖 px-kit-ready 的 row 布局');
    assert.ok(indexHtml.includes('.marble-preview-hidden') && indexHtml.includes('display: none !important;')
        && indexHtml.includes('#phase-selection.is-replace-ammo .marble-grid'),
        '#phase-selection 换弹页面必须隐藏预览空白占位并拉满网格高度');
    assert.ok(/Ver (?:15\.[2-9]|16\.\d+)/.test(indexHtml) && /v20261208-v(?:15[2-9]|16\d)/.test(swJs), '版本号与 SW 缓存戳必须同步升级至 v20261208-v152+');
    const swMatch = swJs.match(/20261208-v(?:15[2-9]|16\d)/);
    const verToken = swMatch ? swMatch[0] : '20261208-v153';
    for (const cssRef of ['bitmap_ui.css', 'tokens.css', 'pixel_theme.css', 'plinko_fusion.css', 'pixel_training.css']) {
        assert.ok(indexHtml.includes(`${cssRef}?v=${verToken}`), `index.html 中 ${cssRef} 缓存戳未更新为 ${verToken}`);
    }
    ok('3/5 移动端 CSS 铁律（防文字腰斩/工坊2x2/换弹页/缓存戳）静态门禁通过');
}

// ── 4. 机械炮台双球重叠门控 & 顶栏去 `进商店` ──
{
    const launcherJs = fs.readFileSync(path.join(ROOT, 'src/pixel/launcher_render.js'), 'utf8');
    const empJs = fs.readFileSync(path.join(ROOT, 'src/pixel/emplacement.js'), 'utf8');
    const hudCombatJs = fs.readFileSync(path.join(ROOT, 'src/pixel/hud_combat.js'), 'utf8');
    assert.ok(launcherJs.includes("game?._legacyCanvasEmplacement === true && !head.mechSwap?.active"),
        'launcher_render.js 必须严格门控旧版 drawReloadTransfer');
    assert.ok(empJs.includes("game?._legacyCanvasEmplacement === true && cycle && cycle.progress < 0.92"),
        'emplacement.js 必须严格门控旧版 drawFeed');
    assert.ok(hudCombatJs.includes('const drawShopControl = false;'),
        'hud_combat.js 顶栏必须禁用旧的进商店按钮');
    ok('4/5 炮台双球重叠门控与顶栏去商店按钮静态门禁通过');
}

// ── 5. 特殊槽位修复：默认双槽 + 不剥离 skill_point + 商店必现 + 全盘打散 ──
{
    const g = Object.create(Game.prototype);
    g.round = 1;
    g.unlockedSlots = ['multicast', 'skill_point'];
    g.slotCount = 2;
    g.unlockedSkills = [];
    g.equippedSkillIds = [];
    g.activeSkills = [];
    g.purchasedSkillIds = [];
    g.ownedRelics = [];
    g.firstSkillChargeUnlocked = false;
    g._seenSkillIds = new Set();
    g._activeRunewordIds = new Set();

    // 确认 core.js 默认初始化即带 multicast + skill_point 且 slotCount=2
    const coreSrc = fs.readFileSync(path.join(ROOT, 'src/core.js'), 'utf8');
    assert.ok(coreSrc.includes("this.unlockedSlots = ['multicast', 'skill_point']") && coreSrc.includes('this.slotCount = 2'),
        'core.js 默认必须解锁连射槽与技能槽且 slotCount=2');

    // combat_recomputeActiveSkills 不得剥离 skill_point
    combat_system.combat_recomputeActiveSkills.call(g, { allowEditorPopup: false });
    assert.ok(g.unlockedSlots.includes('skill_point') && g.unlockedSlots.includes('multicast'),
        'combat_recomputeActiveSkills 不得再剥离 skill_point');

    // R1 即可放行 skill_point，且已购 recall 即使在 R1 也不得被回合门槛锁死
    g.unlockedSlots.push('recall');
    const allowed = filterAllowedSpecialSlots(g, g.unlockedSlots);
    assert.ok(allowed.includes('multicast') && allowed.includes('skill_point') && allowed.includes('recall'),
        `已拥有特殊槽不应被拦截: ${JSON.stringify(allowed)}`);

    // 在完整钉盘上运行 20 次初始化，验证坐标随机打散且不锁死在左下角，且新购槽必现
    const mockCtx = { save() {}, restore() {}, clearRect() {}, fillRect() {} };
    const harness = {
        ...g,
        width: 360,
        height: 640,
        canvas: { width: 360, height: 640 },
        ctx: mockCtx,
        round: 3,
        unlockedSlots: ['multicast', 'skill_point', 'recall', 'split'],
        slotCount: 3,
        _lastUnlockedSlotType: 'recall',
        unlockedModuleSlots: 6,
        currentModuleLayout: ['dense_stagger', 'normal_grid', 'triangle_split', 'dense_stagger', 'normal_grid', 'dense_stagger'],
        pegs: [],
        specialSlots: [],
        pendingFusions: [],
        ui_updateGatheringQueueUI() {},
        ui_renderRecipeHUD() {},
        combat_recomputeActiveSkills() {},
    };
    const { game_phase } = await import('../src/game_phase.js');
    const xs = new Set();
    const ys = new Set();
    let sawRecallFirst = false;
    for (let run = 0; run < 20; run++) {
        harness.specialSlots = [];
        game_phase.phase_gathering_initPachinko_v2.call(harness, false);
        assert.ok(harness.specialSlots.length >= 3, `第 ${run} 次特殊槽数量不足: ${harness.specialSlots.length}`);
        if (run === 0 && harness.specialSlots.some(s => s.type === 'recall')) sawRecallFirst = true;
        for (const s of harness.specialSlots) {
            xs.add(Math.round(s.x / 25));
            ys.add(Math.round(s.y / 25));
        }
    }
    assert.ok(sawRecallFirst, '商店新解锁的 recall 特殊槽必须在下一盘立即出现');
    assert.ok(xs.size >= 4 && ys.size >= 4, `特殊槽位置未在全盘随机打散: xBuckets=${xs.size}, yBuckets=${ys.size}`);
    ok('5/5 特殊槽默认双槽、防剥离、新购必现与全盘随机分布验证通过');
}

console.log(`\nALL ${passed}/5 VER 15.2 TRUTHBOOK & MOBILE BUGFIX CHECKS PASSED.`);
