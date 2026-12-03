import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

const root = new URL('../../../../../', import.meta.url);
const src = file => import(new URL(`src/${file}.js`, root));
const context = new Proxy({}, {
    get: (_target, property) => property === 'measureText'
        ? text => ({ width: String(text).length * 8 })
        : () => ({ addColorStop() {} }),
});
const element = () => ({
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {}, remove() {}, setAttribute() {},
    getContext() { return context; },
});
globalThis.OffscreenCanvas = class { getContext() { return context; } };
globalThis.HTMLCanvasElement = class {};
globalThis.Image = class {};
globalThis.document = { body: element(), getElementById: element, createElement: element };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };

const [
    { Game }, { combat_system }, { spawn_system }, { game_system },
    { calc_utils }, { CONFIG }, { Enemy }, { Projectile }, { Vec2 },
    { eventBus, EVENT_TYPES }, { RUNEWORD_DB },
] = await Promise.all([
    src('core'), src('combat_system'), src('spawn_system'), src('game_system'),
    src('calc_utils'), src('config'), src('entities/enemy'), src('entities/projectile'),
    src('utils/math_utils'), src('event_bus'), src('rune_config'),
]);

const frost = RUNEWORD_DB.find(rule => rule.effectId === 'frost_nova');
const bloodthirst = RUNEWORD_DB.find(rule => rule.effectId === 'bloodthirst_growth');
const selectedEventTypes = [
    EVENT_TYPES.COMBAT_DAMAGE_DEALT, EVENT_TYPES.COMBAT_ENEMY_KILLED,
    EVENT_TYPES.ROUND_START_REWARD_QUEUED, EVENT_TYPES.BOSS_DEFEATED,
].filter(Boolean);

function bindMethods(game, system) {
    for (const [name, value] of Object.entries(system)) {
        if (typeof value === 'function') game[name] = value.bind(game);
    }
}

function makeGame() {
    const game = Object.assign(Object.create(Game.prototype), {
        eventBus, round: 5, width: 1000, height: 900, phase: 'combat',
        perfQualityLevel: 'low', enemies: [], ownedRelics: [],
        runeGrid: [], runeInventory: [], runeLootItems: [], pendingRoundStartRewards: [],
        runKillCount: 0, runewordKillCount: 0, runDamageTotal: 0, runFragments: 0,
        runRuneFragmentsGained: 0, bossDefeatedLog: [],
        score: 0, scoreMultiplier: 1,
        _lastBossSpawnRound: 5, _bossSpawnCount: 1, _nextBossRound: 5,
        postBossMultiplier: 1, postBossSurgeRoundsLeft: 0, postBossRoundsLeft: 0,
        activeRunewordEffects: {
            frost_nova: { params: frost.baseParams },
            bloodthirst_growth: { params: bloodthirst.baseParams },
        },
        currentShotDamage: 0, currentShotDamageByAttr: {}, frameDamageAccumulator: 0,
        roundDamage: 0, shotDamageMap: new Map(), activeElementResonances: {},
        skillCharge: 0, skillChargeTemp: 0, skillPoints: 0,
    });
    for (const system of [combat_system, spawn_system, game_system, calc_utils]) {
        bindMethods(game, system);
    }
    // Isolate browser presentation and persistence. Business and event listeners remain real.
    Object.assign(game, {
        ui_initEventListeners() {}, hud_initEventListeners() {}, tutorial_checkAndStart() {},
        ui_updateMultiplierUI() {}, ui_updateRoundDamage() {}, ui_updateRunShopScheduleUI() {},
        spawn_createParticle() {}, spawn_pushParticleWithLimit() {}, spawn_createShockwave() {},
        spawn_createFloatingText() {}, spawn_createImpactBlast() {}, triggerScreenShake() {},
        _triggerDeathFX() {}, sys_saveRunState() {},
    });
    game._setupEventListeners();
    return game;
}

