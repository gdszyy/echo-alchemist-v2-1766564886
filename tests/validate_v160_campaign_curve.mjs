/**
 * tests/validate_v160_campaign_curve.mjs — Ver 16.0 100 关战役数值、首领日程、商人非每回合到访与精炼上限门禁
 */
import assert from 'node:assert/strict';

const { CONFIG, CAMPAIGN_100F_CONFIG } = await import('../src/config.js');
const { calcRoundBaseEnemyHp, calcCampaignRoundBaseEnemyHp } = await import('../src/combat/damage_calc.js');
const { getBossScheduleRound, getBossOrder, predictBossIdFromHistory } = await import('../src/utils/boss_schedule_utils.js');
const { getRunRefineCap, MAX_REFINE_PER_RUN } = await import('../src/combat/ammo_refinement.js');
const { getStarThresholds, computeBulletStarProfile } = await import('../src/ui/bullet_card.js');
const { isMerchantVisitingThisRound } = await import('../src/ui/merchant_ceremony.js');

// 1. standard_20f 与 R1-R20 逐位恒等
for (let r = 1; r <= 20; r++) {
    assert.equal(
        calcCampaignRoundBaseEnemyHp(r, 'campaign_100f'),
        calcRoundBaseEnemyHp(r),
        `R${r} campaign_100f 必须与 standard_20f 完全一致`
    );
}

// 2. R1..R150 严格单调递增，R100 收敛至 ~15k（非 65k）
let prevHp = 0;
for (let r = 1; r <= 150; r++) {
    const hp = calcCampaignRoundBaseEnemyHp(r, 'campaign_100f');
    assert.ok(hp >= prevHp && Number.isFinite(hp), `R${r} HP 必须有限且单调不减`);
    prevHp = hp;
}
const r100Hp = calcCampaignRoundBaseEnemyHp(100, 'campaign_100f');
assert.ok(r100Hp >= 12000 && r100Hp <= 20000, `R100 战役基准 HP 应收敛于 12k–20k（实际 ${r100Hp}）`);

// 3. 10 座首领固定排期 [10,20,...,100]
const expectedSchedule = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const expectedOrder = ['ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'custos', 'ouroboros', 'arche'];
const history = [];
for (let i = 0; i < 10; i++) {
    assert.equal(getBossScheduleRound(i, null, undefined, 'campaign_100f'), expectedSchedule[i]);
    const id = predictBossIdFromHistory(history, i >= 1, null, 'campaign_100f');
    assert.equal(id, expectedOrder[i], `首领 #${i + 1} 应为 ${expectedOrder[i]}`);
    history.push(id);
}
assert.deepEqual(getBossOrder(true, null, 'campaign_100f'), expectedOrder);

// 4. 商人非每回合刷出（duration = 1，R2/R4/R6 未激活时为 false）
assert.equal(CONFIG.gameplay.runShopVisitDurationRounds, 1, '每次商人到访仅限本回合');
for (const r of [1, 2, 4, 5, 6, 7, 9, 10]) {
    assert.equal(isMerchantVisitingThisRound({ round: r }), false, `R${r} 未激活商店时严禁出商人`);
}
assert.equal(isMerchantVisitingThisRound({ round: 3, sys_getRunShopScheduleState: () => ({ isActive: true }) }), true);

// 5. 精炼上限按幕解锁（standard=6, campaign=6->10->14->18->22, endless +4/20F）
assert.equal(getRunRefineCap({ campaignMode: 'standard_20f', round: 85 }), MAX_REFINE_PER_RUN);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 1 }), 6);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 21 }), 10);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 41 }), 14);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 61 }), 18);
assert.equal(getRunRefineCap({ campaignMode: 'campaign_100f', round: 81 }), 22);
assert.equal(getRunRefineCap({ campaignMode: 'endless_101+', round: 101 }), 26);

// 6. 指数化子弹评分：10 穿透 <= 2.5★
const p10 = computeBulletStarProfile({ damage: 0, pierce: 10 }, { depth: 1 });
assert.ok(p10.ballistics.exactStars <= 2.5, `10 穿透应 <= 2.5★（实际 ${p10.ballistics.exactStars}）`);
for (const dim of ['firepower', 'ballistics', 'elements']) {
    const t = getStarThresholds(dim, 1);
    for (let i = 1; i < t.length; i++) {
        assert.ok(t[i] > t[i - 1], `${dim} 阈值严格递增`);
    }
}

console.log('✅ validate_v160_campaign_curve PASS');
