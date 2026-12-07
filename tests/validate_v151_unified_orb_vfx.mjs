/**
 * tests/validate_v151_unified_orb_vfx.mjs — Ver 15.1「弹珠金属质感与高饱和特效彻底统一单引擎」硬门禁
 *
 * 覆盖 6 大量化与结构验证项：
 *  1. 单引擎源码与运行态证明：composite_ammo_visuals.js 明确导入并调用 marble_craft_renderer.js 的 drawUnifiedOrb，无独立扁平球芯退化；
 *  2. 全站零叠画硬断言：hud.js (_drawCombatDockMarbleFrame)、bullet_showcase.js、board_render.js (pxDrawBall) 彻底消除同坐标双调用叠画，
 *     DropBall.draw (entities.js) 与接球轨 (render_system.js) 全面接入 drawUnifiedOrb；
 *  3. 量化亮度与饱和度门禁：MARBLE_VISUAL_PALETTE 全部 18 种非 white/normal 元素 mid 满足 HSV S >= 0.65 && V >= 0.80；
 *     MARBLE_TIER_SPEC 5 档外环厚度严格收束在 r * [0.14, 0.19]（核心视觉占比 81%~86%）且明度达标；
 *  4. 世界坐标系光影绝对锁定：源码 ctx.rotate(rot) 仅出现 1 次并立即 restore 于 Layer 7 之前 + 运行态栈深度验证；
 *  5. 全矩阵无头 Canvas 零报错跑通：5 档金属环 + 18 元素单珠（含内置微特效增益验证）+ 多元素融合配方 + 8 大超凡形态 Ⅰ/Ⅱ/Ⅲ 阶；
 *  6. 既有全部导出签名与属性保真 100% 向后兼容。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

if (typeof globalThis.window === 'undefined') {
    globalThis.window = {
        devicePixelRatio: 1,
        innerWidth: 375,
        innerHeight: 667,
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame: (fn) => setTimeout(fn, 16),
    };
}
if (typeof globalThis.performance === 'undefined') {
    globalThis.performance = { now: () => 12345 };
}

function hexToHsv(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    assert.equal(clean.length, 6, `期望 6 位十六进制色值，收到: ${hex}`);
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    const v = max;
    const s = max === 0 ? 0 : d / max;
    let h = 0;
    if (d !== 0) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
    }
    return { h, s, v };
}

function makeInstrumentedCanvasContext() {
    const ops = [];
    const rotations = [];
    let saveDepth = 0;
    const mkGrad = () => ({ addColorStop() { ops.push('addColorStop'); } });
    const ctx = new Proxy({ globalAlpha: 1, shadowBlur: 0 }, {
        get(target, prop) {
            if (prop in target) return target[prop];
            if (prop === 'canvas') return { width: 128, height: 128 };
            if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
                return () => { ops.push(String(prop)); return mkGrad(); };
            }
            if (prop === 'save') {
                return () => { saveDepth++; ops.push('save'); };
            }
            if (prop === 'restore') {
                return () => { saveDepth = Math.max(0, saveDepth - 1); ops.push('restore'); };
            }
            if (prop === 'rotate') {
                return (angle) => {
                    ops.push('rotate');
                    rotations.push({ angle, depth: saveDepth, opIndex: ops.length - 1 });
                };
            }
            return () => { ops.push(String(prop)); };
        },
        set(target, prop, value) {
            target[prop] = value;
            return true;
        },
    });
    return { ctx, ops, rotations, getSaveDepth: () => saveDepth };
}

let passed = 0;
const ok = (msg) => { passed++; console.log(`[PASS] ${msg}`); };

const marbleMod = await import('../src/render/marble_craft_renderer.js');
const compMod = await import('../src/render/composite_ammo_visuals.js');

// ── 1. 单引擎源码与架构委托证明 ──
{
    const compSrc = stripComments(readText('src/render/composite_ammo_visuals.js'));
    assert.ok(
        /import\s*\{[\s\S]*?drawUnifiedOrb[\s\S]*?\}\s*from\s*['"]\.\/marble_craft_renderer\.js['"]/.test(compSrc),
        'composite_ammo_visuals.js 必须从 marble_craft_renderer.js 导入 drawUnifiedOrb'
    );
    assert.ok(
        /drawUnifiedOrb\s*\(\s*ctx\s*,/.test(compSrc),
        'drawCompositeAmmo 必须直接调用 drawUnifiedOrb 绘制球体本体'
    );
    assert.ok(
        /vfx\s*:\s*false/.test(compSrc),
        'drawCompositeAmmo 委托 drawUnifiedOrb 时必须传 vfx: false 避免微特效与复合外环重复叠画'
    );
    // 确保旧版独立球体纯渐变兜底已彻底移除
    assert.equal(compSrc.includes("const sheen = ctx.createRadialGradient(-r * 0.30"), false, '旧版独立多元素扁平球芯必须删除');
    assert.equal(compSrc.includes("grad.addColorStop(1, '#090d16')"), false, '旧版独立单元素暗底渐变必须删除');
    ok('1/6 单引擎架构证明：composite_ammo_visuals.js 明确导入并调用 drawUnifiedOrb，旧独立扁平球芯已彻底删除');
}

// ── 2. 消除全站冗余叠画硬门禁 ──
{
    const hudSrc = stripComments(readText('src/ui/hud.js'));
    const hudFnMatch = hudSrc.match(/function _drawCombatDockMarbleFrame[\s\S]*?\n\}/);
    assert.ok(hudFnMatch, 'hud.js 必须包含 _drawCombatDockMarbleFrame');
    assert.equal(hudFnMatch[0].includes('drawMetallicMarble'), false, 'hud.js _drawCombatDockMarbleFrame 严禁再调用 drawMetallicMarble 叠画');
    assert.equal(hudFnMatch[0].includes('drawUnifiedOrb'), false, 'hud.js _drawCombatDockMarbleFrame 应仅调用 drawCompositeAmmo');
    assert.ok(hudFnMatch[0].includes('drawCompositeAmmo'), 'hud.js _drawCombatDockMarbleFrame 必须调用 drawCompositeAmmo');

    const showcaseSrc = stripComments(readText('src/ui/bullet_showcase.js'));
    assert.equal(showcaseSrc.includes('drawMetallicMarble'), false, 'bullet_showcase.js 严禁再同时调用 drawMetallicMarble 与 drawCompositeAmmo');
    assert.ok(showcaseSrc.includes('drawCompositeAmmo'), 'bullet_showcase.js 必须统一使用 drawCompositeAmmo');

    const boardSrc = stripComments(readText('src/pixel/board_render.js'));
    assert.ok(boardSrc.includes('PEG_RAMP'), 'board_render.js 必须保留 PEG_RAMP');
    assert.ok(boardSrc.includes('drawCompositeAmmo'), 'board_render.js 必须保留 drawCompositeAmmo 导出/引用');
    const pxBallMatch = boardSrc.match(/export function pxDrawBall[\s\S]*?\n\}/);
    assert.ok(pxBallMatch, 'board_render.js 必须包含 pxDrawBall');
    assert.equal(pxBallMatch[0].includes('drawCompositeAmmo('), false, 'pxDrawBall 严禁与统一核心引擎双调用叠画 drawCompositeAmmo');
    assert.ok(pxBallMatch[0].includes('drawUnifiedOrb('), 'pxDrawBall 必须统一单次调用 drawUnifiedOrb');

    const entitiesSrc = stripComments(readText('src/entities.js'));
    assert.ok(/drawUnifiedOrb\s*\(\s*ctx\s*,[\s\S]{0,600}buffs[\s\S]{0,400}vfx\s*:\s*true/.test(entitiesSrc),
        'entities.js DropBall.draw 必须调用 drawUnifiedOrb 并透传 buffs 与 vfx: true');

    const renderSysSrc = stripComments(readText('src/render_system.js'));
    assert.ok(/drawUnifiedOrb\s*\(\s*ctx\s*,[\s\S]{0,600}recipe\s*:\s*docked\.recipe[\s\S]{0,600}vfx\s*:\s*true/.test(renderSysSrc),
        'render_system.js 接球轨入槽弹珠必须调用 drawUnifiedOrb 并透传 recipe 与 vfx: true');

    ok('2/6 全站消除冗余叠画门禁：hud.js / bullet_showcase.js / board_render.js / entities.js / render_system.js 100% 单引擎一次调用');
}

// ── 3. 量化色阶亮度/饱和度门禁 + 5 档金属环厚/明度检验 ──
{
    const palette = marbleMod.MARBLE_VISUAL_PALETTE;
    const expectedElements = [
        'pyro', 'cryo', 'lightning', 'venom', 'damage', 'bounce', 'pierce', 'scatter',
        'laser', 'wind', 'flying_sword', 'overcharge', 'echo', 'explosive',
        'rainbow', 'matryoshka', 'resonance', 'miracle',
    ];
    let minSat = 1;
    let minVal = 1;
    for (const key of expectedElements) {
        const entry = palette[key];
        assert.ok(entry, `MARBLE_VISUAL_PALETTE 缺少元素 ${key}`);
        assert.ok(entry.core && entry.lit && entry.mid && entry.deep && entry.emissive,
            `${key} 必须具备完整自发光色阶 (core/lit/mid/deep/emissive)`);
        const midHsv = hexToHsv(entry.mid);
        const litHsv = hexToHsv(entry.lit);
        const coreHsv = hexToHsv(entry.core);
        minSat = Math.min(minSat, midHsv.s);
        minVal = Math.min(minVal, midHsv.v);
        assert.ok(
            midHsv.s >= 0.65,
            `元素 ${key} mid(${entry.mid}) 饱和度 S=${midHsv.s.toFixed(3)} 必须 >= 0.65`
        );
        assert.ok(
            midHsv.v >= 0.80,
            `元素 ${key} mid(${entry.mid}) 明度 V=${midHsv.v.toFixed(3)} 必须 >= 0.80`
        );
        assert.ok(coreHsv.v >= 0.95 && litHsv.v >= 0.90, `元素 ${key} 核心/高光必须通透明亮`);
    }
    assert.ok(palette.white && palette.normal, '必须保留 white 与 normal 纯白胚色阶');

    // 5 档金属环厚度严格收束至 [0.14, 0.19]，留出 81%~86% 内部高饱和核径，且暗端不发死黑
    for (const tier of marbleMod.MARBLE_TIER_ORDER) {
        const spec = marbleMod.MARBLE_TIER_SPEC[tier];
        assert.ok(spec, `缺少品阶 ${tier}`);
        assert.ok(
            spec.bezelRatio >= 0.14 && spec.bezelRatio <= 0.19,
            `${tier} 外环厚度比例 ${spec.bezelRatio} 必须在 [0.14, 0.19]`
        );
        const hiV = hexToHsv(spec.ringStops[0]).v;
        const loV = hexToHsv(spec.ringStops[spec.ringStops.length - 1]).v;
        assert.ok(hiV >= 0.95, `${tier} 金属环高光端明度 ${hiV.toFixed(2)} 必须 >= 0.95`);
        assert.ok(loV >= 0.35, `${tier} 金属环暗端明度 ${loV.toFixed(2)} 必须 >= 0.35（禁止黑壳压暗）`);
    }
    ok(`3/6 量化色阶与金属环门禁：18/18 非白胚元素达标（最低 S=${minSat.toFixed(3)} ≥ 0.65，最低 V=${minVal.toFixed(3)} ≥ 0.80），5 档环厚 0.14~0.19r`);
}

// ── 4. 世界坐标系高光绝对锁定（源码静态 + 运行态栈验证） ──
{
    const marbleSrc = readText('src/render/marble_craft_renderer.js');
    const rotMatches = marbleSrc.match(/ctx\.rotate\(rot\)/g) || [];
    assert.equal(rotMatches.length, 1, 'marble_craft_renderer.js 中 ctx.rotate(rot) 必须且仅允许出现 1 次');
    const rotIdx = marbleSrc.indexOf('ctx.rotate(rot)');
    const layer7Idx = marbleSrc.indexOf('Layer 7');
    assert.ok(layer7Idx > rotIdx, 'Layer 7 世界锁定主高光必须在 ctx.rotate(rot) 之后');
    assert.ok(/ctx\.rotate\(rot\)[\s\S]{0,1400}?ctx\.restore\(\)/.test(marbleSrc), 'ctx.rotate(rot) 必须在 1400 字符内 restore 收口');

    // 运行态校验：调用 drawUnifiedOrb 后 save/restore 平衡且 rot 仅作用于内核内部（之后仍有大量未旋转高光绘制）
    const spy = makeInstrumentedCanvasContext();
    const testRot = 1.732;
    marbleMod.drawUnifiedOrb(spy.ctx, { x: 40, y: 40, radius: 18, type: 'pyro', tier: 'legendary', rot: testRot, ts: 500 });
    assert.equal(spy.getSaveDepth(), 0, 'drawUnifiedOrb 结束后 save/restore 必须严格平衡');
    const coreRots = spy.rotations.filter(r => Math.abs(r.angle - testRot) < 1e-6);
    assert.equal(coreRots.length, 1, '物理滚转角 rot 在单次绘制中必须且仅应用 1 次');
    const rotOpIdx = coreRots[0].opIndex;
    const afterRestoreIdx = spy.ops.indexOf('restore', rotOpIdx + 1);
    assert.ok(afterRestoreIdx > rotOpIdx, 'rot 旋转后必须立刻 restore');
    assert.ok(spy.ops.length - afterRestoreIdx >= 20, 'restore 之后必须继续绘制世界锁定阴影/反光/左上主高光与星芒');
    ok('4/6 世界坐标系光照锁定验证通过（源码 1 处 ctx.rotate(rot) 立即 restore + 运行态栈平衡）');
}

// ── 5. 全矩阵无头 Canvas 跑通：5 档 × 18 单珠(微特效增益) × 多元素融合 × 8 超凡 Ⅰ-Ⅲ 阶 ──
{
    // 5a. 5 档金属环
    for (const tier of marbleMod.MARBLE_TIER_ORDER) {
        const s = makeInstrumentedCanvasContext();
        marbleMod.drawUnifiedOrb(s.ctx, { x: 32, y: 32, radius: 16, type: 'pyro', tier, rot: 0.8, ts: 1200 });
        assert.equal(s.getSaveDepth(), 0, `tier=${tier} save/restore 失衡`);
        assert.ok(s.ops.length >= 40, `tier=${tier} 绘制指令不足: ${s.ops.length}`);
    }

    // 5b. 16+2 全元素单珠 + 内置微特效验证（vfx:true 必须产生严格高于 vfx:false 的绘制指令）
    const singleTypes = [
        'pyro', 'cryo', 'lightning', 'venom', 'damage', 'bounce', 'pierce', 'scatter',
        'laser', 'wind', 'flying_sword', 'overcharge', 'echo', 'explosive',
        'rainbow', 'matryoshka', 'resonance', 'miracle',
    ];
    for (const type of singleTypes) {
        const withVfx = makeInstrumentedCanvasContext();
        const withoutVfx = makeInstrumentedCanvasContext();
        marbleMod.drawMetallicMarble(withVfx.ctx, { x: 32, y: 32, radius: 12, type, rot: 0.5, ts: 800, vfx: true });
        marbleMod.drawMetallicMarble(withoutVfx.ctx, { x: 32, y: 32, radius: 12, type, rot: 0.5, ts: 800, vfx: false });
        assert.equal(withVfx.getSaveDepth(), 0, `type=${type} save/restore 失衡`);
        assert.ok(
            withVfx.ops.length > withoutVfx.ops.length,
            `单珠 ${type} (r=12) 默认必须叠加微特效（withVfx=${withVfx.ops.length} <= withoutVfx=${withoutVfx.ops.length}）`
        );
    }

    // 5c. 多元素融合配方（双元素 / 三元素 / 方向性矛锋与飞剑 / 散射自动编队 / 套娃 / 激光）
    const fusionRecipes = [
        { name: '火冰双融', recipe: { damage: 4, pyro: 3, cryo: 2 } },
        { name: '火冰雷三融', recipe: { damage: 5, pyro: 4, cryo: 3, lightning: 2 } },
        { name: '穿甲毒火矛', recipe: { damage: 4, pierce: 3, pyro: 2, venom: 2 } },
        { name: '飞剑疾风雷', recipe: { damage: 5, flying_sword: 2, wind: 2, lightning: 2, type: 'flying_sword' } },
        { name: '散射爆破弹射', recipe: { damage: 4, scatter: 2, explosive: 1, bounce: 3 } },
        { name: '激光过载回响', recipe: { damage: 4, isLaser: true, laser: 3, overcharge: 2, echo: 2 } },
        { name: '套娃彩虹增伤', recipe: { damage: 6, isMatryoshka: true, rainbow: true, bounce: 2 } },
    ];
    for (const item of fusionRecipes) {
        const elems = marbleMod.extractOrbElements({ recipe: item.recipe });
        assert.ok(elems.length >= 2, `${item.name} 必须解析出 >=2 种融合元素，实际: ${JSON.stringify(elems)}`);

        const orbSpy = makeInstrumentedCanvasContext();
        marbleMod.drawUnifiedOrb(orbSpy.ctx, { x: 32, y: 32, radius: 14, recipe: item.recipe, rot: 0.6, ts: 900 });
        assert.equal(orbSpy.getSaveDepth(), 0, `drawUnifiedOrb(${item.name}) 栈失衡`);
        assert.ok(orbSpy.ops.length >= 45, `drawUnifiedOrb(${item.name}) 融合绘制指令不足: ${orbSpy.ops.length}`);

        const compSpy = makeInstrumentedCanvasContext();
        compMod.drawCompositeAmmo(compSpy.ctx, item.recipe, { x: 32, y: 32, radius: 14, angle: -Math.PI / 2, time: 0.9, animated: true, expandScatter: true });
        assert.equal(compSpy.getSaveDepth(), 0, `drawCompositeAmmo(${item.name}) 栈失衡`);
        assert.ok(compSpy.ops.length >= 60, `drawCompositeAmmo(${item.name}) 复合绘制指令不足: ${compSpy.ops.length}`);
    }

    // 5d. 8 大超凡形态 Ⅰ / Ⅱ / Ⅲ 阶全跑通且视觉单调递增
    const all8Forms = ['wind', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism'];
    for (const form of all8Forms) {
        const s1 = makeInstrumentedCanvasContext();
        const s3 = makeInstrumentedCanvasContext();
        const r1 = { damage: 6, pyro: 2, cryo: 2, bounce: 2, _refine: { forms: { [form]: { rank: 1 } } } };
        const r3 = { damage: 6, pyro: 2, cryo: 2, bounce: 2, _refine: { forms: { [form]: { rank: 3 } } } };
        compMod.drawCompositeAmmo(s1.ctx, r1, { x: 32, y: 32, radius: 14, time: 1.1, animated: true });
        compMod.drawCompositeAmmo(s3.ctx, r3, { x: 32, y: 32, radius: 14, time: 1.1, animated: true });
        assert.equal(s1.getSaveDepth(), 0);
        assert.equal(s3.getSaveDepth(), 0);
        assert.ok(s1.ops.length >= 60, `超凡 ${form} Ⅰ 指令不足: ${s1.ops.length}`);
        assert.ok(s3.ops.length >= s1.ops.length, `超凡 ${form} Ⅲ (${s3.ops.length}) 不得弱于 Ⅰ (${s1.ops.length})`);
    }
    ok('5/6 全矩阵无头 Canvas 零报错跑通：5 档 × 18 单珠(微特效全亮) × 7 组多元素融合 × 8 超凡形态(Ⅰ→Ⅲ单调)');
}

// ── 6. 全导出签名 100% 向后兼容 + 属性保真回归 ──
{
    const requiredMarbleExports = [
        'drawUnifiedOrb', 'drawMetallicMarble', 'getMetallicMarbleCanvas', 'extractOrbElements',
        'resolveMarbleTier', 'resolveMarbleInnateStacks', 'getMarbleInnateCollected',
        'normalizeMarbleTier', 'MARBLE_TIER_ORDER', 'MARBLE_TIER_SPEC', 'MARBLE_VISUAL_PALETTE',
    ];
    for (const name of requiredMarbleExports) {
        assert.ok(name in marbleMod, `marble_craft_renderer.js 缺少导出 ${name}`);
    }
    const requiredCompExports = [
        'drawCompositeAmmo', 'extractCompositeProfile', 'getScatterStackOffsets', 'COMPOSITE_COLORS',
    ];
    for (const name of requiredCompExports) {
        assert.ok(name in compMod, `composite_ammo_visuals.js 缺少导出 ${name}`);
    }

    // 属性保真：已编译纯反弹弹即使残留 _marbleType:'pierce' 绝不注入 pierce 到融合元素中
    const staleBounce = { damage: 4, bounce: 3, pierce: 0, _marbleType: 'pierce' };
    const elems = marbleMod.extractOrbElements({ recipe: staleBounce });
    assert.equal(elems.some(e => e.key === 'pierce'), false, '已编译配方不得因残留 _marbleType 伪造 pierce 元素');
    assert.equal(compMod.extractCompositeProfile(staleBounce).pierce, 0);
    ok('6/6 全部既有导出签名 100% 兼容且严格守恒 Ver 13.2 属性保真不变量');
}

console.log(`\nALL ${passed}/6 VER 15.1 UNIFIED ORB & VFX CHECKS PASSED.`);
