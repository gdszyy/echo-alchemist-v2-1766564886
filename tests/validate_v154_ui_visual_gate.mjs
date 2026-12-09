/**
 * tests/validate_v154_ui_visual_gate.mjs — Ver 15.4 视觉 / 静态门禁
 *
 * 覆盖四组断言，任何一条失败即阻断发布：
 *  A. V15.1 十二条工程铁律的静态可验证部分（铁律 1–12 逐条落点）
 *  B. getCombatPlayfieldMetrics(390,844) / (375,667) 几何：格挡按钮 × 炮台 × 双导轨 × 战斗坞零重叠、
 *     parryZonePx = 120 / 92、按钮常驻 64×64 且入屏
 *  C. 调色板分工（B.4 / C.1 V6）：机构不占元素四色、敌弹不用元素色与黄铜、UI 强调不使用 #fbbf24
 *  D. 真理之书新增词条（铁律 12）：结构化编号规则、零大段密排、五机构 / 联动超频催化 / 晶化敌人全覆盖
 *
 * 用法：node tests/validate_v154_ui_visual_gate.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readIfExists = (rel) => {
    try { return read(rel); } catch { return ''; }
};

let passed = 0;
const failures = [];
function check(condition, message) {
    if (condition) { passed += 1; return true; }
    failures.push(message);
    console.log(`  x ${message}`);
    return false;
}

// 段内小计：切下一段前自动结算上一段，保证每条铁律都有可核的“N 项通过”证据
let _sectionTitle = '';
let _sectionPassed = 0;
let _sectionFailed = 0;
function flushSection() {
    if (!_sectionTitle) return;
    const okCount = passed - _sectionPassed;
    const failedCount = failures.length - _sectionFailed;
    console.log(`  ${failedCount === 0 ? '+' : 'x'} ${_sectionTitle}：${okCount} 项通过${failedCount ? ` / ${failedCount} 项失败` : ''}`);
    _sectionTitle = '';
}
function section(title) {
    flushSection();
    _sectionTitle = title;
    _sectionPassed = passed;
    _sectionFailed = failures.length;
    console.log(`\n[${title}]`);
}
function ok(msg) { check(true, msg); console.log(`  + ${msg}`); }

const MIN_CACHE_VER_NUM = 163;
const ELEMENT_COLORS = ['#67e8f9', '#fb923c', '#facc15', '#4ade80', '#2dd4bf'];
const MECH_FORBIDDEN = ['#67e8f9', '#facc15', '#f0abfc', '#e879f9', '#f59e0b'];
const MAGENTA_FAMILY = ['#f0abfc', '#e879f9', '#d946ef'];
const BRASS = '#b8863b';

const indexHtml = read('index.html');
const swJs = read('sw.js');
const systemsJs = read('src/systems.js');
const renderJs = read('src/render_system.js');
const audioJs = read('src/audio.js');
const hudJs = read('src/ui/hud.js');
const hudCombatJs = read('src/pixel/hud_combat.js');
const progressiveJs = read('src/ui/progressive_disclosure.js');
const emitterSrc = read('src/utils/emitter_geometry.js');
const cssText = `${read('src/styles/plinko_fusion.css')}\n${read('src/styles/pixel_theme.css')}`;

// ───────────────────────────── 工具 ─────────────────────────────

/** 切出 CSS 规则块（支持 @media 嵌套）：{ selector, body } */
function cssBlocks(css) {
    const out = [];
    const stack = [];
    let buf = '';
    for (const ch of css) {
        if (ch === '{') {
            stack.push(buf.trim());
            buf = '';
        } else if (ch === '}') {
            const selector = stack.pop() || '';
            if (selector && !selector.startsWith('@') && selector.length < 400) {
                out.push({ selector, body: buf });
            }
            buf = '';
        } else {
            buf += ch;
        }
    }
    return out;
}
const blocks = cssBlocks(cssText);

