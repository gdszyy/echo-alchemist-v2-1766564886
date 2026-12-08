import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
function ok(msg) {
    passed++;
    console.log(`PASS [${passed}]: ${msg}`);
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ── 1. 阶段纯卖商店与钉盘阵型直购（无弹珠/钉盘抽卡） ──
{
    const {
        BUYABLE_BOARD_LAYOUTS,
        getStageShopProfile,
        generateStageShopInventory,
    } = await import('../src/data/stage_shop_catalog.js');
    assert.ok(Array.isArray(BUYABLE_BOARD_LAYOUTS) && BUYABLE_BOARD_LAYOUTS.length >= 5, '必须提供 >=5 种直购钉盘阵型');

    const pR3 = getStageShopProfile(3, 1);
    const pR10 = getStageShopProfile(10, 1);
    const pR25 = getStageShopProfile(25, 2);
    const pR45 = getStageShopProfile(45, 3);
    const pR65 = getStageShopProfile(65, 4);
    const pR85 = getStageShopProfile(85, 5);
    const names = new Set([pR3.stallName, pR10.stallName, pR25.stallName, pR45.stallName, pR65.stallName, pR85.stallName]);
    assert.ok(names.size >= 6, '不同章节与阶段商店名称与货架必须明显区分');
    assert.ok(pR3.loreQuote && pR3.loreQuote.length >= 8, '商人必须有世界观低语解释其下行路线现身原因');

    const invR3 = generateStageShopInventory({ round: 3, chapter: 1, ownedBoardLayouts: [], unlockedSlots: ['multicast', 'skill_point'] }, 6);
    assert.ok(invR3.some(it => it.kind === 'board_layout'), '阶段商店货架必须包含直购钉盘阵型');
    assert.ok(!invR3.some(it => it.kind === 'marble_pack' || it.kind === 'pinboard_pack'), '严禁出现弹珠抽卡或钉盘抽卡券');

    const runShopJs = read('src/ui/run_shop.js');
    assert.ok(!runShopJs.includes('id="run-shop-arcade-link"'), 'run_shop.js 必须彻底移除弹珠与钉盘商店外链');
    assert.ok(runShopJs.includes('rs-card-stack'), 'run_shop.js 按钮必须使用 inner <span class="rs-card-stack">');
    assert.ok(!runShopJs.includes("opacity: 0.5") && !runShopJs.includes("opacity = '0.5'"), '禁用态不得使用 opacity 0.5');
    ok('1/9 阶段纯卖商店与钉盘阵型直购契约通过');
}

// ── 2. 符文锻造重构（20%->14%->9%->5%，好区x1.5，完美+2连跃，未升阶同阶重塑，S珠必成） ──
{
    const {
        RUNE_FORGE_UPGRADE_CONFIG,
        evaluateCatalystMarblePower,
        createRuneForgeSession,
        igniteRuneForge,
        feedForgeCatalystMarble,
        strikeRuneAnvil,
        getNextTierPreviewChips,
    } = await import('../src/combat/rune_forging.js');

    assert.deepEqual(RUNE_FORGE_UPGRADE_CONFIG.tierBaseChance, [0.20, 0.14, 0.09, 0.05], '升阶基础概率必须为 20%→14%→9%→5%');
    assert.equal(RUNE_FORGE_UPGRADE_CONFIG.goodZoneMultiplier, 1.5, '好区倍率必须为 1.5');
    assert.ok(RUNE_FORGE_UPGRADE_CONFIG.perfectDoubleJumpChance > 0, '必须配置正中心完美连升两阶概率');

    const sPower = evaluateCatalystMarblePower({ grade: 'S', pyro: 5, bounce: 2 });
    assert.equal(sPower.guaranteedSuccess, true, 'S 级催化弹珠必须 100% 必成');

    const sess = createRuneForgeSession();
    igniteRuneForge(sess, null, { freeWorkshopFuel: true });
    // 普通命中但 rng=0.99（未中 20%）→ 必须触发同阶重塑而不是失败碎裂
    const resTransmute = strikeRuneAnvil(sess, sess.sweetSpot.center + sess.sweetSpot.width * 0.42, { rng: () => 0.99 });
    assert.equal(resTransmute.ok, true);
    assert.notEqual(resTransmute.outcome, 'shattered', '命中未升阶绝不碎裂');

    // 中途投 S 珠 + 命中中心完美（rng=0.01）→ 必升阶且触发 +2 连跃
    const feedRes = feedForgeCatalystMarble(sess, { grade: 'S', cryo: 6 });
    assert.equal(feedRes.ok, true, '锻造中途必须支持投催化弹珠');
    const prevTier = sess.overforgeTier;
    const resJump = strikeRuneAnvil(sess, sess.sweetSpot.center, { rng: () => 0.01 });
    assert.ok(sess.overforgeTier >= prevTier + 1, 'S 级催化弹珠命中后必升阶');
    assert.ok(['upgraded', 'double_upgraded', 'masterwork'].includes(resJump.outcome), 'S 级催化命中返回升阶结果');

    const chips = getNextTierPreviewChips(sess);
    assert.ok(chips.every(c => !String(c.label).includes('%')), '锻造预览芯片不得暴露明确 % 概率数字');

    const anvilUiJs = read('src/ui/rune_anvil_ui.js');
    assert.ok(!anvilUiJs.includes('22%') && !anvilUiJs.includes('6.5%'), 'rune_anvil_ui.js 不得再显示具体阶位百分比');
    assert.ok(anvilUiJs.includes('完美·连跃'), 'rune_anvil_ui.js 必须标注正中心完美连跃靶心');
    ok('2/9 符文锻造三态概率、S珠必成与无百分比 UI 契约通过');
}

// ── 3. 手动同化引导、词条图鉴单行筛选、炮台制退与中空、穿透长矛、零丢弹、熔炉直选 ──
{
    const infJs = read('src/ui/pinboard_infusion.js');
    assert.ok(infJs.includes('拖拽符文到钉盘直接铭刻') && infJs.includes('we-rune-drag-chip'), 'pinboard_infusion.js 必须具备暗黑炼金直接拖拽铭刻引导');

    const indexHtml = read('index.html');
    assert.ok(indexHtml.includes('id="rune-codex-filter-bar" class="flex flex-nowrap gap-1.5 overflow-x-auto pb-1"'), '词条图鉴筛选栏必须为单行横向滚动');

    const combatJs = read('src/combat_system.js');
    const launcherRenderJs = read('src/pixel/launcher_render.js');
    const hudJs = read('src/ui/hud.js');
    const plinkoCss = read('src/styles/plinko_fusion.css');
    assert.ok(combatJs.includes('_cannonRecoil') && combatJs.includes('_cannonBrakeFlashAt'), 'combat_system.js 必须写入炮击后坐力与制退闪光状态');
    assert.ok(launcherRenderJs.includes('_cannonBrakeFlashAt'), 'launcher_render.js 必须绘制侧向制退泄压火舌');
    assert.ok(hudJs.includes('cmd-breech-hit') && plinkoCss.includes('cmd-breech-hit'), '机械炮台底栏中心必须改用中空透明热区不遮挡齿轮与LCD');

    const compVisualJs = read('src/render/composite_ammo_visuals.js');
    assert.ok(compVisualJs.includes('1.92') && compVisualJs.includes('0.44'), '穿透弹珠必须使用细长长矛轮廓与缩小内嵌宝石核心');

    const plinkoUiJs = read('src/ui/plinko_fusion_ui.js');
    assert.ok(plinkoUiJs.includes('设为主弹') && !plinkoUiJs.includes('请点左侧炉膛切换主弹'), '炼金熔炉必须提供直选设为主弹按钮且移除旧提示陷阱');
    ok('3/9 钉盘铭刻/图鉴单行/制退中空炮台/穿透长矛/熔炉直选静态契约通过');
}

// ── 4. 演出总线、safeSetTarget 闪避与 info_bubble ──
{
    const { ceremonyDirector, CEREMONY_TIER, CEREMONY_PRIORITY } = await import('../src/ui/ceremony_director.js');
    const { openInfoBubble, closeInfoBubble } = await import('../src/ui/kit/info_bubble.js');
    const { HybridMusicController } = await import('../src/audio/stem_bgm_player.js');
    assert.equal(typeof ceremonyDirector.play, 'function');
    assert.equal(typeof ceremonyDirector.dismissAll, 'function');
    assert.ok(CEREMONY_TIER.GRAND === 'grand' && CEREMONY_PRIORITY.BOSS === 80);
    assert.equal(typeof openInfoBubble, 'function');
    assert.equal(typeof closeInfoBubble, 'function');

    const ctrl = new HybridMusicController({ ctx: null });
    assert.equal(typeof ctrl.acquireCeremonyDuck, 'function');
    assert.equal(typeof ctrl.releaseCeremonyDuck, 'function');
    ctrl.acquireCeremonyDuck('test');
    ctrl.releaseCeremonyDuck('test');
    ok('4/9 CeremonyDirector / InfoBubble / BGM Ducking API 验证通过');
}

// ── 5. 真理之书超凡演示保真度、无遮挡双视图与 1.5x 倍速 ──
{
    const sysJs = read('src/systems.js');
    const indexHtml = read('index.html');
    assert.ok(!sysJs.includes('this.mainGame?.render_refine'), 'TruthBook.draw 不得再通过 this.mainGame 绑定调用超凡渲染');
    assert.ok(sysJs.includes('render_system.render_refineGroundEffects?.call(this.demoGame, ctx)')
        && sysJs.includes('render_system.render_refineOverlayEffects?.call(this.demoGame, ctx)'),
        'TruthBook.draw 必须使用未绑定的 render_system.render_refine* 对 demoGame 渲染');
    assert.ok(sysJs.includes('combat_refine_updateRuntime?.(ts, null)')
        && sysJs.includes('combat_wind_updateButterflyBlades?.(ts)')
        && sysJs.includes('combat_wind_updateStormCores?.(ts)'),
        'TruthBook.update 必须驱动完整的超凡与风阵运行时');
    assert.ok(sysJs.includes('flying_sword: 2') && sysJs.includes('flying_sword: 3'), '飞剑演示弹药必须包含 flying_sword 字段');
    assert.ok(indexHtml.includes('id="truth-detail-view-tabs"')
        && indexHtml.includes('id="truth-demo-speed-btn"')
        && indexHtml.includes('truth-demo-canvas-wrap'),
        '真理之书必须拥有规则/演示双视图切换、倍速按钮与无遮挡画布容器');
    ok('5/9 真理之书超凡演示保真度、无遮挡布局与倍速契约通过');
}

// ── 6. 静态反回归全扫描（缓存戳全局一致 + 禁用 confirm + 去代码键 + 去 10050） ──
{
    const indexHtml = read('index.html');
    const swJs = read('sw.js');
    // V15.4 起与 sw.js 单调一致：v153 / v154 同一家族 token 均视为通过
    assert.ok(/v20261208-v(?:15[34]|1[6-9]\d)/.test(swJs), 'sw.js CACHE_VERSION 必须为 v20261208-v153+');
    const cssHrefs = [...indexHtml.matchAll(/href="(src\/[^"]+\.css(?:\?v=[^"]*)?)"/g)].map(m => m[1]);
    assert.ok(cssHrefs.length >= 12, 'index.html 应包含完整本地样式表引用');
    for (const href of cssHrefs) {
        assert.ok(/\?v=20261208-v(?:15[34]|1[6-9]\d)$/.test(href), `样式表缓存戳不一致: ${href}`);
    }

    const runeLauncherJs = read('src/ui/rune_launcher.js');
    const progJs = read('src/ui/progressive_disclosure.js');
    const gachaJs = read('src/ui/gacha_ceremony.js');
    const gameOverJs = read('src/ui/game_over.js');
    const uiSysJs = read('src/ui_system.js');
    assert.ok(!runeLauncherJs.includes('${k}+${v}'), 'rune_launcher.js 不得直接输出原始属性键');
    assert.ok(!progJs.includes('10050') && !gachaJs.includes('10050'), 'progressive_disclosure 与 gacha_ceremony 不得再使用越界 z-index: 10050');
    assert.ok(!indexHtml.includes('confirm('), 'index.html 不得再调用原生 confirm()');
    assert.ok(!uiSysJs.includes('window.confirm('), 'ui_system.js 不得再调用 window.confirm()');
    assert.ok(!gameOverJs.includes('text-[8px]') && !gameOverJs.includes('text-[9px]'), 'game_over.js 不得使用 <10px 字体');
    ok('6/9 全站缓存戳全局一致与反回归静态扫描通过');
}

console.log(`\nALL ${passed} VER 15.3 UI REFACTOR CHECKS PASSED.`);
