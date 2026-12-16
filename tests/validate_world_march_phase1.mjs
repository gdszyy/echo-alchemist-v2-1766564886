import assert from 'node:assert/strict';
import {
    BOSS_IDS,
    CELL_SCALE_KM,
    DEEP_ANCHOR_SIPHON_COORDS,
    MAX_CREEP_CELLS_PER_ERA,
    RING_IDS,
    ROWS_PER_WORLD_CELL,
    WORLD_CENTER,
    WORLD_SIZE,
    YEAR0_FACILITY_QUOTA,
} from '../src/world_sim/campaign/constants.js';
import { classifyRingId } from '../src/world_sim/campaign/island_canon_init.js';
import { resolveNewRunSpawnAndPortables } from '../src/world_sim/campaign/cross_era_drift.js';
import {
    applyExitCellContract,
    applyPassiveResonance,
    buildEnterCellContract,
    buildEraStoryDigest,
    buildOrAssembleFacility,
    canSpawnCaravan,
    computeSensoryClues,
    createCampaignWorldSession,
    getActiveSettlementCount,
    getCellCrystalComposition,
    getEcosystemMetrics,
    handlePlayerDeathAndReincarnate,
    igniteSpawnFurnace,
    openAlphaBreach,
    projectWorldCellRecord,
    recomputeSettlementHostility,
    recordBenevolentLegend,
    recordMarchBreachTraffic,
    recordEmergentBreachOutcome,
    runSimulationLogicAudit,
    sealAlphaBreach,
    stepExcavationTeams,
    stepLegendsAndCaravans,
    stepProgressiveBetaMining,
    stepWorldMicroTick,
    triggerActiveTuningKeyScan,
    upgradeFacility,
} from '../src/world_sim/campaign/campaign_world_session.js';
import { ContinuousMarchEngine } from '../src/world_march/continuous_march_engine.js';

console.log('[validate_world_march_phase1] Running...');

// 1. 60×60 km 尺度、48 设施圈层对齐、晶石稳态、多点人类与适应性生物稳态校验
{
    assert.equal(WORLD_SIZE, 60);
    assert.equal(CELL_SCALE_KM, 1.0);
    assert.equal(ROWS_PER_WORLD_CELL, 18);
    const session = createCampaignWorldSession({ seed: 'phase1-test-1' });
    assert.equal(session.engine.width, WORLD_SIZE);
    assert.equal(session.engine.height, WORLD_SIZE);

    for (const fac of session.facilities) {
        assert.equal(
            classifyRingId(fac.coord.gx, fac.coord.gy, true),
            fac.ringId,
            `原厂设施 ${fac.uid} (${fac.coord.gx},${fac.coord.gy}) 圈层归属不匹配`
        );
    }

    const seenRings = new Set();
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            seenRings.add(classifyRingId(x, y, session.engine.grid[y][x].exists));
        }
    }
    for (const ring of RING_IDS) {
        assert.ok(seenRings.has(ring), `缺少空间圈层: ${ring}`);
    }

    const m0 = getEcosystemMetrics(session);
    assert.ok(m0.alphaCells >= 120, `开局应处于晶石稳态，Alpha 过低: ${m0.alphaCells}`);
    assert.ok(m0.activeSettlementCount >= 2, `开局应同时落点多处人类聚落: ${m0.activeSettlementCount}`);

    // 按圈层统计开局与 200 步后：外围保持开阔宜居且有多座活跃人类聚落，中环锁住 Alpha，孤礁零 Beta 淹没
    const ringStats = () => {
        let outerEmpty = 0, outerHumans = 0, alphaInRing = 0, coastBeta = 0;
        for (let y = 0; y < WORLD_SIZE; y++) {
            for (let x = 0; x < WORLD_SIZE; x++) {
                const c = session.engine.grid[y][x];
                if (!c.exists) continue;
                const r = classifyRingId(x, y, true);
                if (r === 'ring_outer') {
                    if (c.crystalState === 'EMPTY') outerEmpty++;
                    else if (c.crystalState === 'BIO' && c.bioAttributes?.speciesId === 0) outerHumans++;
                } else if (r === 'ring_alpha' && c.crystalState === 'ALPHA') {
                    alphaInRing++;
                } else if (r === 'ring_coast' && c.crystalState === 'BETA') {
                    coastBeta++;
                }
            }
        }
        const outerSettlements = session.settlements.filter((s) => s.isActive && s.ringId === 'ring_outer').length;
        return { outerEmpty, outerHumans, outerSettlements, alphaInRing, coastBeta };
    };

    const rs0 = ringStats();
    assert.ok(rs0.outerEmpty >= 400, `开局外围宜居空地应 >=400，实际 ${rs0.outerEmpty}`);
    assert.ok(rs0.outerHumans >= 10, `开局外围人类细胞应 >=10，实际 ${rs0.outerHumans}`);
    assert.ok(rs0.outerSettlements >= 2, `开局外围活跃人类聚落应 >=2，实际 ${rs0.outerSettlements}`);
    assert.ok(rs0.alphaInRing >= 220, `开局中环 Alpha 应 >=220，实际 ${rs0.alphaInRing}`);
    assert.equal(rs0.coastBeta, 0, '海边孤礁不得被 Beta 淹没');

    // 推进 200 微时间片验证晶石不灭、外围宜居、生物多样性充足且不堆满地图
    stepWorldMicroTick(session, 200);
    const m200 = getEcosystemMetrics(session);
    const rs200 = ringStats();
    assert.ok(rs200.outerEmpty >= 400, `200步后外围宜居空地应 >=400，实际 ${rs200.outerEmpty}`);
    assert.ok(rs200.outerHumans >= 10, `200步后外围人类细胞应 >=10，实际 ${rs200.outerHumans}`);
    assert.ok(rs200.outerSettlements >= 2, `200步后外围活跃人类聚落应 >=2，实际 ${rs200.outerSettlements}`);
    assert.ok(rs200.alphaInRing >= 220, `200步后中环 Alpha 应 >=220，实际 ${rs200.alphaInRing}`);
    assert.ok(m200.alphaCells >= 200, `200步后 Alpha 不可全灭: ${m200.alphaCells}`);
    assert.ok(m200.bioRatio <= 0.25, `200步后生物不得堆满地图: ${m200.bioRatio}`);
    assert.ok(m200.thrivingNonHumanCount >= 2, `兴旺非人物种应 >= 2: ${m200.thrivingNonHumanCount}`);
    assert.ok(m200.totalSpecies >= 5, `总生物多样性应 >= 5: ${m200.totalSpecies}`);

    const siphons = session.facilities.filter((f) => f.facilityId === 'fac_mantle_siphon');
    assert.equal(siphons.length, 7, '原厂地幔吸能井应共 7 座');
    for (const anchor of DEEP_ANCHOR_SIPHON_COORDS) {
        const fac = siphons.find((s) => s.uid === anchor.uid);
        assert.ok(fac, `缺少深锚吸能井 ${anchor.uid}`);
        assert.equal(fac.isDeepAnchored, true);
        assert.equal(fac.coord.gx, anchor.gx);
        assert.equal(fac.coord.gy, anchor.gy);
    }
    console.log('  [PASS] 1. 60x60km initial crystals, multi-human & adaptive bio ecosystem verified');
}

