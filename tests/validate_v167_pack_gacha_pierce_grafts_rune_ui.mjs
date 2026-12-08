import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('D:/_project/echo-alchemist-v2-1766564886');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('[validate_v167_pack_gacha_pierce_grafts_rune_ui] Running...');

// 1. 模块化 4 部位底座 × 1/2/3/4 词条组合装配器 + 缓存接入 enemy_render.js
{
    const {
        AFFIX_PART_ROLES,
        resolveAffixComboPlan,
        composeEnemyAffixVariant,
    } = await import('../src/pixel/enemy_part_composer.js');

    assert.ok(AFFIX_PART_ROLES && Object.keys(AFFIX_PART_ROLES).length >= 5, 'AFFIX_PART_ROLES 应定义多类词条部位角色');

    const p1 = resolveAffixComboPlan('residue', ['shield'], false);
    const p2 = resolveAffixComboPlan('custos', ['shield', 'haste'], true);
    const p3 = resolveAffixComboPlan('titan', ['shield', 'haste', 'deflectShell'], true);
    const p4 = resolveAffixComboPlan('boss_final', ['shield', 'haste', 'deflectShell', 'jump'], true);

    assert.equal(p1.tier, 1);
    assert.equal(p2.tier, 2);
    assert.equal(p3.tier, 3);
    assert.equal(p4.tier, 4);
    assert.equal(Object.keys(p4.assignments).length, 4, '4 词条应分配到 4 个解剖部位');
    assert.deepEqual(Object.keys(p4.assignments).sort(), ['base', 'crown', 'flanks', 'hull'], '4 词条应分别映射到 hull/crown/flanks/base 四个部位');
    assert.equal(typeof composeEnemyAffixVariant, 'function');

    const renderSrc = read('src/pixel/enemy_render.js');
    assert.ok(renderSrc.includes('composeEnemyAffixVariant'), 'enemy_render.js 必须接入 composeEnemyAffixVariant');
}

// 2. 弹珠素材包真正驱动 40 球分馏滚筒 + 包稀有度透传 + 产物 applyRarityTier
{
    const hudSrc = read('src/ui/workshop_hud.js');
    assert.ok(hudSrc.includes('pack: isMaterialPack ? sourcePack : null'), 'workshop_startPack 必须将 sourcePack 传给分馏滚筒与抽卡仪式');
    assert.ok(hudSrc.includes('applyRarityTier'), '分馏结算后必须调用 MarbleDefinition.applyRarityTier 应用稀有度加成');

    const gachaSrc = read('src/ui/gacha_ceremony.js');
    assert.ok(gachaSrc.includes('computeChamberDistribution(game, pack = null)'), 'computeChamberDistribution 必须接收 pack 参数');
    assert.ok(gachaSrc.includes('packMeta'), 'computeChamberDistribution 必须附带 packMeta 供 buildFunnelBag 使用');
    assert.ok(gachaSrc.includes('gacha-active-pack-banner'), '分馏仪式界面必须展示当前使用的弹珠包横幅与素材');
}

// 3. 穿透子弹重设计为双棱面锻造穿晶长枪
{
    const ammoSrc = read('src/render/composite_ammo_visuals.js');
    assert.ok(ammoSrc.includes("shapeMode === 'arrow'"), 'composite_ammo_visuals.js 应保留 arrow 分支');
    assert.ok(ammoSrc.includes('1.92'), '穿甲长枪应具备 1.92r 锐利枪尖');
    assert.ok(ammoSrc.includes('#090d16'), '穿甲长枪应具备深色炼金黑曜石描边');
    assert.ok(ammoSrc.includes('r * 0.36'), '穿甲长枪应内嵌 r * 0.36 能量核心');
}

// 4. 符文配置自然流程入口 + 交互与暗黑炼金视觉全面升级
{
    const anvilSrc = read('src/ui/rune_anvil_ui.js');
    assert.ok(anvilSrc.includes('data-raf="equip-runes"'), '锻造完成后应提供「立即镶嵌」自然入口');

    const hallSrc = read('src/ui/workshop_hall_ui.js');
    assert.ok(hallSrc.includes('data-nwd-rune-config'), '工坊大厅应提供符文配置入口');

    const hudSrc = read('src/ui/workshop_hud.js');
    assert.ok(hudSrc.includes('data-workshop-action="runes"'), '研磨准备栏应提供「嵌符文」入口');

    const htmlSrc = read('index.html');
    assert.ok(htmlSrc.includes('ui_clearRuneGrid()'), 'index.html 应提供一键全卸按钮');
    assert.ok(htmlSrc.includes('id="rune-inline-preview"'), 'index.html 应包含内联实时预览条');

    const launcherSrc = read('src/ui/rune_launcher.js');
    assert.ok(launcherSrc.includes('ui_clearRuneGrid()'), 'rune_launcher.js 应实现 ui_clearRuneGrid');
    assert.ok(launcherSrc.includes('_ui_updateRuneInlinePreview'), 'rune_launcher.js 应实现内联预览更新');
    assert.ok(launcherSrc.includes('_selectedGridCellIdx'), 'rune_launcher.js 应支持已镶嵌格选中移动/交换');
    assert.ok(launcherSrc.includes('rune-cell-will-trigger'), 'rune_launcher.js 应标出可激活新词条的槽位');
    assert.ok(launcherSrc.includes("e.dataTransfer?.getData('text/plain')"), 'rune_launcher.js 应支持拖拽放置与交换');

    const cssSrc = read('src/styles/pixel_workshop.css');
    assert.ok(cssSrc.includes('#phase-rune-launcher'), 'pixel_workshop.css 应包含符文配置面板暗黑炼金样式');
    assert.ok(cssSrc.includes('#rune-inline-preview'), 'pixel_workshop.css 应包含内联预览条样式');
}

// 5. 缓存戳升级至 >= v20261208-v167
{
    const swSrc = read('sw.js');
    const swVer = swSrc.match(/CACHE_VERSION\s*=\s*'v20261208-v(\d+)'/);
    assert.ok(swVer && Number(swVer[1]) >= 167, `sw.js 必须升级到 >= v20261208-v167（实得 ${swVer?.[0]}）`);
    const htmlSrc = read('index.html');
    const stamps = [...htmlSrc.matchAll(/\?v=20261208-v(\d+)"/g)].filter(m => Number(m[1]) >= 167);
    assert.equal(stamps.length, 15, `index.html 应有 15 处 >= v20261208-v167 缓存戳，实际 ${stamps.length}`);
}

console.log('[validate_v167_pack_gacha_pierce_grafts_rune_ui] ALL PASSED (5/5)');
