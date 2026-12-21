import assert from 'node:assert/strict';
import { test } from 'node:test';

const accountKey = 'echo_alchemist_save';
const runKey = 'echo_alchemist_run_state';
const storage = new Map();
const noop = () => {};
globalThis.window = globalThis;
globalThis.Image = class {};
globalThis.addEventListener = noop;
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
};
globalThis.document = {
    getElementById: () => null, querySelector: () => null,
    createElement: () => ({ style: {}, getContext: () => ({}) }),
};

const { game_system } = await import('../src/game_system.js');
const { tutorial_system } = await import('../src/tutorial_system.js');
const { FEATURE_TIPS } = await import('../src/ui/progressive_disclosure.js');
const { applyStarterLoadout } = await import('../src/data/starter_loadouts.js');
const { prepareOnboardingGrind } = await import('../src/workshop_flow.js');
const forge = await import('../src/combat/rune_forging.js');

function load(raw) {
    storage.clear();
    if (raw !== undefined) storage.set(accountKey, raw);
    const game = {
        ...game_system, ...tutorial_system, phase: 'meta', round: 1,
        meta_applyUpgrades: noop, ui_updateMetaCurrency: noop,
    };
    game.sys_loadSaveData();
    return game;
}

test('missing, legacy and unreadable saves have distinct write policies', t => {
    assert.equal(load().saveData.onboarding.mode, 'guided');
    assert.equal(load('{"tutorialCompleted":false}').saveData.onboarding.mode, 'veteran');
    const error = t.mock.method(console, 'error', noop);
    const broken = load('{bad');
    assert.equal(error.mock.callCount(), 1);
    assert.notEqual(broken.saveData.onboarding.mode, 'guided');
    assert.equal(broken.sys_saveData(), false);
    assert.equal(storage.get(accountKey), '{bad');
});

const cases = [
    ['heavy', 'bounce', 'rune_bounce_1'],
    // Piercing and scatter tie at two layers. Stack order resolves ties to piercing.
    ['fan', 'pierce', 'rune_pierce_1'],
    ['ignition', 'pyro', 'rune_pyro_1'],
];
for (const [pack, attribute, rune] of cases) {
    test(pack + ': first post-combat result follows the first bullet only once', () => {
        const game = load();
        assert.ok(applyStarterLoadout(game, pack));
        game.onboardingRun = { active: true };
        game.workshopState = { active: true, status: 'launched' };
        game.ammoQueue = [{ damage: 1 }];
        assert.equal(prepareOnboardingGrind(game), false);
        game.round = 2;
        assert.ok(prepareOnboardingGrind(game));
        assert.equal(game.ammoQueue[0][attribute], 1);
        assert.equal(game.workshopState.growthOutcomes[0], 'material_essence');
        game.workshopState = { active: true, status: 'launched' };
        assert.equal(prepareOnboardingGrind(game), false);
    });

    test(pack + ': Kaspar gift cannot stack with fuel or advance the paid counter', () => {
        const game = load();
        assert.ok(applyStarterLoadout(game, pack));
        Object.assign(game, {
            phase: 'combat', round: 3, _runId: pack, runFragments: 0, runeInventory: [],
            onboardingRun: { active: true, runId: pack, r3GiftGranted: true },
            sys_saveRunState({ economyPurchase }) {
                const record = Object.fromEntries(economyPurchase.map(key => [key, this[key]]));
                storage.set(runKey, JSON.stringify(record));
                return true;
            },
        });
        const session = forge.createRuneForgeSession();
        const result = forge.igniteRuneForge(session, game, { isOnboardingGift: true, freeWorkshopFuel: true });
        assert.ok(result.ok && result.isOnboardingGift);
        assert.equal(result.freeWorkshopFuel, false);
        assert.equal(result.fuelPaid, 0);
        forge.strikeRuneAnvil(session, session.sweetSpot.center);
        assert.ok(forge.claimForgedRune(session, game).ok);
        const saved = JSON.parse(storage.get(runKey));
        assert.deepEqual(saved.runeInventory, [{ id: rune, level: 1 }]);
        assert.equal(saved.onboardingRun.r3GiftClaimed, true);
        assert.equal(forge.onboardingGiftRune({ ...game, ...saved }), null);
        assert.equal(forge.igniteRuneForge(forge.createRuneForgeSession(), game, { freeWorkshopFuel: true }).ok, false);
        assert.equal(game.runFragments, 0);
        assert.equal(forge.getRuneForgeCount(game), 0);
        assert.equal(forge.getRuneForgePrice(forge.getRuneForgeCount(game)), 20);
    });
}

test('feature tip data contains no raw emoji', () => {
    assert.ok(Object.keys(FEATURE_TIPS).length);
    assert.doesNotMatch(JSON.stringify(FEATURE_TIPS), /[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3]/u);
});

test('tutorial replay isolates account edits and keeps the live checkpoint', () => {
    const game = load();
    game.saveData.upgrades = { damage: 4 };
    game.metaCurrency = 127;
    assert.ok(game.sys_saveData());
    storage.set(runKey, '{"runId":"in-progress","round":3}');
    const snapshot = () => structuredClone([storage, game.saveData, game.metaCurrency]);
    const before = snapshot();
    game._tutorial_scheduleStart = noop;
    assert.ok(game.tutorial_restartFromHome());
    assert.ok(game._isOnboardingReplay);
    game.saveData.upgrades.damage++;
    game.metaCurrency--;
    assert.equal(game.sys_saveData(), false);
    game.tutorial_end();
    assert.deepEqual(snapshot(), before);
});