function getEnemy(type, x, y, hp, maxHp, id) {
    const enemy = new Enemy(x, y, type === 'boss' ? 95 : 24, 24, hp, maxHp, type, []);
    enemy.fixtureId = id;
    if (type === 'boss') {
        enemy.bossType = 'ignis';
        enemy.bossConfig = CONFIG.balance.bossConfigs.ignis;
        enemy.bossName = enemy.bossConfig.name || 'Ignis';
        enemy.isBigBoss = false;
    }
    return enemy;
}

function run(type, route) {
    eventBus.removeAllListeners();
    const game = globalThis.game = makeGame();
    const events = [];
    for (const name of selectedEventTypes) {
        eventBus.on(name, payload => {
            events.push({
                name, enemy: payload.enemy?.fixtureId || payload.boss?.fixtureId,
                amount: payload.damage ?? payload.amount, killed: payload.killed,
                shotId: payload.shotId, reward: payload.reward?.type, pendingCount: payload.pendingCount,
                bossId: payload.bossId,
            });
        });
    }
    const anchors = [110, 270, 430, 590, 750].map((x, index) =>
        getEnemy('normal', x, 140, 500, 500, `anchor-${index + 1}`));
    const target = getEnemy(type, 805, 140, 8, 120, 'target');
    if (type === 'normal') target.rewardType = 'relic';
    game.enemies.push(...anchors, target);
    game.spawnedEnemiesInRound = game.enemies.length;

    const projectile = new Projectile(0, 140, new Vec2(8, 0), { damage: 35, bounce: 5 }, false, 'fixture-shot');
    const contacts = [];
    const novaCalls = [];
    const triggerFrost = game.combat_triggerFrostNova;
    game.combat_triggerFrostNova = (center, config, params, probability, depth) => {
        const call = {
            center: { x: center.x, y: center.y }, radius: params.radius, distance: center.dist(target.pos),
            depth, bounceCount: projectile._frostNovaBounceCount, targetHpBefore: target.hp,
            requestedDamage: Math.floor(config.damage * params.damageRatio),
        };
        novaCalls.push(call);
        triggerFrost(center, config, params, probability, depth);
        call.targetHpAfter = target.hp;
    };

    const initial = { hp: target.hp, active: target.active, relicMark: target.rewardType || null };
    const originals = { random: Math.random, log: console.log };
    const logs = [];
    // 0.06 suppresses the first nova chain at -10 temperature. For normal
    // rune drops the fixture marks a rune-bearing target for determinism.
    if (type === 'normal') target.affixes.push('runeBearer');
    Math.random = () => 0.06;
    console.log = (...args) => logs.push(args.map(item => String(item)).join(' '));
    try {
        if (route === 'projectile') {
            projectile.pos.x = target.pos.x - target.width / 2 - 1;
            projectile._handleCollision(target, game.enemies, () => {});
            contacts.push({ id: target.fixtureId, hpAfter: target.hp, bounceCount: projectile._frostNovaBounceCount || 0 });
        } else {
            for (const anchor of anchors) {
                projectile.pos.x = anchor.pos.x - anchor.width / 2 - 1;
                projectile.pos.y = anchor.pos.y;
                projectile.vel = new Vec2(8, 0);
                projectile._handleCollision(anchor, game.enemies, () => {});
                contacts.push({
                    id: anchor.fixtureId, hpAfter: anchor.hp, targetHpAfter: target.hp,
                    bounceCount: projectile._frostNovaBounceCount || 0,
                });
            }
        }
    } finally {
        Math.random = originals.random;
        console.log = originals.log;
    }

    return {
        type, route, initial, contacts, novaCalls, events, logs,
        after: {
            hp: target.hp, active: target.active, temp: target.temp,
            score: game.score, scoreMultiplier: game.scoreMultiplier,
            runRuneFragmentsGained: game.runRuneFragmentsGained,
            runKillCount: game.runKillCount, runewordKillCount: game.runewordKillCount,
            runDamageTotal: game.runDamageTotal,
            runeLootItems: game.runeLootItems.map(item => ({ runeId: item.runeId, level: item.level, sourceAffix: item.sourceAffix })),
            pendingRoundStartRewards: game.pendingRoundStartRewards,
            fieldLootItems: (game.fieldLootItems || []).length,
            bossDefeatedLog: game.bossDefeatedLog,
            postBossMultiplier: game.postBossMultiplier,
            postBossSurgeRoundsLeft: game.postBossSurgeRoundsLeft,
            nextBossRound: game._nextBossRound,
            nextBossDueAtRound12: type === 'boss' ? game.spawn_checkBossRoundFor(12).shouldSpawn : null,
        },
    };
}

