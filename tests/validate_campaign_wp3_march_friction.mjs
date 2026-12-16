import assert from 'node:assert/strict';
import { calcCampaignRoundBaseEnemyHp } from '../src/combat/damage_calc.js';
import { resolveBulletAttrPerks } from '../src/combat/attribute_scaling.js';
import { applyRefinementToBullet, getCondensationOptions, previewCondensation } from '../src/combat/ammo_refinement.js';
import {
    beginRuneOverforge,
    claimForgedRune,
    createRuneForgeSession,
    igniteRuneForge,
    strikeRuneAnvil,
} from '../src/combat/rune_forging.js';
import {
    PLINKO_FEVER_THRESHOLD,
    PLINKO_FIRST_FEVER_THRESHOLD,
    buildPlinkoBoardConfig,
    commitPlinkoFusion,
    ensurePlinkoFeverState,
    finalizePlinkoFusion,
    finishPlinkoForgeSession,
    getPlinkoFusionContext,
    readPlinkoTalents,
    recordPlinkoFeverDrop,
    resolvePlinkoFeverThreshold,
} from '../src/plinko_fusion.js';
import { drawAnvilScene, renderAnvilOverforgeRisk } from '../src/ui/rune_anvil_ui.js';
import { ContinuousMarchEngine, MAX_MOMENTUM_PREP } from '../src/world_march/continuous_march_engine.js';
import {
    getCampaignWorkshopLocation,
    hasWorkshopMasteryCatalyst,
    markWorkshopAnvilFuelUsed,
    resolveWorkshopStationAccess,
    syncWorkshopMasteryCatalyst,
} from '../src/world_march/facility_workshop_bridge.js';
import { createCampaignWorldSession, igniteSpawnFurnace } from '../src/world_sim/campaign/campaign_world_session.js';
import { createYear0FacilityLedger } from '../src/world_sim/campaign/island_canon_init.js';

globalThis.window = {};
const { game_system } = await import('../src/game_system.js');
const { buildWorkshopHallStations } = await import('../src/ui/workshop_hall_ui.js');
const campaign = { saveData: { campaignMode: 'campaign_100f' } };

function workshopWorld() {
    return {
        eraIndex: 1,
        microTick: 0,
        spawnCoord: { gx: 7, gy: 30 },
        playerCoord: { gx: 7, gy: 30 },
        facilities: createYear0FacilityLedger(),
        runEquippedFacilities: { fac_pinboard: 'Y0-PIN-05', fac_fusion_furnace: 'Y0-FURN-04' },
        metaUnlockedBlueprints: new Set(['fac_pinboard']),
        caravanActive: true,
        alphaNetworkTelemetry: { alphaNetworkFactor: 1 },
    };
}

function makeZeros(count) {
    return Array.from({ length: count }, (_, i) => ({
        id: `drop-${i}`, key: 'pyro', bucket: 4, multiplier: 0, gain: 0, weight: 1,
    }));
}

