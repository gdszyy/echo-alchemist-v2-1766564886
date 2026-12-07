/**
 * tests/validate_v151_workshop_scenes.mjs — Ver 15.1 工坊内部场景化与暗黑炼金背景装饰专项验收
 *
 * 覆盖验收项：
 *  1. 分馏研磨仪（src/ui/gacha_ceremony.js）：
 *     - 导出并接入 drawFractionatorWorkshopBackdrop（拱形暗石砖墙/拱券石、黄铜铆钉管/法兰/气压表联动转速、
 *       幽绿/琥珀壁龛烧瓶+上升气泡、左右暖金提灯、星图圆阵、柔和蒸汽缕）；
 *     - 无头 mock Canvas 下普通态 / 低速态 / perfQualityLevel='low' 态零报错、足量绘制、WeakMap 渐变零逐帧分配、
 *       低配显著降级、气压表针随 drumOmega 变化；
 *     - 零回归：保留 drawWinChuteIcon / drawPadlockIcon / expressBypassCount / gateReleasedBeforeFull /
 *       出货口距离感应发光 / 5 档统一金属弹珠 / 零 "出货↓" 文案 + 200 局物理模拟 0 卡珠 0 越界、密道 4%~22%。
 *  2. 炼金倍率熔炉（src/ui/plinko_fusion_ui.js）：
 *     - 导出并接入 drawForgeWorkshopBackdrop（烟熏暗红石砌拱膛、铆钉青铜排烟罩、锻铁链条/吊钩/黄铜温度表、
 *       左右壁架剪影坩埚/鼓风箱/铁钳、12 槽下方炭火炉床常态暗橙 vs Fever 金紫烈焰脉冲、火星微粒 <=14 且 low 关闭）；
 *     - 无头 mock Canvas 下普通态 / Fever 态 / perfQualityLevel='low' 态零报错、足量绘制、WeakMap 渐变零逐帧分配、
 *       Fever 金紫脉冲显式切换、low 态自动降级关闭火星与火焰；
 *     - 零回归：保留双通道 Fever 进度条、加成游标、多弹珠投料 selectedDonorIds、3D 进化慢动作与统一金属弹珠绘制。
 *  3. 锻铁台与三仪殿协同契约（若 workshop_hall_ui.js 已落盘）：
 *     - 校验 workshop_hall_ui.js 包含 grind / fusion / rune_forge 且代码不含 counter_rune；
 *     - 校验 rune_anvil_ui.js 保持 drawAnvilScene 且不含 "L1" 贴字。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// 无头环境最小 DOM 桩（确保导入前端 UI 模块零报错）
if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: (fn) => setTimeout(fn, 16),
        cancelAnimationFrame: (id) => clearTimeout(id),
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
}
if (typeof globalThis.document === 'undefined') {
    const mkEl = () => ({
        style: {},
        dataset: {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild() {},
        removeChild() {},
        remove() {},
        insertBefore() {},
        setAttribute() {},
        getAttribute() { return null; },
        addEventListener() {},
        removeEventListener() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getBoundingClientRect() { return { left: 0, top: 0, right: 375, bottom: 667, width: 375, height: 667 }; },
        getContext() { return null; },
    });
    globalThis.document = {
        documentElement: mkEl(),
        head: mkEl(),
        body: mkEl(),
        getElementById() { return null; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        createElement() { return mkEl(); },
        addEventListener() {},
        removeEventListener() {},
    };
}

function makeRng(seed = 151151) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function createMockCanvasContext(width = 340, height = 920) {
    const stats = {
        totalCalls: 0,
        paintCalls: 0,
        arcCalls: 0,
        ellipseCalls: 0,
        lineToCalls: 0,
        rectCalls: 0,
        gradientAllocs: 0,
        fillStyles: [],
        strokeStyles: [],
        lineSegments: [],
    };
    let lastMove = null;
    const state = {
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        globalAlpha: 1,
        shadowColor: 'transparent',
        shadowBlur: 0,
        font: '12px sans-serif',
        textAlign: 'left',
        textBaseline: 'alphabetic',
    };

    const mkGrad = (kind) => {
        stats.gradientAllocs++;
        const stops = [];
        return {
            kind,
            stops,
            addColorStop(offset, color) {
                stops.push({ offset, color });
            },
        };
    };

    const ctx = {
        canvas: { width, height },
        get fillStyle() { return state.fillStyle; },
        set fillStyle(v) {
            state.fillStyle = v;
            if (typeof v === 'string') stats.fillStyles.push(v);
        },
        get strokeStyle() { return state.strokeStyle; },
        set strokeStyle(v) {
            state.strokeStyle = v;
            if (typeof v === 'string') stats.strokeStyles.push(v);
        },
        get lineWidth() { return state.lineWidth; },
        set lineWidth(v) { state.lineWidth = v; },
        get lineCap() { return state.lineCap; },
        set lineCap(v) { state.lineCap = v; },
        get lineJoin() { return state.lineJoin; },
        set lineJoin(v) { state.lineJoin = v; },
        get globalAlpha() { return state.globalAlpha; },
        set globalAlpha(v) { state.globalAlpha = v; },
        get shadowColor() { return state.shadowColor; },
        set shadowColor(v) { state.shadowColor = v; },
        get shadowBlur() { return state.shadowBlur; },
        set shadowBlur(v) { state.shadowBlur = v; },
        get font() { return state.font; },
        set font(v) { state.font = v; },
        get textAlign() { return state.textAlign; },
        set textAlign(v) { state.textAlign = v; },
        get textBaseline() { return state.textBaseline; },
        set textBaseline(v) { state.textBaseline = v; },

        save() { stats.totalCalls++; },
        restore() { stats.totalCalls++; },
        translate() { stats.totalCalls++; },
        scale() { stats.totalCalls++; },
        rotate() { stats.totalCalls++; },
        clip() { stats.totalCalls++; },
        beginPath() { stats.totalCalls++; lastMove = null; },
        closePath() { stats.totalCalls++; },
        moveTo(x, y) { stats.totalCalls++; lastMove = [x, y]; },
        lineTo(x, y) {
            stats.totalCalls++;
            stats.lineToCalls++;
            if (lastMove) stats.lineSegments.push([lastMove[0], lastMove[1], x, y, state.strokeStyle]);
            lastMove = [x, y];
        },
        quadraticCurveTo() { stats.totalCalls++; },
        bezierCurveTo() { stats.totalCalls++; },
        rect() { stats.totalCalls++; stats.rectCalls++; },
        roundRect() { stats.totalCalls++; stats.rectCalls++; },
        arc() { stats.totalCalls++; stats.arcCalls++; },
        ellipse() { stats.totalCalls++; stats.ellipseCalls++; },
        fill() { stats.totalCalls++; stats.paintCalls++; },
        stroke() { stats.totalCalls++; stats.paintCalls++; },
        fillRect() { stats.totalCalls++; stats.paintCalls++; stats.rectCalls++; },
        strokeRect() { stats.totalCalls++; stats.paintCalls++; stats.rectCalls++; },
        clearRect() { stats.totalCalls++; },
        setLineDash() { stats.totalCalls++; },
        fillText() { stats.totalCalls++; stats.paintCalls++; },
        strokeText() { stats.totalCalls++; stats.paintCalls++; },
        measureText(s) { return { width: String(s || '').length * 7 }; },
        drawImage() { stats.totalCalls++; stats.paintCalls++; },
        createLinearGradient() { return mkGrad('linear'); },
        createRadialGradient() { return mkGrad('radial'); },
    };
    const resetStats = () => {
        stats.totalCalls = 0;
        stats.paintCalls = 0;
        stats.arcCalls = 0;
        stats.ellipseCalls = 0;
        stats.lineToCalls = 0;
        stats.rectCalls = 0;
        stats.gradientAllocs = 0;
        stats.fillStyles.length = 0;
        stats.strokeStyles.length = 0;
        stats.lineSegments.length = 0;
    };
    stats.resetStats = resetStats;
    ctx.resetStats = resetStats;
    return { ctx, stats };
}

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

const gachaMod = await import('../src/ui/gacha_ceremony.js');
const plinkoUiMod = await import('../src/ui/plinko_fusion_ui.js');
const { createPlinkoPhysicsLayout } = await import('../src/plinko_fusion.js');

// ── 1. 分馏研磨仪背景装饰渲染（普通态 / 低速态 / 低配降级态 / 渐变缓存零逐帧分配） ──
{
    assert.equal(typeof gachaMod.drawFractionatorWorkshopBackdrop, 'function',
        'src/ui/gacha_ceremony.js 必须导出 drawFractionatorWorkshopBackdrop');

    // (a) 普通高精度态（活跃摇球转速 drumOmega=3.35）
    const { ctx, stats } = createMockCanvasContext(340, 920);
    gachaMod.drawFractionatorWorkshopBackdrop(ctx, {
        width: 340,
        height: 920,
        ts: 1200,
        drumOmega: 3.35,
        perfQualityLevel: 'high',
    });
    const highPaintCalls = stats.paintCalls;
    const highTotalCalls = stats.totalCalls;
    const firstFrameGrads = stats.gradientAllocs;
    const highNeedleSegs = stats.lineSegments.filter((seg) => seg[4] === '#d99b44');

    assert.ok(highTotalCalls >= 400, `分馏仪普通态背景应有充沛绘制指令（实测 total=${highTotalCalls}）`);
    assert.ok(highPaintCalls >= 200, `分馏仪普通态背景应有足量实体绘制调用（实测 paint=${highPaintCalls}）`);
    assert.ok(firstFrameGrads >= 4, `首帧应初始化并缓存关键背景渐变（实测 ${firstFrameGrads}）`);
    assert.ok(highNeedleSegs.length >= 2, `应绘制左右两枚复古气压表针（实测 ${highNeedleSegs.length}）`);

    // (b) 连续第 2..8 帧同 ctx 复绘：严禁每帧分配新渐变（WeakMap 命中 0 新增渐变！）
    stats.resetStats();
    for (let f = 0; f < 7; f++) {
        gachaMod.drawFractionatorWorkshopBackdrop(ctx, {
            width: 340,
            height: 920,
            ts: 1500 + f * 350,
            drumOmega: 3.35,
            perfQualityLevel: 'high',
        });
    }
    assert.equal(stats.gradientAllocs, 0, `分馏仪背景复绘 7 帧渐变新增分配必须为 0（实测 ${stats.gradientAllocs}）`);

    // (c) 气压表针随混汞摇球转速 drumOmega 变化（活跃态 3.35 vs 怠速态 0.35 线段端点不同）
    stats.resetStats();
    gachaMod.drawFractionatorWorkshopBackdrop(ctx, {
        width: 340,
        height: 920,
        ts: 1200,
        drumOmega: 0.35,
        perfQualityLevel: 'high',
    });
    const idleNeedleSegs = stats.lineSegments.filter((seg) => seg[4] === '#d99b44');
    assert.ok(idleNeedleSegs.length >= 2);
    const needleDelta = Math.hypot(
        highNeedleSegs[0][2] - idleNeedleSegs[0][2],
        highNeedleSegs[0][3] - idleNeedleSegs[0][3]
    );
    assert.ok(needleDelta > 3.0, `复古气压表针应随摇球转速显著摆动（实测端点位移 ${needleDelta.toFixed(2)}px）`);

    // (d) perfQualityLevel === 'low' 自动降级（跳过气泡/蒸汽/光晕/逐砖填充，保留石拱与铜管轮廓）
    stats.resetStats();
    gachaMod.drawFractionatorWorkshopBackdrop(ctx, {
        width: 340,
        height: 920,
        ts: 1200,
        drumOmega: 3.35,
        perfQualityLevel: 'low',
    });
    const lowPaintCalls = stats.paintCalls;
    const lowTotalCalls = stats.totalCalls;
    const lowSteamCalls = stats.ellipseCalls;
    assert.ok(lowPaintCalls >= 40, `low 降级态仍应保留石拱与铜管静态轮廓（实测 paint=${lowPaintCalls}）`);
    assert.ok(lowPaintCalls < highPaintCalls * 0.45,
        `low 降级态绘制调用应显著低于普通态（low=${lowPaintCalls} vs high=${highPaintCalls}）`);
    assert.equal(lowSteamCalls, 0, `low 降级态必须跳过蒸汽椭圆绘制（实测 ${lowSteamCalls}）`);

    ok(`1/6 分馏研磨仪实验室工坊背景校验通过（high=${highPaintCalls} paint/${highTotalCalls} ops, low=${lowPaintCalls} paint, 复绘0新渐变, 气压表针位移=${needleDelta.toFixed(2)}px）`);
}

// ── 2. 分馏研磨仪零回归（层级顺序 + 矢量 ICON + 无「出货↓」+ 200 局物理 0 卡珠 0 越界 + 密道 4%~22%） ──
{
    const gachaSrc = readText('src/ui/gacha_ceremony.js');
    assert.ok(gachaSrc.includes('drawWinChuteIcon') && gachaSrc.includes('drawPadlockIcon'),
        '分馏仪必须完整保留 drawWinChuteIcon 与 drawPadlockIcon');
    assert.ok(gachaSrc.includes('expressBypassCount') && gachaSrc.includes('gateReleasedBeforeFull'),
        '分馏仪必须完整保留 expressBypassCount 与 gateReleasedBeforeFull');
    assert.ok(gachaSrc.includes('drawChuteProximityInteriorGlow') && gachaSrc.includes('drawChuteProximityBeam'),
        '分馏仪必须完整保留 Ver 15.1 出货口距离感应发光');
    assert.ok(gachaSrc.includes('drawMetallicMarble'), '分馏仪必须完整保留 5 档统一金属弹珠渲染');
    assert.equal(gachaSrc.includes("'出货↓'") || gachaSrc.includes('"出货↓"'), false, '严禁出现「出货↓」文字');
    assert.equal(/游艺厅|抽奖机|摇奖机/.test(gachaSrc), false, '严禁残留非暗黑炼金游艺厅命名');

    // 验证层级顺序：drawFractionatorWorkshopBackdrop 在 bgGrad 之后、STAGE 1 摇球釜与弹珠之前
    const drawMachineIdx = gachaSrc.indexOf('const drawArcadeMachine');
    const bgIdx = gachaSrc.indexOf('ctx.fillStyle = bgGrad;', drawMachineIdx);
    const backdropCallIdx = gachaSrc.indexOf('drawFractionatorWorkshopBackdrop(ctx,', drawMachineIdx);
    const stage1Idx = gachaSrc.indexOf('STAGE 1:', drawMachineIdx);
    assert.ok(bgIdx > 0 && backdropCallIdx > bgIdx && stage1Idx > backdropCallIdx,
        'drawFractionatorWorkshopBackdrop 必须绘制在背景之上、机械主体与滚珠之下');

    // 200 局纯 2D 物理模拟回归
    let totalSurviving = 0;
    let totalExpress = 0;
    let stuckTotal = 0;
    let oobTotal = 0;
    let prematureGates = 0;
    for (let i = 0; i < 200; i++) {
        const res = gachaMod.simulateArcadeGachaRun({ round: 5 }, { candidateCount: 10, rng: makeRng(15100 + i) });
        stuckTotal += res.stuckCount;
        oobTotal += res.outOfBoundsCount;
        if (res.gateReleasedBeforeFull) prematureGates++;
        totalSurviving += Array.isArray(res.waterwheelSurvivors) ? res.waterwheelSurvivors.length : 0;
        totalExpress += res.expressBypassCount || 0;
    }
    const expressRate = totalExpress / Math.max(1, totalSurviving);
    assert.equal(stuckTotal, 0, `200 局物理模拟卡珠总数必须为 0（实测 ${stuckTotal}）`);
    assert.equal(oobTotal, 0, `200 局物理模拟越界总数必须为 0（实测 ${oobTotal}）`);
    assert.equal(prematureGates, 0, '200 局必须 100% 严格出齐再放行');
    assert.ok(expressRate >= 0.04 && expressRate <= 0.22,
        `密道物理触发率必须落在 4%~22%，实测 ${(expressRate * 100).toFixed(2)}%`);

    ok(`2/6 分馏研磨仪零回归通过（200局 0卡珠 0越界 0提前放行，密道触发率 ${(expressRate * 100).toFixed(2)}%）`);
}

// ── 3. 炼金熔炉锻造间背景装饰渲染（普通态 / Fever 金紫烈焰态 / 低配降级态 / 火星上限 <=14 / 渐变缓存） ──
{
    assert.equal(typeof plinkoUiMod.drawForgeWorkshopBackdrop, 'function',
        'src/ui/plinko_fusion_ui.js 必须导出 drawForgeWorkshopBackdrop');
    assert.ok(
        Number.isInteger(plinkoUiMod.FORGE_BACKDROP_MAX_EMBERS)
            && plinkoUiMod.FORGE_BACKDROP_MAX_EMBERS > 0
            && plinkoUiMod.FORGE_BACKDROP_MAX_EMBERS <= 14,
        `熔炉火星微粒上限必须 <= 14（实测 ${plinkoUiMod.FORGE_BACKDROP_MAX_EMBERS}）`
    );

    const W = 360;
    const H = 340;
    const layout = createPlinkoPhysicsLayout(W, H, { rows: 11, bucketCount: 12 });
    const { ctx, stats } = createMockCanvasContext(W, H);

    // (a) 普通暗橙余烬态
    plinkoUiMod.drawForgeWorkshopBackdrop(ctx, {
        width: W,
        height: H,
        layout,
        ts: 2400,
        feverActive: false,
        tilt: 0.2,
        perfQualityLevel: 'high',
    });
    const normalPaintCalls = stats.paintCalls;
    const normalTotalCalls = stats.totalCalls;
    const firstFrameGrads = stats.gradientAllocs;
    const hasWarmEmber = stats.fillStyles.some((c) => /234,\s*88,\s*12|#ea580c|#f59e0b/i.test(c));
    assert.ok(normalTotalCalls >= 300, `熔炉普通态背景应产生足量绘制指令（实测 total=${normalTotalCalls}）`);
    assert.ok(normalPaintCalls >= 150, `熔炉普通态背景应产生足量实体绘制（实测 paint=${normalPaintCalls}）`);
    assert.ok(firstFrameGrads >= 4, `首帧应初始化并缓存熔炉背景渐变（实测 ${firstFrameGrads}）`);
    assert.ok(hasWarmEmber, '普通态底部炉床与火星应呈暗橙/暖金余烬色调');

    // (b) 连续 7 帧复绘零新增渐变（WeakMap 缓存命中）
    stats.resetStats();
    for (let f = 0; f < 7; f++) {
        plinkoUiMod.drawForgeWorkshopBackdrop(ctx, {
            width: W,
            height: H,
            layout,
            ts: 2600 + f * 240,
            feverActive: f % 2 === 1,
            tilt: (f - 3) * 0.2,
            perfQualityLevel: 'high',
        });
    }
    assert.equal(stats.gradientAllocs, 0, `熔炉背景在普通/Fever 切换复绘期间渐变新增分配必须为 0（实测 ${stats.gradientAllocs}）`);

    // (c) Fever 狂热态：金紫烈焰脉冲切换 + 更丰富的火焰绘制
    stats.resetStats();
    plinkoUiMod.drawForgeWorkshopBackdrop(ctx, {
        width: W,
        height: H,
        layout,
        ts: 3100,
        feverActive: true,
        feverIntensity: 1,
        tilt: -0.35,
        perfQualityLevel: 'high',
    });
    const feverPaintCalls = stats.paintCalls;
    const hasGoldPurpleFlame = stats.fillStyles.some((c) => /253,\s*224,\s*71|#fde047/i.test(c))
        && stats.fillStyles.some((c) => /217,\s*70,\s*239|232,\s*121,\s*249|#e879f9/i.test(c));
    assert.ok(hasGoldPurpleFlame, 'Fever 狂热态炉床必须燃亮为金紫烈焰脉冲');
    assert.ok(feverPaintCalls > normalPaintCalls, `Fever 态应叠加金紫烈焰脉冲绘制（fever=${feverPaintCalls} vs normal=${normalPaintCalls}）`);

    // (d) perfQualityLevel === 'low' 自动降级：关闭火星微粒与火焰动画，显著降低绘制量
    stats.resetStats();
    plinkoUiMod.drawForgeWorkshopBackdrop(ctx, {
        width: W,
        height: H,
        layout,
        ts: 3100,
        feverActive: true,
        tilt: 0,
        perfQualityLevel: 'low',
    });
    const lowPaintCalls = stats.paintCalls;
    const lowEmberOrFlame = stats.fillStyles.some((c) => c === '#ea580c' || c === '#f59e0b' || c === '#e879f9');
    assert.ok(lowPaintCalls >= 40, `low 降级态仍应保留石拱/排烟罩/链条/壁架/炉床静态轮廓（实测 paint=${lowPaintCalls}）`);
    assert.ok(lowPaintCalls < normalPaintCalls * 0.45,
        `low 降级态绘制调用应显著低于普通态（low=${lowPaintCalls} vs normal=${normalPaintCalls}）`);
    assert.equal(lowEmberOrFlame, false, 'low 降级态必须关闭飘升火星微粒');

    ok(`3/6 炼金熔炉锻造间工坊背景校验通过（normal=${normalPaintCalls} paint, fever=${feverPaintCalls} paint 金紫脉冲, low=${lowPaintCalls} paint, 火星上限=${plinkoUiMod.FORGE_BACKDROP_MAX_EMBERS}<=14, 复绘0新渐变）`);
}

// ── 4. 炼金熔炉零回归（层级顺序 + Ver 15.1 Fever 双通道进度条/游标 + 多选投料 + 3D 进化 + 统一弹珠） ──
{
    const plinkoUiSrc = readText('src/ui/plinko_fusion_ui.js');
    assert.ok(plinkoUiSrc.includes('data-pf="fever-meter"') && plinkoUiSrc.includes('data-pf="fever-cursor"'),
        '熔炉必须保留 Ver 15.1 双通道 Fever 进度条与往返加成游标');
    assert.ok(plinkoUiSrc.includes('selectedDonorIds'), '熔炉必须保留多弹珠投料 selectedDonorIds');
    assert.ok(plinkoUiSrc.includes('project3D') && plinkoUiSrc.includes('evoBgTime'),
        '熔炉必须保留 3D 进化慢动作特写');
    assert.ok(plinkoUiSrc.includes('drawMetallicMarble'), '熔炉必须保留统一单引擎 5 档金属弹珠绘制');

    const drawFrameIdx = plinkoUiSrc.indexOf('const drawFrame =');
    const clearIdx = plinkoUiSrc.indexOf('ctx.clearRect(0, 0, W, H);', drawFrameIdx);
    const forgeBgIdx = plinkoUiSrc.indexOf('drawForgeWorkshopBackdrop(ctx,', drawFrameIdx);
    const pegsIdx = plinkoUiSrc.indexOf('layout.pegs.length', drawFrameIdx);
    assert.ok(clearIdx > 0 && forgeBgIdx > clearIdx && pegsIdx > forgeBgIdx,
        'drawForgeWorkshopBackdrop 必须绘制在清屏之后、前景圆钉/弹珠/12倍率槽之下');

    ok('4/6 炼金熔炉零回归校验通过（层级正确 + Fever 双通道/游标 + 多选投料 + 3D 进化 + 统一弹珠）');
}

// ── 5. 三仪殿工坊大厅（workshop_hall_ui.js）存在性协同校验 ──
{
    const hallPath = path.join(ROOT, 'src/ui/workshop_hall_ui.js');
    if (fs.existsSync(hallPath)) {
        const hallSrc = fs.readFileSync(hallPath, 'utf8');
        const hallCode = stripComments(hallSrc);
        assert.ok(hallCode.includes('grind') && hallCode.includes('fusion') && hallCode.includes('rune_forge'),
            'workshop_hall_ui.js 必须包含 grind / fusion / rune_forge 三座工坊仪器');
        assert.equal(/\bcounter_rune\b/.test(hallCode), false,
            'workshop_hall_ui.js 严禁保留旧 counter_rune 送破绽符文选项');
        ok('5/6 src/ui/workshop_hall_ui.js 已落盘：包含 grind / fusion / rune_forge 且零 counter_rune');
    } else {
        ok('5/6 src/ui/workshop_hall_ui.js 尚未由并行路落盘（跳过条件校验，落盘后自动启用）');
    }
}

// ── 6. 符文锻铁台工坊场景基础防回归校验 ──
{
    const anvilPath = path.join(ROOT, 'src/ui/rune_anvil_ui.js');
    assert.ok(fs.existsSync(anvilPath), 'src/ui/rune_anvil_ui.js 必须存在');
    const anvilCode = stripComments(fs.readFileSync(anvilPath, 'utf8'));
    assert.ok(anvilCode.includes('drawAnvilScene'), 'rune_anvil_ui.js 必须包含 drawAnvilScene 绘制入口');
    assert.equal(/["'`]L1["'`]/.test(anvilCode), false, 'rune_anvil_ui.js 严禁渲染 "L1" 贴字');
    ok('6/6 src/ui/rune_anvil_ui.js 基础防回归校验通过（drawAnvilScene 完好且零 "L1"）');
}

console.log(`\nALL ${passed}/6 VER 15.1 WORKSHOP SCENES CHECKS PASSED.`);
