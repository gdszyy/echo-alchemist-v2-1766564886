/**
 * V15.4 钉盘机构几何验收
 *
 * 纯几何层校验，不跑物理：
 *  - 5 件 P0 机构在 390×844 与 375×667 下，任意两实心构件间隙 ∈ {0（熔接）} ∪ [15.8, ∞)；
 *  - 每个机构线段至少一端熔接到所在格边（不允许 0 < 距墙 < 15.8 的窄缝）；
 *  - 多格机构（落靶阵列 2×1）恰好覆盖 2 个格位，格位矩形互不重叠且不越界；
 *  - 机构槽位落在自己的构件开口内、半径不超出格位；
 *  - 连击胶囊 263/38/104/14（390×844）与 241/38/104/14（375×667），不与模块区/底栏重叠；
 *  - 机构配色不占用资源钉调色板（静态扫描）。
 */

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

const noop = () => {};
globalThis.window = globalThis;
globalThis.document = globalThis.document || {
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, classList: { add: noop, remove: noop } }),
};
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem: noop };

const { CONFIG } = await import('../src/config.js');
const {
    MODULE_DEFS, buildModuleEntities, calcModuleSlotRect, createModuleInstance,
    getModuleSpan, getCoveredSlots,
} = await import('../src/pinboard_modules.js');
const { MECH_KINDS, calcPinballComboChipRect } = await import('../src/pinball_mechanisms.js');

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, message) {
    if (condition) { passed += 1; return true; }
    failed += 1;
    failures.push(message);
    console.log(`  x ${message}`);
    return false;
}
function section(title) { console.log(`\n[${title}]`); }

const MIN_GAP = 15.8;
const P0_MODULES = [
    'pop_bumper_module',
    'slingshot_left_module',
    'slingshot_right_module',
    'spinner_gate_module',
    'kickout_infusion_module',
    'drop_target_bank_module',
];
const RESOLUTIONS = [[390, 844], [375, 667]];

function pointSegmentDistance(p, seg) {
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0) return Math.hypot(p.x - seg.x1, p.y - seg.y1);
    let t = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (seg.x1 + dx * t), p.y - (seg.y1 + dy * t));
}

function segmentSegmentDistance(a, b) {
    // 相交 → 0
    const d1 = cross(a, b.x1, b.y1);
    const d2 = cross(a, b.x2, b.y2);
    const d3 = cross(b, a.x1, a.y1);
    const d4 = cross(b, a.x2, a.y2);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
    return Math.min(
        pointSegmentDistance({ x: a.x1, y: a.y1 }, b),
        pointSegmentDistance({ x: a.x2, y: a.y2 }, b),
        pointSegmentDistance({ x: b.x1, y: b.y1 }, a),
        pointSegmentDistance({ x: b.x2, y: b.y2 }, a),
    );
}

function cross(seg, px, py) {
    return (seg.x2 - seg.x1) * (py - seg.y1) - (seg.y2 - seg.y1) * (px - seg.x1);
}

const halfPad = peg => (peg.shape === 'barrier'
    ? (Number(peg.thickness) || 8.5) / 2
    : (Number(peg.radius) || 4));

function solidGap(a, b) {
    const ta = halfPad(a);
    const tb = halfPad(b);
    if (a.shape === 'barrier' && b.shape === 'barrier') {
        return segmentSegmentDistance(a.segment, b.segment) - ta - tb;
    }
    if (a.shape === 'barrier') return pointSegmentDistance(b.pos, a.segment) - ta - tb;
    if (b.shape === 'barrier') return pointSegmentDistance(a.pos, b.segment) - ta - tb;
    return Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) - ta - tb;
}

function buildIn(moduleId, [w, h], slotIdx = 0, cfg = CONFIG.gameplay) {
    const span = getModuleSpan(moduleId);
    const rect = calcModuleSlotRect(slotIdx, w, h, cfg, span);
    const entry = createModuleInstance(moduleId);
    const built = buildModuleEntities(entry, rect.x, rect.y, rect.w, rect.h, {}, slotIdx);
    return { rect, span, entry, built };
}