// 2. 48 座原厂定额守恒（连续 5 次跨世 70–150 年演进 + 玩家自建）
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-2' });
    const countCanon = () => session.facilities.filter((f) => f.origin === 'year0_canon').length;
    assert.equal(countCanon(), YEAR0_FACILITY_QUOTA);

    // 首世击杀精英 #1/#2 后搭建 player_legacy
    igniteSpawnFurnace(session, { byEliteKill: true });
    const built = buildOrAssembleFacility(session, 'fac_fractionator', {
        coord: { gx: session.spawnCoord.gx, gy: session.spawnCoord.gy },
        byEliteKill: true,
    });
    assert.equal(built.ok, true);
    assert.equal(countCanon(), YEAR0_FACILITY_QUOTA);

    for (let era = 0; era < 5; era++) {
        const res = handlePlayerDeathAndReincarnate(session, 95);
        assert.ok(res.yearsDelta >= 70 && res.yearsDelta <= 150);
        assert.equal(countCanon(), YEAR0_FACILITY_QUOTA, `第 ${era + 1} 次跨世后原厂定额必须恒为 48`);
    }
    assert.ok(session.facilities.some((f) => f.origin === 'player_legacy'), '应存在独立累加的 player_legacy 设施');
    console.log('  [PASS] 2. 48-facility year0_canon conservation across 5 cross-era evolutions verified');
}

// 3. 三维正交状态与先天零升级不变量
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-3' });
    const pinUid = session.runEquippedFacilities.fac_pinboard;
    const upg = upgradeFacility(session, pinUid, 2);
    assert.equal(upg.ok, true);

    const nonUpgradedBefore = session.facilities
        .filter((f) => f.uid !== pinUid)
        .map((f) => f.uid);

    for (let era = 0; era < 5; era++) {
        handlePlayerDeathAndReincarnate(session, 100);
        // 每次跨世后，已升级设施 status 永久保持 player_upgraded；所有熔炉置为催化退化且不改写 status
        const upgradedFac = session.facilities.find((f) => f.uid === pinUid);
        assert.equal(upgradedFac.status, 'player_upgraded', 'player_upgraded 跨世后绝不可被覆写');
        assert.equal(upgradedFac.hasPlayerUpgradeHistory, true);

        for (const f of session.facilities) {
            if (f.facilityId === 'fac_fusion_furnace') {
                assert.equal(f.catalyticCoreDegraded, true, `熔炉 ${f.uid} 跨世后必须退化熄灭`);
            }
            if (nonUpgradedBefore.includes(f.uid)) {
                assert.equal(f.hasPlayerUpgradeHistory, false);
                assert.notEqual(f.status, 'player_upgraded', `先天未升级设施 ${f.uid} 绝不可自发变成升级版`);
            }
        }
    }
    console.log('  [PASS] 3. 3D orthogonal status & zero-spontaneous-upgrade invariants verified');
}

