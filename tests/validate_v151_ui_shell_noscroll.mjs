/**
 * tests/validate_v151_ui_shell_noscroll.mjs
 * Ver 15.1 全站游戏级固定视口壳（App Shell）自动化门禁：
 *   铁律：所有主页面与全屏浮层外框严禁整页竖直滚动（锁定 height:100% / max-height:100dvh /
 *   overflow:hidden + 固定实底顶栏/页签/底栏），仅内部明确的物品/条目/设置/卡片列表允许竖滚。
 *
 * 运行方式：node tests/validate_v151_ui_shell_noscroll.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/**
 * 轻量 CSS AST 解析器：展开 @media / @supports，保留 media 上下文与 !important 标志
 */
function parseCssAst(cssText, media = null) {
    const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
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
        if (/^@(?:media|supports)\b/i.test(header)) {
            rules.push(...parseCssAst(body, media ? `${media} && ${header}` : header));
        } else if (!/^@keyframes\b/i.test(header)) {
            const decls = {};
            for (const part of body.split(';')) {
                const idx = part.indexOf(':');
                if (idx === -1) continue;
                const prop = part.slice(0, idx).trim().toLowerCase();
                const rawVal = part.slice(idx + 1).trim();
                const important = /!important\s*$/i.test(rawVal);
                const val = rawVal.replace(/!important\s*$/i, '').trim();
                if (prop) decls[prop] = { val, important };
            }
            const selectors = header.split(',').map(s => s.trim()).filter(Boolean);
            rules.push({ selectors, rawSelector: header, decls, media });
        }
        i = j;
    }
    return rules;
}

function extractInlineStyle(html) {
    const m = html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/i);
    return m ? m[1] : '';
}

function getTagOpenHtml(html, id) {
    const re = new RegExp(`<([a-z0-9-]+)\\b[^>]*\\bid=["']${id}["'][^>]*>`, 'i');
    const m = html.match(re);
    return m ? m[0] : '';
}

function getEffectiveOverflow(allAstRules, targetSelector) {
    let effOverflow = null;
    let effOverflowY = null;
    const apply = (cur, next) => {
        if (!next) return cur;
        if (!cur) return next;
        if (cur.important && !next.important) return cur;
        return next;
    };
    for (const rule of allAstRules) {
        if (!rule.selectors.some(sel => sel === targetSelector)) continue;
        if (rule.decls['overflow']) {
            effOverflow = apply(effOverflow, rule.decls['overflow']);
            effOverflowY = apply(effOverflowY, rule.decls['overflow']);
        }
        if (rule.decls['overflow-y']) {
            effOverflowY = apply(effOverflowY, rule.decls['overflow-y']);
        }
    }
    return { overflow: effOverflow, overflowY: effOverflowY };
}

const indexHtml = readText('index.html');
const inlineStyle = extractInlineStyle(indexHtml);
const tokensCss = readText('src/ui/kit/tokens.css');
const bitmapCss = readText('src/styles/bitmap_ui.css');
const pixelThemeCss = readText('src/styles/pixel_theme.css');
const pixelWorkshopCss = readText('src/styles/pixel_workshop.css');
const workshopFlowCss = readText('src/styles/workshop_flow.css');
const plinkoCss = readText('src/styles/plinko_fusion.css');
const workshopEditorCss = readText('src/styles/workshop_editor.css');

// 按 index.html 真实加载顺序拼接 CSS AST
const orderedRules = [
    ...parseCssAst(workshopEditorCss),
    ...parseCssAst(inlineStyle),
    ...parseCssAst(bitmapCss),
    ...parseCssAst(tokensCss),
    ...parseCssAst(pixelThemeCss),
    ...parseCssAst(pixelWorkshopCss),
    ...parseCssAst(workshopFlowCss),
    ...parseCssAst(plinkoCss),
];

const tokensAst = parseCssAst(tokensCss);
const pixelThemeAst = parseCssAst(pixelThemeCss);
const plinkoAst = parseCssAst(plinkoCss);
const pixelWorkshopAst = parseCssAst(pixelWorkshopCss);
const workshopFlowAst = parseCssAst(workshopFlowCss);
const workshopEditorAst = parseCssAst(workshopEditorCss);
const inlineAst = parseCssAst(inlineStyle);

let passed = 0;
const ok = (msg) => {
    passed++;
    console.log(`[PASS] ${msg}`);
};

