import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { CELL_TYPE, createCell } from '../src/world_sim/cell.js';
import { WORLD_SIZE } from '../src/world_sim/campaign/constants.js';
import {
    computeAlphaNetworkSnapshot,
    createCampaignWorldSession,
    deserializeCampaignSession,
    applyExitCellContract,
    buildOrAssembleFacility,
    canSpawnCaravan,
    handlePlayerDeathAndReincarnate,
    openAlphaBreach,
    previewVeinCutImpact,
    projectWorldCellRecord,
    recordMarchBreachTraffic,
    resolveDebouncedAlphaRole,
    sealAlphaBreach,
    serializeCampaignSession,
    stepProgressiveBetaMining,
    stepWorldMicroTick,
    upgradeFacility,
} from '../src/world_sim/campaign/campaign_world_session.js';
import { classifyRingId } from '../src/world_sim/campaign/island_canon_init.js';
import { countAlphaCells } from '../src/world_sim/campaign/alpha_network_telemetry.js';
import { stepCaravanAgents } from '../src/world_sim/campaign/fog_clues_legend.js';
import { ContinuousMarchEngine } from '../src/world_march/continuous_march_engine.js';
import { buildSettlementTownState, executeTownAction, getSettlementMarketState, reconcileSettlementPurchases } from '../src/world_march/settlement_town_adapter.js';
import { resolveWorkshopStationAccess } from '../src/world_march/facility_workshop_bridge.js';

const CANONICAL_CELL_KEYS = Object.keys(createCell(0, 0, { exists: true })).sort();

let passed = 0;

// AC-1: Conduit 切断 -> 休眠缓冲 -> 不可逆 Beta 退化 -> AlphaNetworkFactor 下降 + 只读预览零污染
{
    const session = createCampaignWorldSession({ seed: 'ac1-conduit-wp1' });
    assert.ok(session.alphaNetworkRef?.refAlphaCells > 0, 'refAlphaCells should be locked > 0');
    assert.equal(session.alphaNetworkTelemetry?.alphaNetworkFactor, 1.0, 'initial alphaNetworkFactor should be 1.0');

    // 在 (45, 29) 周边隔离构造一条确定性 3 格晶脉链:
    // (45, 28) collector -> (45, 29) conduit -> (45, 30) downstream frontier (储能仅 2.0，断源后立即进入休眠缓冲)
    const upCoord = { gx: 45, gy: 28 };
    const midCoord = { gx: 45, gy: 29 };
    const downCoord = { gx: 45, gy: 30 };

    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const gx = midCoord.gx + dx;
            const gy = midCoord.gy + dy;
            const c = session.engine.grid[gy][gx];
            c.exists = true;
            c.crystalState = CELL_TYPE.EMPTY;
            c.storedEnergy = 0;
            c.dormantTicks = 0;
            c.mantleSourceStrength = 0;
            c.hasThunderstorm = false;
            c.crystalClimateCharge = 0;
            c.energyFlow = [];
        }
    }

    const up = session.engine.grid[upCoord.gy][upCoord.gx];
    up.crystalState = CELL_TYPE.ALPHA;
    up.mantleSourceStrength = 30;
    up.storedEnergy = 40;
    up.isAbsorbing = true;

    const mid = session.engine.grid[midCoord.gy][midCoord.gx];
    mid.crystalState = CELL_TYPE.ALPHA;
    mid.storedEnergy = 20;
    mid.hasThunderstorm = true;
    mid.energyFlow = [{ x: downCoord.gx, y: downCoord.gy, amount: 4.0 }];
    up.energyFlow = [{ x: midCoord.gx, y: midCoord.gy, amount: 5.0 }];

    const down = session.engine.grid[downCoord.gy][downCoord.gx];
    down.crystalState = CELL_TYPE.ALPHA;
    down.storedEnergy = 2.0; // 小于 alphaEnergyDemand=4.0，断源后 1 步耗尽进 dormant

    // 1) 纯只读预览不得修改真实网格
    const beforeGridCrystal = session.engine.grid[midCoord.gy][midCoord.gx].crystalState;
    const preview = previewVeinCutImpact(session, [midCoord]);
    assert.equal(session.engine.grid[midCoord.gy][midCoord.gx].crystalState, beforeGridCrystal, 'preview must not mutate real grid');
    assert.ok(preview.factorAfter <= preview.factorBefore, 'preview factorAfter should not exceed factorBefore');

    // 2) 通过 ContinuousMarchEngine 登记切脉并推进满 18 行回写 applyExitCellContract
    const march = new ContinuousMarchEngine({
        session,
        routeCoords: [
            { gx: 45, gy: 29 },
            { gx: 45, gy: 30 },
        ],
        seed: 'ac1-march',
    });
    const factorBeforeCut = computeAlphaNetworkSnapshot(session).alphaNetworkFactor;
    march.recordCrystalVeinDestroyed({ worldCoord: midCoord, crystalPhase: 'ALPHA', col: 2, row: 3 });

    for (let t = 0; t < 5 && march.totalRowsAdvanced < 18; t++) {
        march.enemies = [];
        march.executeTurnMarchStep({ overkillBonus: 2 });
    }

    // 断脉当步退出活网，必须先经过休眠而非直接变成矿物。
    assert.equal(session.engine.grid[midCoord.gy][midCoord.gx].crystalState, CELL_TYPE.ALPHA);
    assert.ok(session.engine.grid[midCoord.gy][midCoord.gx].dormantTicks > 0);
    assert.equal(session.breachCells.get(`${midCoord.gx},${midCoord.gy}`)?.sealed, false,
        'a real combat vein cut must register the world opening');
    assert.ok(
        session.causalLedger.events.some((e) => e.category === 'player_vein_severed'),
        'causalLedger should record player_vein_severed'
    );

    // 下游第 1 步应处于休眠缓冲期（仍为 ALPHA 但 dormantTicks >= 1 且相态为 dormant）
    assert.equal(down.crystalState, CELL_TYPE.ALPHA, 'downstream should stay ALPHA during dormant grace');
    assert.ok(down.dormantTicks >= 1, 'downstream dormantTicks should increment');
    assert.equal(resolveDebouncedAlphaRole(session, downCoord.gx, downCoord.gy), 'dormant');

    // 推进剩余休眠缓冲步数后不可逆退化为 BETA
    const grace = session.engine.params.alphaDormantGraceTicks ?? 3;
    stepWorldMicroTick(session, grace);
    assert.equal(mid.crystalState, CELL_TYPE.BETA, 'severed crystal must mineralize only after the grace period');
    assert.equal(down.crystalState, CELL_TYPE.BETA, 'downstream should collapse to BETA after dormant grace ticks');

    const factorAfterCut = computeAlphaNetworkSnapshot(session).alphaNetworkFactor;
    assert.ok(factorAfterCut < factorBeforeCut, `alphaNetworkFactor should drop (${factorBeforeCut} -> ${factorAfterCut})`);

    passed++;
    console.log(`[PASS] AC-1: Conduit cut -> dormant grace -> BETA collapse & factor drop (${factorBeforeCut} -> ${factorAfterCut})`);
}