// 4. 有界滑移（<=5 格 / 7 深锚 0 位移）、spawnCoord 排除与 P2-b 地下 buried 不可触碰闭合
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-4' });
    const initialSiphons = new Map(
        DEEP_ANCHOR_SIPHON_COORDS.map((a) => [a.uid, { gx: a.gx, gy: a.gy }])
    );

    for (let era = 0; era < 5; era++) {
        const prevCoords = new Map(session.facilities.map((f) => [f.uid, { ...f.coord }]));
        handlePlayerDeathAndReincarnate(session, 85);

        for (const fac of session.facilities) {
            const lastDrift = fac.driftHistory[fac.driftHistory.length - 1];
            if (lastDrift) {
                assert.ok(
                    Math.abs(lastDrift.dx) <= MAX_CREEP_CELLS_PER_ERA && Math.abs(lastDrift.dy) <= MAX_CREEP_CELLS_PER_ERA,
                    `设施 ${fac.uid} 百年蠕移超限: (${lastDrift.dx},${lastDrift.dy})`
                );
            }
            const prev = prevCoords.get(fac.uid);
            if (!prev) continue;
            if (fac.isDeepAnchored) {
                assert.deepEqual(fac.coord, initialSiphons.get(fac.uid), `深锚井 ${fac.uid} 必须 0 位移`);
            } else if (!fac.isPortable) {
                const dx = Math.abs(fac.coord.gx - prev.gx);
                const dy = Math.abs(fac.coord.gy - prev.gy);
                assert.ok(dx <= MAX_CREEP_CELLS_PER_ERA && dy <= MAX_CREEP_CELLS_PER_ERA, `非随迁设施 ${fac.uid} 单世位移超限: (${dx},${dy})`);
            }
        }

        // 验证开局瞬间 spawnCoord 恒定为 1 基础钉板(activeTier===0) + 1 熄灭冷炉
        const pin = session.facilities.find((f) => f.uid === session.runEquippedFacilities.fac_pinboard);
        const furn = session.facilities.find((f) => f.uid === session.runEquippedFacilities.fac_fusion_furnace);
        assert.equal(pin.activeTier, 0);
        assert.equal(furn.catalyticCoreDegraded, true);
        assert.equal(session.runEquippedFacilities.fac_fractionator, undefined);
    }

    // 强制掩埋原厂轻便件 Y0-PIN-05 & Y0-FURN-04 验证 P2-b3 合规继任且地下 buried 件 0 变动
    const pinCanon = session.facilities.find((f) => f.uid === 'Y0-PIN-05');
    const furnCanon = session.facilities.find((f) => f.uid === 'Y0-FURN-04');
    pinCanon.status = 'buried';
    pinCanon.coord = { gx: 4, gy: 30 };
    furnCanon.status = 'buried';
    furnCanon.coord = { gx: 4, gy: 31 };

    resolveNewRunSpawnAndPortables(session);
    assert.equal(pinCanon.status, 'buried');
    assert.deepEqual(pinCanon.coord, { gx: 4, gy: 30 });
    assert.equal(furnCanon.status, 'buried');
    assert.deepEqual(furnCanon.coord, { gx: 4, gy: 31 });
    assert.match(session.runEquippedFacilities.fac_pinboard, /^PL-CAMP-PIN-/);
    assert.match(session.runEquippedFacilities.fac_fusion_furnace, /^PL-CAMP-FURN-/);
    console.log('  [PASS] 4. Bounded plate drift, deep anchor immobility & P2-b buried portable fallback verified');
}

// 5. 17/17 Boss 生态落位、同世唯一性、跨世再生与 ring_beta 零枪械
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-5' });
    const placements = session.bossDirector.placements;
    assert.equal(Object.keys(placements).length, 17, '必须落位全部 17 位 Boss');
    for (const id of BOSS_IDS) {
        assert.ok(placements[id], `缺少 Boss 落位: ${id}`);
    }
    assert.deepEqual(placements.boss_arche.coord, WORLD_CENTER);
    assert.equal(placements.boss_quarantine_leviathan.ringId, 'ring_coast');
    assert.equal(placements.boss_hijacked_golem.active, false, '未遭串频劫持时城邦魔石人应待机非敌对');

    // 击杀 boss_ignis 后推进 6 微时间片，同世绝不再生
    session.bossDirector.recordBossSlain(session, 'boss_ignis');
    stepWorldMicroTick(session, 6);
    assert.equal(placements.boss_ignis.active, false);
    assert.equal(session.slainBossHistory.boss_ignis, 1);

    // 触发串频劫持需满足开洞未封且电离 >= 0.45
    const noTrigger = session.bossDirector.evaluateHijackedGolemTrigger(session, {
        settlementId: 'set_beta_citadel',
        breachOpened: true,
        breachSealed: true,
        ionization: 0.8,
    });
    assert.equal(noTrigger.triggered, false);

    const yesTrigger = session.bossDirector.evaluateHijackedGolemTrigger(session, {
        settlementId: 'set_beta_citadel',
        breachOpened: true,
        breachSealed: false,
        ionization: 0.6,
    });
    assert.equal(yesTrigger.triggered, true);
    assert.equal(placements.boss_hijacked_golem.active, true);

    // 跨世后 slainBossIdsThisRun 重置、生态位再生
    handlePlayerDeathAndReincarnate(session, 90);
    assert.equal(session.slainBossIdsThisRun.has('boss_ignis'), false);
    assert.equal(session.bossDirector.placements.boss_ignis.active, true);

    // ring_beta 全格 enemyPoolIds 严守零枪械铁律
    const gunRegex = /(gun|rifle|musket|firearm|pistol|cannon|sniper|火枪|火神)/i;
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            if (classifyRingId(x, y, true) !== 'ring_beta') continue;
            const rec = projectWorldCellRecord(session, x, y);
            for (const eid of rec.ecology.enemyPoolIds) {
                assert.equal(gunRegex.test(eid), false, `ring_beta 出现非法枪械敌人: ${eid}`);
            }
        }
    }
    console.log('  [PASS] 5. 17/17 Boss ecology, run-uniqueness, hijack gate & ring_beta zero-firearms verified');
}