// ── 1. tokens.css 标准游戏固定视口壳（App Shell）语义原语与 16+ 外框锁死 ──
{
    const findRule = (ast, sel) => ast.find(r => r.selectors.includes(sel));
    const shell = findRule(tokensAst, '.alch-viewport-shell');
    const header = findRule(tokensAst, '.alch-shell-header');
    const tabs = findRule(tokensAst, '.alch-shell-tabs');
    const list = findRule(tokensAst, '.alch-scroll-list');
    const footer = findRule(tokensAst, '.alch-shell-footer');

    assert.ok(shell, 'tokens.css 必须导出 .alch-viewport-shell');
    assert.equal(shell.decls['overflow']?.val, 'hidden', '.alch-viewport-shell 必须 overflow: hidden');
    assert.equal(shell.decls['max-height']?.val, '100dvh', '.alch-viewport-shell 必须 max-height: 100dvh');
    assert.equal(shell.decls['display']?.val, 'flex');
    assert.equal(shell.decls['flex-direction']?.val, 'column');

    assert.ok(header, 'tokens.css 必须导出 .alch-shell-header');
    assert.equal(header.decls['flex']?.val, '0 0 auto');
    assert.equal(header.decls['background']?.val, '#0c0e17', '.alch-shell-header 必须实底 #0c0e17 防透字');

    assert.ok(tabs, 'tokens.css 必须导出 .alch-shell-tabs');
    assert.equal(tabs.decls['display']?.val, 'flex');
    assert.equal(tabs.decls['flex-wrap']?.val, 'nowrap');
    assert.equal(tabs.decls['overflow-x']?.val, 'auto');
    assert.equal(tabs.decls['overflow-y']?.val, 'hidden');

    assert.ok(list, 'tokens.css 必须导出 .alch-scroll-list');
    assert.equal(list.decls['flex']?.val, '1 1 0');
    assert.equal(list.decls['min-height']?.val, '0');
    assert.equal(list.decls['overflow-y']?.val, 'auto');
    assert.equal(list.decls['overflow-x']?.val, 'hidden');
    assert.equal(list.decls['overscroll-behavior']?.val, 'contain');

    assert.ok(footer, 'tokens.css 必须导出 .alch-shell-footer');
    assert.equal(footer.decls['flex']?.val, '0 0 auto');

    const lockedRoots = [
        '#phase-truth-book', '#phase-pause', '#phase-gameover', '#phase-shop',
        '#phase-selection', '#phase-relic', '#phase-meta', '#phase-rune-launcher',
        '#plinko-fusion-overlay', '#gacha-draw-overlay', '#bullet-showcase-overlay',
        '#ammo-vault-overlay', '#bullet-anatomy-overlay', '#bullet-visual-demo-overlay',
        '#rune-anvil-forge-overlay', '#mobile-skill-guide-overlay',
    ];
    for (const sel of lockedRoots) {
        const hit = tokensAst.find(r => r.selectors.includes(sel) && r.decls['overflow']?.val === 'hidden' && r.decls['overflow']?.important);
        assert.ok(hit, `tokens.css 必须对 ${sel} 强制 overflow: hidden !important`);
    }
    assert.ok(
        !/(?:^|,|\s)(?:html|body|\*)\s*\{[^}]*overflow\s*:\s*hidden\s*!important/si.test(tokensCss + indexHtml),
        '严禁对 html / body / * 施放全局 overflow: hidden !important（保留移动端契约）'
    );
    ok('1/6 tokens.css 导出 5 大 App Shell 原语并锁死 16+ 主页面与全屏浮层外框（且零污染 html/body/*）');
}

