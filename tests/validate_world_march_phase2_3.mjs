import assert from 'node:assert/strict';
import { createCampaignWorldSession } from '../src/world_sim/campaign/campaign_world_session.js';
import { createSeededRandom } from '../src/world_sim/rng.js';
import {
    canPlaceDynamicObstacle,
    enforceDeadlockFreeTopology,
    isPassable,
    verifyChunkTopology,
} from '../src/world_march/terrain_chunk_generator.js';
import {
    ENEMY_ELEMENTS,
    MECHANIC_ENEMY_DB,
    PROJECTILE_CHANNELS,
    SOFT_RESIST_FLOOR,
    applyArmorShatter,
    applyStaggerHalt,
    computeElementDamageMultiplier,
    evaluateBetaGolemHijack,
    resolveElementalReactions,
    resolveTileShockwave,
    resolveWindCycloneSplash,
} from '../src/world_march/enemy_element_mechanics.js';
import {
    ContinuousMarchEngine,
    FLANK_SAFE_ROW_MAX,
    FLANK_SAFE_ROW_MIN,
    MAX_FLANK_SPAWNS_PER_TURN,
} from '../src/world_march/continuous_march_engine.js';

console.log('[validate_world_march_phase2_3] Running...');

// 1. 0-1 BFS 防死锁压力测试（1,000 次含 2x2 npc_camp_shelter + 横墙死锁反例 + 护栏校验）
{
    const rng = createSeededRandom('bfs-stress-1000');
    const blockers = ['ruin_wall', 'destructible_pillar', 'crystal_vein', 'waystone_beacon'];

    for (let t = 0; t < 1000; t++) {
        const chunk = Array.from({ length: 8 }, () =>
            Array.from({ length: 6 }, () => (rng() < 0.72 ? blockers[Math.floor(rng() * blockers.length)] : 'open_ground'))
        );
        // 随机嵌入 2x2 npc_camp_shelter 保护地标
        const sr = 1 + Math.floor(rng() * 6); // 1..6
        const sc = Math.floor(rng() * 5); // 0..4
        const shelterCells = [];
        for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 2; dc++) {
                chunk[sr + dr][sc + dc] = 'npc_camp_shelter';
                shelterCells.push([sr + dr, sc + dc]);
            }
        }
        const g1 = Math.floor(rng() * 6);
        const g2 = (g1 + 1) % 6;
        const prevRow7 = Array.from({ length: 6 }, (_, i) => i === g1 || i === g2 || rng() > 0.5);
        const flankRows = [{ row: 2, side: 'left' }, { row: 3, side: 'right' }];

        enforceDeadlockFreeTopology(chunk, prevRow7, flankRows, rng);

        for (const [r, c] of shelterCells) {
            assert.equal(chunk[r][c], 'npc_camp_shelter', '严禁覆写 npc_camp_shelter');
        }
        const check = verifyChunkTopology(chunk, prevRow7);
        assert.equal(check.ok, true, `第 ${t} 次 0-1 BFS 拓扑校验失败: ${JSON.stringify(check)}`);
    }

    // 刻意构造行内全堵与错位水平墙反例
    const wallChunk = Array.from({ length: 8 }, () => Array(6).fill('ruin_wall'));
    wallChunk[0][0] = 'open_ground';
    wallChunk[0][1] = 'open_ground';
    wallChunk[2][1] = 'npc_camp_shelter';
    wallChunk[2][2] = 'npc_camp_shelter';
    wallChunk[3][1] = 'npc_camp_shelter';
    wallChunk[3][2] = 'npc_camp_shelter';
    enforceDeadlockFreeTopology(wallChunk, [true, true, false, false, false, false], [], rng);
    assert.equal(verifyChunkTopology(wallChunk, [true, true, false, false, false, false]).ok, true);

    // 验证 canPlaceDynamicObstacle 护栏：若仅剩 2 格可通行行再放阻挡则拒绝
    const narrowChunk = Array.from({ length: 8 }, () => Array(6).fill('ruin_wall'));
    for (let r = 0; r < 8; r++) {
        narrowChunk[r][0] = 'open_ground';
        narrowChunk[r][1] = 'open_ground';
    }
    assert.equal(canPlaceDynamicObstacle(narrowChunk, 3, 1), false, '仅剩 2 列可通时不得放置阻挡渣块');
    narrowChunk[3][2] = 'open_ground';
    assert.equal(canPlaceDynamicObstacle(narrowChunk, 3, 2), true);
    console.log('  [PASS] 1. 0-1 BFS deadlock-free stress (1000 runs w/ 2x2 shelter) & dynamic obstacle guard verified');
}

