import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createCell } from '../src/world_sim/cell.js';
import {
    BANNED_SISTER_TERMS,
} from '../src/world_sim/campaign/causal_chronicle.js';
import {
    buildEnterCellContract,
    buildRunSaveEnvelope,
    createCampaignWorldSession,
    deserializeCampaignSession,
    getEcosystemMetrics,
    handlePlayerDeathAndReincarnate,
    loadCampaignFromStorage,
    openAlphaBreach,
    runSimulationLogicAudit,
    saveCampaignToStorage,
    serializeCampaignSession,
    stepWorldMicroTick,
    upgradeFacility,
} from '../src/world_sim/campaign/campaign_world_session.js';
import {
    applyKnowledgeGain,
    recomputeSettlementHostility,
} from '../src/world_sim/campaign/knowledge_and_legends.js';
import { ContinuousMarchEngine } from '../src/world_march/continuous_march_engine.js';
import {
    commitCombatRunToSession,
    evaluateCombatHitWithWorldMechanics,
    projectMarchBoardToCombatPayload,
} from '../src/world_march/combat_march_adapter.js';
import {
    buildSettlementTownState,
    classifyHostilityAttitude,
    executeTownAction,
} from '../src/world_march/settlement_town_adapter.js';

const CANONICAL_CELL_KEYS = Object.keys(createCell(0, 0, { exists: true })).sort();

function createMockStorage() {
    const map = new Map();
    return {
        setItem: (k, v) => map.set(k, String(v)),
        getItem: (k) => (map.has(k) ? map.get(k) : null),
    };
}

let passed = 0;

// Test 1: WorldSaveSerializer lossless round-trip + zero Cell key pollution + post-restore evolution
{
    const session = createCampaignWorldSession({ seed: 'phase4-save-test' });
    stepWorldMicroTick(session, 4);
    handlePlayerDeathAndReincarnate(session, 95);
    handlePlayerDeathAndReincarnate(session, 105);
    stepWorldMicroTick(session, 3);

    const pinUid = session.runEquippedFacilities.fac_pinboard;
    if (pinUid) upgradeFacility(session, pinUid, 2);
    openAlphaBreach(session, { gx: 15, gy: 30 });

    const beforeMetrics = getEcosystemMetrics(session);
    const beforeEra = session.eraIndex;
    const beforeYear = session.worldYear;
    const beforeTick = session.microTick;
    const beforeAudit = runSimulationLogicAudit(session);
    assert.equal(beforeAudit.verdict, 'PASS');

    const envelope = buildRunSaveEnvelope(session, { round: 14 });
    assert.equal(envelope.campaignMode, 'world_march');
    assert.equal(envelope.eraIndex, beforeEra);

    const storage = createMockStorage();
    const saveRes = saveCampaignToStorage(session, storage, 'slot_p4');
    assert.equal(saveRes.ok, true);
    assert.ok(saveRes.bytes > 10000);

    const loadRes = loadCampaignFromStorage(storage, 'slot_p4');
    assert.equal(loadRes.ok, true);
    const restored = loadRes.session;

    assert.equal(restored.eraIndex, beforeEra);
    assert.equal(restored.worldYear, beforeYear);
    assert.equal(restored.microTick, beforeTick);
    assert.equal(restored.facilities.length, session.facilities.length);
    assert.equal(restored.settlements.length, session.settlements.length);
    assert.equal(restored.crystalDeposits.size, session.crystalDeposits.size);
    assert.equal(restored.breachCells.size, session.breachCells.size);

    const afterMetrics = getEcosystemMetrics(restored);
    assert.deepEqual(afterMetrics, beforeMetrics);

    // Zero Cell key pollution
    for (let y = 0; y < 60; y++) {
        for (let x = 0; x < 60; x++) {
            const c = restored.engine.grid[y][x];
            const keys = Object.keys(c).filter((k) => k !== 'bioAttributes').sort();
            assert.deepEqual(keys, CANONICAL_CELL_KEYS, `Cell (${x},${y}) polluted after deserialize`);
        }
    }

    // Post-restore micro-tick & cross-era continue cleanly
    stepWorldMicroTick(restored, 3);
    const postEvo = handlePlayerDeathAndReincarnate(restored, 85);
    assert.equal(postEvo.eraIndex, beforeEra + 1);
    const postAudit = runSimulationLogicAudit(restored);
    assert.equal(postAudit.verdict, 'PASS', `Post-restore audit failed: ${JSON.stringify(postAudit.checks)}`);
    passed++;
    console.log(`[PASS] Test 1: WorldSaveSerializer round-trip (${(saveRes.bytes / 1024).toFixed(1)} KB, 0 Cell pollution, post-restore PASS 12/12)`);
}