// ── 2. 全站 8 大主页面外框在最终生效 CSS 与 HTML 内联属性中严禁整页竖滚 ──
{
    const mainPages = [
        '#phase-truth-book', '#phase-pause', '#phase-gameover', '#phase-shop',
        '#phase-selection', '#phase-relic', '#phase-meta', '#phase-rune-launcher',
    ];
    for (const sel of mainPages) {
        const eff = getEffectiveOverflow(orderedRules, sel);
        assert.equal(
            eff.overflowY?.val,
            'hidden',
            `${sel} 最终生效 overflow-y 必须为 hidden（实测 ${eff.overflowY?.val || 'unset'}）`
        );
        const id = sel.slice(1);
        const openTag = getTagOpenHtml(indexHtml, id);
        assert.ok(openTag, `index.html 缺少 ${sel}`);
        assert.ok(!/overflow-y\s*:\s*auto/i.test(openTag), `${sel} 行内 style 禁止 overflow-y: auto`);
        assert.ok(!/\boverflow-y-auto\b/.test(openTag), `${sel} class 禁止 overflow-y-auto`);
    }

    // 同步断言关键外框在 inline <style> 中也已彻底清除 overflow-y: auto（不再依赖覆盖苟活）
    for (const sel of ['#phase-pause', '#phase-gameover', '#phase-relic', '#pc-right-sidebar #phase-rune-launcher', '#phase-rune-launcher .rune-launcher-card']) {
        const bad = inlineAst.find(r => r.selectors.includes(sel) && r.decls['overflow-y']?.val === 'auto');
        assert.ok(!bad, `index.html <style> 中 ${sel} 仍残留 overflow-y: auto`);
    }
    const launcherCardTag = indexHtml.match(/<div\s+class="rune-launcher-card[^"]*"[^>]*>/i)?.[0] || '';
    assert.ok(launcherCardTag && !/\boverflow-y-auto\b/.test(launcherCardTag), '.rune-launcher-card HTML class 严禁残留 overflow-y-auto');
    ok('2/6 全站 8 大主页面外框与 .rune-launcher-card 在最终 CSS 级联与 HTML 行内属性中 100% 禁止整页竖滚');
}

// ── 3. 真理之书 DOM 结构 + 移动端二级切换（.is-detail-open）+ 单行横向胶囊 + 桌面双栏 ──
{
    const tbStart = indexHtml.indexOf('id="phase-truth-book"');
    const tbEnd = indexHtml.indexOf('id="phase-relic"');
    assert.ok(tbStart > 0 && tbEnd > tbStart, '无法定位 #phase-truth-book DOM 区间');
    const tbHtml = indexHtml.slice(tbStart, tbEnd);

    // .truth-sidebar 外框禁滚，分类/搜索处于固定区，只有 #truth-entry-list 内滚
    const sidebarTag = tbHtml.match(/<div\s+class="truth-sidebar[^"]*"[^>]*>/i)?.[0] || '';
    assert.ok(sidebarTag, '缺少 .truth-sidebar');
    assert.ok(!/\boverflow-y-auto\b/.test(sidebarTag), '.truth-sidebar 外框不得再带 overflow-y-auto');
    assert.ok(/\boverflow-hidden\b/.test(sidebarTag), '.truth-sidebar 外框必须带 overflow-hidden');

    const tabsIdx = tbHtml.indexOf('id="truth-category-tabs"');
    const searchIdx = tbHtml.indexOf('id="truth-search"');
    const listIdx = tbHtml.indexOf('id="truth-entry-list"');
    assert.ok(tabsIdx > 0 && searchIdx > tabsIdx && listIdx > searchIdx, '#truth-category-tabs 与 #truth-search 必须位于 #truth-entry-list 之前的非滚动固定区');

    const listTag = getTagOpenHtml(tbHtml, 'truth-entry-list');
    assert.ok(/\boverflow-y-auto\b/.test(listTag) && /\balch-scroll-list\b/.test(listTag), '#truth-entry-list 必须为唯一内部滚动条目列表');

    const detailScrollTag = getTagOpenHtml(tbHtml, 'truth-detail-scroll');
    assert.ok(detailScrollTag && /\balch-scroll-list\b/.test(detailScrollTag), '#truth-detail-scroll 必须独立可滚');
    assert.ok(tbHtml.includes('id="truth-mobile-back-btn"'), '#truth-content 顶部必须提供 #truth-mobile-back-btn 返回列表按钮');

    // CSS AST 检查：<900px 二级切换 + 单行横向分类条 + >=900px 桌面双栏
    const combinedTruthAst = [...pixelThemeAst, ...plinkoAst];
    const hasMobileCatalogHideDetail = combinedTruthAst.some(
        r => r.media && /max-width:\s*899px/.test(r.media)
            && r.selectors.includes('#phase-truth-book:not(.is-detail-open) #truth-detail-panel')
            && r.decls['display']?.val === 'none'
    );
    const hasMobileDetailHideSidebar = combinedTruthAst.some(
        r => r.media && /max-width:\s*899px/.test(r.media)
            && r.selectors.includes('#phase-truth-book.is-detail-open .truth-sidebar')
            && r.decls['display']?.val === 'none'
    );
    const hasSingleRowTabs = combinedTruthAst.some(
        r => r.selectors.includes('#phase-truth-book #truth-category-tabs')
            && r.decls['flex-wrap']?.val === 'nowrap'
            && r.decls['overflow-x']?.val === 'auto'
            && r.decls['overflow-y']?.val === 'hidden'
    );
    const hasDesktopTwoCol = pixelThemeAst.some(
        r => r.media && /min-width:\s*900px/.test(r.media)
            && r.selectors.includes('#phase-truth-book .truth-sidebar')
            && r.decls['width']?.val === '340px'
    );
    assert.ok(hasMobileCatalogHideDetail, '缺少 <900px 目录态隐藏 #truth-detail-panel 规则');
    assert.ok(hasMobileDetailHideSidebar, '缺少 <900px 详情态隐藏 .truth-sidebar 规则');
    assert.ok(hasSingleRowTabs, '缺少 #truth-category-tabs 单行横向胶囊规则（flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden）');
    assert.ok(hasDesktopTwoCol, '缺少 >=900px 桌面端 340px 左列表 + 右详情双栏规则');
    ok('3/6 #phase-truth-book 固定头/单行分类条/搜索 + 纯 #truth-entry-list 内滚 + <900px .is-detail-open 二级切换 + >=900px 双栏验证通过');
}