/** 按函数声明切块（含 export function / function / const x = (...) => ） */
function functionChunks(src) {
    const marks = [];
    const re = /(?:^|\n)[ \t]*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/g;
    let m;
    while ((m = re.exec(src))) marks.push({ name: m[1], index: m.index });
    const reArrow = /(?:^|\n)[ \t]*(?:export\s+)?const\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(/g;
    while ((m = reArrow.exec(src))) marks.push({ name: m[1], index: m.index });
    marks.sort((a, b) => a.index - b.index);
    return marks.map((mark, i) => ({
        name: mark.name,
        body: src.slice(mark.index, i + 1 < marks.length ? marks[i + 1].index : src.length),
    }));
}
const renderChunks = functionChunks(renderJs);

function chunkBody(name) {
    return (renderChunks.find(c => c.name === name) || {}).body || '';
}

/** 提取某个方法体（类/对象方法）：从 `name(...) {` 到括号配对的闭合（避免串联后续定义） */
function methodBody(src, name) {
    const re = new RegExp(`\\n[ \\t]*${name}\\s*\\([^)]*\\)\\s*\\{`);
    const m = re.exec(src);
    if (!m) return '';
    const open = m.index + m[0].length - 1;
    let depth = 0;
    for (let i = open; i < src.length; i++) {
        const ch = src[i];
        if (ch === '{') depth += 1;
        else if (ch === '}') {
            depth -= 1;
            if (depth === 0) return src.slice(m.index, i + 1);
        }
    }
    return src.slice(m.index);
}

function normRect(r) {
    if (!r) return null;
    const x = r.x ?? r.left;
    const y = r.y ?? r.top;
    const w = r.w ?? r.width ?? (Number.isFinite(r.right) ? r.right - x : undefined);
    const h = r.h ?? r.height ?? (Number.isFinite(r.bottom) ? r.bottom - y : undefined);
    if (![x, y, w, h].every(Number.isFinite)) return null;
    return { x, y, w, h, right: x + w, bottom: y + h, cx: x + w / 2, cy: y + h / 2 };
}
function overlapArea(a, b) {
    if (!a || !b) return Infinity;
    const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
}
function inBounds(r, W, H) {
    return r.x >= 0 && r.y >= 0 && r.right <= W && r.bottom <= H;
}
function numberAfter(body, prop) {
    const m = new RegExp(`${prop}\\s*:\\s*(-?[0-9.]+)px`).exec(body);
    return m ? Number(m[1]) : NaN;
}

// ═══════════════════════ A. 十二条铁律 ═══════════════════════

// ── 铁律 6：全站缓存戳与 sw.js 全局单调一致 ──
section('铁律 6 · 全站 ?v= 与 sw.js CACHE_VERSION 单一单调');
{
    const swVersion = /const CACHE_VERSION\s*=\s*'([^']+)'/.exec(swJs)?.[1] || '';
    const swMatch = /^v(20261208-v(\d+))$/.exec(swVersion);
    const stampValue = swMatch ? swMatch[1] : '';
    const verNum = swMatch ? Number(swMatch[2]) : 0;
    check(Boolean(swMatch) && verNum >= MIN_CACHE_VER_NUM, `sw.js CACHE_VERSION 必须 >= v20261208-v${MIN_CACHE_VER_NUM}（实测 ${swVersion || '缺失'}）`);
    check(!swJs.includes('v20261208-v153'), 'sw.js 不得残留 v20261208-v153');
    check(/Ver 1[67]\.\d+/.test(indexHtml), 'index.html 可见版本必须为 Ver 16.x / 17.x');
    check(/<title>[^<]*Ver 1[67]\.\d+<\/title>/.test(indexHtml), 'index.html <title> 必须为 Ver 16.x / 17.x');
    check(!/Ver 15\.3/.test(indexHtml), 'index.html 不得残留 Ver 15.3');

    const stamps = [...indexHtml.matchAll(/[?&]v=([^"'`)\s]+)/g)].map(m => m[1]);
    check(stamps.length >= 13, `index.html 本地缓存戳数量异常（实测 ${stamps.length}）`);
    const stale = stamps.filter(v => v !== stampValue);
    check(stale.length === 0, `index.html 存在非 ${stampValue} 的缓存戳: ${[...new Set(stale)].join(', ')}`);

    const localRefs = [...indexHtml.matchAll(/(?:href|src)="(src\/[^"]+\.(?:css|js))\?(?:v=([^"]*))?"/g)];
    check(localRefs.length >= 12, `index.html 本地 CSS/JS 引用数量异常（实测 ${localRefs.length}）`);
    const unStamped = localRefs.filter(r => r[2] !== stampValue).map(r => r[1]);
    check(unStamped.length === 0, `index.html 存在缺失或错误的本地 ?v= 戳: ${unStamped.slice(0, 6).join(', ')}`);

    // 铁律 6 禁用「无 /g 的单次校验」：缓存戳一律全量比对（本测试即全量）
    ok(`缓存戳全量比对：${stamps.length} 处 ?v= 与 ${localRefs.length} 处本地引用全部为 ${swVersion}`);
}

// ── 铁律 1：<button> 禁 flex-col，纵向内容包 span ──
section('铁律 1 · <button> 禁 flex-col 与 .truncate');
{
    const sources = [
        ['index.html', indexHtml],
        ['src/ui/hud.js', hudJs],
        ['src/ui/progressive_disclosure.js', progressiveJs],
    ];
    // 仅限 v15.4 新增 UI（mcd-* / parry / mech）；历史 meta 按钮由既有 px-kit 白名单管理
    const NEW_UI = /mcd-|parry|mech/i;
    let offenders = [];
    for (const [file, src] of sources) {
        for (const m of src.matchAll(/<button\b[^>]*>/g)) {
            if (!NEW_UI.test(m[0])) continue;
            if (/flex-col|truncate/.test(m[0])) offenders.push(`${file}: ${m[0].slice(0, 120)}`);
        }
    }
    check(offenders.length === 0, `发现新增 <button> 直接挂 flex-col/.truncate：\n      ${offenders.join('\n      ')}`);
    check(hudJs.includes('mcd-skill-stack'), '技能按钮必须使用内部 <span class="mcd-skill-stack"> 承载纵向布局');
    check(/<span[^>]*class="[^"]*mcd-skill-stack/.test(hudJs), '技能按钮纵向内容必须包裹在 span.mcd-skill-stack 内');

    // 铁律 1 的结构证明：button 本体不得竖排，竖向布局只能落在 .mcd-skill-stack
    const btnBlocks = blocks.filter(b => /^\.mcd-skill-btn\s*$|\.mcd-skill-btn[^.\w-]/.test(b.selector))
        .filter(b => !/:not|is-ready|:active/.test(b.selector));
    check(btnBlocks.length > 0, '必须存在 .mcd-skill-btn 基础规则块');
    check(btnBlocks.every(b => !/flex-direction:\s*column/.test(b.body)),
        '.mcd-skill-btn 本体不得 flex-direction: column（Law 1：必须下沉到 .mcd-skill-stack）');
    const stackBlocks = blocks.filter(b => /\.mcd-skill-stack/.test(b.selector));
    check(stackBlocks.length > 0, '必须存在 .mcd-skill-stack 规则块');
    check(stackBlocks.some(b => /display:\s*flex/.test(b.body) && /flex-direction:\s*column/.test(b.body)),
        '.mcd-skill-stack 必须承担 display:flex + flex-direction: column');
}

// ── 铁律 2/3/4/5：px-kit-ready 护盾、成对声明、display:none、窄屏锁定 ──
section('铁律 2/3/4/5 · px-kit-ready 护盾 · 前后景成对 · display:none · 窄屏锁定');
{
    const parryBlocks = blocks.filter(b => /parry/i.test(b.selector));
    check(parryBlocks.length > 0, '必须存在格挡按钮样式规则（selector 含 parry）');
    check(parryBlocks.some(b => /border-image:\s*none\s*!important/.test(b.body)),
        '格挡按钮必须显式 border-image: none !important（铁律 2 同级护盾）');
    check(parryBlocks.some(b => /box-sizing:\s*border-box/.test(b.body)),
        '格挡按钮必须 box-sizing: border-box（铁律 2）');

    const skillBlocks = blocks.filter(b => /mcd-skill-btn|#mobile-combat-dock button/.test(b.selector));
    check(skillBlocks.length > 0, '必须存在 .mcd-skill-btn / #mobile-combat-dock button 规则');
    check(skillBlocks.some(b => /border-image:\s*none\s*!important/.test(b.body)),
        '战斗坞按钮（#mobile-combat-dock button / .mcd-skill-btn）必须 border-image: none !important');
    const skillBase = blocks.filter(b => /^\.mcd-skill-btn\s*$|\.mcd-skill-btn[^.\w-]/.test(b.selector) && !/:/.test(b.selector));
    const skillMinHeights = skillBase.map(b => numberAfter(b.body, 'min-height')).filter(Number.isFinite);
    check(skillMinHeights.length > 0 && Math.max(...skillMinHeights) >= 44,
        `.mcd-skill-btn 最小高度必须 ≥44px（实测 ${skillMinHeights.join('/') || '无'}）`);

    const V154_UI = /parry|mcd-oc|oc-diamond|overclock|resonance|burst|mech|runeword|mutation|mcd-skill-stack/i;
    const activeBlocks = blocks.filter(b => /\.active/.test(b.selector) && V154_UI.test(b.selector));
    const pairedOffenders = activeBlocks.filter(b => /background\s*:/.test(b.body)
        && (!/color\s*:/.test(b.body) || !/border-image:\s*none\s*!important/.test(b.body)));
    check(pairedOffenders.length === 0,
        `新增 .active 规则存在只改 background 未成对声明 color + border-image：${pairedOffenders.slice(0, 3).map(b => b.selector).join(' | ')}`);

    const ocBlocks = blocks.filter(b => /oc-diamond|overclock|mcd-oc/i.test(b.selector));
    check(ocBlocks.length > 0, '必须存在超频菱形样式规则');
    check(ocBlocks.some(b => /display:\s*none\s*!important/.test(b.body)),
        '超频容器在 T0 必须 display: none !important（铁律 4，禁用 opacity:0 占位）');

    const burstBlocks = blocks.filter(b => /mcd-burst|resonance-burst|共鸣/i.test(b.selector));
    check(burstBlocks.length > 0, '必须存在共鸣爆发行样式规则（预留高度）');
    const burstHeights = burstBlocks
        .flatMap(b => [numberAfter(b.body, 'min-height'), numberAfter(b.body, 'height')])
        .filter(Number.isFinite);
    check(burstHeights.some(h => h >= 11), `共鸣爆发行必须预留 ≥11px 高度（实测 ${burstHeights.join('/') || '无'}）`);
    check(burstBlocks.some(b => /visibility:\s*hidden/.test(b.body)),
        '共鸣爆发行必须用 visibility 切换（保留占位、零跳变，铁律 4 明列例外）');

    // 铁律 5：v15.4 新增战斗坞卡片锁定最小高度，且不得被压缩
    const dockCards = blocks.filter(b => /\.mcd-skill-btn|mcd-parry-btn/i.test(b.selector));
    check(dockCards.some(b => {
        const h = numberAfter(b.body, 'min-height');
        return Number.isFinite(h) && h >= 44;
    }), 'v15.4 战斗坞卡片（技能按钮 / 格挡按钮）必须锁定 min-height ≥44px（铁律 5）');
    check(!dockCards.some(b => /flex:\s*1\s+1/.test(b.body)),
        'v15.4 战斗坞卡片不得使用可压缩 flex: 1 1（铁律 5：窄屏禁挤压）');
}

// ── 铁律 7/8：旧渲染单向门控 + 几何锚点跨层同源 ──
section('铁律 7/8 · 旧渲染门控 · 几何锚点同源');
{
    check(hudCombatJs.includes('const drawShopControl = false;'), '旧 drawShopControl 必须保持显式门控（铁律 7）');
    check(hudJs.includes('parryButtonRect'), '格挡按钮必须从 metrics.parryButtonRect 挂载（铁律 8）');
    check(/getCombatPlayfieldMetrics\s*\(/.test(hudJs), '战斗坞必须读取 getCombatPlayfieldMetrics（铁律 8）');
    check(/parryButtonRect/.test(emitterSrc),
        'getCombatPlayfieldMetrics 必须导出 parryButtonRect（铁律 8 单一事实源）');
    check(!/parry[\s\S]{0,160}?left\s*:\s*8[0-9]px/.test(hudJs),
        '格挡按钮不得手写 8x px 魔法左边距（铁律 8）');
}

// ── 铁律 9：废弃入口全链路拔除（10 个静态件退役） ──
section('铁律 9 · 10 个退役填充件（商店/卡包下架，定义保留）');
{
    const mod = await import('../src/pinboard_modules.js');
    const retired = mod.RETIRED_MODULE_IDS;
    check(Array.isArray(retired) && retired.length === 10, `RETIRED_MODULE_IDS 必须恰好 10 项（实测 ${retired?.length}）`);
    const missingDefs = retired.filter(id => !mod.MODULE_DEFS?.[id]);
    check(missingDefs.length === 0, `退役件定义不得删除（旧档需可读）：${missingDefs.join(', ')}`);
    const notFlagged = retired.filter(id => mod.MODULE_DEFS?.[id]?.retired !== true);
    check(notFlagged.length === 0, `退役件必须带 retired: true：${notFlagged.join(', ')}`);
}

// ── 铁律 10：核心状态单源 ──
section('铁律 10 · 核心状态单源与 v15.4 持久化字段');
{
    const coreSrc = read('src/core.js');
    check(/this\.unlockedSlots\s*=\s*\[[^\]]*'multicast'[^\]]*'skill_point'/.test(coreSrc),
        'unlockedSlots 默认基线必须含 multicast + skill_point（铁律 10）');

    const gameSrc = read('src/game_system.js');
    const saveKeys = [
        'pinballCrystalBank', 'crystalResonance', 'crystalResonancePinBank', 'crystalSilt',
        'skillOverclock', 'skillSynergyTierPeak',
    ];
    const missingSave = saveKeys.filter(k => !new RegExp(`\\b${k}\\b`).test(gameSrc));
    check(missingSave.length === 0, `存档必须包含 v15.4 单源字段：${missingSave.join(', ')}`);

    const saveSeg = gameSrc.slice(gameSrc.indexOf('pinballCrystalBank'), gameSrc.indexOf('pinballCrystalBank') + 1400);
    check(/pinballCrystalBank[\s\S]*0,\s*2/.test(saveSeg), 'pinballCrystalBank 存档钳制必须为 0–2');
    check(/crystalResonance[\s\S]*0,\s*12/.test(saveSeg), 'crystalResonance 存档钳制必须为 0–12');
    check(/skillSynergyTierPeak[\s\S]*0,\s*3/.test(saveSeg), 'skillSynergyTierPeak 存档钳制必须为 0–3');
    check((gameSrc.match(/crystalResonancePinBank/g) || []).length >= 4,
        'crystalResonancePinBank 必须在构造 / 存档 / 读档三处同源');
}

// ── 铁律 11：WebAudio 互斥走 safeSetTarget ──
section('铁律 11 · 新音效一律走 safeSetTarget');
{
    const newFns = ['playPinballMechHit', 'playCrystalTelegraph', 'playCrystalParry', 'playSkillOverclock'];
    for (const fn of newFns) {
        check(new RegExp(`\\b${fn}\\s*\\(`).test(audioJs), `src/audio.js 必须提供 ${fn}()`);
    }
    check(/safeSetTarget/.test(audioJs), 'src/audio.js 必须提供/使用 safeSetTarget 互斥封装');
    const curveCount = (audioJs.match(/setValueCurveAtTime\s*\(/g) || []).length;
    const safeBody = methodBody(audioJs, 'safeSetTarget');
    const curvesInsideSafe = (safeBody.match(/setValueCurveAtTime\s*\(/g) || []).length;
    check(curveCount - curvesInsideSafe === 0,
        `setValueCurveAtTime 只允许出现在 safeSetTarget 内（外部 ${curveCount - curvesInsideSafe} 处）`);
    for (const fn of newFns) {
        const body = methodBody(audioJs, fn);
        if (!body) continue;
        const schedules = /(?:setTargetAtTime|linearRampToValueAtTime|exponentialRampToValueAtTime|setValueCurveAtTime)\s*\(/.test(body);
        check(!schedules || /safeSetTarget\s*\(/.test(body),
            `${fn}() 直接调度 AudioParam，必须改走 safeSetTarget()`);
    }
}

// ── 铁律 12：真理之书结构化（详见 D 段） ──
section('铁律 12 · 真理之书结构化单源');
{
    check(/function formatTruthBookRulesHtml/.test(read('src/ui/truth_book_formatter.js')),
        '真理之书必须保留 formatTruthBookRulesHtml 结构化渲染器');
    check(!/opacity:\s*0;\s*\}/.test(systemsJs), '真理之书不得使用 opacity:0 占位隐藏（铁律 4/12）');
}

// ═══════════════════════ B. 几何基线 ═══════════════════════
section('B.1/B.2 · 战斗屏几何（390×844 与 375×667）');
{
    const { getCombatPlayfieldMetrics } = await import('../src/utils/emitter_geometry.js');
    const cases = [
        { W: 390, H: 844, zone: 120, btn: { x: 83, y: 656, w: 64, h: 64 }, cannon: { x: 163, y: 656, w: 64, h: 64 }, dockTop: 736, leftRail: 157.2, cannonGap: 16, railGap: 10.2, dockGap: 16 },
        { W: 375, H: 667, zone: 92, btn: { x: 77.5, y: 495, w: 64, h: 64 }, cannon: { x: 157.5, y: 495, w: 64, h: 64 }, dockTop: 571, leftRail: 152.1, cannonGap: 16, railGap: 8, dockGap: 8 },
    ];

    for (const c of cases) {
        const tag = `${c.W}×${c.H}`;
        const m = getCombatPlayfieldMetrics(c.W, c.H);
        check(Number.isFinite(m.parryZonePx), `${tag} 缺少 parryZonePx`);
        check(m.parryZonePx === c.zone, `${tag} parryZonePx 必须为 ${c.zone}（实测 ${m.parryZonePx}）`);

        const btn = normRect(m.parryButtonRect);
        const cannon = normRect(m.cannonRect);
        const dock = normRect(m.dockRect);
        check(!!btn, `${tag} 缺少 parryButtonRect`);
        if (!btn || !cannon || !dock) continue;

        check(Math.abs(btn.x - c.btn.x) <= 0.6 && Math.abs(btn.y - c.btn.y) <= 0.6
            && Math.abs(btn.w - c.btn.w) <= 0.6 && Math.abs(btn.h - c.btn.h) <= 0.6,
            `${tag} parryButtonRect 必须为 ${c.btn.x},${c.btn.y},${c.btn.w}×${c.btn.h}（实测 ${btn.x},${btn.y},${btn.w}×${btn.h}）`);
        check(btn.w >= 44 && btn.h >= 44, `${tag} 格挡按钮触控尺寸必须 ≥44×44（实测 ${btn.w}×${btn.h}）`);
        check(btn.x >= 8, `${tag} 格挡按钮左边距必须 ≥8px（实测 ${btn.x}）`);
        check(inBounds(btn, c.W, c.H), `${tag} 格挡按钮必须完整入屏`);

        // 零重叠：按钮 × 炮台 × 双导轨 × 战斗坞
        const railBand = m.feedRailBand;
        const leftRail = normRect({ x: railBand.leftRailX, y: railBand.top, w: 1, h: railBand.gapPx });
        const rightRail = normRect({ x: railBand.rightRailX, y: railBand.top, w: 1, h: railBand.gapPx });
        const pairs = [
            ['格挡按钮 × 炮台', btn, cannon],
            ['格挡按钮 × 左导轨', btn, leftRail],
            ['格挡按钮 × 右导轨', btn, rightRail],
            ['格挡按钮 × 战斗坞', btn, dock],
            ['炮台 × 战斗坞', cannon, dock],
            ['炮台 × 左导轨', cannon, leftRail],
            ['炮台 × 右导轨', cannon, rightRail],
        ];
        for (const [name, a, b] of pairs) {
            check(overlapArea(a, b) <= 1, `${tag} 零重叠失败：${name} 交叠 ${overlapArea(a, b).toFixed(1)}px²`);
        }

        check(cannon.x - btn.right >= c.cannonGap - 0.6,
            `${tag} 格挡按钮与炮台间距必须 ≥${c.cannonGap}px（实测 ${(cannon.x - btn.right).toFixed(1)}）`);
        check(railBand.leftRailX - btn.right >= c.railGap - 0.6,
            `${tag} 格挡按钮与左导轨间距必须 ≥${c.railGap}px（实测 ${(railBand.leftRailX - btn.right).toFixed(1)}）`);
        check(dock.y - btn.bottom >= c.dockGap - 0.6,
            `${tag} 格挡按钮与战斗坞间距必须 ≥${c.dockGap}px（实测 ${(dock.y - btn.bottom).toFixed(1)}）`);
        check(Math.abs(btn.y - cannon.y) <= 0.6,
            `${tag} 格挡按钮必须与炮台同一基线顶边对齐（不跳变）`);

        // 格挡区渐变带：从 defeatLineY 向上 parryZonePx 高，不得压到顶栏
        const bandTop = m.defeatLineY - m.parryZonePx;
        check(bandTop >= m.topSafeH, `${tag} 格挡区上沿 ${bandTop} 必须低于顶栏 ${m.topSafeH}`);
        check(bandTop === cannon.y - 10 - m.parryZonePx,
            `${tag} 格挡区必须由 defeatLineY 单一推导（实测 bandTop=${bandTop}）`);
        check(m.defeatLineY === 646 || m.defeatLineY === 485, `${tag} defeatLineY 基线漂移（实测 ${m.defeatLineY}）`);

        ok(`${tag} 几何：按钮 ${btn.x},${btn.y} ${btn.w}×${btn.h} · 格挡区 ${m.parryZonePx}px · 零重叠 · 间距 ${(cannon.x - btn.right).toFixed(1)}/${(railBand.leftRailX - btn.right).toFixed(1)}/${(dock.y - btn.bottom).toFixed(1)}`);
    }
}

// ═══════════════════════ C. 调色板分工 ═══════════════════════
section('B.4 / C.1 V6 · 调色板分工（机构 / 元素 / 敌弹三分离）');
{
    check(renderJs.toLowerCase().includes(BRASS), `机构必须使用黄铜 ${BRASS}`);
    check(renderJs.toLowerCase().includes('#2a2233'), '机构必须使用暗铁 #2a2233');
    check(renderJs.toLowerCase().includes('#a855f7'), '机构激活态必须使用紫色 #a855f7');
    check(renderJs.toLowerCase().includes('#fff7d6'), '机构大奖必须使用金白 #fff7d6');
    for (const color of MAGENTA_FAMILY) {
        check(renderJs.toLowerCase().includes(color), `敌弹必须使用品红系 ${color}`);
    }

    const MECH_METHODS = ['render_drawPinballMechanisms', 'render_drawGatheringComboChip', 'render_getPinballMechPalette'];
    const mechChunks = MECH_METHODS.map(name => ({ name, body: methodBody(renderJs, name) })).filter(c => c.body);
    check(mechChunks.length >= 2, `未找到机构绘制方法（实测 ${mechChunks.map(c => c.name).join('/') || '无'}）`);
    check(renderJs.includes('mech:\\s*') || /peg\.mech/.test(renderJs), '机构绘制必须基于 peg.mech 分支（不得复用元素钉绘制）');
    const mechViolations = [];
    for (const c of mechChunks) {
        for (const color of MECH_FORBIDDEN) {
            if (c.body.toLowerCase().includes(color)) mechViolations.push(`${c.name} 使用了禁用色 ${color}`);
        }
        if (MAGENTA_FAMILY.some(mg => c.body.toLowerCase().includes(mg))) {
            mechViolations.push(`${c.name} 使用了敌弹品红系`);
        }
    }
    check(mechViolations.length === 0, `机构绘制调色板越界：${mechViolations.slice(0, 6).join(' | ')}`);

    const SHOT_METHODS = ['render_drawEnemyCrystalProjectiles', 'render_drawCrystalParryZone', 'render_drawLivingCrystalEnemies'];
    const shotChunks = SHOT_METHODS.map(name => ({ name, body: methodBody(renderJs, name) })).filter(c => c.body);
    check(shotChunks.length >= 2, `未找到晶弹/晶石敌绘制方法（实测 ${shotChunks.map(c => c.name).join('/') || '无'}）`);
    const shotViolations = [];
    for (const c of shotChunks) {
        for (const color of [...ELEMENT_COLORS, BRASS]) {
            if (c.body.toLowerCase().includes(color)) shotViolations.push(`${c.name} 使用了 ${color}`);
        }
    }
    check(shotViolations.length === 0, `晶弹绘制越界使用元素色/黄铜：${shotViolations.slice(0, 6).join(' | ')}`);
    // UI 强调不得使用与雷黄近似的 #fbbf24
    const highlightBlocks = blocks.filter(b => /parry|mcd-oc|oc-diamond|resonance|burst|mech|runeword|mutation/i.test(b.selector));
    const fbbf = highlightBlocks.filter(b => /#fbbf24/i.test(b.body));
    check(fbbf.length === 0, `新增 UI 强调色不得使用 #fbbf24（冲突块：${fbbf.slice(0, 3).map(b => b.selector).join(' | ')}）`);

    // 可读尺寸底线：新增 UI 文本 ≥11px
    const smallText = highlightBlocks.filter(b => {
        if (/oc-diamond|overclock/i.test(b.selector)) return false;
        const px = numberAfter(b.body, 'font-size');
        return Number.isFinite(px) && px < 11;
    });
    check(smallText.length === 0, `新增 UI 文本不得 <11px（${smallText.slice(0, 3).map(b => b.selector).join(' | ')}）`);
}

// ═══════════════════════ D. 真理之书词条 ═══════════════════════
section('D · 真理之书新增词条（机构 / 联动 / 晶化敌人）');
{
    const noop = () => {};
    globalThis.window = globalThis;
    globalThis.document = globalThis.document || {
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: () => null,
        createElement: () => ({ style: {}, classList: { add: noop, remove: noop } }),
        head: null,
        body: null,
    };
    globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem: noop };

    const { formatTruthBookRulesHtml } = await import('../src/ui/truth_book_formatter.js');
    const sys = await import('../src/systems.js');
    const { TRUTH_BOOK_DATA, TRUTH_BOOK_CATEGORIES } = sys;

    const entries = TRUTH_BOOK_DATA.entries || [];
    const cat = TRUTH_BOOK_CATEGORIES.find(c => c.id === 'v154');
    check(!!cat, '真理之书必须新增 v15.4 一级大类');
    check(entries.filter(e => e.categoryId === 'v154').length >= 3,
        `v15.4 分类词条必须 ≥3（实测 ${entries.filter(e => e.categoryId === 'v154').length}）`);

    const REQUIRED = [
        ['truth_v154_pinball_mechs', ['电磁蘑菇', '三角弹射板', '旋翼加速器', '炼金弹射洞', '落靶阵列']],
        ['truth_v154_skill_synergy', ['联动阶位', '超频', '催化', '共鸣爆发']],
        ['truth_v154_crystal_enemies', ['活体晶石敌', '格挡', '晶淤', '共鸣']],
    ];
    for (const [id, keywords] of REQUIRED) {
        const entry = entries.find(e => e.id === id);
        if (!check(!!entry, `缺少真理之书词条 ${id}`)) continue;
        const html = formatTruthBookRulesHtml(entry);
        check(html.includes('tb-rule-list') && html.includes('tb-rule-idx'),
            `${id} 必须渲染为带序号规则列表`);
        const items = [...html.matchAll(/class="tb-rule-item"/g)].length;
        check(items >= 4 && items <= 14, `${id} 规则条数必须 4–14 条（实测 ${items}）`);

        const ruleTexts = [...html.matchAll(/<li class="tb-rule-item">([\s\S]*?)<\/li>/g)]
            .map(m => m[1].replace(/<[^>]+>/g, '').trim());
        const longest = Math.max(0, ...ruleTexts.map(t => t.length));
        check(longest <= 150, `${id} 单条规则不得成为大段密排（最长 ${longest} 字）`);
        check(ruleTexts.every(t => !/。.*。.*。.*。/s.test(t)), `${id} 单条规则不得堆叠 4 个以上句号`);

        const missing = keywords.filter(k => !entry.content.includes(k));
        check(missing.length === 0, `${id} 词条缺少关键字：${missing.join('、')}`);
        check(!/试炼场入口|附体槽美术验收入口/.test(html), `${id} 不得泄漏内部调试入口`);
        ok(`${id}：${items} 条结构化规则，最长 ${longest} 字`);
    }
}

// ─────────────────────────── 汇总 ───────────────────────────
flushSection();
console.log('');
if (failures.length > 0) {
    console.error(`V15.4 UI VISUAL GATE FAILED — ${failures.length} 项未通过 / 共 ${passed + failures.length} 项`);
    for (const f of failures) console.error(`  x ${f}`);
    process.exit(1);
}
console.log(`ALL ${passed} VER 15.4 UI VISUAL GATE CHECKS PASSED.`);
