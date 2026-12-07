/**
 * tests/validate_v136_visual_codex.mjs — Ver 13.6 全站图鉴与局内「ICON 插画 + 数量」可视化验收
 *
 * 验证目标：
 *  1. 真理之书扩充 4 项核心机制条目（分馏仪 / 倍率熔炉 / 八大超凡淬火 / 工坊整备）+ 跨浮层叠开（fromOverlay）不破坏现场；
 *  2. 真理之书目录卡片、词条图鉴、底部配方抽屉全面升级为像素插画 + 数量可视化视图（长说明收进详情/折叠层）；
 *  3. 分馏仪顶栏、工坊三选一、倍率熔炉、超凡淬火、弹药解剖弹窗均改「ICON 插画 + 数量」并接入 📖 直达图鉴。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`[PASS] ${msg}`);
}

// ── 1. 真理之书 4 项核心机制说明 + 跨浮层叠开 + 2 列插画卡片 ──
{
    const systemsSrc = readText('src/systems.js');
    const uiSysSrc = readText('src/ui_system.js');
    const gameSysSrc = readText('src/game_system.js');
    const plinkoCss = readText('src/styles/plinko_fusion.css');

    for (const entryId of ['truth_core_fractionator', 'truth_core_plinko_forge', 'truth_core_refinement', 'truth_core_workshop_dispatch']) {
        assert.ok(systemsSrc.includes(`id: '${entryId}'`), `TRUTH_BOOK_CORE_ENTRIES 缺少 ${entryId}`);
    }
    assert.ok(systemsSrc.includes('truth-visual-card') && systemsSrc.includes('renderRecipeVisualCodex'), '真理之书插画目录卡片或配方插画网格缺失');
    assert.ok(uiSysSrc.includes('_overlayTruthBookOpen') && uiSysSrc.includes("panel.classList.toggle('is-from-overlay', fromOverlay)"), 'ui_openTruthBook 缺少跨浮层叠开支持');
    assert.ok(gameSysSrc.includes('this._overlayTruthBookOpen'), 'game_system 主循环未在叠开图鉴时驱动 TruthBook 演示动画');
    assert.ok(plinkoCss.includes('#phase-truth-book.is-from-overlay') && plinkoCss.includes('z-index: 10080 !important'), '叠开图鉴层级未高于全屏浮层');
    ok('1. 真理之书扩充 4 项系统完整说明、跨浮层叠加直达（z-index:10080）与 2 列插画卡片校验通过');
}

// ── 2. 词条图鉴与底部配方抽屉改为像素插画 + 数量 ──
{
    const rlSrc = readText('src/ui/rune_launcher.js');
    const indexHtml = readText('index.html');
    assert.ok(rlSrc.includes('renderRuneIconCountChips') && rlSrc.includes('codex-mat-img') && rlSrc.includes('rcx-detail-drawer'), '词条图鉴未切换为符文像素 ICON×数量 + 可折叠详情抽屉');
    assert.ok(!rlSrc.includes('按左侧 3×3 穿心轴摆放同系符文即可首次解锁'), '词条图鉴未发现卡片仍残留冗长说明句');
    assert.ok(indexHtml.includes('data-recipe-visual-codex="true"') && !indexHtml.includes('在敌人之间弹射，增加命中次数'), '底部抽屉 #tab-recipe 仍残留旧版纯文字卡片');
    ok('2. 词条图鉴（3×3 像素符文法阵 + ICON×数量 + 折叠详情）与底部配方插画网格校验通过');
}

// ── 3. 分馏仪顶栏 40 球配比改为 ICON 插画 + 数量 + 📖 跳转 ──
{
    const { computeChamberDistribution, renderChamberCompositionChipsHtml } = await import('../src/ui/gacha_ceremony.js');
    const gachaSrc = readText('src/ui/gacha_ceremony.js');
    const plan = computeChamberDistribution({ round: 3 });
    const chipsHtml = renderChamberCompositionChipsHtml(plan);
    assert.ok(chipsHtml.includes('gacha-comp-chip') && chipsHtml.includes(`×${plan.whiteCount}`) && chipsHtml.includes(`×${plan.bounceCount}`), 'renderChamberCompositionChipsHtml 应输出各弹珠 ICON + ×数量');
    assert.ok(chipsHtml.includes('is-miracle') && chipsHtml.includes('×1'), '奇迹金珠应显示独立金星 ×1 徽标');
    assert.ok(gachaSrc.includes('data-gacha-codex') && gachaSrc.includes("entryId: 'truth_core_fractionator'"), '分馏仪缺少 📖 直达真理之书入口');
    ok('3. 炼金分馏仪顶栏像素弹珠 ICON+数量配比条与 📖 图鉴直达按钮校验通过');
}

// ── 4. 工坊三选一 / 倍率熔炉 / 超凡淬火 / 弹药详情全量 ICON 插画 + 数量 + 📖 跳转 ──
{
    const uiSysSrc = readText('src/ui_system.js');
    const hallSrc = readText('src/ui/workshop_hall_ui.js');
    const plinkoUiSrc = readText('src/ui/plinko_fusion_ui.js');
    const vaultSrc = readText('src/combat/ammo_vault.js');
    const cardSrc = readText('src/ui/bullet_card.js');

    assert.ok(
        (uiSysSrc.includes('data-nwd-codex') && hallSrc.includes('data-nwd-codex'))
        && (hallSrc.includes('awh-stations') || uiSysSrc.includes('nwd-art-box')),
        '工坊三仪殿未接入像素场景/图鉴直达'
    );
    assert.ok(!uiSysSrc.includes('把副弹属性拆成彩色属性珠投入 12 槽倍率熔炉'), '工坊三选一仍残留大段说明文字');

    assert.ok(plinkoUiSrc.includes('data-pf="codex"') && plinkoUiSrc.includes("entryId: session.viewMode === 'refine' ? 'truth_core_refinement' : 'truth_core_plinko_forge'"), '倍率熔炉缺少 📖 图鉴跳转');
    assert.ok(!plinkoUiSrc.includes('summarizeDonorMarbles') && plinkoUiSrc.includes('summarizeMarbles(marbles)'), '倍率熔炉应调用已导入的 summarizeMarbles(marbles)');
    assert.ok(!plinkoUiSrc.includes('先选定主弹与副弹，再将副弹拆成属性珠投入倍率机'), '倍率熔炉顶栏仍残留长说明副标');

    assert.ok(vaultSrc.includes('data-refine-codex') && vaultSrc.includes('data-av-codex') && vaultSrc.includes('rf-mini-pill'), '弹药库/淬火缺少 ICON+数量微标与 📖 图鉴跳转');
    assert.ok(cardSrc.includes('vbc-anatomy-icon-grid') && cardSrc.includes('getAttributeIconSrcByKey') && cardSrc.includes('data-anatomy-codex'), '弹药解剖卡未改为像素 ICON+数量网格与点击直达图鉴');
    assert.ok(!cardSrc.includes('vbc-anatomy-row-desc'), '弹药解剖卡行内仍残留长段文字说明');
    ok('4. 工坊三选一、倍率熔炉、超凡淬火与弹药解剖卡均已切换为 ICON 插画+数量并接入真理之书直达');
}

console.log(`\nALL ${passed} VER 13.6 VISUAL CODEX CHECKS PASSED.`);