// ==================== G1 净通道不变量 ====================
section('G1 构件间隙 ∈ {0} ∪ [15.8, ∞)');
for (const res of RESOLUTIONS) {
    for (const id of P0_MODULES) {
        const { rect, built } = buildIn(id, res);
        const solids = built.pegs.filter(p => p && p.pos);
        check(solids.length >= 2, `G1 ${id}@${res[0]} 有可检构件（${solids.length}）`);
        for (let i = 0; i < solids.length; i++) {
            for (let j = i + 1; j < solids.length; j++) {
                const gap = solidGap(solids[i], solids[j]);
                check(gap <= 0.001 || gap >= MIN_GAP - 0.001,
                    `G1 ${id}@${res[0]} 构件 ${i}-${j} 间隙 ${gap.toFixed(2)} 非法`);
            }
        }
        check(rect.x >= 0 && rect.x + rect.w <= res[0], `G1 ${id}@${res[0]} 格位横向不出界`);
        check(rect.y >= (CONFIG.gameplay.moduleAreaTopY || 60) - 0.001, `G1 ${id}@${res[0]} 格位不越过模块区顶`);
    }
}

// ==================== G2 贴墙熔接 ====================
section('G2 线段离墙 0 或 ≥15.8');
let fusedCount = 0;
for (const res of RESOLUTIONS) {
    for (const id of P0_MODULES) {
        const { rect, built } = buildIn(id, res);
        for (const peg of built.pegs) {
            if (!peg || peg.shape !== 'barrier' || !peg.segment) continue;
            const pad = halfPad(peg);
            const xs = [peg.segment.x1, peg.segment.x2];
            for (const wallX of [rect.x, rect.x + rect.w]) {
                const gap = Math.min(...xs.map(x => Math.abs(x - wallX))) - pad;
                if (gap <= 0.001) fusedCount += 1;
                check(gap <= 0.001 || gap >= MIN_GAP - 0.001,
                    `G2 ${id}@${res[0]} 距墙 ${gap.toFixed(2)}px 非法`);
            }
        }
    }
}
check(fusedCount >= 10, `G2 至少 10 处线段熔接格边（${fusedCount}）`);

// ==================== G3 格位铺排 ====================
section('G3 15 格铺排 / 2×1 覆盖');
for (const res of RESOLUTIONS) {
    const [w, h] = res;
    const cfg = CONFIG.gameplay;
    const cols = cfg.moduleCols || 4;
    const rows = cfg.moduleRows || 3;
    const rects = [];
    for (let i = 0; i < cols * rows; i++) rects.push({ idx: i, rect: calcModuleSlotRect(i, w, h, cfg, null) });
    let overlaps = 0;
    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i].rect;
            const b = rects[j].rect;
            if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01
                && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) overlaps += 1;
        }
    }
    check(overlaps === 0, `G3 ${w}x${h} 15 格互不重叠（overlaps=${overlaps}）`);
    const spanRect = calcModuleSlotRect(5, w, h, cfg, getModuleSpan('drop_target_bank_module'));
    const single = calcModuleSlotRect(5, w, h, cfg, null);
    const next = calcModuleSlotRect(6, w, h, cfg, null);
    check(Math.abs(spanRect.w - (next.x + next.w - single.x)) < 0.01,
        `G3 ${w}x${h} 落靶阵列横跨 2 格（${spanRect.w.toFixed(2)}）`);
    check(spanRect.x <= single.x + 0.01 && spanRect.x + spanRect.w >= next.x + next.w - 0.01,
        `G3 ${w}x${h} 落靶阵列格位覆盖 5+6`);
    // 2×1 机构必须整块落在网格内：第 4 列放不下
    const covered = getCoveredSlots(5, { cols: 2, rows: 1 }, cols, rows);
    check(Array.isArray(covered) && covered.length === 2, 'G3 覆盖格计算返回 2 格');
    check(getCoveredSlots(cols - 1, { cols: 2, rows: 1 }, cols, rows) === null,
        'G3 2 格机构不能贴右边界锚定');
}