// AC-2: Boss 击杀回写 + 60x60 圆心校验 + 存档无损往返零 Cell 污染
{
    const session = createCampaignWorldSession({ seed: 'ac2-boss-wp1' });
    const march = new ContinuousMarchEngine({
        session,
        routeCoords: [
            { gx: 20, gy: 30 },
            { gx: 21, gy: 30 },
        ],
        seed: 'ac2-march',
    });

    march.recordBossDefeated('boss_ignis');
    for (let t = 0; t < 5 && march.totalRowsAdvanced < 18; t++) {
        march.enemies = [];
        march.executeTurnMarchStep({ overkillBonus: 2 });
    }

    assert.equal(session.slainBossIdsThisRun.has('boss_ignis'), true, 'slainBossIdsThisRun must include boss_ignis');
    assert.equal(session.bossDirector.placements.boss_ignis.active, false, 'boss_ignis placement must become inactive');

    const bossEcologySrc = fs.readFileSync(
        path.resolve('src/world_sim/campaign/boss_ecology.js'),
        'utf8'
    );
    assert.equal(/gx\s*-\s*25|gy\s*-\s*25/.test(bossEcologySrc), false, 'boss_ecology.js must not hardcode 25,25');

    // 触发一次防抖缓存填充与序列化往返
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            if (session.engine.grid[y][x].crystalState === CELL_TYPE.ALPHA) {
                resolveDebouncedAlphaRole(session, x, y);
                break;
            }
        }
    }

    const raw = serializeCampaignSession(session);
    const restored = deserializeCampaignSession(raw);
    assert.equal(restored.alphaNetworkRef.refAlphaCells, session.alphaNetworkRef.refAlphaCells);
    assert.equal(restored.alphaRoleCache.size, session.alphaRoleCache.size);

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = restored.engine.grid[y][x];
            const keys = Object.keys(c).filter((k) => k !== 'bioAttributes').sort();
            assert.deepEqual(keys, CANONICAL_CELL_KEYS, `Cell (${x},${y}) keys polluted`);
        }
    }

    passed++;
    console.log(`[PASS] AC-2: Boss defeat writeback, 60x60 center & lossless save/restore (0 Cell pollution)`);
}