// ── 4. 逐页检查固定头底与唯一内滚容器（暂停 / 结算 / 炼金台 / 商店 / 选珠 / 遗物 / 首页） ──
{
    // #phase-pause
    const pauseScrollTag = getTagOpenHtml(indexHtml, 'pause-scroll-region');
    assert.ok(/\boverflow-y-auto\b/.test(pauseScrollTag) && /\balch-scroll-list\b/.test(pauseScrollTag), '#pause-scroll-region 必须为暂停页唯一内滚容器');

    // #phase-gameover
    const goContentTag = getTagOpenHtml(indexHtml, 'gameover-content');
    assert.ok(/\boverflow-y-auto\b/.test(goContentTag), '#gameover-content 必须承载结算明细内部滚动');
    assert.ok(
        inlineAst.some(r => r.selectors.includes('#gameover-content > .gameover-header') && r.decls['position']?.val === 'sticky' && r.decls['background']?.val === '#0c0e17')
        && inlineAst.some(r => r.selectors.includes('#gameover-content > .gameover-buttons') && r.decls['position']?.val === 'sticky' && r.decls['background']?.val === '#0c0e17'),
        '#phase-gameover 必须实底钉死顶部标题(.gameover-header)与底部操作按钮(.gameover-buttons)'
    );

    // #phase-rune-launcher
    assert.ok(
        inlineAst.some(r => r.selectors.includes('#rune-launcher-content:not(.hidden)') && r.decls['overflow-y']?.val === 'auto')
        && inlineAst.some(r => r.selectors.includes('#rune-codex-list') && r.decls['overflow-y']?.val === 'auto'),
        '#phase-rune-launcher 必须仅由活动页签内部列表滚动，顶栏/页签/锻铁入口固定'
    );

    // #phase-shop
    const shopItemsTag = getTagOpenHtml(indexHtml, 'shop-items-container');
    assert.ok(/\boverflow-y-auto\b/.test(shopItemsTag), '#shop-items-container 必须为商店唯一内滚列表');

    // #phase-selection
    assert.ok(
        inlineAst.some(r => r.selectors.includes('#phase-selection .marble-grid') && r.decls['overflow-y']?.val === 'auto')
        && inlineAst.some(r => r.selectors.includes('#phase-selection #marble-preview-panel') && r.decls['overflow-y']?.val === 'auto'),
        '#phase-selection 必须仅允许 .marble-grid / #marble-preview-panel 内部滚动'
    );

    // #phase-relic
    const badRelicShell = pixelThemeAst.find(r => r.selectors.includes('#phase-relic .relic-shell') && r.decls['overflow-y']?.val === 'auto');
    assert.ok(!badRelicShell, 'pixel_theme.css 中 #phase-relic .relic-shell 不得再设置 overflow-y: auto');
    assert.ok(
        pixelThemeAst.some(r => r.selectors.includes('#phase-relic #relic-container') && r.decls['overflow-y']?.val === 'auto'),
        '#phase-relic 必须仅允许 #relic-container / #relic-preview-panel 内部滚动'
    );

    // #phase-meta
    const badMetaContent = [...pixelWorkshopAst, ...workshopFlowAst].find(
        r => r.selectors.some(s => s.includes('#phase-meta .meta-content')) && r.decls['overflow-y']?.val === 'auto'
    );
    assert.ok(!badMetaContent, '#phase-meta .meta-content 禁止竖直滚动');

    ok('4/6 暂停 / 结算 / 炼金台 / 商店 / 选珠 / 遗物 / 首页全部实现固定头底 + 仅内部列表可滚');
}