// 6. 四级迷雾、音叉主动扫描招怪代价与 6 通道感官端倪
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-6' });
    const farCoord = { gx: 15, gy: 15 };
    assert.equal(session.fogGrid[farCoord.gy][farCoord.gx], 'unexplored');

    applyPassiveResonance(session, { gx: 14, gy: 15 });
    assert.equal(session.fogGrid[farCoord.gy][farCoord.gx], 'sensed_clue');
    assert.equal(session.tuningKeyNoiseField.size, 0, '被动共鸣必须零噪声副作用');

    triggerActiveTuningKeyScan(session, { gx: 15, gy: 15 }, 3);
    assert.equal(session.fogGrid[17][17], 'scouted');
    assert.ok(session.tuningKeyNoiseField.size > 0, '主动扫描必须留下音叉声子噪声');

    const enter = buildEnterCellContract(session, 15, 15);
    assert.equal(enter.mode, 'march_combat');
    assert.ok(enter.tuningKeyNoiseBonus > 0);

    // 4 微时间片后噪声自动消散
    stepWorldMicroTick(session, 4);
    assert.equal(session.tuningKeyNoiseField.size, 0);

    const rec = projectWorldCellRecord(session, 35, 18);
    const neighborRec = projectWorldCellRecord(session, 34, 18);
    const clues = computeSensoryClues(rec, [neighborRec], getActiveSettlementCount(session));
    for (const key of ['temperature', 'altitudeSlope', 'ionization', 'sporeMist', 'seismicPulse', 'caravanStratum']) {
        assert.ok(clues[key] && typeof clues[key].active === 'boolean', `缺少端倪通道: ${key}`);
    }
    console.log('  [PASS] 6. 4-state fog, tuning-key noise tradeoff & 6 sensory clue channels verified');
}

// 7. 同圈层游商小队（绝不直线跨越 Alpha）与真实物理破壁 -> 自底向上涌现传说
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-7' });
    assert.ok(getActiveSettlementCount(session) >= 2);
    assert.equal(session.secretBetaTunnel.discovered, false, '地下化石贝塔秘道默认未发现');
    assert.equal(canSpawnCaravan(session), true);

    // 推进若干微时间片，验证派出的游商小队全部位于同圈层且真实路径不穿过 ring_alpha
    stepWorldMicroTick(session, 12);
    for (const squad of session.caravans) {
        assert.equal(squad.kind, 'nomadic_trader_squad');
        const destRing = classifyRingId(squad.targetCoord.gx, squad.targetCoord.gy, true);
        assert.equal(squad.ringId, destRing, '未发现秘道时游商小队只能在同圈层聚落间活动');
        for (const pt of squad.path || []) {
            assert.notEqual(classifyRingId(pt.gx, pt.gy, true), 'ring_alpha', '游商小队路径不得直接跨越 Alpha 晶石环');
        }
    }

    // 临近聚落和开洞本身不是目击。敌人必须在封堵前通过实际行军路线。
    const targetCity = session.settlements[0];
    const breach = { gx: Math.min(WORLD_SIZE - 2, targetCity.coord.gx + 1), gy: targetCity.coord.gy };
    session.engine.grid[breach.gy][breach.gx].exists = true;
    session.playerCoord = { ...breach };
    triggerActiveTuningKeyScan(session, breach);
    assert.ok(openAlphaBreach(session, breach).ok);
    assert.equal(session.legends.some(l => l.type === 'TUNING_KEY_DOOMBRINGER'), false);
    const march = new ContinuousMarchEngine({ session, routeCoords: [breach, targetCity.coord], seed: 'phase1-followers' });
    march.enemies.push({ id: 'passed-before-seal', hp: 20, row: 0, col: 1, enemyElement: 'alpha_resonant' });
    march.executeTurnMarchStep();
    const breachRecord = session.breachCells.get(`${breach.gx},${breach.gy}`);
    assert.ok(breachRecord.followers.some(follower => follower.id === 'passed-before-seal'));
    assert.ok(sealAlphaBreach(session, breach).ok);
    const lateEnemy = { id: 'after-seal', hp: 20, row: 0, col: 2, enemyElement: 'alpha_resonant', worldCoord: { ...breach } };
    recordMarchBreachTraffic(session, [breach], [lateEnemy], breach);
    assert.equal(breachRecord.followers.some(follower => follower.id === 'after-seal'), false);
    for (let turn = 0; turn < 12 && !breachRecord.followers[0].reachedSettlementId; turn++) {
        march.enemies = [];
        march.executeTurnMarchStep({ overkillBonus: 2 });
    }
    assert.equal(breachRecord.followers[0].reachedSettlementId, targetCity.settlementId);
    assert.ok(march.enemies.some(enemy => enemy.id === 'passed-before-seal' && enemy.hp > 0),
        '过线者应在实际抵城时以同一身份回到战场');
    assert.deepEqual(session.playerCoord, targetCity.coord);
    assert.equal(session.legends.some(l => l.type === 'TUNING_KEY_DOOMBRINGER'), false,
        '目击时尚可协防，不能立即归咎');
    recordMarchBreachTraffic(session, [], march.enemies, breach);
    const naturalDoom = session.legends.find((l) => l.type === 'TUNING_KEY_DOOMBRINGER');
    assert.ok(naturalDoom && naturalDoom.state === 'living_oral', '目击后离城并留下围城才产生口述传说');

    // 将唯一知情聚落的人类格子清空灭口 -> 真实网格同步后自动降级为 dead_text
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const cell = session.engine.grid[y][x];
            if (Math.hypot(x - targetCity.coord.gx, y - targetCity.coord.gy) <= 8) {
                if (cell.crystalState === 'BIO' && cell.bioAttributes?.speciesId === 0) {
                    cell.crystalState = 'EMPTY';
                }
                if (cell.migrant?.attributes?.speciesId === 0) {
                    cell.migrant = null;
                }
            }
        }
    }
    stepWorldMicroTick(session, 1);
    assert.equal(naturalDoom.state, 'dead_text', '知情聚落灭绝后活体口述应自动降级为死文本');

    // 若玩家不在场且破壁导致某城覆灭 -> UNNAMED_RIFT_DEMON (dead_text，无音叉关联)
    const unnamed = recordEmergentBreachOutcome(session, {
        settlementId: 'fake_abandoned_city',
        playerEnteredCity: false,
        breachOpened: true,
        breachSealed: false,
        cityDestroyed: true,
    });
    assert.equal(unnamed.type, 'UNNAMED_RIFT_DEMON');
    assert.equal(unnamed.associatedWithTuningKey, false);
    console.log('  [PASS] 7. Real caravan agents & bottom-up emergent legend lifecycles verified');
}