// A read, including a role lookup, must not advance any part of the world.
{
    const session = createCampaignWorldSession({ seed: 'm1a-read-only' });
    const town = session.settlements.find(item => item.isActive);
    session.legends.push({ id: 'read-only-legend', state: 'living_oral', causalValence: 'hostile_breach',
        associatedWithTuningKey: true, knownBySettlementIds: [town.settlementId] });
    town.knownLegendIds.push('read-only-legend');
    town.hostilityToTuningKey = 0;
    const state = () => {
        const saved = serializeCampaignSession(session);
        delete saved.savedAtIso;
        return saved;
    };
    const before = state();
    for (let i = 0; i < 10; i++) {
        for (const coord of [{ gx: 30, gy: 30 }, { gx: 45, gy: 29 }, session.spawnCoord]) {
            projectWorldCellRecord(session, coord.gx, coord.gy);
            resolveDebouncedAlphaRole(session, coord.gx, coord.gy);
        }
        assert.equal(buildSettlementTownState(session, town.settlementId).hostility, 45);
        getSettlementMarketState(session, town.settlementId);
        resolveWorkshopStationAccess(session, town.coord);
    }
    assert.deepEqual(state(), before, 'ten map queries must preserve cells, caches, clocks and both random cursors');
    passed++;
    console.log('[PASS] M1.A ten repeated reads preserve the complete saved world and random cursors');
}

// A breach changes access, not the identity, energy or phase of the original mineral.
{
    const session = createCampaignWorldSession({ seed: 'm1a-breach' });
    const coord = { gx: 30, gy: 30 };
    const cell = session.engine.grid[coord.gy][coord.gx];
    const original = [cell.crystalState, cell.storedEnergy, cell.mantleSourceStrength];
    assert.equal(cell.crystalState, CELL_TYPE.BETA);
    assert.ok(openAlphaBreach(session, coord).ok);
    assert.ok(sealAlphaBreach(session, coord).ok);
    assert.ok(openAlphaBreach(session, coord).ok);
    assert.deepEqual([cell.crystalState, cell.storedEnergy, cell.mantleSourceStrength], original);
    const loaded = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    assert.deepEqual([loaded.engine.grid[30][30].crystalState, loaded.engine.grid[30][30].storedEnergy,
        loaded.engine.grid[30][30].mantleSourceStrength], original);
    passed++;
    console.log('[PASS] M1.A opening, sealing, reopening and saving preserve the original Beta mineral');
}

// Cutting the only supply immediately removes even a charged downstream node from the live network.
{
    const session = createCampaignWorldSession({ seed: 'm1a-disconnected-source' });
    session.engine.params = { ...session.engine.params, expansionCost: 1000 };
    for (let y = 7; y <= 13; y++) for (let x = 7; x <= 13; x++) {
        const cell = session.engine.grid[y][x];
        cell.exists = true;
        cell.crystalState = CELL_TYPE.EMPTY;
        cell.storedEnergy = 0;
        cell.mantleSourceStrength = 0;
        cell.dormantTicks = 0;
        cell.hasThunderstorm = false;
        cell.isAbsorbing = false;
    }
    const source = session.engine.grid[10][9];
    const cut = session.engine.grid[10][10];
    const downstream = session.engine.grid[10][11];
    for (const cell of [source, cut, downstream]) {
        cell.crystalState = CELL_TYPE.ALPHA;
        cell.storedEnergy = 40;
    }
    source.mantleSourceStrength = 40;
    applyExitCellContract(session, { eventId: 'cut-high-charge', worldCoord: { gx: 10, gy: 10 },
        destroyedCrystalVeins: [{ gx: 10, gy: 10 }], timeSliceTicks: 0 }, stepWorldMicroTick);
    assert.equal(cut.dormantTicks, 1);
    assert.equal(downstream.dormantTicks, 1);
    assert.equal(downstream.storedEnergy, 40, 'the physical charge is not discarded just to mark disconnection');
    stepWorldMicroTick(session);
    assert.equal(downstream.crystalState, CELL_TYPE.ALPHA);
    assert.ok(downstream.dormantTicks > 0);
    stepWorldMicroTick(session, 3);
    assert.equal(downstream.crystalState, CELL_TYPE.BETA);
    const neighbor = session.engine.grid[10][12];
    neighbor.crystalState = CELL_TYPE.ALPHA;
    neighbor.storedEnergy = 90;
    neighbor.mantleSourceStrength = 40;
    stepWorldMicroTick(session, 2);
    assert.equal(downstream.crystalState, CELL_TYPE.BETA, 'neighbor recovery must not revive this mineral');
    passed++;
    console.log('[PASS] M1.A disconnected charged node leaves the live network immediately, then mineralizes irreversibly');
}