// 2. 7 元素 × 10 通道软抗性地板与 4 大反应 + 环境共振
{
    for (const elem of ENEMY_ELEMENTS) {
        for (const ch of PROJECTILE_CHANNELS) {
            const mult = computeElementDamageMultiplier(elem, ch);
            assert.ok(mult >= SOFT_RESIST_FLOOR, `违法硬免疫或过低抗性: ${elem} x ${ch} = ${mult}`);
        }
    }
    assert.equal(computeElementDamageMultiplier('pyro', 'cryo'), 1.4);
    assert.equal(computeElementDamageMultiplier('beta_inert', 'scatter'), 0.65);

    const enemyA = { elementTags: ['venom'] };
    const rComb = resolveElementalReactions(enemyA, 'pyro', { crystal: { sporeMist: 0.65 } });
    assert.ok(rComb.reactions.includes('combustion'));
    assert.ok(rComb.reactions.includes('spore_chain_ignition'));
    assert.equal(rComb.clearSporeMistTurns, 3);

    const enemyB = { elementTags: ['venom'] };
    const rElec = resolveElementalReactions(enemyB, 'lightning', {
        tileType: 'water_channel',
        climate: { hasThunderstorm: true },
    });
    assert.ok(rElec.reactions.includes('electro_corrosion'));
    assert.equal(rElec.stripShield, true);
    assert.equal(rElec.extraChainHops, 2);

    const enemyC = { elementTags: ['pyro', 'cryo'] };
    const rFusion = resolveElementalReactions(enemyC, 'venom', {});
    assert.ok(rFusion.reactions.includes('elemental_fusion'));
    assert.equal(rFusion.interruptCharge, true);
    console.log('  [PASS] 2. 7x10 soft-resist floor (>=0.65x), 4 reactions & cell resonances verified');
}

// 3. 推位移不做 + 4 项零位移替代与机制怪零枪械铁律
{
    const e1 = { id: 'e1', row: 3, col: 2, hp: 50, armorStacks: 2, isEliteOrBoss: false };
    const e2 = { id: 'e2', row: 3, col: 3, hp: 50, armorStacks: 1, isEliteOrBoss: false };
    const tiles = Array.from({ length: 9 }, () => Array(6).fill('open_ground'));
    tiles[2][2] = 'ruin_wall';

    // 硬直停步 + 2 回合惯性稳态免疫 + 坐标零变化
    const s1 = applyStaggerHalt(e1);
    assert.equal(s1.applied, true);
    assert.equal(e1.staggerImmunityTurns, 2);
    const s2 = applyStaggerHalt(e1);
    assert.equal(s2.applied, false);
    assert.equal(s2.mode, 'inertial_immune');
    assert.deepEqual({ row: e1.row, col: e1.col }, { row: 3, col: 2 });

    // 地形共振冲击波
    const shock = resolveTileShockwave(e1, tiles, [e1, e2], 20);
    assert.equal(shock.shockwaveTriggered, true);
    assert.ok(shock.affectedIds.includes('e2'));
    assert.equal(e1.tremorPx, 4);

    // 风旋 30% 溅射（0 位移）
    const hpBeforeWind = e2.hp;
    const wind = resolveWindCycloneSplash(e1, 30, [e1, e2]);
    assert.equal(wind.splashDamage, 9);
    assert.equal(hpBeforeWind - e2.hp, 9);
    assert.deepEqual({ row: e2.row, col: e2.col }, { row: 3, col: 3 });

    // 碎甲
    const shat = applyArmorShatter(e1, 1);
    assert.equal(shat.after, 1);

    // 机制怪 ring_beta 零枪械 + 城邦魔石人串频劫持
    for (const spec of Object.values(MECHANIC_ENEMY_DB)) {
        if (spec.ringId === 'ring_beta') {
            assert.equal(spec.zeroFirearms, true, `ring_beta 机制怪 ${spec.id} 必须 zeroFirearms=true`);
        }
    }
    const golem = { id: 'g1', templateId: 'beta_city_rough_golem', hp: 100, enemyElement: 'beta_inert' };
    const alphaMob = { id: 'a1', hp: 20, enemyElement: 'alpha_resonant' };
    const hijack = evaluateBetaGolemHijack(golem, [golem, alphaMob], { alphaDensity: 0.2 });
    assert.equal(hijack.hijacked, true);
    assert.equal(golem.hijackedBerserk, true);
    console.log('  [PASS] 3. Zero-displacement 4 alternatives, 2-turn stagger immunity & hijack verified');
}