// Test 2: CombatMarchAdapter terrain cap, zeroFirearms lock, soft resist >= 0.65x, and ExitContract writeback
{
    const session = createCampaignWorldSession({ seed: 'phase4-combat-adapter' });
    const march = new ContinuousMarchEngine({
        session,
        routeCoords: [{ gx: 9, gy: 30 }, { gx: 10, gy: 30 }],
        seed: 'adapter-march',
    });
    // Force obstacle rows to verify <= 4 cap
    for (let r = 0; r < 6; r++) {
        march.gridTiles[r][0] = 'crystal_vein';
        march.gridTiles[r][5] = 'ruin_wall';
    }
    march.enemies = [
        { id: 'e1', templateId: 'beta_city_rough_golem', enemyElement: 'beta_inert', row: 2, col: 2, hp: 60, isBetaGolem: true, elementTags: ['venom'] },
        { id: 'e2', templateId: 'alpha_reservoir_maw', enemyElement: 'alpha_resonant', row: 2, col: 3, hp: 50 },
    ];

    const betaEnter = buildEnterCellContract(session, 23, 23);
    const payload = projectMarchBoardToCombatPayload(march, betaEnter, { defeatRow: 8, roundBaseHp: 24 });
    assert.ok(payload.terrainEntities.length <= 4, `Terrain cap exceeded: ${payload.terrainEntities.length}`);
    for (const te of payload.terrainEntities) {
        assert.equal(te.allowBetaResurrection, false);
        assert.ok(te.row <= 6, `Terrain row ${te.row} too close to defeatRow`);
    }
    assert.equal(payload.spawnQueue.zeroFirearmsEnforced, true);

    const hit = evaluateCombatHitWithWorldMechanics({
        enemy: march.enemies[0],
        projectileChannel: 'pyro',
        baseDamage: 15,
        envContext: {
            tileType: 'open_ground',
            climate: betaEnter.climateSnapshot,
            crystal: { ...betaEnter.crystalSnapshot, sporeMist: 0.6 },
        },
        boardTiles: march.gridTiles,
        allEnemies: march.enemies,
    });
    assert.ok(hit.elementMultiplier >= 0.65);
    assert.ok(hit.reactions.includes('combustion'));
    assert.ok(hit.reactions.includes('spore_chain_ignition'));
    assert.equal(hit.hijackResult.hijacked, true);

    const prevTick = session.microTick;
    const commit = commitCombatRunToSession(session, march, { rowsAdvanced: 36, slainBossIds: [] });
    assert.ok(commit.ticksAdvanced >= 2);
    assert.equal(session.microTick, prevTick + commit.ticksAdvanced);
    passed++;
    console.log(`[PASS] Test 2: CombatMarchAdapter (${payload.terrainEntities.length}/4 entities, zeroFirearms=true, reactions=${hit.reactions.join('+')})`);
}