// ── 5. 全部弹窗 / 浮层样式表外框禁滚审计（plinko_fusion / pixel_theme / workshop_flow / workshop_editor） ──
{
    const forbiddenOuterScrollSheets = [
        [plinkoAst, '.vbc-anatomy-sheet', 'plinko_fusion.css'],
        [plinkoAst, '.pf-evo-card', 'plinko_fusion.css'],
        [pixelThemeAst, '#emplacement-inspection', 'pixel_theme.css'],
        [pixelThemeAst, 'dialog.ammo-fusion-sheet', 'pixel_theme.css'],
        [workshopFlowAst, '#phase-gathering .workshop-hud', 'workshop_flow.css'],
        [workshopEditorAst, '.we-panel', 'workshop_editor.css'],
    ];
    for (const [ast, sel, file] of forbiddenOuterScrollSheets) {
        const bad = ast.find(r => r.selectors.includes(sel) && r.decls['overflow-y']?.val === 'auto');
        assert.ok(!bad, `${file} 外层面板 ${sel} 严禁 overflow-y: auto（必须外框 overflow: hidden，仅内部列表滚动）`);
        const good = ast.find(r => r.selectors.includes(sel) && r.decls['overflow']?.val === 'hidden');
        assert.ok(good, `${file} 外层面板 ${sel} 必须显式 overflow: hidden`);
    }

    // 校验对应的内部滚动列表均已就位
    assert.ok(plinkoAst.some(r => r.selectors.includes('.vbc-anatomy-list') && r.decls['overflow-y']?.val === 'auto'), '弹药解剖必须由 .vbc-anatomy-list 内滚');
    assert.ok(plinkoAst.some(r => r.selectors.includes('.pf-evo-grid') && r.decls['overflow-y']?.val === 'auto'), '熔炉进化卡必须由 .pf-evo-grid 内滚');
    assert.ok(plinkoAst.some(r => r.selectors.includes('.av-vault-list') && r.decls['overflow-y']?.val === 'auto'), '弹药库必须由 .av-vault-list 内滚');
    assert.ok(plinkoAst.some(r => r.selectors.includes('.bvd-grid') && r.decls['overflow-y']?.val === 'auto'), '特效画廊必须由 .bvd-grid 内滚');
    assert.ok(plinkoAst.some(r => r.selectors.includes('.msg-sheet > .alch-modal-header') && r.decls['position']?.val === 'sticky'), '技能抽屉顶栏必须实底常驻不滚丢');
    assert.ok(workshopEditorAst.some(r => r.selectors.includes('.we-section') && r.decls['overflow-y']?.val === 'auto'), '钉盘编辑器必须由 .we-section 内滚');
    assert.ok(workshopFlowAst.some(r => r.selectors.includes('#phase-gathering .workshop-hud > .workshop-main') && r.decls['overflow-y']?.val === 'auto'), '研磨台必须由 .workshop-main / .workshop-results 内滚');
    assert.ok(pixelThemeAst.some(r => r.selectors.includes('#emplacement-inspection .load-formula') && r.decls['overflow-y']?.val === 'auto'), '炮膛检视必须由 .load-formula 内滚');
    ok('5/6 全站 8 类弹窗/浮层外框（弹药解剖/进化卡/弹药库/画廊/技能抽屉/炮膛检视/合成弹窗/研磨台/钉盘编辑器）全部锁定外框禁滚 + 仅内部列表可滚');
}

// ── 6. 版本号与缓存同步保护（Ver 15.x + index.html === sw.js） ──
{
    const swJs = readText('sw.js');
    const htmlV = (indexHtml.match(/\?v=(20\d{6}-v[\w.]+)/) || [])[1];
    const swV = (swJs.match(/CACHE_VERSION\s*=\s*'v(20\d{6}-v[\w.]+)'/) || [])[1];
    assert.ok(/Ver 15\.\d+/.test(indexHtml), 'index.html 必须为 Ver 15.x');
    assert.ok(htmlV && swV && htmlV === swV, `index.html(${htmlV}) 与 sw.js(${swV}) ?v= 缓存参数必须一致`);
    ok(`6/6 Ver 15.x 版本号与 ?v=${htmlV} 缓存参数完整同步`);
}

console.log(`\nALL ${passed}/6 VER 15.1 UI SHELL NO-SCROLL CHECKS PASSED.`);