// ==================== G4 机构槽位 ====================
section('G4 槽位落在开口内 / 锚点回避');
for (const res of RESOLUTIONS) {
    for (const id of P0_MODULES) {
        const { rect, built } = buildIn(id, res);
        const slots = built.specialSlots || [];
        if (id === 'spinner_gate_module') {
            const sp = slots.find(s => s.type === 'spinner');
            check(!!sp, `G4 spinner_gate_module@${res[0]} 有 spinner 槽`);
            if (sp) {
                const seg = { x1: sp.x, y1: sp.y, x2: sp.x2, y2: sp.y2 };
                check(seg.x1 >= rect.x - 0.01 && seg.x2 <= rect.x + rect.w + 0.01,
                    `G4 spinner 槽落在格位内`);
                const rails = built.pegs.filter(p => p.shape === 'barrier');
                // 触发线正好横跨两立轨的开口（端点盖在轨端上），开口净宽须 ≥15.8
                const railEnds = rails.flatMap(p => [{ x: p.segment.x1, y: p.segment.y1 }, { x: p.segment.x2, y: p.segment.y2 }]);
                const nearA = Math.min(...railEnds.map(e => Math.hypot(e.x - seg.x1, e.y - seg.y1)));
                const nearB = Math.min(...railEnds.map(e => Math.hypot(e.x - seg.x2, e.y - seg.y2)));
                check(nearA <= 0.51 && nearB <= 0.51,
                    `G4 spinner 触发线两端盖在轨端上（${nearA.toFixed(2)}/${nearB.toFixed(2)}）`);
                check(rails.length === 2, `G4 spinner 两侧漏斗立轨（${rails.length}）`);
                if (rails.length === 2) {
                    const mouth = segmentSegmentDistance(rails[0].segment, rails[1].segment) - 2 * halfPad(rails[0]);
                    check(mouth >= MIN_GAP, `G4 spinner 开口净宽 ${mouth.toFixed(2)} ≥ 15.8`);
                }
            }
        }
        if (id === 'kickout_infusion_module') {
            const ko = slots.find(s => s.type === 'kickout');
            check(!!ko, `G4 kickout_infusion_module@${res[0]} 有 kickout 槽`);
            const posts = built.pegs.filter(p => p.mech && p.mech.kind === 'post');
            check(posts.length === 2, `G4 kickout 两侧立柱（${posts.length}）`);
            if (ko && posts.length === 2) {
                const mid = { x: (ko.x + ko.x2) / 2, y: (ko.y + ko.y2) / 2 };
                const nearest = Math.min(...posts.map(p => Math.hypot(p.pos.x - mid.x, p.pos.y - mid.y)));
                check(nearest > 8, `G4 kickout 捕获点在两柱之间（${nearest.toFixed(2)}）`);
            }
        }
        if (id === 'drop_target_bank_module') {
            const jackpot = slots.find(s => s.type === 'jackpot');
            check(!!jackpot && jackpot._pinballArmed === false, `G4 大奖槽默认未点亮`);
            const targets = built.pegs.filter(p => p.mech && p.mech.kind === 'drop_target');
            check(targets.length === 3, `G4 落靶 3 块（${targets.length}）`);
            check(targets.every(t => t.mech.idx >= 0 && t.mech.idx < 3), 'G4 落靶索引 0..2');
            check(new Set(targets.map(t => t.mech.idx)).size === 3, 'G4 落靶索引唯一');
            const gates = built.pegs.filter(p => p.mech && p.mech.kind === 'post');
            check(gates.length === 2, `G4 落靶两侧导板（${gates.length}）`);
            if (jackpot && gates.length === 2) {
                const jm = { x: (jackpot.x + jackpot.x2) / 2, y: (jackpot.y + jackpot.y2) / 2 };
                const d = Math.min(...gates.map(g => pointSegmentDistance(jm, g.segment)));
                check(d >= 15.8, `G4 大奖槽与导板净距 ${d.toFixed(2)}`);
            }
        }
        if (id === 'pop_bumper_module') {
            const bumper = built.pegs.find(p => p.mech && p.mech.kind === 'bumper');
            check(!!bumper && bumper.radius >= 9, `G4 电磁蘑菇半径 ≥9（${bumper?.radius}）`);
        }
        if (id.startsWith('slingshot_')) {
            const sling = built.pegs.find(p => p.mech && p.mech.kind === 'sling');
            check(!!sling && sling.mech.faceNormal && Number.isFinite(sling.mech.faceNormal.x),
                `G4 ${id}@${res[0]} 弹射面法线有效`);
            if (sling) {
                const inward = id.endsWith('left_module') ? sling.mech.faceNormal.x > 0 : sling.mech.faceNormal.x < 0;
                check(inward, `G4 ${id}@${res[0]} 法线朝盘内`);
            }
        }
    }
}