// 8. 二次解锁纠偏（metaUnlockedBlueprints vs runEquippedFacilities）
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-8' });
    // 第 1 世未击杀精英直接素材搭建 fac_fractionator -> 必须拒绝
    const denied = buildOrAssembleFacility(session, 'fac_fractionator', { hasMaterials: true });
    assert.equal(denied.ok, false);

    // 第 1 世击杀精英解锁
    const unlocked = buildOrAssembleFacility(session, 'fac_fractionator', { byEliteKill: true });
    assert.equal(unlocked.ok, true);
    assert.equal(session.metaUnlockedBlueprints.has('fac_fractionator'), true);

    // 死亡跨世：单局装备重置为初始 2 件，但第 2 世可直接素材直建 fac_fractionator
    handlePlayerDeathAndReincarnate(session, 85);
    assert.equal(session.runEquippedFacilities.fac_fractionator, undefined);
    const secondRunDirect = buildOrAssembleFacility(session, 'fac_fractionator', { hasMaterials: true });
    assert.equal(secondRunDirect.ok, true);
    assert.equal(secondRunDirect.facility.origin, 'player_legacy');
    console.log('  [PASS] 8. Secondary unlock decoupling (metaUnlockedBlueprints vs per-run re-assembly) verified');
}

// 9. WorldCellRecord / EnterCellContract / ExitCellContract 闭环与底层 grid 零污染
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-9' });
    const rawSampleKeysBefore = Object.keys(session.engine.grid[15][20]).sort();

    // 常态城镇切入独立城镇页面（选取真实未被围城的人类聚落坐标）
    const peacefulTown = session.settlements.find((s) => s.isActive && !s.isUnderSiege);
    assert.ok(peacefulTown, '应至少存在 1 座未处于围城态的活跃人类聚落');
    const townEnter = buildEnterCellContract(session, peacefulTown.coord.gx, peacefulTown.coord.gy);
    assert.equal(townEnter.mode, 'settlement_town');

    // 野外格生成 EnterCellContract（rowsToClear === 8）
    const wildEnter = buildEnterCellContract(session, 20, 15);
    assert.equal(wildEnter.mode, 'march_combat');
    assert.equal(wildEnter.rowsToClear, ROWS_PER_WORLD_CELL);

    // 清屏赶路推进 36 行 -> 准确触发 2 次微时间片步进（1 格 = 18 行）并标记已踏足
    const beforeTick = session.microTick;
    const exitRes = applyExitCellContract(
        session,
        {
            worldCoord: { gx: 20, gy: 15 },
            exitReason: 'cell_cleared',
            rowsAdvanced: 36,
            cellsTraversed: [{ gx: 20, gy: 15 }, { gx: 21, gy: 15 }],
            slainBossIds: [],
        },
        (s) => stepWorldMicroTick(s, 1)
    );
    assert.equal(exitRes.ticksAdvanced, 2);
    assert.equal(session.microTick, beforeTick + 2);
    assert.equal(session.fogGrid[15][21], 'visited');

    const rawSampleKeysAfter = Object.keys(session.engine.grid[15][20]).sort();
    assert.deepEqual(rawSampleKeysAfter, rawSampleKeysBefore, '只读投影严禁向底层 Cell 写入自定义字段');
    console.log('  [PASS] 9. Enter/ExitCellContract closed-loop & zero-mutation read projection verified');
}

// 10. 非对称微板块地貌、大气对流气候与跨世地质抬升/裂谷验证
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-10' });
    const m0 = getEcosystemMetrics(session);
    assert.ok(m0.elevationSpan >= 0.55, `地貌海拔跨度应 >= 0.55，实际 ${m0.elevationSpan}`);
    assert.ok(m0.steepBarrierCount >= 100, `陡坡地形阻断格数应 >= 100，实际 ${m0.steepBarrierCount}`);
    assert.ok(m0.tempSpan >= 25, `大气对流温差跨度应 >= 25°C，实际 ${m0.tempSpan}`);
    assert.ok(m0.climateZones.alpine >= 20, `高寒山脊格数应 >= 20，实际 ${m0.climateZones.alpine}`);
    assert.ok(m0.climateZones.warm >= 20, `温暖盆地/裂谷格数应 >= 20，实际 ${m0.climateZones.warm}`);
    assert.ok(m0.maxWindSpeed >= 0.5, `持久风场最大风速应 >= 0.5，实际 ${m0.maxWindSpeed}`);

    // 验证西北高压脊平均海拔显著高于东南暖盆地（打破轴对称）
    let nwSum = 0, nwN = 0, seSum = 0, seN = 0;
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = session.engine.grid[y][x];
            if (!c.exists) continue;
            if (x < WORLD_CENTER.gx - 4 && y < WORLD_CENTER.gy - 4) {
                nwSum += c.terrainElevation;
                nwN++;
            } else if (x > WORLD_CENTER.gx + 4 && y > WORLD_CENTER.gy + 4) {
                seSum += c.terrainElevation;
                seN++;
            }
        }
    }
    const nwAvg = nwSum / Math.max(1, nwN);
    const seAvg = seSum / Math.max(1, seN);
    assert.ok(nwAvg - seAvg >= 0.15, `西北挤压山脊应显著高于东南暖盆地: nwAvg=${nwAvg.toFixed(2)}, seAvg=${seAvg.toFixed(2)}`);

    // 推进 200 微时间片期间应有活跃地形雷暴，且跨世触发真实微板块抬升/裂谷形变
    let stormSteps = 0;
    for (let t = 0; t < 200; t++) {
        stepWorldMicroTick(session, 1);
        if (getEcosystemMetrics(session).stormCount > 0) stormSteps++;
    }
    assert.ok(stormSteps >= 50, `200 步内对流/地形雷暴活跃步数应 >= 50，实际 ${stormSteps}`);

    const elevBefore = session.engine.grid.map((row) => row.map((c) => c.terrainElevation));
    const evo = handlePlayerDeathAndReincarnate(session, 95);
    assert.ok(evo.tectonicSummary.upliftedCells > 0, '跨世必须产生板块挤压抬升');
    assert.ok(evo.tectonicSummary.riftedCells > 0, '跨世必须产生板块拉张裂谷');

    let changedCells = 0;
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = session.engine.grid[y][x];
            if (!c.exists) continue;
            if (Math.abs(c.terrainElevation - elevBefore[y][x]) > 0.005) changedCells++;
        }
    }
    assert.ok(changedCells >= 20, `跨世后地貌海拔应发生真实区域变迁: changedCells=${changedCells}`);
    console.log('  [PASS] 10. Asymmetric micro-plate relief, atmospheric convection climate & cross-era tectonic deformation verified');
}