// Test 3: SettlementTownAdapter diplomacy, priceMultiplier, golem recruit gate, Lira compass, inquire_ruin
{
    const session = createCampaignWorldSession({ seed: 'phase4-town-adapter' });
    const pinUid = session.runEquippedFacilities.fac_pinboard;
    if (pinUid) upgradeFacility(session, pinUid, 2);

    const outerCity = session.settlements.find((s) => s.isActive && s.ringId === 'ring_outer');
    const betaCity = session.settlements.find((s) => s.isActive && s.ringId === 'ring_beta') || outerCity;
    assert.ok(outerCity, 'Expected active outer settlement');

    // Welcoming attitude + Lira compass
    const st0 = buildSettlementTownState(session, outerCity.settlementId);
    assert.equal(classifyHostilityAttitude(0), 'welcoming');
    assert.equal(st0.services.canTrade, true);
    assert.ok(st0.liraCompassTargets.length >= 1, 'Expected Lira compass targets');

    // Guarded vs hostile attitude
    assert.equal(classifyHostilityAttitude(35), 'guarded');
    assert.equal(classifyHostilityAttitude(70), 'hostile_barricade');

    // Golem recruit gate: locked initially, unlocked only via siege victory on betaCity
    assert.equal(buildSettlementTownState(session, betaCity.settlementId).services.canRecruitGolemGuard, false);
    const fakeVictory = executeTownAction(session, betaCity.settlementId, 'joint_defense_victory');
    assert.equal(fakeVictory.ok, false);
    if (betaCity.ringId === 'ring_beta') {
        betaCity.isUnderSiege = true;
        const realVictory = executeTownAction(session, betaCity.settlementId, 'joint_defense_victory');
        assert.equal(realVictory.ok, true);
        const unlockedState = buildSettlementTownState(session, betaCity.settlementId);
        assert.equal(unlockedState.services.canRecruitGolemGuard, true);
    }

    // Price multiplier decreases as beta_refining_craft rises
    applyKnowledgeGain(outerCity, 'beta_refining_craft', 60, session, 'workshop_mastery');
    const stHighCraft = buildSettlementTownState(session, outerCity.settlementId);
    assert.ok(stHighCraft.services.priceMultiplier < st0.services.priceMultiplier);

    // inquire_ruin promotes a nearby facility to identified
    const nearbyFac = session.facilities.find(
        (f) => !f.isSuperseded && f.ruinRevealState !== 'identified'
            && Math.hypot(f.coord.gx - outerCity.coord.gx, f.coord.gy - outerCity.coord.gy) <= 12
    );
    if (nearbyFac) {
        const inq = executeTownAction(session, outerCity.settlementId, 'inquire_ruin');
        assert.equal(inq.ok, true);
        const revealedFac = session.facilities.find((f) => f.uid === inq.facilityUid);
        assert.equal(revealedFac?.ruinRevealState, 'identified');
    }

    recomputeSettlementHostility(session);
    passed++;
    console.log(`[PASS] Test 3: SettlementTownAdapter (priceMult ${st0.services.priceMultiplier} -> ${stHighCraft.services.priceMultiplier}, compass=${st0.liraCompassTargets.length})`);
}

// Test 4: 4-era cognitive inheritance spectrum & PASS 12/12 audit
{
    const session = createCampaignWorldSession({ seed: 'phase4-cog-spectrum' });
    for (let i = 0; i < 3; i++) {
        handlePlayerDeathAndReincarnate(session, 95);
    }
    const audit = runSimulationLogicAudit(session);
    assert.equal(audit.verdict, 'PASS', `4-era audit failed: ${JSON.stringify(audit.checks)}`);

    const active = session.settlements.filter((s) => s.isActive);
    assert.ok(active.length >= 3);
    let nonZeroDomainPairs = 0;
    let folkloreOrHigherCount = 0;
    for (const st of active) {
        assert.equal(st.knowledge.golem_shielding_lore.score, 0, 'golem_shielding_lore must remain 0 without Route 1 unlock');
        for (const [k, rec] of Object.entries(st.knowledge)) {
            if (k === 'golem_shielding_lore') continue;
            if (rec.score > 0) nonZeroDomainPairs++;
            if (rec.state === 'folklore' || rec.state === 'empirical' || rec.state === 'codified') {
                folkloreOrHigherCount++;
            }
        }
    }
    assert.ok(nonZeroDomainPairs >= active.length * 2, `Too many domains collapsed to 0: ${nonZeroDomainPairs}`);
    assert.ok(folkloreOrHigherCount >= active.length, `Expected living folklore/empirical/codified states, got ${folkloreOrHigherCount}`);
    passed++;
    console.log(`[PASS] Test 4: 4-Era cognitive inheritance (active=${active.length}, nonZeroDomains=${nonZeroDomainPairs}, folklore+=${folkloreOrHigherCount}, audit=PASS 12/12)`);
}

// Test 5: Zero banned sister-library terms scan
{
    const filesToScan = [
        'src/world_sim/campaign/world_save_serializer.js',
        'src/world_march/combat_march_adapter.js',
        'src/world_march/settlement_town_adapter.js',
        'tests/validate_world_march_phase4.mjs',
        'tools/world_march_lab/index.html',
        'tools/world_march_lab/main.js',
    ];
    for (const rel of filesToScan) {
        const text = fs.readFileSync(path.resolve(rel), 'utf8');
        for (const banned of BANNED_SISTER_TERMS) {
            if (rel === 'tests/validate_world_march_phase4.mjs') continue;
            assert.equal(text.includes(banned), false, `Banned term "${banned}" found in ${rel}`);
        }
    }
    passed++;
    console.log(`[PASS] Test 5: Zero banned sister-library terms across all Phase 4 & Lab files`);
}

console.log(`\nALL PHASE 4 TESTS PASSED (${passed}/5)`);