// ==================== G5 机构元数据 ====================
section('G5 机构构件元数据');
for (const id of P0_MODULES) {
    const def = MODULE_DEFS[id];
    check(!!def && def.mech === true && def.tier === 'P0', `G5 ${id} 标记 mech/P0`);
    check(!!def && def.rarity && def.rarity !== 'common', `G5 ${id} 稀有度非 common（${def?.rarity}）`);
    check(!!def && Number(def.price) > 0, `G5 ${id} 有价格`);
    const { built } = buildIn(id, RESOLUTIONS[0]);
    const mechs = built.pegs.filter(p => p.type === 'mech');
    check(mechs.length >= 1, `G5 ${id} 至少 1 个机构构件`);
    check(mechs.every(p => p.mech && MECH_KINDS.includes(p.mech.kind)),
        `G5 ${id} 机构 kind ∈ MECH_KINDS`);
    check(mechs.every(p => typeof p.mech.moduleUid === 'string' && p.mech.moduleUid.length > 0),
        `G5 ${id} 机构构件绑定 moduleUid`);
    check(mechs.every(p => !p.mech.down || p.mech.kind === 'drop_target'),
        `G5 ${id} 只有落靶带 down 语义`);
}

// ==================== G6 连击胶囊 ====================
section('G6 连击胶囊尺寸与避让');
{
    const chip = calcPinballComboChipRect(390);
    check(chip.x === 263 && chip.y === 38 && chip.w === 104 && chip.h === 14,
        `G6 390×844 胶囊 263/38/104/14（${chip.x}/${chip.y}/${chip.w}/${chip.h}）`);
    const chip375 = calcPinballComboChipRect(375);
    check(chip375.x === 248 && chip375.w === 104, `G6 375×667 胶囊右对齐（x=${chip375.x}）`);
    for (const [w, h] of RESOLUTIONS) {
        const c = calcPinballComboChipRect(w);
        const topY = CONFIG.gameplay.moduleAreaTopY || 60;
        check(c.y + c.h <= topY, `G6 ${w} 胶囊不侵入模块区（${c.y + c.h} ≤ ${topY}）`);
        check(c.x >= 0 && c.x + c.w <= w - 20, `G6 ${w} 胶囊不贴右墙`);
        check(c.bar && c.bar.w > 0 && c.bar.w <= c.w, `G6 ${w} 进度条在胶囊内`);
        check(h > 0, `G6 ${w} 分辨率有效`);
    }
}

// ==================== G7 配色不串台 ====================
section('G7 机构配色不占用资源钉调色板');
{
    const src = fs.readFileSync(path.join(root, 'src/pinball_mechanisms.js'), 'utf8');
    for (const banned of ['#67e8f9', '#facc15', '#f0abfc', '#e879f9', '#f59e0b']) {
        check(!src.includes(banned), `G7 pinball_mechanisms.js 不使用资源钉色 ${banned}`);
    }
    const modulesSrc = fs.readFileSync(path.join(root, 'src/pinboard_modules.js'), 'utf8');
    const mechBlock = modulesSrc.slice(modulesSrc.indexOf('V15.4 P0'), modulesSrc.indexOf('RETIRED_MODULE_IDS'));
    check(mechBlock.length > 0, 'G7 机构段落在源码中');
    for (const banned of ['#67e8f9', '#facc15', '#f0abfc', '#e879f9']) {
        check(!mechBlock.includes(banned), `G7 机构定义不使用资源钉色 ${banned}`);
    }
    const entitiesSrc = fs.readFileSync(path.join(root, 'src/entities.js'), 'utf8');
    check(/#b8863b/.test(entitiesSrc), 'G7 机构钉使用黄铜色 #b8863b');
    check(/#2a2233/.test(entitiesSrc), 'G7 落靶倒下的暗色 #2a2233');
}

console.log(`\nResult: ${passed}/${passed + failed} passed`);
if (failed > 0) {
    console.log('Failures:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
}
console.log('GEO_OK');