// AC-7: real march populations, all rings, and no currency entry from momentum.
{
    const world = createCampaignWorldSession({ seed: 'wp3-enemy-hp' });
    const ringCases = [
        ['ring_outer', 1.0, { gx: 9, gy: 25 }],
        ['ring_alpha', 1.25, { gx: 15, gy: 25 }],
        ['ring_beta', 1.5, { gx: 22, gy: 25 }],
        ['ring_core', 1.85, { gx: 30, gy: 30 }],
        ['ring_coast', 1.35, { gx: 53, gy: 26 }],
    ];
    for (const [ringId, multiplier, coord] of ringCases) {
        const engine = new ContinuousMarchEngine({ session: world, routeCoords: [coord], round: 42 });
        const slices = engine.forwardSliceBuffer.filter(slice => slice.ringId === ringId);
        const enemies = slices.flatMap(slice => slice.spawns).filter(enemy => !enemy.isBoss);
        assert.ok(enemies.length > 0, `no live spawn sample for ${ringId}`);
        const expected = calcCampaignRoundBaseEnemyHp(42, 'campaign_100f') * multiplier;
        assert.ok(enemies.every(enemy => enemy.hp === expected), `${ringId} HP must be ${expected}`);
    }

    const bossCoord = world.bossDirector.placements.boss_ignis.coord;
    const engine = new ContinuousMarchEngine({ session: world, routeCoords: [bossCoord], round: 42 });
    const bossSlice = engine.forwardSliceBuffer.find(slice => slice.brakeTag === 'boss_encounter');
    assert.ok(bossSlice?.spawns[0].isBoss);
    const bossFactor = ringCases.find(([ring]) => ring === bossSlice.ringId)[1];
    assert.equal(bossSlice.spawns[0].hp, calcCampaignRoundBaseEnemyHp(42, 'campaign_100f') * bossFactor);
    engine.forwardSliceBuffer = [bossSlice];
    world.round = 62;
    engine.executeTurnMarchStep();
    assert.equal(engine.enemies.find(enemy => enemy.isBoss)?.hp, calcCampaignRoundBaseEnemyHp(62, 'campaign_100f') * bossFactor);
    engine.scheduleFlankTelegraphs(1);
    const [flank] = engine.materializeFlankTelegraphs();
    assert.ok(flank?.isFlankSpawn);
    assert.equal(flank.hp, calcCampaignRoundBaseEnemyHp(62, 'campaign_100f') * bossFactor);

    engine.momentumPrepBonus = 3;
    const prep = engine.redeemMomentumPrepBonus({ campType: 'settlement_town' });
    assert.deepEqual(prep, {
        freeRerollCount: 1, anvilHeatBonus: 1, repairDiscountPct: 0.25,
        feverPreHeat: 2.0, dualStationEnabled: true, preAimSegments: 0, bonusSp: 0,
    });
    assert.equal(engine.momentumPrepBonus, 0);
    assert.equal(Object.hasOwn(prep, 'bonusFragments'), false);
    engine.momentumPrepBonus = 2;
    assert.equal(engine.redeemMomentumPrepBonus({ campType: 'ruin_site', reward: 'dualStationEnabled' }).dualStationEnabled, false);
    assert.equal(engine.momentumPrepBonus, 2);
    assert.equal(engine.redeemMomentumPrepBonus({ campType: 'ruin_site', reward: 'anvilHeatBonus' }).anvilHeatBonus, 1);
    assert.equal(engine.momentumPrepBonus, 1);
    engine.momentumPrepBonus = 2;
    const gatePrep = engine.redeemMomentumPrepBonus({ campType: 'high_risk_gate' });
    assert.equal(gatePrep.preAimSegments, 1);
    assert.equal(gatePrep.bonusSp, 1);
    assert.equal(gatePrep.dualStationEnabled, false);
    assert.equal(engine.scheduleFlankTelegraphs(1).length, 0);
    assert.equal(engine.scheduleFlankTelegraphs(1).length, 1);

    engine.enemies = [];
    engine.pendingFlankTelegraphs = [];
    engine.forwardSliceBuffer = [{ ...bossSlice, brakeTag: 'high_risk_gate', spawns: [] }];
    engine.momentumPrepBonus = MAX_MOMENTUM_PREP - 1;
    assert.equal(engine.executeTurnMarchStep({ overkillBonus: 3 }).momentumPrepBonus, MAX_MOMENTUM_PREP);
    engine.redeemMomentumPrepBonus({ campType: 'high_risk_gate' });
    const resumed = engine.executeTurnMarchStep({ overkillBonus: 3 });
    assert.equal(resumed.finalRows, 1, 'cannot get stuck at the gate after the first brake');
    assert.equal(resumed.momentumPrepBonus, 0, 'same brake cannot be farmed');
    engine.momentumPrepBonus = 3;
    world.eraIndex += 1;
    assert.equal(engine.redeemMomentumPrepBonus({ campType: 'settlement_town' }).dualStationEnabled, false);
    assert.equal(engine.momentumPrepBonus, 0, 'momentum cannot survive reincarnation');
}