// 4. 连续行军常规补线 (<3 行推进 1~2 行) 与防线安全锁 (maxRow >= 7 禁止推过底线)
{
    const session = createCampaignWorldSession({ seed: 'march-test-4' });
    const engine = new ContinuousMarchEngine({
        session,
        routeCoords: [{ gx: 8, gy: 25 }, { gx: 9, gy: 25 }, { gx: 10, gy: 25 }],
        seed: 'march-4',
    });

    // 仅 1 行敌人且在 row=2 (< 3 行且不贴脸) -> 触发常规补线前推 2 行
    engine.enemies = [{ id: 'm1', row: 2, col: 2, hp: 30, staggered: false, staggerImmunityTurns: 0 }];
    const step1 = engine.executeTurnMarchStep({ overkillBonus: 0 });
    assert.ok(step1.finalRows >= 1 && step1.finalRows <= 2, `期望前推 1~2 行，实际 ${step1.finalRows}`);

    // 贴脸敌人位于 row=7 -> 防线安全锁必须阻止推入 row=8 (finalRows === 0)
    engine.enemies = [{ id: 'm2', row: 7, col: 2, hp: 30, staggered: false, staggerImmunityTurns: 0 }];
    const step2 = engine.executeTurnMarchStep({ overkillBonus: 0 });
    assert.equal(step2.finalRows, 0, '贴脸 row=7 敌人禁止被卷轴推过防线');
    console.log('  [PASS] 4. Normal advance (1~2 rows) & defense-line safety clamp verified');
}

// 5. 清屏赶路 (4~6 行/回，需 3~4 回跨满 1 格=18 行) 与沿途自动拾取
{
    const session = createCampaignWorldSession({ seed: 'march-test-5' });
    const engine = new ContinuousMarchEngine({
        session,
        routeCoords: [{ gx: 14, gy: 25 }, { gx: 15, gy: 25 }],
        seed: 'march-5',
    });
    engine.enemies = [];
    engine.groundDrops = [{ id: 'd1', row: 5, col: 2, type: 'betaRaw', amount: 3 }];

    const tick0 = session.microTick;
    const res = engine.executeTurnMarchStep({ overkillBonus: 2.5 });
    assert.ok(res.finalRows >= 4 && res.finalRows <= 6, `清屏单回赶路应在 4~6 行，实际 ${res.finalRows}`);
    assert.equal(session.microTick, tick0, '单次清屏不足 18 行，不应立刻跨格触发微时间片');
    assert.ok(res.collectedDropsCount >= 1, '清屏赶路越过底线的掉落物应自动吸纳拾取');
    console.log('  [PASS] 5. Clear-surge march (4~6 rows/turn, multi-turn per 1km cell) & auto-pickup verified');
}