const expectFixed = process.argv.includes('--expect-fixed');
const cases = ['normal', 'boss'].flatMap(type => ['projectile', 'frost_nova'].map(route => run(type, route)));
writeFileSync(new URL(expectFixed ? 'raw-fixed.json' : 'raw.json', import.meta.url), JSON.stringify({
    runtime: process.version, parameters: frost.baseParams, cases,
}, null, 2) + '\n');
for (const [direct, nova] of [[cases[0], cases[1]], [cases[2], cases[3]]]) {
    assert.equal(direct.after.active, false, `${direct.type} projectile must be lethal`);
    assert.equal(nova.after.active, false, `${nova.type} nova must be lethal`);
    assert.equal(nova.novaCalls.length, 1);
    assert.equal(nova.novaCalls[0].bounceCount, 5);
    assert.equal(nova.novaCalls[0].targetHpBefore, nova.initial.hp);
    assert(nova.novaCalls[0].targetHpAfter <= 0);
    assert(nova.contacts.slice(0, 4).every(contact => contact.targetHpAfter === nova.initial.hp));
    assert(nova.contacts.every(contact => contact.id !== 'target' && contact.hpAfter > 0));
    assert.equal(direct.after.score, nova.after.score);
    assert.equal(direct.after.runRuneFragmentsGained, nova.after.runRuneFragmentsGained);
    assert.equal(direct.after.runKillCount, 1);
    assert.equal(nova.after.runKillCount, expectFixed ? 1 : 0);
    assert.equal(direct.after.runewordKillCount, 1);
    assert.equal(nova.after.runewordKillCount, expectFixed ? 1 : 0);
    assert.equal(nova.after.runeLootItems.length, expectFixed ? direct.after.runeLootItems.length : 0);
    assert.equal(direct.events.filter(event => event.name === EVENT_TYPES.COMBAT_ENEMY_KILLED).length, 1);
    assert.equal(nova.events.filter(event => event.name === EVENT_TYPES.COMBAT_ENEMY_KILLED).length, expectFixed ? 1 : 0);
}
assert.equal(cases[0].after.runeLootItems.length, 1);
assert.equal(cases[0].after.pendingRoundStartRewards.length, 1);
assert.equal(cases[1].after.pendingRoundStartRewards.length, expectFixed ? 1 : 0);
assert.equal(cases[0].after.fieldLootItems, 1);
assert.equal(cases[1].after.fieldLootItems, expectFixed ? 1 : 0);
assert.equal(cases[2].after.runeLootItems.length, 3);
assert.equal(cases[2].after.bossDefeatedLog.length, 1);
assert.equal(cases[3].after.bossDefeatedLog.length, expectFixed ? 1 : 0);
assert.equal(cases[2].after.postBossSurgeRoundsLeft, 3);
assert.equal(cases[3].after.postBossSurgeRoundsLeft, expectFixed ? 3 : 0);
assert.equal(cases[2].after.nextBossRound, 12);
assert.equal(cases[3].after.nextBossRound, expectFixed ? 12 : 5);
assert.equal(cases[2].after.nextBossDueAtRound12, true);
assert.equal(cases[3].after.nextBossDueAtRound12, expectFixed);
console.log(expectFixed ? 'Four fixture cases passed settlement parity.' : 'Four fixture cases reproduced the settlement difference.');