/**
 * tests/validate_v160_boss_custos_arche.mjs — Ver 16.0 R80 库斯托斯 & R100 零号残响·阿刻 + 结局 + 无尽模式验证
 */
import assert from 'node:assert/strict';

globalThis.window ??= {
    devicePixelRatio: 1,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};
globalThis.localStorage ??= globalThis.window.localStorage;
globalThis.document ??= {
    createElement: () => ({
        width: 32,
        height: 32,
        getContext: () => ({
            save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
            beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, fill() {}, stroke() {},
            createRadialGradient: () => ({ addColorStop() {} }),
            createLinearGradient: () => ({ addColorStop() {} }),
            translate() {}, rotate() {}, scale() {},
        }),
        style: {},
        dataset: {},
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        addEventListener() {}, appendChild() {}, remove() {},
    }),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    body: { appendChild() {} },
};

const { CONFIG, BOSS_DB } = await import('../src/config.js');
const { Enemy } = await import('../src/entities.js');
const { combat_system } = await import('../src/combat_system.js');
const { createTerrainEntity, resolveProjectileTerrainHit } = await import('../src/combat/crystal_terrain_system.js');
const { getStarThresholds } = await import('../src/ui/bullet_card.js');

assert.ok(CONFIG.balance.bossConfigs.custos, 'custos 配置必须存在');
assert.ok(CONFIG.balance.bossConfigs.arche, 'arche 配置必须存在');
assert.ok(BOSS_DB.some(b => b.id === 'boss_custos'), 'BOSS_DB 包含 boss_custos');
assert.ok(BOSS_DB.some(b => b.id === 'boss_arche'), 'BOSS_DB 包含 boss_arche');

// 1. 库斯托斯：锁柱积攒自修复协议，反转锁柱立刻清零协议并暴露 1 回合
{
    const custos = new Enemy(180, 120, 180, 120, 5000);
    custos.type = 'boss';
    custos.bossType = 'custos';
    custos.bossConfig = CONFIG.balance.bossConfigs.custos;
    custos.repairIntegrity = 0;
    custos.repairIntegrityMax = 100;

    const pylon = createTerrainEntity('eternity_auth_pylon', 0, 3, { authSeal: 'bounce' });
    const mockGame = {
        round: 80,
        enemies: [custos],
        crystalTerrains: [pylon],
        enemyWidth: 60,
        enemyHeight: 60,
        width: 360,
        height: 600,
        boss_onAuthPylonConverted: combat_system.boss_onAuthPylonConverted,
    };

    custos._tickCampaignTurnEffects(mockGame);
    assert.equal(custos.repairIntegrity, 15, '1 根锁定锁柱每回合 +15 协议值');

    for (let i = 0; i < 3; i++) {
        resolveProjectileTerrainHit(mockGame, { damage: 10, vel: { x: 1, y: -5 }, config: { bounce: 2 } }, pylon);
    }
    assert.equal(custos.repairIntegrity, 0, '反转锁柱清零库斯托斯自修复协议');
    assert.ok(custos._bossVulnerabilityExposedTurns >= 1, '反转锁柱使库斯托斯暴露 1 回合');
}

// 2. 零号残响·阿刻：100% -> <=65% P2 -> <=30% P3 三阶段切换与记忆晶柱击碎回满 SP
{
    const arche = new Enemy(180, 120, 180, 120, 1000);
    arche.type = 'boss';
    arche.bossType = 'arche';
    arche.bossConfig = CONFIG.balance.bossConfigs.arche;
    arche.archePhase = 1;

    const mockGame = {
        round: 100,
        enemies: [arche],
        crystalTerrains: [],
        skillPoints: 0,
        maxSkillPoints: 3,
        enemyWidth: 60,
        enemyHeight: 60,
        width: 360,
        height: 600,
        combatHost: null,
        saveData: {},
        combat_reportDamage() {},
        spawn_createFloatingText() {},
        boss_onArcheMemoryPillarBroken: combat_system.boss_onArcheMemoryPillarBroken,
    };
    arche.combatHost = mockGame;

    arche.takeDamage(400, null, true); // 600 / 1000 -> P2
    assert.equal(arche.archePhase, 2, 'HP <= 65% 进入 P2 Alpha 失控脉网');
    assert.ok(mockGame.crystalTerrains.some(t => t.typeId === 'alpha_collector_conduit_net'), 'P2 生成 Alpha 汲能脉网');

    arche.takeDamage(350, null, true); // 250 / 1000 -> P3
    assert.equal(arche.archePhase, 3, 'HP <= 30% 进入 P3 记忆共振奇点');
    const pillar = mockGame.crystalTerrains.find(t => t.isMemoryPillar);
    assert.ok(pillar, 'P3 生成前世记忆晶柱');

    pillar.hp = 1;
    const hitRes = resolveProjectileTerrainHit(mockGame, { damage: 20, vel: { x: 1, y: -5 }, config: {} }, pillar);
    assert.equal(hitRes.destroyed, true);
    mockGame.boss_onArcheMemoryPillarBroken(pillar);
    assert.equal(mockGame.skillPoints, 3, '击碎前世记忆晶柱回满 SP');
    assert.equal(mockGame._archeTempMulticastBonus, 1, '击碎前世记忆晶柱触发本回合连射 +1');
}

// 3. R120 无尽对数收敛检查
const r100Thresh = getStarThresholds('firepower', 100);
const r120Thresh = getStarThresholds('firepower', 120);
assert.ok(r120Thresh[4] > r100Thresh[4] && Number.isFinite(r120Thresh[4]), 'R101+ 无尽阈值保持有限平滑递增');

console.log('✅ validate_v160_boss_custos_arche PASS');
