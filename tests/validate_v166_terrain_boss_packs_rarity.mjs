import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('D:/_project/echo-alchemist-v2-1766564886');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('[validate_v166_terrain_boss_packs_rarity] Running...');

// 1. 地形系统已替换纯橙色矩形占位框为像素晶簇/机械立面 + 数字血量
{
    const src = read('src/combat/crystal_terrain_system.js');
    assert.ok(src.includes('drawSpire'), 'beta_vein_cluster 必须绘制多面立面晶柱尖刺');
    assert.ok(src.includes('Math.ceil(t.hp)'), '可破坏地形必须渲染数字血量');
}

// 2. 弹珠包纯净比例降为 ~30% 且 5 张专属像素美术 PNG 全数存在并可解析
{
    const {
        GRIND_MATERIAL_PACK_RARITIES,
        MARBLE_PACK_ART_PATHS,
        resolveMarblePackArtSpec,
    } = await import('../src/data/stage_shop_catalog.js');

    for (const [key, cfg] of Object.entries(GRIND_MATERIAL_PACK_RARITIES)) {
        const ratio = cfg.pureCount / cfg.totalCount;
        assert.ok(ratio >= 0.25 && ratio <= 0.34, `${key} 纯净比例应约为 30% (当前 ${ratio.toFixed(2)})`);
    }
    for (const rel of Object.values(MARBLE_PACK_ART_PATHS)) {
        const full = path.join(ROOT, rel);
        assert.ok(fs.existsSync(full), `缺少弹珠包美术资源: ${rel}`);
        assert.ok(fs.statSync(full).size > 1000, `弹珠包美术资源过小: ${rel}`);
    }
    assert.equal(resolveMarblePackArtSpec({ packDirection: 'firepower', rarity: 'rare' }).imgSrc, MARBLE_PACK_ART_PATHS.firepower);
    assert.equal(resolveMarblePackArtSpec({ packDirection: 'ballistics', rarity: 'epic' }).imgSrc, MARBLE_PACK_ART_PATHS.ballistics);
    assert.equal(resolveMarblePackArtSpec({ packDirection: 'elements', rarity: 'epic' }).imgSrc, MARBLE_PACK_ART_PATHS.elements);
    assert.equal(resolveMarblePackArtSpec({ source: 'boss_pack_choice', rarity: 'legendary' }).imgSrc, MARBLE_PACK_ART_PATHS.boss_legendary);
    assert.equal(resolveMarblePackArtSpec({ source: 'run_start' }).imgSrc, MARBLE_PACK_ART_PATHS.standard);
    console.log('  [PASS] 2. ~30% pure marble packs + 5 bespoke pixel pack PNGs verified');
}

// 3. 钉盘同化回响音效（DelayNode 反馈链）+ 屏幕外高速缩圈到落点绽放特效
{
    const audioSrc = read('src/audio.js');
    assert.ok(audioSrc.includes('playPegAssimilationEcho('), 'audio.js 必须导出 playPegAssimilationEcho');
    assert.ok(audioSrc.includes('createDelay(') && audioSrc.includes('feedback.connect(delay)'), 'playPegAssimilationEcho 必须包含 DelayNode 回响反馈环');

    const entitiesSrc = read('src/entities.js');
    assert.ok(entitiesSrc.includes('playPegAssimilationEcho'), 'entities.js 钉子同化必须触发 playPegAssimilationEcho');

    const particlesSrc = read('src/effects/particles.js');
    assert.ok(particlesSrc.includes('_drawAssimilationContractBloom'), 'AssimilationPulseWave 必须实现屏幕外缩圈→落点绽放两段特效');
    assert.ok(particlesSrc.includes('this.screenStartRadius'), 'AssimilationPulseWave 必须从屏幕外半径起步缩圈');
    console.log('  [PASS] 3. Peg assimilation DelayNode echo SFX & off-screen contraction-to-bloom VFX verified');
}

// 4. 分馏仪 R1 即稳定出现史诗(3层)与稀有(2层)弹珠，且 getGachaMarbleRarityTier 识别 epic/legendary
{
    const { createArcadeGachaEngine, getGachaMarbleRarityTier } = await import('../src/ui/gacha_ceremony.js');
    assert.equal(getGachaMarbleRarityTier({ type: 'bounce', rarity: 'epic' }), 'epic');
    assert.equal(getGachaMarbleRarityTier({ type: 'damage', rarity: 'legendary' }), 'legendary');

    const engine = createArcadeGachaEngine({ round: 1, ownedRelics: [] });
    const drumRarities = engine.drumBalls.map(b => b.rarity);
    const epicOrBetter = drumRarities.filter(r => r === 'epic' || r === 'legendary' || r === 'transcendent').length;
    const rareCount = drumRarities.filter(r => r === 'rare').length;
    assert.ok(epicOrBetter >= 2, `R1 分馏釜至少应包含 2 枚史诗及以上弹珠 (实得 ${epicOrBetter})`);
    assert.ok(rareCount >= 3, `R1 分馏釜至少应包含 3 枚稀有弹珠 (实得 ${rareCount})`);
    console.log(`  [PASS] 4. R1 fractionation drum contains ${epicOrBetter} epic+ & ${rareCount} rare marbles`);
}

// 5. 常驻护盾膜、高辨识度词条视觉、Boss 动作姿态与专属释放特效契约
{
    const matSrc = read('src/pixel/enemy_materials.js');
    const abilSrc = read('src/pixel/enemy_abilities.js');
    const renderSrc = read('src/pixel/enemy_render.js');
    const bossVfxSrc = read('src/pixel/boss_mechanism_vfx.js');
    const bossActSrc = read('src/combat/boss_turn_actions.js');

    assert.ok(matSrc.includes('export function drawPersistentShieldMembranes'), 'enemy_materials.js 必须导出 drawPersistentShieldMembranes');
    assert.ok(renderSrc.includes('drawPersistentShieldMembranes('), 'enemy_render.js 必须调用 drawPersistentShieldMembranes');
    assert.ok(renderSrc.includes('_bossAnimPose'), 'enemy_render.js 必须驱动 _bossAnimPose Boss 程序化动作');
    assert.ok(bossActSrc.includes('boss._bossAnimPose'), 'boss_turn_actions.js 必须下发 _bossAnimPose');
    assert.ok(bossVfxSrc.includes('intentLabel') && bossVfxSrc.includes("bossType === 'tesla'"), 'boss_mechanism_vfx.js 必须渲染招式名牌与专属 Boss 释放特效');
    assert.ok(abilSrc.includes("aff.includes('healer')") && abilSrc.includes("aff.includes('haste')"), 'enemy_abilities.js 必须渲染高辨识度词条配件');
    console.log('  [PASS] 5. Persistent shield membranes, affix visuals, Boss pose & signature VFX contracts verified');
}

console.log('\n[validate_v166_terrain_boss_packs_rarity] ALL 5 TESTS PASSED.');