{
    const world = workshopWorld();
    assert.equal(world.facilities.length, 48);
    const game = { ...campaign, campaignWorldSession: world, ammoVault: [{ damage: 1 }] };
    const getSeat = id => buildWorkshopHallStations(game, { showPlinkoFusion: true }).stations.find(station => station.id === id);
    let seats = resolveWorkshopStationAccess(world, world.playerCoord);
    assert.equal(seats.fusion.locked, true);
    assert.match(seats.fusion.unlockHint, /冷炉/);
    assert.equal(seats.rune_forge.locked, true);
    assert.equal(getSeat('fusion').isLocked, true);
    assert.equal(getSeat('rune_forge').isLocked, true);
    assert.equal(getSeat('merchant_shop').seatNote, '免费逛摊 · 不占整备');
    assert.equal(igniteSpawnFurnace(world, { byEliteKill: true }).ok, true);
    assert.equal(getSeat('fusion').isLocked, false);
    game.ammoVault.length = 0;
    assert.equal(getSeat('fusion'), undefined);
    assert.equal(getSeat('regrind_or_pack').isLocked, false);

    const anvil = world.facilities.find(fac => fac.uid === 'Y0-ANVIL-03');
    world.playerCoord = anvil.coord;
    anvil.status = 'damaged';
    assert.equal(getSeat('rune_forge').isLocked, true);
    assert.match(getSeat('rune_forge').unlockHint, /修复/);
    anvil.status = 'player_upgraded';
    assert.equal(getSeat('rune_forge').isLocked, false);
    assert.equal(getSeat('rune_forge').badge, '赠1炉火');
    markWorkshopAnvilFuelUsed(getCampaignWorkshopLocation(game));
    assert.notEqual(getSeat('rune_forge').badge, '赠1炉火');
    world.microTick += 1;
    assert.equal(getSeat('rune_forge').badge, '赠1炉火');
    anvil.isSuperseded = true;
    assert.equal(getSeat('rune_forge').isLocked, true);

    const relay = world.facilities.find(fac => fac.uid === 'Y0-RELAY-11');
    world.playerCoord = relay.coord;
    assert.equal(resolveWorkshopStationAccess(world).relay_tower.channel, 'intact_relay');
    relay.status = 'damaged';
    assert.equal(resolveWorkshopStationAccess(world).relay_tower.channel, 'damaged_relay');
    relay.status = 'buried';
    assert.equal(resolveWorkshopStationAccess(world).relay_tower, null);

    seats = buildWorkshopHallStations({ campaignMode: 'standard_20f', campaignWorldSession: world }, { showPlinkoFusion: true });
    assert.equal(seats.stations.find(station => station.id === 'fusion').isLocked, false);
    assert.equal(seats.stations.find(station => station.id === 'rune_forge').badge, '赠1炉火');
    assert.equal(seats.campaignWorkshop, undefined);
}
console.log('PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态');