// 6. 硬刹车截停（Boss & 城镇）与动量转化
{
    const session = createCampaignWorldSession({ seed: 'march-test-6' });
    const ignisPlacement = session.bossDirector.placements.boss_ignis;
    const bossEngine = new ContinuousMarchEngine({
        session,
        routeCoords: [ignisPlacement.coord, { gx: 16, gy: 25 }],
        seed: 'march-6-boss',
    });
    // 连续清屏逼近第 12 行的 Boss 直到触发 boss_encounter 硬刹车
    let bossRes = null;
    for (let t = 0; t < 4; t++) {
        bossEngine.enemies = [];
        bossRes = bossEngine.executeTurnMarchStep({ overkillBonus: 2.5 });
        if (bossRes.brakeReason === 'boss_encounter') break;
    }
    assert.equal(bossRes.brakeReason, 'boss_encounter');
    assert.ok(bossRes.momentumPrepBonus >= 0);
    const spawnedBoss = bossEngine.enemies.find((e) => e.isBoss);
    assert.ok(spawnedBoss && spawnedBoss.row <= 1, `Boss 应截停于视野顶部 row<=1，实际 ${spawnedBoss?.row}`);

    // 前方遇城镇格硬刹车与优雅切换（选取真实未被围城的人类聚落坐标）
    const peacefulTown = session.settlements.find((s) => s.isActive && !s.isUnderSiege);
    assert.ok(peacefulTown, '应存在未处于围城态的人类聚落');
    const townEngine = new ContinuousMarchEngine({
        session,
        routeCoords: [peacefulTown.coord],
        seed: 'march-6-town',
    });
    townEngine.enemies = [];
    const townRes = townEngine.executeTurnMarchStep({ overkillBonus: 2.0 });
    assert.equal(townRes.brakeReason, 'settlement_town');
    assert.equal(townRes.mode, 'settlement_town');
    console.log('  [PASS] 6. Hard-brake (boss & town) & momentum conversion verified');
}

// 7. 多向侧翼切入 4 不变量（1 回合预告、row∈[1,4]、<=2 个、3 步防卡死挤出）
{
    const session = createCampaignWorldSession({ seed: 'march-test-7' });
    const engine = new ContinuousMarchEngine({
        session,
        routeCoords: [{ gx: 18, gy: 25 }],
        seed: 'march-7',
    });
    // 将左边缘 col=0 堵满 ruin_wall，验证 Step 2 横向内切 col=1 防卡死挤出
    for (let r = 0; r < 9; r++) {
        engine.gridTiles[r][0] = 'ruin_wall';
        engine.gridTiles[r][1] = 'open_ground';
    }
    const tels = engine.scheduleFlankTelegraphs(5); // 传超限数量 5，应被上限截断为 2
    assert.ok(tels.length <= MAX_FLANK_SPAWNS_PER_TURN);
    for (const t of tels) {
        assert.ok(t.row >= FLANK_SAFE_ROW_MIN && t.row <= FLANK_SAFE_ROW_MAX);
        assert.ok(t.col === 0 || t.col === 5);
    }

    const res = engine.executeTurnMarchStep({ overkillBonus: 0 });
    for (const f of res.materializedFlanks) {
        assert.ok(f.spawnedAtRow <= FLANK_SAFE_ROW_MAX && f.spawnedAtRow >= 0);
        assert.equal(isPassable(engine.gridTiles[f.row][f.col]), true, '侧翼必须落入可通行格');
    }
    const leftFlank = res.materializedFlanks.find((f) => f.col === 1);
    assert.ok(leftFlank, '左侧 col=0 被堵时应通过 Step 2 内切挤出到 col=1');
    console.log('  [PASS] 7. Flank telegraph, safe row band [1,4], cap <=2 & 3-step anti-stuck verified');
}

// 8. Phase 1 + Phase 2 端到端世界联动（3~4 次清屏跨满 1 格=18 行后驱动 microTick 与 visited 迷雾）
{
    const session = createCampaignWorldSession({ seed: 'march-test-8' });
    const route = [{ gx: 19, gy: 25 }, { gx: 20, gy: 25 }, { gx: 21, gy: 25 }];
    const engine = new ContinuousMarchEngine({
        session,
        routeCoords: route,
        seed: 'march-8',
    });
    const tickBefore = session.microTick;
    for (let i = 0; i < 4; i++) {
        engine.enemies = [];
        engine.executeTurnMarchStep({ overkillBonus: 2.5 });
    }

    assert.ok(session.microTick > tickBefore, '连续 3~4 次清屏跨满 18 行后必须驱动 Phase 1 world_sim 微时间片');
    assert.equal(session.fogGrid[25][19], 'visited', '跨越的大地图格子必须同步标记为 visited');
    console.log('  [PASS] 8. Phase 1 + Phase 2 end-to-end 18-row cell march & visited fog sync verified');
}

console.log('[validate_world_march_phase2_3] ALL 8/8 PASSED!');
