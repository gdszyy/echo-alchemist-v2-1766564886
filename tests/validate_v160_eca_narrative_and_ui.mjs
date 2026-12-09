/**
 * tests/validate_v160_eca_narrative_and_ui.mjs — Ver 16.0 正典、ECA 伴侣 + 全 13 项用户体验与数值修复门禁
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const { NARRATIVE_ERA_CANON, NARRATIVE_NPCS, formatObservationLog } = await import('../src/data/narrative_fragments.js');
const { getNpcPortraitDataUrl } = await import('../src/ui/npc_portrait_renderer.js');
const { ecaEmit } = await import('../src/campaign/eca_companion.js');
const { createGrindMaterialPackItem, generateStageShopInventory } = await import('../src/data/stage_shop_catalog.js');
const { workshopNormalizePack } = await import('../src/workshop_flow.js');
const { REFINEMENT_RECIPES, REFINE_BASE_CHANCE, REFINE_FAILURE_PITY_STEP, calcRefinementChance, applyRefinementToBullet } = await import('../src/combat/ammo_refinement.js');
const { previewPinboardInfusion } = await import('../src/pinboard_collection.js');
const { RUNE_DB } = await import('../src/rune_config.js');

// 1. 正典与姊妹库隔离检查
assert.equal(NARRATIVE_ERA_CANON.oldEraSelfName, '晶冕纪');
assert.equal(NARRATIVE_ERA_CANON.gateEraName, '永恒时代');
assert.equal(NARRATIVE_ERA_CANON.awakeningAge, 24);
assert.equal(NARRATIVE_ERA_CANON.keyItemName, '共鸣音叉晶钥');
const narrativeSrc = fs.readFileSync(path.join(rootDir, 'src/data/narrative_fragments.js'), 'utf8');
for (const forbidden of ['东岸旧都', '东岸新都', '碎晶矿镇', '母晶采尽', '哑潮', '黄金时代']) {
    assert.ok(!narrativeSrc.includes(forbidden), `严禁混入禁忌术语: ${forbidden}`);
}

// 2. 6 位 NPC 像素立绘生成 + ECA 伴侣事件触发
assert.equal(NARRATIVE_NPCS.length, 6);
for (const npc of NARRATIVE_NPCS) {
    const uri = getNpcPortraitDataUrl(npc.id, 48);
    assert.ok(uri.startsWith('data:image/'), `${npc.id} 必须生成有效肖像`);
}
const mockGame = { round: 1, saveData: {} };
const pStart = ecaEmit(mockGame, 'run_start', { round: 1, silent: true });
assert.ok(pStart && pStart.line.includes('二十四岁'), 'run_start ECA 触发开局闪回');
const pBoss = ecaEmit(mockGame, 'boss_defeated', { bossKey: 'custos', round: 80, silent: true });
assert.ok(pBoss && mockGame.saveData.narrativeProgress.anchorClues.custos_override === true, '击败库斯托斯解锁安保副钥线索');
assert.ok(formatObservationLog(mockGame.saveData.narrativeProgress, { round: 14 }).includes('[观测 #001 · R14'));

// 3. 商店研磨材料包（3 方向 × 3 稀有度 × 纯净白珠按 GRIND_MATERIAL_PACK_RARITIES pureCount 契约 + 保留整包数量）
const EXPECTED_PURE_COUNTS = { common: 1, rare: 2, epic: 2 };
for (const dir of ['firepower', 'ballistics', 'elements']) {
    for (const [rar, expectCount] of [['common', 4], ['rare', 6], ['epic', 8]]) {
        const pack = createGrindMaterialPackItem(dir, rar, () => 0.2);
        assert.equal(pack.kind, 'grind_material_pack');
        assert.equal(pack.marbleTypes.length, expectCount);
        const pureCount = pack.marbleTypes.filter(t => t === 'white').length;
        assert.equal(pureCount, EXPECTED_PURE_COUNTS[rar], `${dir}/${rar} 纯净白珠应为 ${EXPECTED_PURE_COUNTS[rar]} 颗`);
        const norm = workshopNormalizePack({ ...pack, source: 'grind_material_pack' });
        assert.equal(norm.marbleTypes.length, expectCount, '研磨材料包不得被截断为 3 颗');
    }
}
const shopItems = generateStageShopInventory({ round: 3 }, 6);
assert.ok(shopItems.some(it => it.kind === 'grind_material_pack'), '阶段商店货架应包含研磨材料包');

// 4. 超凡精炼门槛 >= 3★、低概率、无保底
assert.equal(REFINE_FAILURE_PITY_STEP, 0, '必须取消失败保底垫刀');
assert.ok(REFINE_BASE_CHANCE <= 0.06, '基础精炼概率应足够低');
assert.ok(REFINEMENT_RECIPES.wind.tiers[1].minReq >= 28, '疾风 Ⅰ 阶门槛 >= 28 (3★)');
assert.ok(REFINEMENT_RECIPES.sword.tiers[1].minReq >= 14, '飞剑 Ⅰ 阶门槛 >= 14 (3★)');
assert.equal(calcRefinementChance({ damage: 5, pierce: 5 }, 'sword'), 0, '低属性不得起炼');
assert.ok(calcRefinementChance({ damage: 5, pierce: 14 }, 'sword') <= 0.1, '3★ 刚过线起炼概率应极低');
const failGame = { ammoQueue: [{ damage: 5, pierce: 14 }], runFragments: 0, runRefineCount: 0 };
applyRefinementToBullet(failGame, { source: 'queue', index: 0 }, 'sword', { rng: () => 0.99 });
assert.equal(failGame.ammoQueue[0]._refine?.pity?.sword || 0, 0, '失败后绝不累积保底');

// 5. 禁止闪电钉子
const lightningRune = RUNE_DB.find(r => r.element === 'lightning') || { id: 'rune_lightning_1' };
const lightningCheck = previewPinboardInfusion({
    phase: 'gathering',
    sys_getRunSavePoint: () => 'gathering_idle',
    workshopState: { active: true, status: 'ready' },
    runeInventory: [{ id: lightningRune.id, level: 1 }],
}, 0, { x: 100, y: 100 });
assert.equal(lightningCheck.ok, false);
assert.ok(lightningCheck.reason.includes('闪电'), `禁止闪电铭刻钉盘并提示冰火融合（实际: ${lightningCheck.reason}）`);

// 6. 源码与 UI 契约检查（去放弃遗物、去扫光拖拽铭刻、能量球悬浮、去黄球、右对齐卡片+内置滑轨、飞剑修复、Ver 16.0 缓存一致性）
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const shopJs = fs.readFileSync(path.join(rootDir, 'src/ui/shop.js'), 'utf8');
const infusionJs = fs.readFileSync(path.join(rootDir, 'src/ui/pinboard_infusion.js'), 'utf8');
const revealJs = fs.readFileSync(path.join(rootDir, 'src/ui/pinboard_reveal.js'), 'utf8');
const hudJs = fs.readFileSync(path.join(rootDir, 'src/ui/hud.js'), 'utf8');
const plinkoCss = fs.readFileSync(path.join(rootDir, 'src/styles/plinko_fusion.css'), 'utf8');
const boardRenderJs = fs.readFileSync(path.join(rootDir, 'src/pixel/board_render.js'), 'utf8');
const particlesJs = fs.readFileSync(path.join(rootDir, 'src/effects/particles.js'), 'utf8');
const systemsJs = fs.readFileSync(path.join(rootDir, 'src/systems.js'), 'utf8');
const swJs = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');

assert.ok(indexHtml.includes('id="meta-version-footer"') && /Ver 1[67]\.\d+/.test(indexHtml));
assert.ok(/\?v=20261208-v1[67]\d/.test(indexHtml) && /v20261208-v1[67]\d/.test(swJs));
assert.ok(indexHtml.includes('id="meta-mode-toggle"'));
assert.ok(!shopJs.includes('放弃遗物 (+'), '遗物界面不得再展示放弃遗物按钮');
assert.ok(infusionJs.includes('we-rune-drag-chip') && infusionJs.includes('pointermove'), '符文铭刻改为拖拽显示范围');
assert.ok(!revealJs.includes('this.showEmpowerment({ ...payload'), '铭刻完成不再弹出扫光阶段');
assert.ok(hudJs.includes('cmd-card-rail-track') && plinkoCss.includes('justify-content: flex-end'), '战斗切换卡片右对齐且内置滑轨');
assert.ok(!boardRenderJs.includes('moteCount'), '连射充能已移除环绕黄球群');
assert.ok(particlesJs.includes('this.hoverTime = options.hoverTime ?? 28'), '能量球默认悬浮时长提升');
assert.ok(systemsJs.includes('sw?.update?.(ts, this.demoGame.enemies, this.demoGame)'), '图鉴飞剑演示已修复 SonSword.update 传参');

console.log('✅ validate_v160_eca_narrative_and_ui PASS');
