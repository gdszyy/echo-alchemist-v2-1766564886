/**
 * tests/validate_v160_crystal_terrain.mjs — Ver 16.0 六大晶石地形防死锁布局 + 物理交互 + 性能预算门禁
 */
import assert from 'node:assert/strict';

const { CRYSTAL_TERRAIN_CONSTRAINTS, CRYSTAL_TERRAIN_DB } = await import('../src/campaign/crystal_terrain_config.js');
const {
    createTerrainEntity,
    spawnCampaignTerrainForRound,
    resolveProjectileTerrainHit,
    tickCrystalTerrainEndOfTurn,
    cutAlphaConduitBySkillOrField,
    renderCrystalTerrains,
} = await import('../src/combat/crystal_terrain_system.js');

assert.equal(CRYSTAL_TERRAIN_CONSTRAINTS.allowBetaResurrection, false, 'Beta 永不复活硬不变量');

// 1. 200 次随机生成压力测试
function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

for (let i = 0; i < 200; i++) {
    const rng = makeRng(1000 + i);
    const round = 4 + (i % 96);
    const fakeGame = {
        campaignMode: 'campaign_100f',
        round,
        width: 360,
        height: 600,
        enemyWidth: 60,
        enemyHeight: 60,
        combatGridLeftX: 0,
        combatGridRightX: 360,
        combatGridTopY: 90,
        defeatLineY: 480,
        enemies: [],
    };
    const pool = Object.keys(CRYSTAL_TERRAIN_DB);
    const spawned = spawnCampaignTerrainForRound(fakeGame, round, { terrainPool: pool, terrainBudgetCells: 4 }, { rng, force: true });
    let totalCells = 0;
    const rowCols = new Map();
    for (const t of spawned) {
        totalCells += t.colsSpan * t.rowsSpan;
        assert.ok(t.row + t.rowsSpan <= 6, `R${round} 不得贴底生成（row=${t.row}）`);
        if (t.typeId === 'alpha_resonant_prism') {
            assert.ok(t.col >= 1 && t.col <= 4, '棱晶必须距左右墙至少 1 列');
        }
        for (let r = t.row; r < t.row + t.rowsSpan; r++) {
            rowCols.set(r, (rowCols.get(r) || 0) + t.colsSpan);
        }
    }
    assert.ok(totalCells <= 4, `总占格 <= 4（实际 ${totalCells}）`);
    for (const [, used] of rowCols.entries()) {
        assert.ok(6 - used >= 2, `每行必须保留 >=2 列通道（占用 ${used}）`);
    }
}

// 2. Alpha 谐振棱晶：5 击不炸，6 击过载推线并不可逆矿化为 BETA
{
    const e1 = { active: true, isBoss: false, type: 'normal', pos: { x: 100, y: 150 } };
    const game = { enemies: [e1], enemyWidth: 60, enemyHeight: 60, width: 360, height: 600, defeatLineY: 480 };
    const prism = createTerrainEntity('alpha_resonant_prism', 2, 2, { game, round: 25 });
    for (let k = 1; k <= 5; k++) {
        const res = resolveProjectileTerrainHit(game, { id: k, damage: 10, vel: { x: 2, y: -10 }, config: { pyro: 2 } }, prism);
        assert.equal(res.overloaded, false, `第 ${k} 击不应过载`);
    }
    assert.equal(e1.pos.y, 150);
    const res6 = resolveProjectileTerrainHit(game, { id: 6, damage: 10, vel: { x: 2, y: -10 }, config: { pyro: 2 } }, prism);
    assert.equal(res6.overloaded, true, '第 6 击必触发过载');
    assert.equal(prism.crystalPhase, 'BETA', '过载后不可逆矿化为 BETA');
    assert.equal(e1.pos.y, 210, '非 Boss 敌人前推 1 行');
    tickCrystalTerrainEndOfTurn(game);
    assert.equal(prism.crystalPhase, 'BETA', 'Beta 永不复活为 Alpha');
}

// 3. 脉网断源/切线 + 权限锁柱 3 击反转
{
    const game = { enemies: [], skillPoints: 0, maxSkillPoints: 3, enemyWidth: 60, enemyHeight: 60, width: 360, height: 600 };
    const colNode = createTerrainEntity('alpha_collector_conduit_net', 0, 1, { game, netRole: 'collector', pairId: 'p1' });
    const resNode = createTerrainEntity('alpha_collector_conduit_net', 2, 3, { game, netRole: 'reservoir', pairId: 'p1' });
    const pylon = createTerrainEntity('eternity_auth_pylon', 4, 2, { game, authSeal: 'pyro' });
    game.crystalTerrains = [colNode, resNode, pylon];

    assert.equal(cutAlphaConduitBySkillOrField(game), 2);
    assert.equal(game.skillPoints, 1, '切线抢 +1 SP');

    for (let h = 1; h <= 3; h++) {
        const pr = resolveProjectileTerrainHit(game, { damage: 10, vel: { x: 1, y: -8 }, config: { pyro: 2 } }, pylon);
        if (h === 3) assert.equal(pr.convertedToAlly, true, '3 击匹配反转归顺');
    }
    assert.equal(pylon.allyTurnsLeft, 2);
}

// 4. low 性能档位 0 shadowBlur
{
    const ctxCalls = [];
    const mockCtx = {
        shadowBlur: 99,
        save() {}, restore() {}, fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, setLineDash() {},
    };
    Object.defineProperty(mockCtx, 'shadowBlur', {
        set(v) { ctxCalls.push(v); },
        get() { return 0; },
    });
    const t = createTerrainEntity('beta_vein_cluster', 1, 2, { roundBaseHp: 10 });
    renderCrystalTerrains(mockCtx, { crystalTerrains: [t] }, 'low');
    assert.ok(ctxCalls.every(v => v === 0), 'low 性能档严禁使用 shadowBlur');
}

console.log('✅ validate_v160_crystal_terrain PASS');