// 11. 百年跨世四阶段简化求解：6 大连贯微板块 + 村/镇/城邦分层迁徙折损 + 朝代更替 + 耗时控制
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-11' });

    // 在高寒强压区放置 1 座小村（3格），在外围温和区放置 1 座强盛大城邦（11格，高繁荣/高文明，模拟温和热移压力）
    const placeCluster = (cells, { prosperity, minTemp, maxTemp, civ }) => {
        for (const [gx, gy] of cells) {
            const c = session.engine.grid[gy][gx];
            c.exists = true;
            c.crystalState = 'BIO';
            c.prosperity = prosperity;
            c.bioAttributes = {
                minTemp,
                maxTemp,
                survivalMinTemp: minTemp - 14,
                survivalMaxTemp: maxTemp + 14,
                prosperityGrowth: 0.62,
                prosperityDecay: 0.45,
                expansionThreshold: 115,
                miningReward: 10,
                migrationThreshold: 32,
                alphaRadiationDamage: 5.5,
                crystalDamageReduction: 0.58,
                civilizationLevel: civ,
                settlementSize: cells.length,
                speciesId: 0,
                color: '#4ade80',
            };
        }
    };

    let villageAnchor = { gx: 15, gy: 8 };
    for (let y = 5; y < 24; y++) {
        let found = false;
        for (let x = 5; x < 24; x++) {
            const c = session.engine.grid[y][x];
            if (!c.exists || c.crystalState !== 'EMPTY') continue;
            if ((c.temperature ?? 16) > 5.5) continue;
            if (session.settlements.some((s) => Math.hypot(s.coord.gx - x, s.coord.gy - y) < 6)) continue;
            villageAnchor = { gx: x, gy: y };
            found = true;
            break;
        }
        if (found) break;
    }
    const villageCells = [
        [villageAnchor.gx, villageAnchor.gy],
        [villageAnchor.gx + 1, villageAnchor.gy],
        [villageAnchor.gx, villageAnchor.gy + 1],
    ];
    placeCluster(villageCells, { prosperity: 85, minTemp: 11, maxTemp: 26, civ: 0.30 });

    const citadelCells = [
        [29, 50], [30, 50], [31, 50], [32, 50],
        [29, 51], [30, 51], [31, 51], [32, 51],
        [29, 52], [30, 52], [31, 52],
    ];
    placeCluster(citadelCells, { prosperity: 105, minTemp: 22, maxTemp: 30, civ: 0.58 });

    const evo = handlePlayerDeathAndReincarnate(session, 110);
    assert.ok(evo.eraSummary.solveDurationMs < 2000, `跨世四阶段求解耗时应 <2000ms，实际 ${evo.eraSummary.solveDurationMs}ms`);
    assert.equal(evo.tectonicSummary.plateCount, 6, '应采用 6 大连贯微板块');
    assert.ok(
        evo.tectonicSummary.upliftedCells + evo.tectonicSummary.riftedCells < 1300,
        `形变应沿板块交界线集中分布，而非全图棋盘噪点: ${evo.tectonicSummary.upliftedCells}+${evo.tectonicSummary.riftedCells}`
    );

    const villageMigratedOrPerished = evo.eraSummary.migrations.some(
        (m) => m.tier === 'village' && (m.type === 'exodus_migrated' || m.type === 'exodus_perished')
    );
    assert.ok(villageMigratedOrPerished, '受环境压力的小村落应触发举村迁徙或途中覆灭');
    assert.ok(session.abandonedSites.length >= 1, '弃村迁徙应留下废弃旧址记录');

    // 大城邦应原地留守（虽受限/朝代更替，但仍在原址存活）
    const citadelStillNearOrigin = session.settlements.some(
        (s) => s.isActive && Math.hypot(s.coord.gx - 30, s.coord.gy - 51) <= 5
    );
    assert.ok(citadelStillNearOrigin, '壮大城邦面对气候压力应原地硬扛而非弃城');
    assert.ok(evo.eraSummary.chronicle.length >= 1, '应生成可读百年纪事');
    assert.ok(getEcosystemMetrics(session).alphaCells >= 200, '跨世后环形 Alpha 稳态必须保持');
    console.log(
        `  [PASS] 11. 4-stage century solver (${evo.eraSummary.solveDurationMs}ms): village exodus vs citadel endurance & 6-plate seams verified`
    );
}

