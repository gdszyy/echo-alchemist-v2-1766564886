/**
 * tests/validate_v132_visuals_ux.mjs — Ver 13.2 视觉保真、出货落位、试射零 +1、灰描边水平星条与战斗底栏硬门禁
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readText(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const results = [];
async function verifyAsync(id, name, fn) {
    try {
        await fn();
        results.push({ id, name, ok: true });
        console.log(`[PASS][${id}] ${name}`);
    } catch (err) {
        results.push({ id, name, ok: false, err });
        console.error(`[FAIL][${id}] ${name}\n   -> ${err.message}`);
    }
}

globalThis.window = globalThis;
globalThis.performance = globalThis.performance || { now: () => Date.now() };
globalThis.localStorage = globalThis.localStorage || {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
};

// 1. 子弹属性严格保真 & 零撞色全站唯一色盘
await verifyAsync('V13.2#1', '子弹视觉严格忠实真实属性（绝不因残留 _marbleType 伪造穿透紫矛）与全站零撞色色盘', async () => {
    const { extractCompositeProfile, COMPOSITE_COLORS } = await import('../src/render/composite_ammo_visuals.js');
    const { ATTRIBUTE_STYLE } = await import('../src/pixel/icons.js');
    const { CONFIG } = await import('../src/config.js');
    const { BULLET_STAR_COLORS } = await import('../src/ui/bullet_card.js');

    // 已编译纯反弹子弹即使残留 _marbleType='pierce'，提取 pierce 必须严格为 0
    const pureBounceStale = extractCompositeProfile({ damage: 4, bounce: 3, pierce: 0, _marbleType: 'pierce' });
    assert.equal(pureBounceStale.pierce, 0, '已编译纯反弹弹绝不能因残留 _marbleType 伪造 pierce>0');
    assert.equal(pureBounceStale.bounce, 3);

    // 原始未编译弹珠预览仍正常按 _marbleType 展示
    const rawPreview = extractCompositeProfile({ _marbleType: 'pierce', _isMarblePreview: true });
    assert.equal(rawPreview.pierce, 1, '原始未编译穿透弹珠预览应识别 pierce=1');

    // 统一色盘零撞色验证（黄色仅专属闪电，连射为蔚蓝 #60a5fa，穿透为紫 #a855f7，伤害为红 #ef4444，弹射为粉 #f472b6）
    assert.equal(COMPOSITE_COLORS.damage, '#ef4444');
    assert.equal(COMPOSITE_COLORS.multicast, '#60a5fa');
    assert.equal(COMPOSITE_COLORS.bounce, '#f472b6');
    assert.equal(COMPOSITE_COLORS.pierce, '#a855f7');
    assert.equal(COMPOSITE_COLORS.lightning, '#facc15');
    assert.equal(BULLET_STAR_COLORS.firepower.multicast, '#60a5fa', '连射绝不能使用黄色');
    assert.equal(BULLET_STAR_COLORS.elements.lightning, '#facc15', '闪电为全站唯一黄色');
    assert.equal(ATTRIBUTE_STYLE.damage.ramp, 'blood', 'damage 像素色阶应为赤红 blood 而非紫色 arcane');
    assert.equal(ATTRIBUTE_STYLE.pierce.ramp, 'arcane', 'pierce 像素色阶应为穿甲紫 arcane');
    assert.equal(CONFIG.ui.attributeDisplay.pierce.color, '#a855f7');
    assert.equal(CONFIG.ui.attributeDisplay.bounce.color, '#f472b6');
    assert.equal(CONFIG.ui.attributeDisplay.damage.color, '#ef4444');
    assert.equal(CONFIG.ui.attributeDisplay.multicast.color, '#60a5fa');
    assert.equal(CONFIG.ui.attributeDisplay.lightning.color, '#facc15');
});

// 2. 出货槽真正底部放开落入托盘 + 试射/实战彻底消灭 +1 回血错觉
await verifyAsync('V13.2#2', '游艺厅出货槽开放落位动画 + 试射与实战彻底消灭 +1 回血错觉', async () => {
    const gachaSrc = readText('src/ui/gacha_ceremony.js');
    assert.ok(gachaSrc.includes('launchChuteToPedestalDrop'), '缺少出货口放开落入托盘物理飞落动画');
    assert.ok(gachaSrc.includes('drawWinChuteIcon') && gachaSrc.includes('droppedOutOfChute'), '缺少开放式出货滑道图标渲染');
    assert.equal(gachaSrc.includes("'出货↓'"), false, 'Ver 14.0 画布出货口应以纯图标呈现，不再叠出货文字');
    assert.equal(gachaSrc.includes("'+1 出货'"), false, '出货飘字不应再出现 +1');

    const combatSrc = readText('src/combat_system.js');
    assert.equal(combatSrc.includes("'+1', '#22c55e'"), false, 'combat_system 严禁在弹射命中时飘绿色 +1');
    assert.equal(combatSrc.includes('`+${Math.ceil(swordHpDamage)}`'), false, '飞剑共鸣伤害必须使用负号 -N');

    const enemySrc = readText('src/entities/enemy.js');
    assert.equal(enemySrc.includes('`+${Math.ceil(actualDamage - amount)}`'), false, '冰冻易伤额外伤害必须使用负号 -N');

    // 真实步进试射沙盒：发射弹射+冰霜子弹命中靶标，验证 0 条 "+N" 飘字
    const { createShowcaseCombatSandbox } = await import('../src/ui/bullet_showcase.js');
    const sb = createShowcaseCombatSandbox({ round: 2 }, { width: 375, height: 667 });
    sb.fireRecipe({ damage: 3, bounce: 4, cryo: 3 }, 1);
    for (let i = 0; i < 160; i++) {
        sb.step(1, 1 / 60);
        for (const fn of sb.floatNums) {
            assert.equal(/^\+\s*\d+/.test(String(fn.text || '').trim()), false, `试射靶标出现诡异正数飘字: ${fn.text}`);
        }
    }
    // 显式注入 +1 必须被拦截
    const prevCount = sb.floatNums.length;
    sb.spawn_createFloatingText(100, 100, '+1', '#22c55e', 12);
    assert.equal(sb.floatNums.length, prevCount, '试射沙盒必须拦截裸 +1 飘字');
    sb.dispose();
});

// 3. 1★–5★ 精确阈值、穿透/散射高权重、灰描边连续水平进度星条与零黄星综合徽章
await verifyAsync('V13.2#3', '1★–5★ 精确阈值、穿透/散射高于弹射权重、灰描边连续水平进度条与去黄星综合徽章', async () => {
    const {
        STAR_DIMENSION_RULES,
        scoreToExactStars,
        computeBulletStarProfile,
        renderStarBarSvg,
        renderOverallStarsHtml,
    } = await import('../src/ui/bullet_card.js');

    // 明确 5 档阈值定义
    assert.deepEqual([...STAR_DIMENSION_RULES.firepower.thresholds], [4, 10, 24, 58, 140]);
    assert.deepEqual([...STAR_DIMENSION_RULES.ballistics.thresholds], [5, 12, 28, 66, 156]);
    assert.deepEqual([...STAR_DIMENSION_RULES.elements.thresholds], [4, 10, 24, 58, 140]);

    // 穿透 & 散射权重显著高于弹射，且散射 > 穿透 > 弹射
    const w = STAR_DIMENSION_RULES.ballistics.weights;
    assert.ok(w.scatter > w.pierce && w.pierce > w.bounce, `弹道权重应满足 scatter(${w.scatter}) > pierce(${w.pierce}) > bounce(${w.bounce})`);
    const b3 = computeBulletStarProfile({ damage: 2, bounce: 3 });
    const p3 = computeBulletStarProfile({ damage: 2, pierce: 3 });
    const s3 = computeBulletStarProfile({ damage: 2, scatter: 3 });
    assert.ok(s3.ballistics.exactStars > p3.ballistics.exactStars, `同 3 层散射(${s3.ballistics.exactStars}) 应高于穿透(${p3.ballistics.exactStars})`);
    assert.ok(p3.ballistics.exactStars > b3.ballistics.exactStars, `同 3 层穿透(${p3.ballistics.exactStars}) 应高于弹射(${b3.ballistics.exactStars})`);

    // 连续水平进度映射（支持半星）
    assert.equal(scoreToExactStars(2, STAR_DIMENSION_RULES.firepower.thresholds), 0.5);
    assert.equal(scoreToExactStars(4, STAR_DIMENSION_RULES.firepower.thresholds), 1.0);
    assert.equal(scoreToExactStars(140, STAR_DIMENSION_RULES.firepower.thresholds), 5.0);

    // SVG 水平进度条含 clipPath、Ver 14.0 无灰描边净光星体、蔚蓝连射色 (#60a5fa) 与零不明黄色
    const fpMix = computeBulletStarProfile({ damage: 5, multicast: 1 });
    const svg = renderStarBarSvg(fpMix.firepower);
    assert.ok(svg.includes('<clipPath') && !svg.includes('stroke="#7b8ba3"') && svg.includes('vbc-star-fill-layer'), '星条必须采用 clipPath 连续水平进度且无灰描边');
    assert.ok(svg.includes('#ef4444') && svg.includes('#60a5fa'), '火力星条应同时含赤红伤害与蔚蓝连射色段');
    assert.equal(svg.includes('#fde047') || svg.includes('#facc15'), false, '火力星条严禁出现黄色');

    // 综合评级徽章不再出现不明黄色星星
    const ovHtml = renderOverallStarsHtml(3, { tierKey: 'A', exactScore: 3.4 });
    assert.ok(ovHtml.includes('vbc-tier-pill') && !ovHtml.includes('★'), '综合评级应为中性阶位徽章，绝不用不明黄星');
});

// 4. 详情零冲突交互（独立「详」按钮）与战斗底部星条面板/真实弹体
await verifyAsync('V13.2#4', '选弹/预演独立「详」按钮零冲突交互 + 战斗底部真形态与可点击星条属性面板', async () => {
    const { renderBulletCardHtml } = await import('../src/ui/bullet_card.js');
    const cardHtml = renderBulletCardHtml({ damage: 4, bounce: 3 }, { showInfoBtn: true, compact: true });
    assert.ok(cardHtml.startsWith('<div '), '带详情按钮的卡片外壳应为 <div role="button"> 避免非法嵌套 <button>');
    assert.ok(cardHtml.includes('class="vbc-info-btn"') && cardHtml.includes('data-vbc-info-btn="true"'), '缺少独立右上角「详」按钮');

    const domCardSrc = readText('src/pixel/dom_cards.js');
    assert.ok(domCardSrc.includes('onInspect') && domCardSrc.includes('vbc-info-btn') && domCardSrc.includes('renderStarBarSvg'));

    const uiSysSrc = readText('src/ui_system.js');
    assert.ok(uiSysSrc.includes('openBulletAnatomyModal') && uiSysSrc.includes('onInspect:'));

    const showcaseSrc = readText('src/ui/bullet_showcase.js');
    assert.ok(showcaseSrc.includes('showInfoBtn: true') && showcaseSrc.includes('data-bs-info-idx'));

    const empMetalSrc = readText('src/pixel/emplacement_metal.js');
    assert.equal(empMetalSrc.includes('ATTRIBUTE_STYLE[kind]?.ramp'), false, '炮膛/供弹轨不应再按旧色阶画假尖头弹壳');
    assert.ok(empMetalSrc.includes('drawCompositeAmmo'), '炮膛与供弹轨必须直接渲染真实复合弹体');

    const empSrc = readText('src/pixel/emplacement.js');
    assert.ok(empSrc.includes('drawCanvasStarBar') && empSrc.includes('computeBulletStarProfile'), '战斗底部面板必须渲染统一 3 维灰描边星条');
    assert.ok(empSrc.includes("id: 'nextBulletDetail'"), '战斗底部下一发面板必须支持点击查看详细属性');
    assert.ok(empSrc.indexOf("id: 'cycleAmmo'") < empSrc.indexOf("id: 'nextBulletDetail'"), 'nextBulletDetail 必须叠在 cycleAmmo 之后且互不遮挡');

    const cardSrc = readText('src/ui/bullet_card.js');
    const cssSrc = readText('src/styles/plinko_fusion.css');
    assert.ok(cardSrc.includes('(document.body || document.getElementById'), '弹药详情弹窗必须挂载到 document.body 置顶');
    assert.ok(cssSrc.includes('z-index: 10080 !important;'), '弹药详情弹窗 z-index 必须高于画廊与实弹预演弹层');
});

const failed = results.filter(r => !r.ok);
console.log('');
if (failed.length > 0) {
    console.error(`VER 13.2 VALIDATION FAILED: ${failed.length}/${results.length} checks failed.`);
    process.exit(1);
}
console.log(`ALL ${results.length} VER 13.2 VISUAL & UX CHECKS PASSED.`);