// A new deposit has its own identity and draws energy from an actual adjacent live source.
{
    const session = createCampaignWorldSession({ seed: 'm1a-deposit-identity' });
    for (let y = 8; y <= 12; y++) for (let x = 8; x <= 13; x++) {
        const cell = session.engine.grid[y][x];
        cell.exists = true;
        cell.crystalState = CELL_TYPE.EMPTY;
        cell.storedEnergy = 0;
        cell.dormantTicks = 0;
    }
    const miner = session.engine.grid[10][10];
    miner.crystalState = CELL_TYPE.BIO;
    miner.prosperity = 80;
    miner.bioAttributes = { speciesId: 0, civilizationLevel: 0.9 };
    const mineral = session.engine.grid[10][11];
    mineral.crystalState = CELL_TYPE.BETA;
    mineral.severedCrystal = true;
    mineral.mantleEnergy = 12;
    const source = session.engine.grid[10][12];
    source.crystalState = CELL_TYPE.ALPHA;
    source.storedEnergy = 50;
    session.crystalDeposits.set('11,10', { initialBetaFraction: 0.8, betaFraction: 0.8,
        alphaFraction: 0.49, minedBetaTotal: 0, alphaIntrusions: 0 });
    const result = stepProgressiveBetaMining(session);
    const deposit = session.crystalDeposits.get('11,10');
    assert.equal(result.alphaBreakthroughs, 1);
    assert.equal(mineral.crystalState, CELL_TYPE.ALPHA);
    assert.equal(deposit.mineralRemnants[0].state, CELL_TYPE.BETA);
    assert.notEqual(deposit.mineralRemnants[0].id, deposit.alphaDepositId);
    assert.equal(source.storedEnergy + mineral.storedEnergy, 50);
    assert.equal(mineral.mantleEnergy, 12, 'deposition does not create mantle energy');
    const resumed = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    assert.deepEqual(resumed.crystalDeposits.get('11,10'), deposit);
    passed++;
    console.log('[PASS] M1.A external live deposition keeps the original Beta identity and spends source energy');
}

// Same event delivery and same-seed continuation must produce identical world state.
{
    const continuous = createCampaignWorldSession({ seed: 'm1a-random-fork' });
    const restored = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(continuous))));
    for (let i = 0; i < 10; i++) projectWorldCellRecord(restored, 30, 30);
    const event = { eventId: 'fork-test:1', worldCoord: continuous.playerCoord, timeSliceTicks: 1 };
    const step = session => stepWorldMicroTick(session);
    applyExitCellContract(continuous, event, step);
    const duplicate = applyExitCellContract(continuous, event, step);
    assert.equal(duplicate.duplicate, true);
    assert.equal(continuous.microTick, 1);
    applyExitCellContract(restored, event, step);
    let firstDifference = null;
    for (let tick = 2; tick <= 35; tick++) {
        assert.equal(continuous.rng(), restored.rng(), `session RNG at tick ${tick}`);
        stepWorldMicroTick(continuous);
        stepWorldMicroTick(restored);
        const left = serializeCampaignSession(continuous);
        const right = serializeCampaignSession(restored);
        delete left.savedAtIso;
        delete right.savedAtIso;
        try { assert.deepEqual(left, right); } catch (error) {
            firstDifference = { tick, engine: [left.engine.randomState, right.engine.randomState],
                session: [left.randomState, right.randomState], detail: error.message.slice(0, 1200) };
            break;
        }
    }
    console.log('M1A_FIRST_DIFFERENCE', JSON.stringify(firstDifference));
    assert.equal(firstDifference, null);
    passed++;
    console.log('[PASS] M1.A world and session RNG continuation, world events and duplicate exit delivery');
}