// 12. 百分比渐进式 Beta 晶石挖掘、严格文明转化门槛 (>= 0.45) 与邻接 Alpha 掺杂击穿验证（零网格污染）
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-12' });
    const rawKeysBefore = Object.keys(session.engine.grid[30][11]).sort();

    // 在外围空旷区构建隔离实验点：(10,30) 人类矿工紧邻 (11,30) Beta 晶脉，(12,30) 紧邻活跃 Alpha
    const miner = session.engine.grid[30][10];
    miner.exists = true;
    miner.crystalState = 'BIO';
    miner.prosperity = 70;
    miner.bioAttributes = {
        minTemp: 0, maxTemp: 40, survivalMinTemp: -20, survivalMaxTemp: 55,
        prosperityGrowth: 0.62, prosperityDecay: 0.45, expansionThreshold: 180,
        miningReward: 10, migrationThreshold: 32, alphaRadiationDamage: 5.5,
        crystalDamageReduction: 0.58, civilizationLevel: 0.16, settlementSize: 1,
        speciesId: 199, color: '#f472b6',
    };

    const vein = session.engine.grid[30][11];
    vein.exists = true;
    vein.crystalState = 'BETA';
    vein.storedEnergy = 0;

    const alphaEdge = session.engine.grid[30][12];
    alphaEdge.exists = true;
    alphaEdge.crystalState = 'ALPHA';
    alphaEdge.storedEnergy = 65;

    session.crystalDeposits.set('11,30', {
        initialBetaFraction: 0.62,
        betaFraction: 0.62,
        alphaFraction: 0.10,
        minedBetaTotal: 0,
        alphaIntrusions: 0,
    });

    // A. 低文明野生物种 (civ=0.16 < 0.30) 完全不能开采 Beta
    stepProgressiveBetaMining(session);
    assert.equal(getCellCrystalComposition(session, 11, 30).minedBetaPct, 0, '低文明野生物种 (civ<0.30) 不得开采 Beta');

    // B. 原始人类部落 (civ=0.35 < 0.45) 可粗放采掘换取少量繁荣，但文明度增量严格为 0
    miner.bioAttributes.speciesId = 0;
    miner.bioAttributes.civilizationLevel = 0.35;
    stepProgressiveBetaMining(session);
    const compAfter1 = getCellCrystalComposition(session, 11, 30);
    assert.equal(vein.crystalState, 'BETA', '单步挖掘绝不可一口气挖空整块 Beta 晶石');
    assert.ok(compAfter1.betaFraction > 0.45 && compAfter1.minedBetaPct > 0, '单步应只开采部分百分比');
    assert.ok(compAfter1.alphaFraction > 0.10, '邻接 Alpha 时开采应诱发 Alpha 掺入上升');
    assert.equal(miner.bioAttributes.civilizationLevel, 0.35, '未达 0.45 文明门槛的部落不得将 Beta 转化为文明程度');

    // C. 达到转化门槛的进阶城邦 (civ=0.50 >= 0.45) 可将开采百分比转化为文明增量，并最终诱发 Alpha 击穿
    miner.bioAttributes.civilizationLevel = 0.50;
    stepProgressiveBetaMining(session);
    assert.ok(
        miner.bioAttributes.civilizationLevel > 0.50 && miner.bioAttributes.civilizationLevel < 0.55,
        '达标城邦 (civ>=0.45) 应按开采百分比克制提升文明度'
    );
    miner.bioAttributes.civilizationLevel = 0.68;
    for (let i = 0; i < 12 && vein.crystalState === 'BETA'; i++) {
        stepProgressiveBetaMining(session);
    }
    const compFinal = getCellCrystalComposition(session, 11, 30);
    assert.ok(
        vein.crystalState === 'ALPHA' || vein.crystalState === 'EMPTY',
        `持续混合开采最终应导致 Alpha 击穿或耗尽，实际=${vein.crystalState} (alpha=${compFinal.alphaFraction})`
    );

    const rawKeysAfter = Object.keys(session.engine.grid[30][11]).sort();
    assert.deepEqual(rawKeysAfter, rawKeysBefore, '晶石混相比例必须保存在侧边账本，严禁污染底层 Cell');
    console.log('  [PASS] 12. Beta->Civ conversion threshold (civ>=0.45), fractional mining & Alpha intrusion verified');
}

// 13. 8 连续跨世长期生态承载上限与盛衰动态平衡校验（绝不越世越爆满）
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-13' });
    for (let era = 2; era <= 8; era++) {
        handlePlayerDeathAndReincarnate(session);
    }
    const m8 = getEcosystemMetrics(session);
    assert.ok(m8.bioRatio <= 0.14, `8世后总生物占岛率应受环境承载上限约束 (<=14%)，实际 ${(m8.bioRatio * 100).toFixed(1)}%`);
    assert.ok(m8.bioRatio >= 0.02, `8世后生态不可枯竭 (>=2%)，实际 ${(m8.bioRatio * 100).toFixed(1)}%`);
    assert.ok(
        m8.activeSettlementCount >= 3 && m8.activeSettlementCount <= 9,
        `8世后人类聚落应维持动态盛衰均衡 (3..9)，实际 ${m8.activeSettlementCount}`
    );
    assert.ok(m8.thrivingNonHumanCount >= 2, `8世后兴旺非人物种应 >= 2，实际 ${m8.thrivingNonHumanCount}`);
    assert.ok(m8.alphaCells >= 200, `8世后环形 Alpha 稳态必须保持，实际 ${m8.alphaCells}`);
    console.log(
        `  [PASS] 13. 8-era boom-bust ecological equilibrium verified (bio=${(m8.bioRatio * 100).toFixed(1)}%, settlements=${m8.activeSettlementCount}, thriving=${m8.thrivingNonHumanCount})`
    );
}