// AC-8: use the real legacy grant entry, physical fusion settlement and mastery commit.
{
    const grantTicket = game_system.sys_checkGrantFirstRefineTicket;
    const campaignRun = { ...campaign, round: 4 };
    const standardRun = { campaignMode: 'standard_20f', round: 4 };
    assert.equal(grantTicket.call(campaignRun, 3), false);
    assert.equal(campaignRun.firstRefineTicket, undefined);
    assert.equal(grantTicket.call(standardRun, 3), true);
    assert.equal(standardRun.firstRefineTicket, true);
    assert.equal(grantTicket.call(standardRun, 3), false);

    const world = workshopWorld();
    const material = { ...campaign, campaignWorldSession: world, round: 12, ammoVault: [{ damage: 1, pyro: 10 }, { damage: 1, pyro: 10 }] };
    syncWorkshopMasteryCatalyst(material);
    assert.equal(hasWorkshopMasteryCatalyst(material), false);
    const fractionator = world.facilities.find(fac => fac.facilityId === 'fac_fractionator');
    fractionator.status = 'damaged';
    syncWorkshopMasteryCatalyst(material);
    fractionator.status = 'intact';
    syncWorkshopMasteryCatalyst(material);
    assert.equal(getCondensationOptions(material.ammoVault[0], { game: material })[0].spend, 0);
    const preview = previewCondensation(material.ammoVault[0], 'pyro', { game: material });
    assert.equal(preview.ticketApplied, true);
    assert.equal(preview.spend, 0);
    assert.equal(hasWorkshopMasteryCatalyst(material), true, 'preview must not consume the catalyst');
    const commit = applyRefinementToBullet(material, { source: 'vault', index: 0 }, 'pyro');
    assert.equal(commit.ticketApplied, true);
    assert.equal(commit.recipe.pyro, 10);
    assert.equal(hasWorkshopMasteryCatalyst(material), false);
    assert.equal(igniteSpawnFurnace(world, { byEliteKill: true }).ok, true);
    syncWorkshopMasteryCatalyst(material);
    assert.equal(hasWorkshopMasteryCatalyst(material), false, 'a later ignition cannot grant a second catalyst');
    assert.equal(applyRefinementToBullet(material, { source: 'vault', index: 1 }, 'pyro').recipe.pyro, 6);
    const newLife = { ...campaign, campaignWorldSession: workshopWorld() };
    assert.equal(igniteSpawnFurnace(newLife.campaignWorldSession, { byEliteKill: true }).ok, true);
    syncWorkshopMasteryCatalyst(newLife);
    assert.equal(hasWorkshopMasteryCatalyst(newLife), true, 'a first ignition also grants the physical catalyst');

    const levelThree = { damage: 1, pyro: 35 };
    const enhanced = previewCondensation(levelThree, 'pyro', { ...campaign, rank: 3, firstMasteryCatalyst: 1 });
    assert.equal(enhanced.spend, 14);
    assert.equal(enhanced.product.pyro, 21);
    assert.equal(enhanced.product._attrPeakLayers.pyro, 35);
    assert.equal(resolveBulletAttrPerks(enhanced.product).pyro.tier, 4);
    assert.equal(levelThree._attrPeakLayers, undefined);
    const standard = previewCondensation(levelThree, 'pyro', { campaignMode: 'standard_20f', rank: 3, firstMasteryCatalyst: 1 });
    assert.equal(standard.product.pyro, 21);
    assert.equal(standard.product._attrPeakLayers, undefined);
    assert.equal(resolveBulletAttrPerks(standard.product).pyro.tier, 3);
    assert.equal(previewCondensation({ pyro: 10 }, 'pyro', { campaignMode: 'standard_20f', firstMasteryCatalyst: 1 }).spend, 4);

    const getBoard = (slagSalvage, alphaFactor) => buildPlinkoBoardConfig({
        ...campaign, slagSalvage, magnetBias: 2, alphaFactor,
    }, 10);
    const settle = (board, count) => finalizePlinkoFusion({
        primaryRecipe: { damage: 1 }, donorRecipe: { damage: 1, pyro: 4 }, board, drops: makeZeros(count),
    });
    const fourZeros = settle(getBoard(0, 1), 4);
    assert.equal(fourZeros.salvageCharge, 4.0);
    assert.deepEqual(fourZeros.salvaged, [{ key: 'pyro', amount: 1 }]);
    assert.equal(fourZeros.product.pyro, 1);
    assert.equal(fourZeros.product._attrPeakLayers.pyro, 1);
    assert.equal(fourZeros.refundedFragments, 0);
    assert.equal(settle(getBoard(0, 1), 3).salvaged.length, 0);
    const assisted = settle(getBoard(2, 1), 3);
    assert.equal(assisted.salvageCharge, 4.5);
    assert.equal(assisted.salvaged.length, 1);
    assert.equal(assisted.refundedFragments, 0);
    assert.equal(settle(getBoard(2, 0), 3).salvaged.length, 0);
    assert.equal(settle(getBoard(2, 0), 4).salvaged.length, 1);
    assert.equal(getBoard(2, 0).magnetMaxBias, 0);
    assert.equal(getBoard(2, 1.5).magnetMaxBias, 0.12);
    const legacy = settle(buildPlinkoBoardConfig({ slagSalvage: 3, magnetBias: 2 }, 10), 4);
    assert.equal(legacy.refundedFragments, 12);
    assert.equal(legacy.board.magnetMaxBias, 0.08);

    const mag = [{ damage: 1 }];
    const forgeGame = { ...campaign, runFragments: 11, ammoQueue: mag, ammoVault: [{ damage: 1, pyro: 4 }] };
    assert.equal(commitPlinkoFusion(forgeGame, { standalone: true, slots: [{ recipe: mag[0] }] },
        { source: 'mag', index: 0 }, { source: 'vault', index: 0 }, { ...fourZeros, refundedFragments: 999 }), 'ok');
    assert.equal(forgeGame.runFragments, 11, 'commit must not credit an old refund payload');
    assert.equal(forgeGame.ammoQueue[0].pyro, 1);

    const feverGame = { ...campaign, _runLifecycleEpoch: 1 };
    assert.equal(PLINKO_FEVER_THRESHOLD, 10);
    assert.equal(PLINKO_FIRST_FEVER_THRESHOLD, 6);
    assert.equal(resolvePlinkoFeverThreshold(feverGame), 6);
    let fever = ensurePlinkoFeverState(feverGame);
    for (let miss = 0; miss < 3; miss++) fever = recordPlinkoFeverDrop(fever, 0);
    assert.equal(fever.justTriggered, true);
    assert.equal(fever.totalFever, 6);
    assert.equal(fever.threshold, 10);
    feverGame.plinkoFever = finishPlinkoForgeSession(recordPlinkoFeverDrop(fever, 1));
    assert.equal(resolvePlinkoFeverThreshold(feverGame), 10);
    assert.equal(ensurePlinkoFeverState(feverGame).threshold, 10);
    feverGame._runLifecycleEpoch += 1;
    assert.equal(ensurePlinkoFeverState(feverGame).threshold, 6);
    const prep = { feverPreHeat: 2 };
    feverGame.campaignMarchEngine = { campPrepEffects: prep };
    assert.equal(ensurePlinkoFeverState(feverGame, undefined, { preview: true }).temporaryFever, 0);
    assert.equal(readPlinkoTalents(feverGame).tiltWindowBonus, 0.25);
    assert.equal(ensurePlinkoFeverState(feverGame).temporaryFever, 2);
    assert.equal(prep.feverPreHeat, 0);
    assert.equal(resolvePlinkoFeverThreshold({ ...campaign, campaignMode: 'standard_20f' }), 10);
}
console.log('PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶');