// Physical route blocking controls delivery, and sealing preserves only followers already across.
{
    const session = createCampaignWorldSession({ seed: 'm1a-routes' });
    const cities = session.settlements.slice(0, 2);
    assert.equal(cities.length, 2);
    const cityCells = cities.map(city => JSON.parse(JSON.stringify(session.engine.grid[city.coord.gy][city.coord.gx])));
    session.settlements = cities;
    cities[0].coord = { gx: 6, gy: 30 };
    cities[1].coord = { gx: 9, gy: 30 };
    for (const city of cities) Object.assign(city, { ringId: 'ring_outer', isActive: true,
        isUnderSiege: false, livingWitnessCount: 20 });
    for (const row of session.engine.grid) for (const cell of row) {
        cell.exists = false;
        cell.crystalState = CELL_TYPE.EMPTY;
        cell.mantleSourceStrength = 0;
    }
    for (let x = 6; x <= 9; x++) {
        const cell = session.engine.grid[30][x];
        Object.assign(cell, { exists: true, crystalState: CELL_TYPE.EMPTY, terrainElevation: 0.4, terrainMoveCost: 1 });
    }
    for (let i = 0; i < cities.length; i++) {
        const cell = session.engine.grid[cities[i].coord.gy][cities[i].coord.gx];
        cell.crystalState = CELL_TYPE.BIO;
        cell.bioAttributes = cityCells[i].bioAttributes;
        cell.prosperity = cityCells[i].prosperity;
    }
    assert.equal(canSpawnCaravan(session), true);
    const connectedQuote = getSettlementMarketState(session, cities[1].settlementId);
    session.engine.grid[30][7].exists = false;
    assert.equal(canSpawnCaravan(session), false, 'same-ring towns without a road cannot trade');
    const isolatedQuote = getSettlementMarketState(session, cities[1].settlementId);
    assert.equal(isolatedQuote.stock, connectedQuote.stock, 'breaking a road does not delete local stock');
    assert.ok(isolatedQuote.priceMultiplier > connectedQuote.priceMultiplier, 'isolation raises the actual market price');
    const isolatedAccess = resolveWorkshopStationAccess(session, cities[1].coord).merchant_shop;
    assert.equal(isolatedAccess.priceMultiplier, isolatedQuote.priceMultiplier);
    assert.equal(isolatedAccess.stock, isolatedQuote.stock);
    session.microTick = 4;
    stepCaravanAgents(session);
    assert.equal(session.caravans.length, 0);
    session.engine.grid[30][7].exists = true;
    assert.equal(canSpawnCaravan(session), true);
    assert.equal(getSettlementMarketState(session, cities[1].settlementId).stock, isolatedQuote.stock,
        'opening a road is not a delivery');
    stepCaravanAgents(session);
    const caravan = session.caravans[0];
    assert.ok(caravan && caravan.cargoUnits === 1);
    const destinationMarket = session.tradeMarkets[caravan.toId];
    const stockBeforeDelivery = destinationMarket.stock;
    const blockedPoint = caravan.path[caravan.pathIndex + 1];
    session.engine.grid[blockedPoint.gy][blockedPoint.gx].exists = false;
    session.microTick++;
    stepCaravanAgents(session);
    assert.equal(caravan.waitingForRoute, true);
    assert.equal(destinationMarket.stock, stockBeforeDelivery, 'a blocked caravan cannot deliver');
    session.engine.grid[blockedPoint.gy][blockedPoint.gx].exists = true;
    for (let i = 0; i < 4; i++) { session.microTick++; stepCaravanAgents(session); }
    assert.ok(session.causalLedger.events.some(event => event.category === 'trader_delivery'
        && event.evidence.deliveredUnits === 1));
    assert.equal(destinationMarket.delivered, 1, 'only an arriving caravan delivers inventory');
    const receipt = [{ kind: 'campaign_market_receipt', marketId: cities[1].settlementId,
        purchaseIds: ['market-test-purchase'] }];
    const stockBeforePurchase = session.tradeMarkets[cities[1].settlementId].stock;
    reconcileSettlementPurchases(session, receipt);
    reconcileSettlementPurchases(session, receipt);
    assert.equal(session.tradeMarkets[cities[1].settlementId].stock, stockBeforePurchase - 1);
    const marketRestored = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    reconcileSettlementPurchases(marketRestored, receipt);
    assert.equal(marketRestored.tradeMarkets[cities[1].settlementId].stock, stockBeforePurchase - 1,
        'receipt replay after pause is idempotent');

    for (let x = 10; x <= 18; x++) {
        Object.assign(session.engine.grid[30][x], { exists: true, crystalState: CELL_TYPE.EMPTY,
            terrainElevation: 0.4, terrainMoveCost: 1 });
    }
    cities[1].coord = { gx: 18, gy: 30 };
    cities[1].ringId = 'ring_beta';
    assert.equal(canSpawnCaravan(session), false, 'a town on each side is not a cross-ring route');
    session.secretBetaTunnel = { discovered: true, outerEntrance: { gx: 10, gy: 30 }, innerEntrance: { gx: 15, gy: 30 } };
    assert.equal(canSpawnCaravan(session), true, 'both tunnel entrances and the connecting path must be traversable');
    session.engine.grid[30][13].exists = false;
    assert.equal(canSpawnCaravan(session), false, 'a discovered but broken tunnel is not a trade route');
    session.engine.grid[30][13].exists = true;
    assert.equal(canSpawnCaravan(session), true, 'reopening the actual route restores trade eligibility');
    const corner = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    corner.settlements[1].coord = { gx: 7, gy: 31 };
    corner.settlements[1].ringId = 'ring_outer';
    for (const row of corner.engine.grid) for (const cell of row) cell.exists = false;
    for (const coord of [corner.settlements[0].coord, corner.settlements[1].coord]) {
        Object.assign(corner.engine.grid[coord.gy][coord.gx], { exists: true, crystalState: CELL_TYPE.EMPTY, terrainElevation: 0.4 });
    }
    assert.equal(canSpawnCaravan(corner), false, 'a diagonal point contact is not a passable road');
    for (const coord of [{ gx: 7, gy: 30 }, { gx: 6, gy: 31 }]) {
        Object.assign(corner.engine.grid[coord.gy][coord.gx], { exists: true, crystalState: CELL_TYPE.EMPTY, terrainElevation: 0.4 });
    }
    assert.equal(canSpawnCaravan(corner), true, 'a physically open diagonal passage restores the route');
    cities[1].coord = { gx: 9, gy: 30 };
    cities[1].ringId = 'ring_outer';
    session.secretBetaTunnel.discovered = false;

    const breach = { gx: 7, gy: 30 };
    session.playerCoord = { ...breach };
    session.tuningKeyNoiseField.set('7,30', { intensity: 1, remainingTicks: 4 });
    assert.ok(openAlphaBreach(session, breach).ok);
    recordMarchBreachTraffic(session, [breach], [{ id: 'elsewhere', hp: 20, enemyElement: 'alpha_resonant',
        worldCoord: { gx: 9, gy: 30 } }], breach);
    assert.equal(session.breachCells.get('7,30').followers.length, 0, 'a different world cell cannot cross this opening');
    const sealedFirst = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    sealedFirst.playerCoord = { gx: 6, gy: 30 };
    assert.ok(sealAlphaBreach(sealedFirst, breach).ok);
    const blockedMarch = new ContinuousMarchEngine({ session: sealedFirst, routeCoords: [breach], seed: 'blocked-follow' });
    blockedMarch.enemies.push({ id: 'late-on-board', hp: 20, row: 0, col: 1, enemyElement: 'alpha_resonant' });
    const blockedStep = blockedMarch.executeTurnMarchStep();
    assert.equal(blockedStep.brakeReason, 'sealed_breach');
    assert.equal(blockedStep.finalRows, 0);
    assert.equal(sealedFirst.breachCells.get('7,30').followers.length, 0);
    const clearedWorld = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    const clearedMarch = new ContinuousMarchEngine({ session: clearedWorld,
        routeCoords: [breach, { gx: 8, gy: 30 }, cities[1].coord], seed: 'cleared-follow' });
    clearedMarch.enemies.push({ id: 'cleared-on-board', hp: 0, row: 0, col: 1, enemyElement: 'alpha_resonant' });
    for (let turn = 0; turn < 20 && clearedMarch.mode !== 'settlement_town'; turn++) {
        clearedMarch.enemies = [];
        clearedMarch.executeTurnMarchStep({ overkillBonus: 2 });
    }
    assert.equal(clearedMarch.mode, 'settlement_town');
    assert.equal(clearedWorld.breachCells.get('7,30').followers.length, 0);
    assert.equal(clearedWorld.settlements.find(city => city.settlementId === cities[1].settlementId)?.isUnderSiege, false);
    const march = new ContinuousMarchEngine({ session, routeCoords: [breach, { gx: 8, gy: 30 }, cities[1].coord], seed: 'm1a-follow' });
    march.enemies.push({ id: 'alpha-before-seal', hp: 20, row: 0, col: 1, enemyElement: 'alpha_resonant' });
    march.executeTurnMarchStep();
    assert.ok(session.breachCells.get('7,30').followers.some(follower => follower.id === 'alpha-before-seal'));
    assert.ok(sealAlphaBreach(session, breach).ok);
    const lateEnemy = { id: 'alpha-after-seal', hp: 20, row: 0, col: 2,
        enemyElement: 'alpha_resonant', worldCoord: { ...breach } };
    recordMarchBreachTraffic(session, [breach], [lateEnemy], breach);
    assert.equal(session.breachCells.get('7,30').followers.some(follower => follower.id === 'alpha-after-seal'), false);
    for (let turn = 0; turn < 20 && !session.breachCells.get('7,30').followers[0].reachedSettlementId; turn++) {
        march.enemies = [];
        march.executeTurnMarchStep({ overkillBonus: 2 });
    }
    const arrivedCity = session.settlements.find(city => city.settlementId === cities[1].settlementId);
    assert.equal(arrivedCity?.isUnderSiege, true);
    assert.deepEqual(session.playerCoord, arrivedCity.coord);
    assert.ok(march.enemies.some(enemy => enemy.id === 'alpha-before-seal' && enemy.hp > 0),
        'the surviving follower returns to the real city battle');
    const follower = session.breachCells.get('7,30').followers.find(item => item.id === 'alpha-before-seal');
    assert.ok(Number.isInteger(follower.crossedAtTick) && Number.isInteger(follower.reachedAtTick));
    assert.ok(Number.isInteger(follower.witnessedAtTick));
    const history = session.breachCells.get('7,30').history;
    assert.deepEqual(history.map(event => event.action), ['open', 'cross', 'seal', 'arrive', 'witness']);
    assert.ok(follower.crossedOrder < history.findIndex(event => event.action === 'seal')
        && follower.reachedOrder > history.findIndex(event => event.action === 'seal'));
    assert.equal(session.legends.some(legend => legend.type === 'TUNING_KEY_DOOMBRINGER'), false,
        'witnessing is not automatic blame while the player can still defend');
    const defended = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    assert.equal(executeTownAction(defended, cities[1].settlementId, 'joint_defense_victory').reason, 'attackers_remain');
    recordMarchBreachTraffic(defended, [], [], cities[1].coord);
    assert.ok(executeTownAction(defended, cities[1].settlementId, 'joint_defense_victory').ok);
    recordMarchBreachTraffic(defended, [], [], breach);
    assert.equal(defended.legends.some(legend => legend.type === 'TUNING_KEY_DOOMBRINGER'), false,
        'a successful defender must not be blamed for the same tuning key');
    const sourceSave = JSON.parse(JSON.stringify(serializeCampaignSession(session)));
    const mapViewed = deserializeCampaignSession(sourceSave);
    const mapNotViewed = deserializeCampaignSession(sourceSave);
    for (let i = 0; i < 10; i++) projectWorldCellRecord(mapViewed, cities[1].coord.gx, cities[1].coord.gy);
    recordMarchBreachTraffic(mapViewed, [], march.enemies, breach);
    recordMarchBreachTraffic(mapNotViewed, [], march.enemies, breach);
    const left = serializeCampaignSession(mapViewed);
    const right = serializeCampaignSession(mapNotViewed);
    delete left.savedAtIso;
    delete right.savedAtIso;
    assert.deepEqual(left, right, 'viewing the map must not change the following route outcome');
    recordMarchBreachTraffic(session, [], march.enemies, breach);
    assert.ok(session.legends.some(legend => legend.type === 'TUNING_KEY_DOOMBRINGER'
        && legend.sourceSettlementId === cities[1].settlementId));
    passed++;
    console.log('[PASS] M1.A route-dependent stock, pricing, delivery/replay and timed pre-seal followers');
}

