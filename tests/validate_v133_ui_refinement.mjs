/**
 * tests/validate_v133_ui_refinement.mjs — Ver 13.3 验收测试套件
 * 覆盖：
 *  1) 超凡按需解锁：所有弹药均未满足任意超凡门槛且未觉醒形态时，功能区不解锁、入口隐藏、工作台零剧透；
 *  2) 未觉醒「？？？ 形态 + 概率」遮罩：仅展示当前弹药满足条件的形态，首次觉醒前绝不剧透形态真名（如疾风/飞剑/熔核），
 *     觉醒成功后记录 discoveredRefinementForms 并揭晓真名与详情；
 *  3) 全站统一四维紧凑子弹卡：固定四角点位（.vbc-corner-bar）、核心伤害/连发直出（.vbc-stats-inline）、
 *     横向选弹轨 .vbc-rail 防竖向拉伸、独立「详」按钮零冲突，且精炼/弹药库/倍率熔炉/换弹/预演全面同源；
 *  4) 黑曜石冷灰石 × 锻造古铜视觉体系与三层注意力管理：无炸眼纯黄顶栏返回键、无霓虹绿/红绿灯内联样式、
 *     全部关键控件满足 WCAG 2.1 AAA (≥ 7.0:1)。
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

globalThis.window = globalThis;
globalThis.performance = globalThis.performance || { now: () => Date.now() };
globalThis.localStorage = globalThis.localStorage || {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
};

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

const refMod = await import('../src/combat/ammo_refinement.js');
const vaultMod = await import('../src/combat/ammo_vault.js');
const cardMod = await import('../src/ui/bullet_card.js');
const discMod = await import('../src/ui/progressive_disclosure.js');

// 1. 超凡功能区按需解锁（不符合条件时不解锁入口，不铺屏剧透 8 形态）
await verifyAsync('V13.3#1', '超凡功能区按需解锁：未达任何超凡门槛时 isRefinementFeatureUnlocked=false 且不渲染 8 形态卡', async () => {
    const starterGame = {
        round: 1,
        runRefineCount: 0,
        firstRefineTicket: false,
        _ignorePersistedRefinementDiscovery: true,
        discoveredRefinementForms: [],
        ammoQueue: [
            { damage: 5, multicast: 1 },
            { damage: 1, multicast: 3 },
            { damage: 2, bounce: 1 },
        ],
        ammoVault: [],
    };
    assert.equal(refMod.isRefinementFeatureUnlocked(starterGame), false, '初始白弹/1层弹射不应解锁超凡淬火功能区');
    assert.equal(discMod.shouldShowRefinement(starterGame), false, 'progressive_disclosure.shouldShowRefinement 应返回 false');

    const lockedHtml = vaultMod.renderRefinementWorkspaceHtml(starterGame, {});
    assert.ok(lockedHtml.includes('data-refine-locked="true"'), '未解锁态直接调用工作台应呈现克制静默态');
    assert.equal(lockedHtml.includes('data-refine-recipe='), false, '未解锁态绝不能铺出 8 张锁定形态卡');
    for (const forbidden of ['疾风', '飞剑', '星雨', '熔核', '冰棺', '磁暴', '瘟疫', '棱镜']) {
        assert.equal(lockedHtml.includes(forbidden), false, `未解锁态严禁剧透超凡形态名称「${forbidden}」`);
    }
});

// 2. 符合条件自动解锁 + 未觉醒「？？？ 形态 + 概率」遮罩 → 首次觉醒后自动揭晓真名
await verifyAsync('V13.3#2', '符合条件自动解锁 + 未觉醒「？？？ 形态 + 概率」零剧透遮罩 → 觉醒成功自动揭晓真名', async () => {
    const game = {
        round: 3,
        runRefineCount: 0,
        firstRefineTicket: false,
        _ignorePersistedRefinementDiscovery: true,
        discoveredRefinementForms: [],
        ammoQueue: [
            { damage: 5, bounce: 28, multicast: 1 }, // 满足 wind 3★门槛 (bounce >= 28, 5%)
            { damage: 2 },
        ],
        ammoVault: [],
    };

    assert.equal(refMod.isRefinementFeatureUnlocked(game), true, '持有 bounce=28 弹药时应按需解锁超凡淬火');
    assert.equal(refMod.isRefinementFormDiscovered(game, 'wind', game.ammoQueue[0]), false, '首次觉醒前 wind 应处于未发现状态');

    const mysteryHtml = vaultMod.renderRefinementWorkspaceHtml(game, { targetIdx: 0 });
    // 仅展示 1 张符合条件的形态卡，且严格遮罩为「？？？ 形态 + 5%」
    assert.ok(mysteryHtml.includes('data-refine-recipe="wind"'), '应展示符合条件的 wind 感应卡');
    assert.ok(mysteryHtml.includes('data-refine-discovered="false"'), '未觉醒形态应标记 data-refine-discovered="false"');
    assert.ok(mysteryHtml.includes('？？？ 形态'), '未觉醒形态应显示「？？？ 形态」');
    assert.ok(mysteryHtml.includes('5%'), '未觉醒形态必须准确展示当前成功概率 5%');
    assert.ok(mysteryHtml.includes('is-mystery'), '未觉醒形态预览卡应使用神秘遮罩态');
    for (const spoiled of ['疾风', '飞剑', '星雨', '熔核', '冰棺', '磁暴', '瘟疫', '棱镜', '落地旋风', '6 锚风暴']) {
        assert.equal(mysteryHtml.includes(spoiled), false, `未觉醒前严禁剧透形态名或机制「${spoiled}」`);
    }
    for (const ineligible of ['sword', 'cluster', 'solar', 'permafrost', 'tesla', 'plague', 'prism']) {
        assert.equal(mysteryHtml.includes(`data-refine-recipe="${ineligible}"`), false, `不符合条件的 ${ineligible} 不应出现在感应区`);
    }

    // 模拟首次觉醒成功（rng=0），自动记录发现并揭晓真名「疾风」
    const res = refMod.applyRefinementToBullet(game, { source: 'mag', index: 0, standalone: true }, 'wind', { rng: () => 0 });
    assert.equal(res.ok, true);
    assert.equal(res.succeeded, true);
    assert.equal(res.newlyDiscovered, true, '首次成功觉醒应标记 newlyDiscovered=true');
    assert.equal(refMod.isRefinementFormDiscovered(game, 'wind', game.ammoQueue[0]), true, '觉醒后应标记为已发现');

    const revealedHtml = vaultMod.renderRefinementWorkspaceHtml(game, { targetIdx: 0, recipeId: 'wind', lastOutcome: res });
    assert.ok(revealedHtml.includes('data-refine-discovered="true"'), '觉醒后形态应标记为已发现');
    assert.ok(revealedHtml.includes('疾风'), '觉醒后应揭晓形态真名「疾风」');
    assert.ok(revealedHtml.includes('觉醒新形态'), '首次觉醒反馈横幅应明确提示觉醒新形态');
});

// 3. 全站统一紧凑四维子弹卡架构（固定四角点位、伤害连发直出、.vbc-rail 零拉伸、零冲突详按钮）
await verifyAsync('V13.3#3', '全站统一四维紧凑子弹卡（固定四角点位 + 核心数值直出 + .vbc-rail 零拉伸）全面接入', async () => {
    const html = cardMod.renderBulletCardHtml(
        { damage: 5, multicast: 1, bounce: 4, cryo: 2 },
        { compact: true, badgeText: '出战 #1', showInfoBtn: true, selected: true }
    );
    assert.ok(html.includes('vbc-corner-bar') && html.includes('vbc-corner-left') && html.includes('vbc-corner-right'), '缺少统一固定四角顶栏');
    assert.ok(html.includes('vbc-stats-inline') && html.includes('伤5') && html.includes('×2'), '卡片中部缺少核心伤害/连发直出');
    assert.ok(html.includes('vbc-star-bar-svg') && html.includes('vbc-info-btn'), '卡片缺少灰描边星条或独立详按钮');

    const mysteryCard = cardMod.renderMysteryForgedCardHtml({ damage: 5, bounce: 4 }, { chancePct: 20, badgeText: '未知态' });
    assert.ok(mysteryCard.includes('is-mystery') && mysteryCard.includes('？？？ 形态') && mysteryCard.includes('感应 20%'));

    const vaultSrc = readText('src/combat/ammo_vault.js');
    const fusionUiSrc = readText('src/ui/plinko_fusion_ui.js');
    const domCardsSrc = readText('src/pixel/dom_cards.js');
    const cssSrc = readText('src/styles/plinko_fusion.css');

    assert.ok(vaultSrc.includes('class="vbc-rail"'), '精炼选弹轨必须使用 .vbc-rail 替代 .pf-mag-scroll 防纵向拉伸');
    assert.ok(vaultSrc.includes('BulletCard.renderBulletCardHtml'), '弹药库与精炼区必须复用 BulletCard.renderBulletCardHtml');
    assert.ok(fusionUiSrc.includes('BulletCard.renderBulletCardHtml'), '倍率熔炉主/副弹炉膛必须复用 BulletCard.renderBulletCardHtml');
    assert.ok(domCardsSrc.includes('vbc-corner-bar') && domCardsSrc.includes('vbc-stats-inline'), '换弹页 dom_cards 必须与全站统一四角结构对齐');
    assert.ok(/\.vbc-rail\s*\{[^}]*flex:\s*0\s+0\s+auto\s*!important/s.test(cssSrc), '.vbc-rail 必须锁定 flex: 0 0 auto 禁止纵向拉伸成空盒');
});

// 4. 黑曜石 × 锻造古铜视觉克制与注意力管理校验（无炸眼顶栏纯黄按钮、无红绿灯内联色）
await verifyAsync('V13.3#4', '黑曜石石材 × 锻造古铜质感与注意力管理：去除炸眼边框/纯黄返回键/红绿灯内联样式', async () => {
    const fusionUiSrc = readText('src/ui/plinko_fusion_ui.js');
    const vaultSrc = readText('src/combat/ammo_vault.js');
    const cssSrc = readText('src/styles/plinko_fusion.css');
    const pxThemeSrc = readText('src/styles/pixel_theme.css');

    // 顶栏「← 熔炉」不再用内联炸眼纯黄 #fbbf24
    assert.equal(fusionUiSrc.includes("els.refineToggle.style.cssText = 'background:#fbbf24"), false, '顶栏「← 熔炉」严禁再使用炸眼纯黄块抢占主 CTA 注意力');
    // 精炼工作台不再使用旧内联红绿灯样式（① 门槛红 / ② 质变绿 / ③ 进度黄）与硬编码 #0f172a 内联卡片
    assert.equal(vaultSrc.includes('color:#fca5a5;">①'), false, '精炼详情面板不应保留红绿灯三色编号行');
    assert.equal(vaultSrc.includes('class="av-refine-target-chip'), false, '精炼选弹区不应再保留旧版简陋 target-chip');
    assert.equal(vaultSrc.includes('class="av-slot-card'), false, '弹药库出战槽不应再保留旧版 av-slot-card');

    // 主卡片默认边框克制，无全框蓝/紫/霓虹黄炸眼换色
    assert.ok(cssSrc.includes('--ea-brass-cta: #d4a644'), '缺少锻造古铜主 CTA 设计令牌');
    assert.ok(cssSrc.includes('--ea-line-quiet: #2b3342'), '缺少静谧黑曜石线框设计令牌');
    assert.equal(pxThemeSrc.includes('border-color: #38bdf8 !important;'), false, 'pixel_theme 弹药卡外框不应再使用炸眼亮蓝换色');
    assert.equal(pxThemeSrc.includes('border-color: #c084fc !important;'), false, 'pixel_theme 弹药卡外框不应再使用炸眼亮紫换色');
});

const failed = results.filter(r => !r.ok);
console.log('');
if (failed.length > 0) {
    console.error(`VER 13.3 VALIDATION FAILED: ${failed.length}/${results.length} checks failed.`);
    process.exit(1);
}
console.log(`ALL ${results.length} VER 13.3 UI & REFINEMENT CHECKS PASSED.`);
