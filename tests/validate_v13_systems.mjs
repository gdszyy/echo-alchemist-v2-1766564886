/**
 * tests/validate_v13_systems.mjs — Echo Alchemist Ver 13.0 全链路集成与硬门禁验收套件
 *
 * 覆盖 Ver 13.0 全部 10 大硬验收项（WCAG 2.1 AAA 对比度算法 + 静态契约 + 无头运行时逻辑）：
 *   1) WCAG 2.1 AAA CSS 静态+色值门禁（抽弹珠/预演/熔炉/库存/战斗底栏/图鉴全覆盖，无低透明度禁用按钮）
 *   2) computeBulletStarProfile 四维星级评分（火力/弹道/元素 0–5★ + 分色占比总和 = 1 + 特殊形态独立徽标）与 openBulletVisualDemoGallery
 *   3) composite_ammo_visuals.js 覆盖 Cryo/Pyro/Explosive/Overcharge/Echo/Wind/FlyingSword
 *   4) bullet_showcase.js 移除旧顶部 Tab、支持水平滑动与底部 3 张星级弹卡 + 大号主 CTA
 *   5) 游艺厅 3 段水车抽奖机（10/15/20 摇珠、12 格水车 6 通 6 堵且封堵不重复吞珠、~50% 钉盘收口、0 颗余烬防软锁）
 *   6) 倍率弹珠台 12 槽中段 6 零、严禁 ×4、天赋提升 ×3 率；伤害拆解（非白板 1 伤不拆；白板 1 伤=1 珠、2 伤=2 珠）
 *   7) 新研磨进合成时未入选新弹自动存入 ammoVault（零蒸发）
 *   8) 倍率合成演出：0 收益跳过 evolving；动态逐颗边缘入场+播报；进化后大弹保留上移+下方左右对照板
 *   9) 属性精炼（Ver 13.1 八大独立超凡概率淬火：疾风/飞剑/集束星雨/熔核/冰棺/磁暴/瘟疫/多元素棱镜 + 轻损垫刀 + 弹匣/库存双路径）
 *  10) 技能渐进解锁（开局 activeSkills.length === 0 → 首满充能仅解锁削弱版 skill_overload_chamber → combat_upgradeSkill 升至 Lv3）
 *      + potionAlchemyUnlocked === true 默认常驻 + 伤害统计汉化与 3×3 符文图鉴
 *
 * 运行方式：node tests/validate_v13_systems.mjs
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

// ── Node 无头安全垫片（支持真实导入全部业务、UI 与渲染模块） ──
const noop = () => {};
function makeSpyCanvasContext(log = null) {
    return new Proxy({}, {
        get(_target, prop) {
            if (prop === 'measureText') return (t) => ({ width: String(t ?? '').length * 7 });
            if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
                return () => ({ addColorStop: noop });
            }
            if (prop === 'getImageData') return (x, y, w, h) => new globalThis.ImageData(w || 1, h || 1);
            return (..._args) => {
                if (Array.isArray(log)) log.push(String(prop));
                return undefined;
            };
        },
        set() { return true; },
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
    };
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

// ============================================================================
// WCAG 2.1 AAA 相对亮度与对比度数学引擎（供验收项 #1 复用）
// ============================================================================
export function parseCssColor(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase();
    const hexMatch = s.match(/#([0-9a-f]{3,8})\b/);
    if (hexMatch) {
        const h = hexMatch[1];
        if (h.length === 3 || h.length === 4) {
            const r = parseInt(h[0] + h[0], 16);
            const g = parseInt(h[1] + h[1], 16);
            const b = parseInt(h[2] + h[2], 16);
            const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
            return { r, g, b, a };
        }
        if (h.length === 6 || h.length === 8) {
            const r = parseInt(h.slice(0, 2), 16);
            const g = parseInt(h.slice(2, 4), 16);
            const b = parseInt(h.slice(4, 6), 16);
            const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
            return { r, g, b, a };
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

export function compositeOver(fg, bg = { r: 9, g: 13, b: 22, a: 1 }) {
    const a = fg.a ?? 1;
    return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
    };
}

export function relativeLuminance(rgb) {
    const lin = (v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

export function wcagContrastRatio(fgInput, bgInput, backdrop = { r: 9, g: 13, b: 22, a: 1 }) {
    const fgRaw = typeof fgInput === 'string' ? parseCssColor(fgInput) : fgInput;
    const bgRaw = typeof bgInput === 'string' ? parseCssColor(bgInput) : bgInput;
    if (!fgRaw || !bgRaw) return 0;
    const resolvedBg = compositeOver(bgRaw, backdrop);
    const resolvedFg = compositeOver(fgRaw, resolvedBg);
    const l1 = relativeLuminance(resolvedFg);
    const l2 = relativeLuminance(resolvedBg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function stripCssComments(css) {
    return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseCssRuleBlocks(css) {
    const cleaned = stripCssComments(css);
    const blocks = [];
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
            blocks.push(...parseCssRuleBlocks(body));
        } else if (!header.startsWith('@keyframes')) {
            const decls = {};
            for (const part of body.split(';')) {
                const idx = part.indexOf(':');
                if (idx === -1) continue;
                const prop = part.slice(0, idx).trim().toLowerCase();
                const val = part.slice(idx + 1).replace(/!important/gi, '').trim();
                if (prop) decls[prop] = val;
            }
            blocks.push({ selector: header, decls, rawBody: body });
        }
        i = j;
    }
    return blocks;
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

const passes = [];
const failures = [];

function verify(item, label, fn) {
    try {
        fn();
        passes.push(`[PASS][${item}] ${label}`);
    } catch (err) {
        failures.push(`[FAIL][${item}] ${label} — ${err?.message || err}`);
    }
}

async function verifyAsync(item, label, fn) {
    try {
        await fn();
        passes.push(`[PASS][${item}] ${label}`);
    } catch (err) {
        failures.push(`[FAIL][${item}] ${label} — ${err?.message || err}`);
    }
}

// ============================================================================
// 1. WCAG 2.1 AAA CSS 静态+色值门禁（含内联按钮色值与全站按钮规则扫描）
// ============================================================================
verify('V13#1', 'WCAG 2.1 AAA 全站按钮对比度计算、pixel_theme 隔离与禁用态禁止低透明度', () => {
    const primaryEnabledRatio = wcagContrastRatio('#090d16', '#fbbf24');
    const primaryDisabledRatio = wcagContrastRatio('#e2e8f0', '#1e293b');
    const secondaryRatio = wcagContrastRatio('#f8fafc', '#111827');
    assert.ok(primaryEnabledRatio >= 7.0, `主按钮启用对比度不足 AAA: ${primaryEnabledRatio.toFixed(2)}`);
    assert.ok(primaryDisabledRatio >= 7.0, `主按钮禁用对比度不足 AAA: ${primaryDisabledRatio.toFixed(2)}`);
    assert.ok(secondaryRatio >= 7.0, `次按钮对比度不足 AAA: ${secondaryRatio.toFixed(2)}`);

    const pixelCss = readText('src/styles/pixel_theme.css');
    const plinkoCss = readText('src/styles/plinko_fusion.css');
    const plinkoBlocks = parseCssRuleBlocks(plinkoCss);
    const pixelBlocks = parseCssRuleBlocks(pixelCss);

    // (a) 8 大关键弹层/底栏全覆盖 pixel_theme 隔离护盾
    const requiredProtectedScopes = [
        '#gacha-draw-overlay',
        '#bullet-showcase-overlay',
        '#plinko-fusion-overlay',
        '#ammo-vault-overlay',
        '#bullet-visual-demo-overlay',
        '#info-drawer',
        '#mobile-combat-dock',
        '#rune-codex-panel',
    ];
    for (const scope of requiredProtectedScopes) {
        const protectedInPixel = pixelBlocks.some(b =>
            b.selector.includes('px-kit-ready') && (
                (b.selector.includes(':not(') && b.selector.includes(scope))
                || (b.selector.includes(scope) && (b.decls['border-image'] === 'none' || b.decls['background']))
            )
        );
        const protectedInPlinko = plinkoBlocks.some(b =>
            b.selector.includes(scope) && b.selector.includes('px-kit-ready')
        );
        assert.ok(
            protectedInPixel || protectedInPlinko,
            `作用域 ${scope} 未在 pixel_theme.css / plinko_fusion.css 中建立 px-kit-ready 按钮隔离护盾`
        );
    }

    // (b) 严禁禁用按钮使用 opacity < 0.85
    const lowOpacityDisabledViolations = [];
    for (const b of [...pixelBlocks, ...plinkoBlocks]) {
        if (!/(:disabled|\[aria-disabled|is-disabled)/i.test(b.selector)) continue;
        if (!/(button|btn|cta|action|pf-btn|gacha|bs-|vbc-|mcd-skill)/i.test(b.selector)) continue;
        if (b.decls.opacity !== undefined) {
            const op = Number(b.decls.opacity);
            if (Number.isFinite(op) && op < 0.85) {
                lowOpacityDisabledViolations.push(`${b.selector} { opacity: ${op} }`);
            }
        }
    }
    assert.deepEqual(lowOpacityDisabledViolations, [], `存在低透明度禁用按钮违规: ${lowOpacityDisabledViolations.join('; ')}`);

    // (c) 全量扫描 plinko_fusion.css 所有显式设色按钮规则，全部必须达到 WCAG 2.1 AAA (>= 7.0:1)
    const cssContrastViolations = [];
    let checkedCssBtnCount = 0;
    for (const b of plinkoBlocks) {
        if (!/(button|\bbtn\b|-btn\b|-cta\b|-pill\b)/i.test(b.selector)) continue;
        const fg = parseCssColor(b.decls.color);
        const bg = parseCssColor(b.decls['background-color'] || b.decls.background);
        if (!fg || !bg) continue;
        checkedCssBtnCount++;
        const ratio = wcagContrastRatio(fg, bg);
        if (ratio < 7.0) {
            cssContrastViolations.push(`${b.selector.replace(/\s+/g, ' ').slice(0, 70)} => ${ratio.toFixed(2)}:1`);
        }
    }
    assert.ok(checkedCssBtnCount >= 18, `应至少审计 18 条按钮 CSS 规则，实际=${checkedCssBtnCount}`);
    assert.deepEqual(cssContrastViolations, [], `plinko_fusion.css 存在低于 WCAG 2.1 AAA (7.0:1) 的按钮规则: ${cssContrastViolations.join('; ')}`);

    // (d) 扫描核心 UI JS 内联 <button style="..."> 色值与透明度，严禁低于 AAA 或低透明度
    const inlineViolations = [];
    for (const rel of [
        'src/combat/ammo_vault.js',
        'src/ui/plinko_fusion_ui.js',
        'src/ui/gacha_ceremony.js',
        'src/ui/bullet_showcase.js',
        'src/ui/bullet_card.js',
        'src/ui/hud.js',
        'src/ui/rune_launcher.js',
    ]) {
        const src = readText(rel);
        const btnTags = src.match(/<button\b[\s\S]*?>/g) || [];
        for (const tag of btnTags) {
            const stM = tag.match(/style="([^"]+)"/);
            if (!stM) continue;
            const st = stM[1];
            const opM = st.match(/opacity\s*:\s*([\d.]+)/i);
            if (opM && Number(opM[1]) < 0.85) {
                inlineViolations.push(`${rel} low-opacity(${opM[1]})`);
            }
            const bgM = st.match(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})\b/i);
            const colM = st.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,6})\b/i);
            if (bgM && colM) {
                const r = wcagContrastRatio(colM[1], bgM[1]);
                if (r < 7.0) {
                    inlineViolations.push(`${rel} ${colM[1]} on ${bgM[1]} = ${r.toFixed(2)}:1`);
                }
            }
        }
    }
    assert.deepEqual(inlineViolations, [], `UI JS 内联按钮存在 WCAG AAA 违规: ${inlineViolations.join('; ')}`);
});

// ============================================================================
// 2. computeBulletStarProfile 四维星级评分与 openBulletVisualDemoGallery 导出
// ============================================================================
await verifyAsync('V13#2', 'computeBulletStarProfile 四维星级评分（0-5★ + 占比总和=1 + 特殊形态独立徽标）与演示画廊导出', async () => {
    const cardMod = await import('../src/ui/bullet_card.js');
    assert.equal(typeof cardMod.computeBulletStarProfile, 'function', '缺少 computeBulletStarProfile 导出');
    assert.equal(typeof cardMod.openBulletVisualDemoGallery, 'function', '缺少 openBulletVisualDemoGallery 导出');
    assert.ok(Array.isArray(cardMod.BULLET_VISUAL_DEMO_PRESETS) && cardMod.BULLET_VISUAL_DEMO_PRESETS.length >= 8, '演示画廊样例应不少于 8 枚');

    for (const fnName of ['BULLET_ATTR_META', 'getAttrMeta', 'getFusionTier', 'buildBulletCardModel', 'renderBulletCardHtml', 'openBulletAnatomyModal']) {
        assert.ok(cardMod[fnName] !== undefined, `bullet_card.js 丢失既有导出 ${fnName}`);
    }

    const blank = cardMod.computeBulletStarProfile({ damage: 1 });
    const firepowerHeavy = cardMod.computeBulletStarProfile({ damage: 30, multicast: 8 });
    const ballisticMix = cardMod.computeBulletStarProfile({ damage: 3, bounce: 6, pierce: 4, scatter: 2 });
    const elementalMix = cardMod.computeBulletStarProfile({ damage: 3, pyro: 5, cryo: 4, lightning: 2, venom: 1 });
    const specialFull = cardMod.computeBulletStarProfile({
        damage: 10,
        multicast: 2,
        bounce: 4,
        pierce: 4,
        pyro: 3,
        cryo: 3,
        isLaser: true,
        laser: 2,
        explosive: 1,
        overcharge: 2,
        echo: 2,
        wind: 1,
        flying_sword: 1,
    });

    const assertDimValid = (dim, name, expectNonZero = false) => {
        assert.ok(dim && typeof dim === 'object', `维度 ${name} 缺失`);
        assert.ok(typeof dim.stars === 'number' && dim.stars >= 0 && dim.stars <= 5, `${name}.stars 越界: ${dim.stars}`);
        if (expectNonZero) assert.ok(dim.stars >= 1, `${name}.stars 应 >= 1，实际=${dim.stars}`);
        const segs = Array.isArray(dim.segments) ? dim.segments : [];
        if (segs.length > 0) {
            const sum = segs.reduce((acc, s) => acc + Number(s.ratio ?? s.share ?? s.fraction ?? 0), 0);
            assert.ok(Math.abs(sum - 1.0) <= 0.001, `${name}.segments 占比总和应为 1.0，实际=${sum}`);
            for (const s of segs) {
                assert.ok(typeof s.color === 'string' && s.color.length > 0, `${name} 分段缺少色值`);
            }
        }
    };

    assertDimValid(blank.firepower, 'blank.firepower');
    assertDimValid(blank.ballistics, 'blank.ballistics');
    assertDimValid(blank.elements, 'blank.elements');
    assert.ok(blank.overallStars >= 1 && blank.overallStars <= 5);
    assert.equal(blank.ballistics.stars, 0);
    assert.equal(blank.elements.stars, 0);

    assertDimValid(firepowerHeavy.firepower, 'firepowerHeavy.firepower', true);
    assert.ok(firepowerHeavy.firepower.stars >= 4);
    assertDimValid(ballisticMix.ballistics, 'ballisticMix.ballistics', true);
    assert.equal(ballisticMix.ballistics.segments.length, 3);
    assertDimValid(elementalMix.elements, 'elementalMix.elements', true);
    assert.equal(elementalMix.elements.segments.length, 4);

    assert.ok(specialFull.overallStars > blank.overallStars, '满配强弹综合星级应明显高于白胚');
    assert.ok(Array.isArray(specialFull.specials), 'specials 应为独立徽标数组');
    const specialKeys = new Set(specialFull.specials.map(s => s.key || s.id));
    for (const k of ['laser', 'explosive', 'overcharge', 'echo', 'wind', 'flying_sword']) {
        assert.ok(specialKeys.has(k), `特殊形态独立徽标缺少 ${k}，当前=${[...specialKeys].join(',')}`);
    }

    const html = cardMod.renderBulletCardHtml({ damage: 10, isLaser: true, laser: 2, cryo: 3, bounce: 3 });
    assert.ok(html.includes('火力') && html.includes('弹道') && html.includes('元素'), '新版卡片 HTML 缺少 3 维星条文案');
    assert.equal(/×1|连射/.test(cardMod.renderBulletCardHtml({ damage: 4, bounce: 2, multicast: 0 })), false, '单发弹卡严禁出现 ×1 / 连射');

    // 跨模块共用校验：dom_cards / bullet_showcase / hud / ammo_vault / plinko_fusion_ui 均已对接
    assert.ok(readText('src/pixel/dom_cards.js').includes('computeBulletStarProfile'));
    assert.ok(readText('src/ui/bullet_showcase.js').includes('renderBulletCardHtml'));
    assert.ok(readText('src/ui/hud.js').includes('renderBulletCardHtml'));
    assert.ok(readText('src/combat/ammo_vault.js').includes('computeBulletStarProfile'));
    assert.ok(readText('src/ui/plinko_fusion_ui.js').includes('computeBulletStarProfile'));
});

// ============================================================================
// 3. composite_ammo_visuals.js 覆盖 7 大复合形态特效 + ammo_token 40px 输出
// ============================================================================
await verifyAsync('V13#3', 'composite_ammo_visuals.js 覆盖 Cryo/Pyro/Explosive/Overcharge/Echo/Wind/FlyingSword 与 token 输出', async () => {
    const compMod = await import('../src/render/composite_ammo_visuals.js');
    const tokenMod = await import('../src/pixel/ammo_token.js');
    const compSrc = readText('src/render/composite_ammo_visuals.js');

    // 临时挂轻量化 document.createElement('canvas') 实测 getAmmoTokenCanvas 真实复合渲染分支
    const prevDoc = globalThis.document;
    globalThis.document = {
        createElement(tag) {
            if (tag === 'canvas') return new globalThis.HTMLCanvasElement(48, 48);
            return {};
        },
    };
    try {
        const cases = [
            { name: 'Cryo', recipe: { damage: 3, cryo: 5 }, checkField: (p) => p.cryo >= 5 },
            { name: 'Pyro', recipe: { damage: 3, pyro: 5 }, checkField: (p) => p.pyro >= 5 },
            { name: 'Explosive', recipe: { damage: 4, explosive: 2 }, checkField: (p) => (p.explosive || 0) >= 2 },
            { name: 'Overcharge', recipe: { damage: 4, overcharge: 2 }, checkField: (p) => (p.overcharge || 0) >= 2 },
            { name: 'Echo', recipe: { damage: 3, echo: 3 }, checkField: (p) => p.echo >= 3 },
            { name: 'Wind', recipe: { damage: 3, wind: 2 }, checkField: (p) => (p.wind || 0) >= 2 },
            { name: 'FlyingSword', recipe: { damage: 4, flying_sword: 2, type: 'flying_sword' }, checkField: (p) => (p.flyingSword || p.flying_sword || 0) >= 2 },
        ];

        for (const c of cases) {
            const profile = compMod.extractCompositeProfile(c.recipe);
            assert.ok(c.checkField(profile), `extractCompositeProfile 未正确识别 ${c.name}: ${JSON.stringify(profile)}`);
            const ops = [];
            const spyCtx = makeSpyCanvasContext(ops);
            compMod.drawCompositeAmmo(spyCtx, c.recipe, { x: 24, y: 24, radius: 14, time: 1.25, angle: 0.4, animated: true });
            assert.ok(ops.length >= 12, `drawCompositeAmmo(${c.name}) 绘制指令过少: ${ops.length}`);
            const tokenCanvas = tokenMod.getAmmoTokenCanvas(c.recipe, 40);
            assert.ok(tokenCanvas && tokenCanvas.width >= 40 && typeof tokenCanvas.toDataURL === 'function', `getAmmoTokenCanvas(${c.name}, 40) 输出异常`);
        }
    } finally {
        globalThis.document = prevDoc;
    }

    for (const kw of ['cryo', 'pyro', 'explosive', 'overcharge', 'echo', 'wind']) {
        assert.ok(compSrc.toLowerCase().includes(kw), `composite_ammo_visuals.js 缺少 ${kw} 特效实现`);
    }
    assert.ok(/flying_?sword/i.test(compSrc), 'composite_ammo_visuals.js 缺少 flying_sword 特效实现');
});

// ============================================================================
// 4. bullet_showcase.js 重构：移除旧顶部 Tab、水平滑动 + 底部 3 张星级弹卡 + 大号主 CTA
// ============================================================================
await verifyAsync('V13#4', 'bullet_showcase.js 移除旧顶部弹1/2/3 Tab，支持水平滑动切弹、底部 3 卡与大号主 CTA', async () => {
    const showcaseSrc = readText('src/ui/bullet_showcase.js');
    const showcaseMod = await import('../src/ui/bullet_showcase.js');
    assert.equal(typeof showcaseMod.openBulletShowcaseCeremony, 'function');
    assert.equal(typeof showcaseMod.createShowcaseCombatSandbox, 'function');

    assert.ok(!showcaseSrc.includes('bs-tab-row') && !showcaseSrc.includes('data-bs-tab'), '仍残留旧顶部 弹1/弹2/弹3 小 Tab');
    assert.ok(showcaseSrc.includes('SWIPE_THRESHOLD_PX') && showcaseSrc.includes('pointerdown') && showcaseSrc.includes('touchstart'), '缺少水平滑动切弹手势监听');
    assert.ok(showcaseSrc.includes('滑动切弹'), '缺少顶部滑动切弹轻提示');
    assert.ok(showcaseSrc.includes('renderBulletCardHtml') && showcaseSrc.includes('data-bs-card-idx'), '底部 3 卡未复用新版四维星级弹卡');
    assert.ok(showcaseSrc.includes('bs-go-btn') && /min-height:\s*(5[2-9]|[6-9]\d)px/.test(readText('src/styles/plinko_fusion.css')), '主 CTA 未达到 >=52px 大号触控高度');
});

// ============================================================================
// 5. 游艺厅 3 段式水车抽奖机（10/15/20 摇珠 + 12 格水车 6 通 6 堵 + ~50% 钉盘 + 0 颗余烬保底）
// ============================================================================
await verifyAsync('V13#5', '游艺厅 3 段水车抽奖机：10/15/20 摇珠、12 格水车 6 通 6 堵防重吞、~50% 钉盘收口与 0 颗余烬防软锁', async () => {
    const gachaMod = await import('../src/ui/gacha_ceremony.js');
    assert.equal(typeof gachaMod.getArcadeGachaCandidateCount, 'function');
    assert.equal(typeof gachaMod.simulateArcadeGachaRun, 'function');
    assert.equal(gachaMod.ARCADE_WATERWHEEL_SLOTS, 12, '水车格数应为 12');
    assert.equal(gachaMod.ARCADE_SEALED_SLOTS, 6, '水车封死格应为 6');
    assert.equal(gachaMod.ARCADE_PINBOARD_SLOTS, 8, '钉盘底部收口槽应为 8 (4出4空)');

    assert.equal(gachaMod.getArcadeGachaCandidateCount({ round: 1, ownedRelics: [], saveData: { upgrades: {} } }), 10);
    assert.equal(gachaMod.getArcadeGachaCandidateCount({ round: 1, ownedRelics: [], saveData: { upgrades: { gacha_pool_expand: 1 } } }), 15);
    assert.equal(gachaMod.getArcadeGachaCandidateCount({ round: 1, ownedRelics: [], saveData: { upgrades: { gacha_pool_expand: 2 } } }), 20);

    let totalSurvivors = 0;
    let totalRawWins = 0;
    let totalFinalWins = 0;
    let emberCount = 0;
    const runs = 300;
    for (let s = 1; s <= runs; s++) {
        const res = gachaMod.simulateArcadeGachaRun(
            { round: 2, ownedRelics: [], saveData: { upgrades: {} } },
            { rng: createSeededRng(s * 7919 + 17) }
        );
        const cand = res.candidateCount;
        const surv = Array.isArray(res.waterwheelSurvivors) ? res.waterwheelSurvivors.length : 0;
        const trapped = Array.isArray(res.waterwheelTrapped) ? res.waterwheelTrapped.length : 0;
        const rawWins = Array.isArray(res.pinboardWins) ? res.pinboardWins.length : 0;
        const finalList = Array.isArray(res.finalMarbles) ? res.finalMarbles : [];

        assert.equal(cand, 10);
        assert.equal(res.stuckCount, 0, '严禁出现卡死弹珠');
        assert.equal(res.outOfBoundsCount, 0, '严禁出现越界弹珠');
        assert.ok(trapped <= 6, `水车封死格最多截留 6 颗，实际=${trapped}`);
        assert.ok(surv >= cand - 6, `水车封堵死格违反容量=1：cand=${cand}, survivors=${surv}`);
        assert.ok(finalList.length >= 1, `0 颗余烬补偿未生效：rawWins=${rawWins}, final=${finalList.length}`);
        if (rawWins === 0) {
            emberCount++;
            assert.equal(res.emberCompensation, true, '0 颗出货应标记 emberCompensation = true');
            assert.equal(finalList.length, 1, '余烬补偿应赠送精确 1 枚纯净白胚珠');
            assert.equal(finalList[0].type, 'white');
        }
        totalSurvivors += surv;
        totalRawWins += rawWins;
        totalFinalWins += finalList.length;
    }

    const avgSurv = totalSurvivors / runs;
    const pegPassRate = totalRawWins / Math.max(1, totalSurvivors);
    const avgFinal = totalFinalWins / runs;
    assert.ok(avgSurv >= 4.4 && avgSurv <= 6.5, `水车存活均值偏离 (4.4~6.5): ${avgSurv.toFixed(2)}`);
    assert.ok(pegPassRate >= 0.42 && pegPassRate <= 0.58, `钉盘通过率偏离 ~50%: ${(pegPassRate * 100).toFixed(1)}%`);
    assert.ok(avgFinal >= 2.1 && avgFinal <= 3.3, `N=10 最终出货均值偏离 (2.1~3.3): ${avgFinal.toFixed(2)} (ember=${emberCount})`);

    // 工坊变数量出货衔接核查
    const workshopHudSrc = readText('src/ui/workshop_hud.js');
    const regrindHudSrc = readText('src/ui/workshop_regrind_hud.js');
    assert.ok(regrindHudSrc.includes('④') && regrindHudSrc.includes('⑧'), 'workshop_regrind_hud.js MARBLE_NUMBERS 未扩展至 >=8 颗');
    assert.ok(workshopHudSrc.includes('partitionExcessRecipesForMagazine') && workshopHudSrc.includes('storeBulletsInVault'), 'workshop_hud.js 缺少超 3 枚自动存库衔接');
});

// ============================================================================
// 6. 倍率弹珠台 12 槽中段 6 零、严禁 ×4、天赋提升 ×3 率 + 伤害拆解对齐
// ============================================================================
await verifyAsync('V13#6', '倍率台 12 槽中段 6 零、禁 ×4、slotWiden 提升 ×3 率 + 伤害拆解语义统一', async () => {
    const plinkoMod = await import('../src/plinko_fusion.js');
    assert.equal(plinkoMod.PLINKO_ROWS, 11);
    assert.equal(plinkoMod.PLINKO_BUCKETS, 12);
    assert.deepEqual(plinkoMod.BASE_BUCKET_MULTIPLIERS, [2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 2]);

    let x3CountBase = 0;
    let x3CountTalent = 0;
    const N = 400;
    for (let s = 1; s <= N; s++) {
        const b0 = plinkoMod.buildPlinkoBoardConfig({ slotWiden: 0 }, s);
        const b3 = plinkoMod.buildPlinkoBoardConfig({ slotWiden: 3 }, s);
        assert.equal(b0.buckets.length, 12);
        assert.equal(b3.buckets.length, 12);
        for (const m of [...b0.buckets, ...b3.buckets]) {
            assert.ok(m <= 3, `严禁出现 ×4 及以上倍率，实际出现 ×${m}`);
        }
        for (let idx = 3; idx <= 8; idx++) {
            assert.equal(b0.buckets[idx], 0, `slotWiden=0 中段槽[${idx}] 应恒定为 0`);
            assert.equal(b3.buckets[idx], 0, `slotWiden=3 中段槽[${idx}] 应恒定为 0`);
        }
        if (b0.buckets[0] === 3) x3CountBase++;
        if (b0.buckets[11] === 3) x3CountBase++;
        if (b3.buckets[0] === 3) x3CountTalent++;
        if (b3.buckets[11] === 3) x3CountTalent++;
    }
    assert.ok(x3CountTalent > x3CountBase * 2.5, `slotWiden 天赋应显著提升 ×3 率: base=${x3CountBase}/${N * 2}, lv3=${x3CountTalent}/${N * 2}`);

    // 伤害拆解语义：非白板 1 伤不拆，白板 1 伤=1 珠，白板 2 伤=2 珠
    const nonBlank1 = plinkoMod.dissolveDonorToMarbles({ damage: 1, pyro: 1 });
    assert.equal(nonBlank1.filter(m => m.key === 'damage').length, 0, '非白板 1 伤副弹严禁拆出伤害珠');
    assert.equal(nonBlank1.filter(m => m.key === 'pyro').length, 1);

    const nonBlank3 = plinkoMod.dissolveDonorToMarbles({ damage: 3, cryo: 2 });
    assert.equal(nonBlank3.filter(m => m.key === 'damage').length, 2, '非白板 3 伤副弹应拆 2 颗伤害珠 (dmg - 1)');

    const blank1 = plinkoMod.dissolveDonorToMarbles({ damage: 1 });
    assert.equal(blank1.filter(m => m.key === 'damage').length, 1, '白板 1 伤应只拆 1 颗伤害珠');

    const blank2 = plinkoMod.dissolveDonorToMarbles({ damage: 2 });
    assert.equal(blank2.filter(m => m.key === 'damage').length, 2, '白板 2 伤应拆 2 颗伤害珠');
});

// ============================================================================
// 7. 新研磨进合成时未入选新弹自动存入 ammoVault（零蒸发）
// ============================================================================
await verifyAsync('V13#7', '替换页新研磨进合成时，其余未参合新/旧候选子弹自动存入 ammoVault（零蒸发）', async () => {
    const plinkoMod = await import('../src/plinko_fusion.js');
    const newA = { damage: 4, pyro: 2, _tag: 'newA' };
    const newB = { damage: 3, cryo: 2, _tag: 'newB' };
    const newC = { damage: 2, bounce: 3, _tag: 'newC' };
    const oldA = { damage: 5, pierce: 1, _tag: 'oldA' };
    const oldB = { damage: 2, lightning: 1, _tag: 'oldB' };
    const oldC = { damage: 1, bounce: 1, _tag: 'oldC' };

    const owner = {
        newRecipes: [newA, newB, newC],
        chargedRecipes: [oldA, oldB, oldC],
        selectedIndices: [0, 3, 4], // 选中 newA, oldA, oldB 进熔炉；未选 newB, newC, oldC 必须自动存库
    };
    const mockGame = {
        phase: 'selection',
        round: 3,
        ammoVault: [],
        ammoQueue: [oldA, oldB, oldC],
        replaceAmmoContext: owner,
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        sys_saveRunState: noop,
    };
    const context = {
        comparing: true,
        standalone: false,
        owner,
        slots: [
            { recipe: newA, oldIndex: -1 },
            { recipe: oldA, oldIndex: 0 },
            { recipe: oldB, oldIndex: 1 },
        ],
    };
    const simulation = {
        product: { damage: 7, pyro: 3, pierce: 2, _ammoFusion: { tier: 1 } },
        refundedFragments: 0,
        critBonusSp: 0,
    };
    const status = plinkoMod.commitPlinkoFusion(
        mockGame,
        context,
        { source: 'mag', index: 0 },
        { source: 'mag', index: 1 },
        simulation
    );
    assert.equal(status, 'ok', `commitPlinkoFusion 应返回 'ok'，实际=${status}`);
    assert.equal(simulation.archivedToVaultCount, 3, `应自动入库 3 枚未参合子弹，实际=${simulation.archivedToVaultCount}`);
    const vaultedTags = mockGame.ammoVault.map(r => r._tag).filter(Boolean);
    assert.ok(vaultedTags.includes('newB'), `未入选新弹 newB 蒸发，vault=${JSON.stringify(vaultedTags)}`);
    assert.ok(vaultedTags.includes('newC'), `未入选新弹 newC 蒸发，vault=${JSON.stringify(vaultedTags)}`);
    assert.ok(vaultedTags.includes('oldC'), `未入选旧弹 oldC 蒸发，vault=${JSON.stringify(vaultedTags)}`);
    assert.equal(vaultedTags.includes('newA'), false, '主弹不应重复入库');
    assert.equal(vaultedTags.includes('oldA'), false, '已被拆解副弹不应入库');
    assert.equal(mockGame.replaceAmmoContext._plinkoBenchedVaulted, true, '应打防重复入库标记');
});

// ============================================================================
// 8. 倍率合成演出：0 收益跳过 evolving + 动态逐颗边缘入场播报 + 进化大弹保留上移与左右对照板
// ============================================================================
await verifyAsync('V13#8', '倍率合成演出：零收益跳过 evolving、动态逐颗边缘入场播报、进化后大弹上移保留+下方左右对照板', async () => {
    const uiMod = await import('../src/ui/plinko_fusion_ui.js');
    const uiSrc = readText('src/ui/plinko_fusion_ui.js');
    assert.equal(typeof uiMod.computePlinkoEvolutionPlan, 'function', '缺少 computePlinkoEvolutionPlan 纯函数导出');
    assert.ok(uiMod.EVO_ORB_CALLOUTS && uiMod.EVO_ORB_CALLOUTS.damage === '增伤！' && uiMod.EVO_ORB_CALLOUTS.pyro === '火！');

    // (a) 0 收益严格跳过 evolving
    const planZero = uiMod.computePlinkoEvolutionPlan({ gains: { pyro: 0, bounce: 0 } });
    assert.equal(planZero.skipEvolution, true, '0 收益必须 skipEvolution === true');
    assert.equal(planZero.totalDuration, 0);

    // (b) 3 档动态节奏（<=4 -> 0.26s, 5..10 -> 0.15s, 11+ -> 0.095s）+ 0.28s 蓄力停顿 + 精准播报
    const planSmall = uiMod.computePlinkoEvolutionPlan({ gains: { damage: 1, pyro: 1, cryo: 1 } });
    assert.equal(planSmall.skipEvolution, false);
    assert.equal(planSmall.orbCount, 3);
    assert.equal(planSmall.perOrbInterval, 0.26);
    assert.equal(planSmall.holdPauseSec, 0.28);
    assert.ok(planSmall.orbs.some(o => o.callout.includes('增伤！')));
    assert.ok(planSmall.orbs.some(o => o.callout.includes('火！')));
    assert.ok(planSmall.orbs.some(o => o.callout.includes('冰！')));
    assert.ok(planSmall.glideUpSec > 0, '进化完成后应含平滑上移阶段 glideUpSec > 0');

    const planMed = uiMod.computePlinkoEvolutionPlan({ gains: { bounce: 4, pierce: 3 } });
    assert.equal(planMed.perOrbInterval, 0.15);

    const planLarge = uiMod.computePlinkoEvolutionPlan({ gains: { damage: 5, pyro: 5, cryo: 4 } });
    assert.equal(planLarge.perOrbInterval, 0.095);

    // (c) 运行时状态机接线：skipEvolution 跳过 evolving，进化完成后 evoShowcaseActive 保留顶部大弹+下方左右对照板
    assert.ok(uiSrc.includes('if (plan.skipEvolution)') && uiSrc.includes('completeEvolutionToSettled(W, H, { zeroGain: true })'));
    assert.ok(uiSrc.includes('session.evoShowcaseActive = !zeroGain') && uiSrc.includes('renderEvolutionComparisonPanel'));
    assert.ok(uiSrc.includes('新形态 ·') && uiSrc.includes("els.evoPanel.dataset.evoMode = 'zero-gain'"));
});

// ============================================================================
// 9. 属性精炼系统（Ver 13.1 八大独立超凡概率淬火 + 弹匣与库存双目标 + 防套利与 UI 入口）
// ============================================================================
await verifyAsync('V13#9', '属性精炼（Ver 13.1）：8 大独立超凡概率淬火（10%→100%）、轻损垫刀、不锁连射与弹匣/库存双路径', async () => {
    const refMod = await import('../src/combat/ammo_refinement.js');
    const readMod = await import('../src/utils/ammo_readability.js');
    assert.ok(refMod.REFINEMENT_RECIPES);
    assert.equal(Object.keys(refMod.REFINEMENT_RECIPES).length, 8, 'Ver 13.1 应定义 8 大独立超凡形态');
    assert.equal(typeof refMod.calcRefinementChance, 'function');
    assert.equal(typeof refMod.getEligibleRefinements, 'function');
    assert.equal(typeof refMod.previewRefinement, 'function');
    assert.equal(typeof refMod.applyRefinementToBullet, 'function');

    // (a) 疾风（>=3★门槛 bounce>=28, 5%..45%）
    assert.equal(refMod.calcRefinementChance({ damage: 3, bounce: 27 }, 'wind'), 0);
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, bounce: 28 }, 'wind') - 0.05) < 1e-4);
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, bounce: 64 }, 'wind') - 0.45) < 1e-4);
    const windPrev = refMod.previewRefinement({ damage: 3, bounce: 30, multicast: 2 }, 'wind');
    assert.equal(refMod.getRefineRank(windPrev.after, 'wind'), 1);
    assert.equal(windPrev.after.bounce, 22);
    assert.equal(windPrev.after.wind, undefined, 'P0-1: 精炼不得覆写原生 recipe.wind');
    assert.equal(readMod.isSingleShotLockedRecipe(windPrev.after), false, 'P0-1: 精炼后绝不锁死连射');

    // (b) 飞剑 & 集束星雨（>=3★门槛 pierce>=14, scatter>=11）
    assert.equal(refMod.calcRefinementChance({ damage: 3, pierce: 13 }, 'sword'), 0);
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, pierce: 14 }, 'sword') - 0.05) < 1e-4);
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, pierce: 34 }, 'sword') - 0.45) < 1e-4);
    assert.equal(refMod.calcRefinementChance({ damage: 3, scatter: 10 }, 'cluster'), 0);
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, scatter: 26 }, 'cluster') - 0.45) < 1e-4);
    const swordPrev = refMod.previewRefinement({ damage: 3, pierce: 16, multicast: 2 }, 'sword');
    assert.equal(refMod.getRefineRank(swordPrev.after, 'sword'), 1);
    assert.equal(swordPrev.after.pierce, 12);
    assert.notEqual(swordPrev.after.type, 'flying_sword', 'P0-1: 飞剑精炼不得覆写原生 type=flying_sword');

    // (c) 四象升华（solar/permafrost/tesla/plague >=24）与多元素棱镜反应核（>=21，仅限 ≥2 元素，绝不吃散射）
    for (const [fk, attr] of [['solar', 'pyro'], ['permafrost', 'cryo'], ['tesla', 'lightning'], ['plague', 'venom']]) {
        assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, [attr]: 24 }, fk) - 0.05) < 1e-4);
        assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, [attr]: 56 }, fk) - 0.45) < 1e-4);
    }
    assert.equal(refMod.calcRefinementChance({ damage: 3, pyro: 30 }, 'prism'), 0, '单元素不可炼棱镜');
    assert.equal(refMod.calcRefinementChance({ damage: 3, scatter: 30 }, 'prism'), 0, '纯散射严禁炼棱镜');
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, pyro: 11, cryo: 10, scatter: 8 }, 'prism') - 0.05) < 1e-4, '棱镜绝不吃散射');
    assert.ok(Math.abs(refMod.calcRefinementChance({ damage: 3, pyro: 25, cryo: 25 }, 'prism') - 0.45) < 1e-4);
    const prismPrev = refMod.previewRefinement({ damage: 3, pyro: 12, cryo: 12 }, 'prism');
    assert.equal(refMod.getRefineRank(prismPrev.after, 'prism'), 1);
    assert.ok(prismPrev.after.pyro >= 1 && prismPrev.after.cryo >= 1);
    assert.equal((12 - prismPrev.after.pyro) + (12 - prismPrev.after.cryo), 6, '棱镜 Ⅰ 阶应按比例消耗 6 层元素');

    // (d) 精炼态严禁进入熔炉 DISSOLVE_ATTR_KEYS 防套利
    const { DISSOLVE_ATTR_KEYS } = await import('../src/plinko_fusion.js');
    for (const key of ['_refine', 'wind', 'flying_sword', 'sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism']) {
        assert.equal(DISSOLVE_ATTR_KEYS.includes(key), false, `${key} 严禁进入 DISSOLVE_ATTR_KEYS`);
    }

    // (e) applyRefinementToBullet 同时支持 mag 与 vault（无保底/零垫刀）
    const mockGame = {
        round: 1,
        runFragments: 0,
        runRefineCount: 0,
        firstRefineTicket: false,
        ammoQueue: [{ damage: 4, bounce: 30 }],
        ammoVault: [{ damage: 5, pierce: 16 }],
        workshopRun: { baseMagazine: [{ damage: 4, bounce: 30 }] },
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        sys_saveRunState: noop,
    };
    const failRes = refMod.applyRefinementToBullet(mockGame, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.99 });
    assert.equal(failRes.ok && !failRes.succeeded, true);
    assert.equal(mockGame.ammoQueue[0].bounce, 29);
    assert.equal(refMod.getRefinePity(mockGame.ammoQueue[0], 'wind'), 0);
    assert.equal(mockGame.runFragments, 3);

    const succMag = refMod.applyRefinementToBullet(mockGame, { source: 'mag', index: 0 }, 'wind', { rng: () => 0.0 });
    assert.equal(succMag.ok && succMag.succeeded, true);
    assert.equal(refMod.getRefineRank(mockGame.ammoQueue[0], 'wind'), 1);
    const succVault = refMod.applyRefinementToBullet(mockGame, { source: 'vault', index: 0 }, 'sword', { rng: () => 0.0 });
    assert.equal(succVault.ok && succVault.succeeded, true);
    assert.equal(refMod.getRefineRank(mockGame.ammoVault[0], 'sword'), 1);

    assert.ok(readText('src/ui/plinko_fusion_ui.js').includes('ammo_refinement'));
    assert.ok(readText('src/combat/ammo_vault.js').includes('ammo_refinement'));
});

// ============================================================================
// 10. 技能渐进解锁 + 过载削弱 + Lv3 升级 + 炼金默认常驻 + 伤害统计汉化 + 3×3 符文图鉴
// ============================================================================
await verifyAsync('V13#10', '技能渐进解锁（0→过载削弱→Lv3）+ 炼金默认常驻 + 伤害统计汉化 + 3×3 符文图鉴', async () => {
    const { CONFIG, SKILL_DB, RELIC_DB } = await import('../src/config.js');
    const { combat_system } = await import('../src/combat_system.js');
    const { rune_launcher_system } = await import('../src/ui/rune_launcher.js');

    // (a) CONFIG 技能削弱与成长配置
    assert.ok(CONFIG.skillProgression && CONFIG.skillProgression.maxLevel === 3, '缺少 CONFIG.skillProgression');
    const overloadSkill = (SKILL_DB || []).find(s => s && s.id === 'skill_overload_chamber');
    assert.ok(overloadSkill, 'SKILL_DB 未找到 skill_overload_chamber');
    assert.equal(overloadSkill.params?.damageFlat, 1);
    assert.equal(overloadSkill.params?.damagePerLv, 1);
    assert.equal(overloadSkill.params?.attrBonus, 1);
    assert.equal(overloadSkill.params?.bounceBonus, 2);
    assert.equal(overloadSkill.params?.bounceBonusLv3, 3);
    assert.ok(!overloadSkill.params?.multicastBonus && !overloadSkill.params?.damageMult, '过载填装不得保留免费连射或 ×1.5 乘算');

    // (b) 开局零技能 → 首满充能仅解锁削弱版过载填装 → 实放验证数值 → 升至 Lv3
    const host = {
        width: 375,
        height: 667,
        round: 1,
        phase: 'combat',
        isEnemyTurn: false,
        firstSkillChargeUnlocked: false,
        skillLevels: {},
        activeSkills: [],
        unlockedSkills: [],
        equippedSkillIds: [],
        purchasedSkillIds: [],
        skillPoints: 0,
        skillChargeActualValue: 0,
        skillChargeTempValue: 0,
        skillChargeLevel: 0,
        runFragments: 200,
        ownedRelics: [],
        activeRunewordEffects: {},
        _activeRunewordIds: new Set(),
        activeElementResonances: {},
        ammoQueue: [{ damage: 3, bounce: 1, pyro: 1, multicast: 0 }],
        runeGrid: [],
        enemies: [],
        shotIdCounter: 0,
        potionAlchemyUnlocked: true,
        ui: {
            updateSkillPoints: noop,
            updateSkillBar: noop,
        },
        ui_renderSkills: noop,
        ui_renderMobileCombatDock: noop,
        ui_updateSkillBar: noop,
        ui_updateSkillPoints: noop,
        ui_updateAmmoUI: noop,
        ui_renderRecipeHUD: noop,
        spawn_createShockwave: noop,
        spawn_createParticle: noop,
        spawn_createFloatingText: noop,
        triggerScreenShake: noop,
        sys_saveRunState: noop,
        combat_recomputeActiveSkills: combat_system.combat_recomputeActiveSkills,
        combat_skillCharge_tryAward: combat_system.combat_skillCharge_tryAward,
        combat_skillCharge_syncLegacyState: combat_system.combat_skillCharge_syncLegacyState,
        combat_skillCharge_updateUI: noop,
        combat_upgradeSkill: combat_system.combat_upgradeSkill,
        combat_getSkillLevel: combat_system.combat_getSkillLevel,
        combat_getSkillLevelMultiplier: combat_system.combat_getSkillLevelMultiplier,
        combat_getSkillUpgradeInfo: combat_system.combat_getSkillUpgradeInfo,
        combat_getSkillSlotStatus: combat_system.combat_getSkillSlotStatus,
        combat_activateSkill: combat_system.combat_activateSkill,
        combat_activateSkillExtended: combat_system.combat_activateSkillExtended,
        combat_skillDispatch: combat_system.combat_skillDispatch,
        combat_playOverloadChamberVFX: noop,
        combat_playSkillCastVFX: noop,
    };

    host.combat_recomputeActiveSkills({ allowEditorPopup: false });
    assert.equal(host.activeSkills.length, 0, `R1 未满充能时 activeSkills 应为 0，实际=${host.activeSkills.length}`);

    // 首满充能（skillChargeActualValue = 1.0）→ 仅觉醒 1 个技能 skill_overload_chamber
    host.skillChargeActualValue = 1.0;
    const awarded = host.combat_skillCharge_tryAward();
    assert.equal(awarded, 1, '首满充能应发放 1 SP');
    assert.equal(host.firstSkillChargeUnlocked, true);
    assert.equal(host.activeSkills.length, 1, `首满充能应仅解锁 1 个初始技能，实际=${host.activeSkills.map(s => s.id).join(',')}`);
    assert.equal(host.activeSkills[0].id, 'skill_overload_chamber');

    // 实放 Lv.1 过载填装：+1 伤 / +1 火焰 / +2 弹射 / 零连射
    host.combat_activateSkill(host.activeSkills[0]);
    assert.equal(host.ammoQueue[0].damage, 4, `Lv1 过载应精确 +1 伤 (3->4)，实际=${host.ammoQueue[0].damage}`);
    assert.equal(host.ammoQueue[0].pyro, 2, `Lv1 过载应精确 +1 主色属性 (1->2)，实际=${host.ammoQueue[0].pyro}`);
    assert.equal(host.ammoQueue[0].bounce, 3, `Lv1 过载应精确 +2 弹射 (1->3)，实际=${host.ammoQueue[0].bounce}`);
    assert.equal(host.ammoQueue[0].multicast, 0, '过载填装严禁赠送连射');

    // 升级 Lv1 -> Lv2 -> Lv3，Lv3 后封顶拦截
    assert.equal(host.combat_upgradeSkill('skill_overload_chamber').ok, true);
    assert.equal(host.skillLevels.skill_overload_chamber, 2);
    assert.equal(host.combat_upgradeSkill('skill_overload_chamber').ok, true);
    assert.equal(host.skillLevels.skill_overload_chamber, 3);
    assert.equal(host.combat_upgradeSkill('skill_overload_chamber').ok, false, 'Lv3 满级不应继续升级');

    // 实放 Lv.3 过载填装：+3 伤 / +1 颜色属性 / +3 弹射 / 零连射
    host.skillPoints = 2;
    host.ammoQueue = [{ damage: 3, bounce: 1, cryo: 1, multicast: 0 }];
    host.combat_activateSkill(host.activeSkills[0]);
    assert.equal(host.ammoQueue[0].damage, 6, `Lv3 过载应精确 +3 伤 (3->6)，实际=${host.ammoQueue[0].damage}`);
    assert.equal(host.ammoQueue[0].cryo, 2, `Lv3 过载应精确 +1 主色属性 (1->2)，实际=${host.ammoQueue[0].cryo}`);
    assert.equal(host.ammoQueue[0].bounce, 4, `Lv3 过载应精确 +3 弹射 (1->4)，实际=${host.ammoQueue[0].bounce}`);
    assert.equal(host.ammoQueue[0].multicast, 0, 'Lv3 过载填装亦严禁赠送连射');

    // (c) potionAlchemyUnlocked 默认常驻 & relic_sage_apothecary 重做为强化遗物
    const coreSrc = readText('src/core.js');
    const gameSysSrc = readText('src/game_system.js');
    assert.ok(coreSrc.includes('this.potionAlchemyUnlocked = true;'), 'core.js 未默认开启 potionAlchemyUnlocked = true');
    assert.ok(gameSysSrc.includes('this.potionAlchemyUnlocked = true;'), 'game_system.js 新局未默认开启 potionAlchemyUnlocked = true');
    assert.equal(rune_launcher_system._ui_isPotionAlchemyUnlocked.call({ ownedRelics: [], potionAlchemyUnlocked: true }), true);
    assert.equal(rune_launcher_system._ui_isPotionAlchemyUnlocked.call({ ownedRelics: [] }), true, '未持有贤者药匣时炼金仍应默认常驻开启');
    const sageRelic = (RELIC_DB || []).find(r => r && r.id === 'relic_sage_apothecary');
    assert.ok(sageRelic && sageRelic.effect === 'enhance_potion_alchemy' && sageRelic.potionBonusCharges === 1 && sageRelic.failRefundRatio === 0.75, '贤者药匣未正确重做为炼金强化遗物');

    // (d) 伤害统计汉化 + 10 色语义 + 3×3 符文图鉴 + 正式设计文档
    assert.equal(CONFIG.ui?.damageStats?.bounce, '#f472b6');
    assert.equal(CONFIG.ui?.damageStats?.pierce, '#a855f7');
    assert.equal(CONFIG.ui?.damageStats?.damage, '#ef4444');
    assert.equal(CONFIG.ui?.damageStats?.cryo, '#67e8f9');
    assert.equal(CONFIG.ui?.damageStats?.pyro, '#fb923c');
    assert.equal(CONFIG.ui?.damageStats?.lightning, '#facc15');
    assert.equal(CONFIG.ui?.damageStats?.venom, '#4ade80');

    const hudSrc = readText('src/ui/hud.js');
    const rlSrc = readText('src/ui/rune_launcher.js');
    assert.ok(hudSrc.includes('总伤') && hudSrc.includes('第 ${index + 1} 发') && hudSrc.includes('本回合属性占比总览'), 'hud.js 伤害统计未完成中文化或缺少占比总览条');
    assert.ok(!hudSrc.includes('Shot #'), 'hud.js 仍残留英文 Shot #');
    assert.ok(hudSrc.includes('蓄能觉醒条（首次充满解锁主动技）'), 'hud.js 缺少 0 技态蓄能觉醒条');
    assert.ok(rlSrc.includes('_ui_renderCodexMiniMatrix') && rlSrc.includes('data-codex-matrix="3x3"') && rlSrc.includes('dataset.codexGroup'), 'rune_launcher.js 缺少 3×3 迷你法阵与四态分区');
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/design/v13_skill_and_alchemy_spec.md')), '缺少 docs/design/v13_skill_and_alchemy_spec.md');
    assert.ok(readText('docs/README.md').includes('v13_skill_and_alchemy_spec.md'), 'docs/README.md 未登记 v13_skill_and_alchemy_spec.md');
});

console.log(passes.join('\n'));
if (failures.length > 0) {
    console.error('\n' + failures.join('\n'));
    console.error(`\nVER 13.0 SYSTEM VALIDATION FAILED: ${failures.length} failure(s), ${passes.length} passed.`);
    process.exit(1);
}
console.log(`\nALL ${passes.length} VER 13.0 END-TO-END SYSTEM CHECKS PASSED.`);