// Original UIDs stay distinct from upgrades and newly built player facilities.
{
    const session = createCampaignWorldSession({ seed: 'm1a-facility-ledger' });
    const originals = session.facilities.filter(f => f.origin === 'year0_canon');
    const ids = originals.map(f => f.uid).sort();
    const quota = {};
    for (const facility of originals) (quota[facility.facilityId] ??= []).push(facility.uid);
    assert.equal(ids.length, 48);
    assert.equal(new Set(ids).size, 48);
    assert.equal(Object.keys(quota).length, 9);
    const anchor = originals.find(f => f.uid === 'Y0-SIPHON-01');
    const anchorCoord = { ...anchor.coord };
    assert.ok(upgradeFacility(session, 'Y0-ANVIL-01', 2).ok);
    const built = buildOrAssembleFacility(session, 'fac_fractionator', { byEliteKill: true });
    assert.ok(built.ok);
    for (const years of [70, 150]) handlePlayerDeathAndReincarnate(session, years);
    const restored = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
    assert.deepEqual(restored.facilities.filter(f => f.origin === 'year0_canon').map(f => f.uid).sort(), ids);
    assert.deepEqual(restored.facilities.find(f => f.uid === anchor.uid).coord, anchorCoord);
    assert.equal(restored.facilities.find(f => f.uid === 'Y0-ANVIL-01').hasPlayerUpgradeHistory, true);
    assert.equal(restored.facilities.find(f => f.uid === built.uid).origin, 'player_legacy');
    console.log('M1A_FACTORY_UIDS', JSON.stringify(quota));
    passed++;
    console.log('[PASS] M1.A 48 original UIDs, anchored facility, upgrade history and player legacy survive 70 + 150 years');
}

