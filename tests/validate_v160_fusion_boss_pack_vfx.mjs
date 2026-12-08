import assert from 'node:assert/strict';
import {
    PLINKO_BUCKETS,
    PLINKO_FEVER_IGNITION_DELAY_SEC,
    PLINKO_ZERO_BUCKET_END,
    PLINKO_ZERO_BUCKET_START,
    calcStarScaledPlinkoGains,
    createPlinkoPhysicsLayout,
    finalizePlinkoFusion,
    getRecipeStarEfficiencies,
    getStarConversionEfficiency,
} from '../src/plinko_fusion.js';
import {
    createBossRewardPackChoices,
    getBossRewardPackRarity,
} from '../src/data/stage_shop_catalog.js';
import { BOSS_RAMP, buildBoss } from '../src/pixel/boss_sprites.js';
import { drawBossMechanismBodyOverlay, drawBossMechanismWorldLinks } from '../src/pixel/boss_mechanism_vfx.js';

// 1. 三维星级转换效率严格递减 & 18 颗副弹自由投入收敛
assert.equal(getStarConversionEfficiency(0), 1.0);
assert.equal(getStarConversionEfficiency(1.0), 1.0);
assert.ok(getStarConversionEfficiency(2.0) < getStarConversionEfficiency(1.0));
assert.ok(getStarConversionEfficiency(3.0) < getStarConversionEfficiency(2.0));
assert.ok(getStarConversionEfficiency(4.0) < getStarConversionEfficiency(3.0));
assert.ok(getStarConversionEfficiency(5.0) < getStarConversionEfficiency(4.0));
assert.ok(getStarConversionEfficiency(5.0) > 0);

const r14Primary = { damage: 1, multicast: 0, bounce: 0, pierce: 0 };
const r14RawGains = { damage: 35, multicast: 25, bounce: 8, pyro: 6 };
const scaled = calcStarScaledPlinkoGains(r14Primary, r14RawGains, { round: 14 });
assert.ok(scaled.effectiveGains.damage <= 18, `R14 伤害应收敛 <=18，实测 ${scaled.effectiveGains.damage}`);
assert.ok(scaled.effectiveGains.multicast <= 10, `R14 连射应收敛 <=10，实测 ${scaled.effectiveGains.multicast}`);
assert.ok(scaled.effectiveGains.bounce >= 5, '低星弹道应保留高转换效率');
assert.ok(scaled.effectiveGains.pyro >= 5, '低星元素应保留高转换效率');

const effCheck = getRecipeStarEfficiencies({ damage: 30, multicast: 8 }, 14);
assert.ok(effCheck.firepower.efficiency < 0.6, '高星火力效率必须显著低于 60%');
assert.equal(effCheck.elements.efficiency, 1.0, '零星元素效率必须为 100%');

const donors18 = Array.from({ length: 18 }, () => ({ damage: 2, multicast: 1 }));
const dropsMock = [
    { id: 0, key: 'damage', weight: 1, bucket: 0, multiplier: 2, gain: 35 },
    { id: 1, key: 'multicast', weight: 1, bucket: 11, multiplier: 2, gain: 25 },
];
const fin = finalizePlinkoFusion({
    primaryRecipe: r14Primary,
    donorRecipes: donors18,
    board: { bucketCount: PLINKO_BUCKETS, talents: {} },
    marbles: [],
    drops: dropsMock,
    round: 14,
});
assert.equal(fin.donorCount, 18, '不应限制玩家投料颗数');
assert.ok((fin.product.damage || 1) <= 20, `18 颗全喂单核伤害应合理收敛，实测 ${fin.product.damage}`);
assert.ok((fin.product.multicast || 0) <= 10, `18 颗全喂单核连射应合理收敛，实测 ${fin.product.multicast}`);