// 14. 全量合理性质检 (12/12 PASS) 与可追溯故事化编年史校验
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-14' });
    stepWorldMicroTick(session, 24);
    for (let era = 2; era <= 6; era++) {
        handlePlayerDeathAndReincarnate(session);
    }

    const audit = runSimulationLogicAudit(session);
    assert.equal(audit.totalCount, 12);
    assert.equal(audit.verdict, 'PASS', `逻辑质检必须全项通过: ${JSON.stringify(audit.checks.filter((c) => c.status !== 'PASS'))}`);
    assert.equal(audit.passedCount, 12);

    // 显式核验纯 Alpha 格绝不被 getCellCrystalComposition 误标为混相
    let alphaMarkedMixed = 0;
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = session.engine.grid[y][x];
            if (c.exists && c.crystalState === 'ALPHA' && getCellCrystalComposition(session, x, y).isMixedAlphaBeta) {
                alphaMarkedMixed++;
            }
        }
    }
    assert.equal(alphaMarkedMixed, 0, '纯 Alpha 格不得误标为 isMixedAlphaBeta');

    const digest = buildEraStoryDigest(session);
    assert.ok(digest.eras.length >= 5, `故事化编年史应覆盖多世，实际 ${digest.eras.length}`);
    const hasTraceTags = digest.eras.every((e) => e.paragraphs.every((p) => p.traceTag.includes('EVT-')));
    assert.equal(hasTraceTags, true, '每条编年史叙事必须带可追溯因果标签');
    console.log(`  [PASS] 14. 12-check logic audit (PASS ${audit.passedCount}/12) & traceable story digest (${digest.eras.length} eras) verified`);
}

// 15. 传奇效价/音叉敌意映射、挖掘队考古复燃与百年常识认知传承闭环校验
{
    const session = createCampaignWorldSession({ seed: 'phase1-test-15' });
    const cityA = session.settlements.find((s) => s.isActive && s.ringId === 'ring_outer');
    const cityB = session.settlements.find((s) => s.isActive && s.settlementId !== cityA.settlementId);
    assert.ok(cityA && cityB);

    // A. 路线①恶意目击传说推高音叉敌意；而善意救援传奇(benevolent_aid)与无名灾变绝不产生敌意
    const hostileLeg = recordEmergentBreachOutcome(session, {
        settlementId: cityA.settlementId,
        playerEnteredCity: true,
        breachOpened: true,
        breachSealed: false,
        cityDestroyed: false,
    });
    assert.equal(hostileLeg.causalValence, 'hostile_breach');
    assert.ok(cityA.hostilityToTuningKey >= 40, `持有恶意音叉传说的城邦敌意应 >=40，实际 ${cityA.hostilityToTuningKey}`);

    const benevolentLeg = recordBenevolentLegend(session, {
        settlementId: cityB.settlementId,
        motif: 'CITY_SAVIOR',
        unlocksGolemShielding: true,
    });
    assert.equal(benevolentLeg.causalValence, 'benevolent_aid');
    assert.equal(cityB.hostilityToTuningKey, 0, '善意救援传奇绝不可产生音叉敌意');
    assert.equal(session.unlockedBetaGolemSummon, true);
    assert.ok(cityB.knowledge.golem_shielding_lore.score >= 40, '联合改装魔石人后应解锁魔石人屏蔽认知');

    // 经历跨世失真后，善意传奇仍绝不反转为敌意
    stepLegendsAndCaravans(session, 140);
    assert.equal(benevolentLeg.distortedToMyth, false, 'benevolent_aid 跨世绝不可恶化为末日禁忌');
    assert.equal(cityB.hostilityToTuningKey, 0);

    // B. 挖掘队考古复燃闭环：把一条 dead_text 传说与 1 座 buried 设施交给挖掘队掘出
    const buriedFac = session.facilities.find((f) => f.ringId === cityB.ringId && !f.isDeepAnchored);
    buriedFac.status = 'buried';
    buriedFac.ruinRevealState = 'unknown_fog';
    const deadLeg = {
        id: 'legend_test_dead',
        type: 'TUNING_KEY_DOOMBRINGER',
        causalValence: 'hostile_breach',
        state: 'dead_text',
        associatedWithTuningKey: true,
        sourceSettlementId: 'ancient_ruin',
        knownBySettlementIds: [],
        fidelity: 0.25,
        mythSalience: 0.75,
        distortedToMyth: true,
        buriedCoord: { ...buriedFac.coord },
    };
    session.legends.push(deadLeg);
    cityB.knowledge.crown_era_relic_lore.score = 35;
    for (let t = 0; t < 6; t++) {
        stepExcavationTeams(session);
    }
    assert.equal(deadLeg.state, 'living_oral', '挖掘队掘出 dead_text 后必须复燃激活为 living_oral');
    assert.ok(deadLeg.knownBySettlementIds.length >= 1, '掘出 dead_text 后应写入派出挖掘队的活跃聚落');

    // C. 常识认知百年传承：跨世后依然满足 12 项全检，且 5 域分数均在合法区间
    handlePlayerDeathAndReincarnate(session, 110);
    const auditAfter = runSimulationLogicAudit(session);
    assert.equal(auditAfter.verdict, 'PASS', `跨世传承后 12 项质检必须通过: ${JSON.stringify(auditAfter.checks.filter((c) => c.status !== 'PASS'))}`);
    console.log('  [PASS] 15. Legend valence/hostility, excavation dead_text revival & cognitive inheritance verified');
}

console.log('[validate_world_march_phase1] ALL 15/15 PASSED!');