// The stability window is 600 ticks, after the first geology/weather transition.
{
    const sampleWorld = session => {
        const counts = countAlphaCells(session.engine);
        const rings = { ring_core: 0, ring_beta: 0, ring_alpha: 0, ring_outer: 0, ring_coast: 0 };
        for (const row of session.engine.grid) for (const cell of row) {
            if (cell.exists && cell.crystalState === CELL_TYPE.ALPHA && !cell.dormantTicks) {
                rings[classifyRingId(cell.x, cell.y)]++;
            }
        }
        const pressurePoints = { ring_core: [30, 30], ring_beta: [30, 20], ring_alpha: [47, 30],
            ring_outer: [7, 30], ring_coast: [53, 30] };
        const pressure = Object.fromEntries(Object.entries(pressurePoints).map(([ring, [x, y]]) =>
            [ring, projectWorldCellRecord(session, x, y).ecology.threatLevel]));
        return { tick: session.engine.timeStep, active: counts.activeAlphaCells,
            dormant: counts.dormantAlphaCells, rings, pressure };
    };
    for (const seed of ['m1a-01', 'm1a-02', 'm1a-03', 'm1a-04', 'm1a-05', 'm1a-06']) {
        const session = createCampaignWorldSession({ seed });
        const ref = session.alphaNetworkRef.refAlphaCells;
        const baseline = deserializeCampaignSession(JSON.parse(JSON.stringify(serializeCampaignSession(session))));
        baseline.engine.params = { ...baseline.engine.params, alphaMantleVentPeriod: 0 };
        const samples = [];
        const baselineSamples = [];
        for (let elapsed = 0; elapsed <= 1200; elapsed++) {
            if (elapsed % 40 === 0) {
                samples.push(sampleWorld(session));
                if (elapsed <= 600) baselineSamples.push(sampleWorld(baseline));
            }
            if (elapsed < 1200) stepWorldMicroTick(session);
            if (elapsed < 600) stepWorldMicroTick(baseline);
        }
        const window = samples.filter(sample => sample.tick >= 800);
        const active = window.map(sample => sample.active);
        const dormant = window.map(sample => sample.dormant);
        const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
        const baselineActive = baselineSamples.map(sample => sample.active);
        const baselineResult = { seed, ref, window: '200–800', samples: baselineSamples,
            meanActive: mean(baselineActive), minActive: Math.min(...baselineActive), maxActive: Math.max(...baselineActive),
            meanDormant: mean(baselineSamples.map(sample => sample.dormant)),
            maxDormant: Math.max(...baselineSamples.map(sample => sample.dormant)),
            meanByRing: Object.fromEntries(Object.keys(baselineSamples[0].rings)
                .map(ring => [ring, mean(baselineSamples.map(sample => sample.rings[ring]))])),
            samplePressureByRing: Object.fromEntries(Object.keys(baselineSamples[0].pressure)
                .map(ring => [ring, mean(baselineSamples.map(sample => sample.pressure[ring]))])) };
        console.log('M1A_D01_BASELINE', JSON.stringify(baselineResult));
        assert.ok(baselineResult.meanActive > 240, `${seed}: the unadjusted source coupling must be measured`);
        const result = { seed, ref, start: samples[0], transition: samples.filter(s => s.tick >= 400 && s.tick < 800),
            stableSamples: window,
            window: '800–1400', samples: window.length, meanActive: mean(active), minActive: Math.min(...active),
            maxActive: Math.max(...active), meanDormant: mean(dormant), maxDormant: Math.max(...dormant),
            meanByRing: Object.fromEntries(Object.keys(window[0].rings).map(ring => [ring, mean(window.map(s => s.rings[ring]))])),
            samplePressureByRing: Object.fromEntries(Object.keys(window[0].pressure)
                .map(ring => [ring, mean(window.map(s => s.pressure[ring]))])) };
        console.log('M1A_D01', JSON.stringify(result));
        assert.ok(result.meanActive >= 50 && result.meanActive <= 240, seed);
        for (const sample of window) {
            for (const pressure of Object.values(sample.pressure)) assert.ok(pressure >= 0 && pressure <= 10);
            assert.ok(sample.pressure.ring_core > sample.pressure.ring_outer, 'core pressure remains above outer pressure');
            assert.ok(sample.pressure.ring_beta > sample.pressure.ring_outer, 'inner pressure remains above outer pressure');
            assert.ok(sample.pressure.ring_alpha > sample.pressure.ring_outer, 'Alpha belt pressure remains above outer pressure');
        }
        assert.equal(session.alphaNetworkRef.refAlphaCells, ref, 'A_ref must remain the actual opening reference');
    }
    passed++;
    console.log('[PASS] M1.A D-01 six-seed geology/weather window and unchanged opening reference');
}

console.log(`\nALL WP-1 ACCEPTANCE CHECKS PASSED (${passed}/10).`);