// 2. Plinko Fever 底部能量条与中间 6 个 ×0 槽精确对齐 + 启动缓冲延迟
assert.ok(PLINKO_FEVER_IGNITION_DELAY_SEC >= 0.8, 'Fever 启动缓冲延迟必须 >= 0.8s');
const layout = createPlinkoPhysicsLayout(350, 280, { rows: 11, bucketCount: 12 });
assert.ok(layout.feverBarRect, '必须导出 feverBarRect');
const expectedX = layout.startX + PLINKO_ZERO_BUCKET_START * layout.colSpacing;
const expectedW = (PLINKO_ZERO_BUCKET_END - PLINKO_ZERO_BUCKET_START + 1) * layout.colSpacing;
assert.ok(Math.abs(layout.feverBarRect.x - expectedX) < 1e-6, 'Fever 能量条左边界必须与索引 3 (×0槽) 严格对齐');
assert.ok(Math.abs(layout.feverBarRect.w - expectedW) < 1e-6, 'Fever 能量条宽度必须与 6 个 ×0 槽总宽严格相等');
assert.ok(layout.feverBarRect.y >= layout.bucketTopY + layout.bucketH, 'Fever 能量条必须位于 0 倍槽正下方');

// 3. Boss 免费赠送稀有弹珠包三选一梯度与三方向覆盖
assert.equal(getBossRewardPackRarity(10, { isBigBoss: false }), 'rare');
assert.equal(getBossRewardPackRarity(15, { isBigBoss: false }), 'epic');
assert.equal(getBossRewardPackRarity(20, { isBigBoss: true }), 'legendary');
assert.equal(getBossRewardPackRarity(80, { isBigBoss: true }), 'legendary');

const choicesR10 = createBossRewardPackChoices(10, { isBigBoss: false }, () => 0.2);
assert.equal(choicesR10.length, 3);
assert.deepEqual(choicesR10.map(c => c.packDirection), ['firepower', 'ballistics', 'elements']);
assert.ok(choicesR10.every(c => c.price === 0 && c.isFreeBossReward === true && c.marbleTypes.length === 6));
assert.ok(choicesR10.every(c => c.marbleTypes.filter(m => m === 'white').length === 3));

const choicesR20 = createBossRewardPackChoices(20, { isBigBoss: true }, () => 0.2);
assert.ok(choicesR20.every(c => c.rarity === 'legendary' && c.marbleTypes.length === 10));
assert.ok(choicesR20.every(c => c.marbleTypes.filter(m => m === 'white').length === 5));

// 4. 全 10 位 Boss 像素雕塑与纯视觉机制渲染（含 low 档零 shadowBlur）
const mockCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    _shadowBlurUsed: 0,
    set shadowBlur(v) { if (v > 0) this._shadowBlurUsed += 1; },
    get shadowBlur() { return 0; },
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    rect() {},
};
for (const bossId of ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'ouroboros', 'custos', 'arche']) {
    assert.ok(BOSS_RAMP[bossId], `BOSS_RAMP 必须包含 ${bossId}`);
    const raster = buildBoss(48, 48, 7, false, bossId);
    assert.ok(raster && raster.w === 48 && raster.h === 48, `buildBoss(${bossId}) 必须产出有效像素栅格`);
    const bossEntity = {
        id: `b-${bossId}`,
        type: 'boss',
        bossType: bossId,
        active: true,
        pos: { x: 180, y: 180 },
        furnacePressure: 25,
        furnacePressureThreshold: 45,
        _ignisVentTimer: 12,
        teslaFieldPower: 20,
        teslaFieldPowerMax: 36,
        viridisSporeBloom: 10,
        chimeraFrostStacks: 2,
        chimeraHeatStacks: 2,
        repairIntegrity: 60,
        archePhase: 2,
        _bossVulnerabilityExposedTurns: 1,
    };
    drawBossMechanismBodyOverlay(mockCtx, bossEntity, { enemies: [bossEntity], crystalTerrains: [] }, 10, 10, 48, 48, 1000, 'low');
}
drawBossMechanismWorldLinks(mockCtx, {
    enemies: [
        { type: 'boss', bossType: 'custos', active: true, pos: { x: 180, y: 120 } },
        { type: 'boss', bossType: 'glacies', active: true, pos: { x: 180, y: 120 } },
        { type: 'normal', active: true, pos: { x: 120, y: 200 }, frostSeamTurns: 2 },
    ],
    crystalTerrains: [
        { typeId: 'eternity_auth_pylon', active: true, hp: 50, x: 100, y: 140, convertedByPlayer: false },
    ],
}, 'low');
assert.equal(mockCtx._shadowBlurUsed, 0, 'Boss 纯视觉机制绘制在任何情况下不得触发 shadowBlur');

console.log('V16.0 Fusion Star-Efficiency, Aligned Fever Bar, Boss 3-Pick-1 Pack & Visual Boss Mechanics PASSED');