// 替换页使用待装弹匣，不走独立工坊的设施或库存门禁。
for (const campaignMode of ['standard_20f', 'campaign_100f']) {
    const newRecipes = ['main', 'donor', 'retained', 'benched'].map(id => ({
        damage: 2, _workshopOrigin: { id, type: 'white', runeSlots: [] },
    }));
    const game = {
        campaignMode, campaignWorldSession: workshopWorld(), phase: 'selection', round: 3,
        ammoVault: [],
        replaceAmmoContext: { active: true, newRecipes, chargedRecipes: [], selectedIndices: [0, 1, 2] },
    };
    const context = getPlinkoFusionContext(game, { standalone: false });
    assert.equal(context?.standalone, false);
    assert.equal(context.reason, '');
    const simulation = { product: { ...newRecipes[0], pyro: 3 } };
    assert.equal(commitPlinkoFusion(game, context, 0, 1, simulation), 'ok', campaignMode);
    assert.equal(game.replaceAmmoContext.ammoFusionSealed, true);
    assert.equal(game.ammoQueue[0].pyro, 3);
    assert.match(game.ammoQueue[1]._workshopOrigin.id, /^refill:/);
    assert.equal(simulation.archivedToVaultCount, 1);
    assert.deepEqual(game.ammoVault.map(recipe => recipe._workshopOrigin.id), ['benched']);
}
console.log('PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交');

function forgeFirstRune(game = null, rng = () => 0.999) {
    const session = createRuneForgeSession();
    if (game) game.runFragments = 12;
    assert.equal(igniteRuneForge(session, game, { fuelPaid: 12 }).ok, true);
    assert.equal(strikeRuneAnvil(session, session.sweetSpot.center + 0.1, { rng }).ok, true);
    return session;
}

function anvilCanvasText(forgeSession) {
    const labels = [];
    const ctx = new Proxy({ fillText: text => labels.push(text) }, {
        get: (target, key) => target[key] ?? (() => ({ addColorStop() {} })),
    });
    const uiState = { particles: [], shockwaves: [], floatTexts: [], ashPieces: [] };
    drawAnvilScene(ctx, 375, 260, { forgeSession, uiState, game: { perfQualityLevel: 'low' } });
    return labels.join('\n');
}

// AC-9: first safe result, both hit paths, actual canvas copy, and explicit risk transition.
{
    const ready = forgeFirstRune({ ...campaign });
    assert.equal(ready.qualityScore, 17);
    assert.equal(ready.phase, 'forged_ready');
    assert.equal(ready.canClaim, true);
    assert.equal(renderAnvilOverforgeRisk(ready), '');
    assert.doesNotMatch(anvilCanvasText(ready), /塑形进度|17\s*\/\s*100|脱靶碎裂/);
    assert.equal(strikeRuneAnvil(ready, 0, { rng: () => 0 }).ok, false);
    assert.equal(ready.totalStrikes, 1);
    assert.equal(claimForgedRune(ready).ok, true);
    assert.equal(ready.phase, 'claimed');

    const risking = forgeFirstRune({ ...campaign }, () => 0);
    assert.equal(risking.phase, 'forged_ready', 'first hit that upgrades must also stop');
    assert.deepEqual(beginRuneOverforge(risking), { ok: true, phase: 'stage2' });
    assert.equal(risking.totalStrikes, 1);
    assert.match(renderAnvilOverforgeRisk(risking), /data-raf-stage2-warn>零容错.*全毁/);
    assert.equal(beginRuneOverforge(risking).ok, false);
    assert.equal(strikeRuneAnvil(risking, 0, { rng: () => 0 }).outcome, 'shattered');
    assert.equal(risking.canClaim, false);
    assert.equal(renderAnvilOverforgeRisk(risking), '');

    const standard = forgeFirstRune();
    assert.equal(standard.phase, 'stage2');
    assert.doesNotMatch(renderAnvilOverforgeRisk(standard), /data-raf-stage2-warn/);
}
console.log('PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示');
console.log('[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过');
