import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { RUNE_DB, RUNEWORD_DB, RUNE_COLUMN_INDICES } from '../src/rune_config.js';
import { calcRuneColumnBonusesForBullet, evaluateRuneGridByColumns, parseRuneGrid } from '../src/rune_system.js';
import { formatDisclosedOddsRows, getUnifiedPoolOdds, rollUnifiedAttrAndRarity } from '../src/data/unified_loot_pool.js';
import { readRunEconomy } from '../src/data/run_economy_config.js';
import {
    getRuneForgePrice, getRuneForgeCount, createRuneForgeSession, igniteRuneForge,
    rollForgedRune, strikeRuneAnvil, getRuneEntryValue, claimForgedRune, clearRuneForgeOffer,
} from '../src/combat/rune_forging.js';
import { rerollForgedRune } from '../src/ui/rune_anvil_ui.js';

const blank = () => Array(9).fill(null);
const neutral = calcRuneColumnBonusesForBullet();
const universal = ['damageMult', 'shieldIgnore', 'critChanceBonus', 'executePct', 'fragOnKill'];
const affinity = ['affinityBonusMult', 'burnThresholdDelta', 'pierceDecayReduction', 'bounceBonus', 'scatterBonus', 'venomDotMult'];
const tiers = ['common', 'rare', 'epic', 'legendary'];

test('three immutable columns, each cell affects only its own bullet', () => {
    assert.deepEqual(RUNE_COLUMN_INDICES, [[0, 3, 6], [1, 4, 7], [2, 5, 8]]);
    assert.ok(Object.isFrozen(RUNE_COLUMN_INDICES) && RUNE_COLUMN_INDICES.every(Object.isFrozen));
    for (let i = 0; i < 9; i++) {
        const grid = blank();
        grid[i] = 'rune_pyro_1';
        const view = evaluateRuneGridByColumns(grid);
        assert.deepEqual(view.activeCells, new Set([i]));
        assert.equal(view.columns[i % 3].runes[0].cellIndex, i);
        for (const slot of [-1, 0, 1, 2, 3]) {
            const result = calcRuneColumnBonusesForBullet(grid, slot);
            if (slot === i % 3) assert.ok(result.damageMult > 1);
            else assert.deepEqual(result, neutral);
        }
    }
    assert.deepEqual(calcRuneColumnBonusesForBullet(['bad_id']), neutral);
});

test('every rune has an immediate effect and gates resonance on positive native layers only', () => {
    assert.ok(RUNE_DB.length > 0);
    for (const def of RUNE_DB) {
        const rune = Object.freeze({ id: def.id, level: 2 });
        const grid = Object.freeze([rune]);
        const foreign = def.element === 'laser' ? 'scatter' : 'laser';
        const recipe = Object.freeze({ damage: 12, [foreign]: 9, [def.element]: 0 });
        const off = calcRuneColumnBonusesForBullet(grid, 0, recipe);
        assert.ok(universal.some(key => off[key] > neutral[key]), def.id);
        assert.equal(off.affinityMatched, false);
        for (const key of affinity) assert.equal(off[key], neutral[key], def.id);
        const native = Object.freeze({ ...recipe, [def.element]: 1 });
        const on = calcRuneColumnBonusesForBullet(grid, 0, native);
        assert.equal(on.affinityMatched, true);
        assert.ok(affinity.some(key => on[key] !== neutral[key]), def.id);
        assert.equal(on.activeBadges[0].matched, true);
        for (const key of universal) assert.equal(on[key], off[key]);
        assert.deepEqual(native, { damage: 12, [foreign]: 9, [def.element]: 1 });
        assert.ok(!Object.hasOwn(on, def.element));
    }
});

test('mixed columns never create laser or scatter, even when another rune resonates', () => {
    const grid = blank();
    grid[0] = 'rune_laser_1';
    grid[3] = 'rune_scatter_1';
    grid[6] = 'rune_pyro_1';
    const shot = { pyro: 2, damage: 4 };
    const result = calcRuneColumnBonusesForBullet(grid, 0, shot);
    assert.ok(result.burnThresholdDelta < 0);
    assert.equal(result.scatterBonus, 0);
    assert.equal(result.affinityBonusMult, 1);
    assert.deepEqual(shot, { pyro: 2, damage: 4 });
    assert.ok(calcRuneColumnBonusesForBullet(grid, 0, { scatter: 1 }).scatterBonus > 0);
});

test('cross-column paths use the spell formula without counting the vertical axis', () => {
    const grid = blank();
    const word = RUNEWORD_DB.find(item => item.id === 'runeword_meltdown');
    for (const i of [1, 3, 5, 7, 0, 8]) grid[i] = word.pattern[0];
    grid[4] = { id: word.pattern[1], level: 1 };
    const view = evaluateRuneGridByColumns(grid);
    const combo = view.crossCombos.find(item => item.id === word.id);
    assert.deepEqual(combo.paths, [[3, 4, 5], [0, 4, 8]]);
    assert.equal(combo.level, 2);
    assert.equal(parseRuneGrid(grid, [word]).activatedRunewords[0].level, 3);
    grid[4] = null;
    assert.deepEqual(evaluateRuneGridByColumns(grid).crossCombos, []);
});

test('outer rows link the three bullets without falsely activating centre-based spells', () => {
    const word = RUNEWORD_DB.find(item => item.id === 'runeword_frost_nova');
    const grid = [...word.pattern, null, null, null, ...word.pattern.slice().reverse()];
    const { crossCombos } = evaluateRuneGridByColumns(grid);
    assert.deepEqual(crossCombos.map(combo => combo.paths), [[[0, 1, 2], [6, 7, 8]]]);
    assert.equal(parseRuneGrid(grid, RUNEWORD_DB).activatedRunewords.length, 0);
});

test('disclosed percentages equal the real draw at every percentile, including sparse rune rarities', () => {
    assert.deepEqual(getUnifiedPoolOdds().rarities, { common: 48, rare: 34, epic: 14, legendary: 4 });
    for (const ownedRelics of [[], ['mirror_magazine'], ['fate_reroll_token'], ['mirror_magazine', 'fate_reroll_token', 'pyro_stone']]) {
        const game = { ownedRelics };
        const odds = getUnifiedPoolOdds(game);
        assert.equal(odds.transcendentChance, 0);
        assert.equal(Object.values(odds.rarities).reduce((a, b) => a + b, 0), 100);
        const rows = formatDisclosedOddsRows(game);
        assert.equal(rows.find(row => row.label === '超凡').pctText, '0%');
        const counts = Object.fromEntries(tiers.map(key => [key, 0]));
        for (let n = 0; n < 100; n++) {
            const rng = () => (n + 0.5) / 100;
            const roll = rollUnifiedAttrAndRarity(game, rng);
            assert.ok(odds.attrWeights[roll.attr] > 0);
            counts[roll.rarity]++;
            for (const tier of ['T0', 'T1', 'T2']) {
                const rune = rollForgedRune(tier, { scatter: 1000 }, null, rng, { game });
                assert.equal(rune.rarity, roll.rarity);
                assert.equal(RUNE_DB.find(def => def.id === rune.id).rarity, roll.rarity);
            }
        }
        assert.deepEqual(counts, odds.rarities);
        for (const tier of tiers) assert.equal(rows.find(row => row.key === tier).pctText, counts[tier] + '%');
    }
});

test('relic shifts and affinity affect eligible draws without stacking duplicate relic IDs', () => {
    const game = { ownedRelics: ['mirror_magazine', 'mirror_magazine', 'pyro_stone'] };
    const odds = getUnifiedPoolOdds(game);
    assert.equal(odds.rarities.common, 42);
    assert.ok(odds.rarities.legendary > 4);
    assert.ok(odds.attrWeights.pyro > getUnifiedPoolOdds().attrWeights.pyro);
    assert.equal(rollForgedRune('T0', {}, null, () => 0.4, { game }).element, 'pyro');
    assert.notEqual(rollForgedRune('T0', {}, null, () => 0.4).element, 'pyro');
    assert.equal(rollUnifiedAttrAndRarity(game, () => 1).rarity, 'legendary');
    assert.equal(formatDisclosedOddsRows(game)[0].bonusText, '-6%');
});

test('a real hammer strike uses the game pool; overforging never adds a fifth tier', () => {
    const game = { runFragments: 20, ownedRelics: ['mirror_magazine'] };
    const session = createRuneForgeSession();
    assert.ok(igniteRuneForge(session, game).ok);
    strikeRuneAnvil(session, session.sweetSpot.center, { rng: () => 0.45 });
    assert.equal(session.currentRune.rarity, 'rare');
    for (const def of RUNE_DB) {
        for (const level of [1, 2, 3]) {
            const prev = { ...def, level };
            for (const tier of ['T1', 'T2', 'T3', 'T4']) {
                const next = rollForgedRune(tier, {}, prev, () => 0.99, { game });
                assert.ok(tiers.includes(next.rarity));
                assert.ok(getRuneEntryValue(next) > getRuneEntryValue(prev) || getRuneEntryValue(prev) === 220);
            }
        }
    }
});

test('20 / 40 / 80 / 160 / 160 across sessions and restored checkpoints, reset on new round', () => {
    const prices = [20, 40, 80, 160, 160];
    assert.deepEqual(prices.map((_, i) => getRuneForgePrice(i)), prices);
    assert.equal(getRuneForgePrice(-2), 20);
    assert.equal(getRuneForgePrice(1.9), 40);
    let game = { round: 3, runFragments: 600 };
    for (const price of prices) {
        const session = createRuneForgeSession({ game });
        const before = game.runFragments;
        assert.equal(session.fuelCost, price);
        assert.ok(igniteRuneForge(session, game).ok);
        assert.equal(igniteRuneForge(session, game).ok, false);
        assert.equal(game.runFragments, before - price);
        game = { round: 3, runFragments: game.runFragments, ...readRunEconomy(game) };
    }
    game.round++;
    assert.equal(createRuneForgeSession({ game }).fuelCost, 20);
});

test('failed or insufficient spends do not advance price; free workshop fuel covers only the first generation', () => {
    const game = { round: 1, runFragments: 19 };
    const session = createRuneForgeSession({ game });
    assert.equal(igniteRuneForge(session, game).reason, 'empty_furnace');
    assert.equal(getRuneForgeCount(game), 0);
    assert.ok(igniteRuneForge(session, game, { freeWorkshopFuel: true }).ok);
    assert.equal(game.runFragments, 19);
    const next = createRuneForgeSession();
    assert.equal(igniteRuneForge(next, game, { freeWorkshopFuel: true }).required, 40);
    game.runFragments = 40;
    game.sys_saveRunState = () => false;
    assert.equal(igniteRuneForge(next, game).reason, 'save_failed');
    assert.equal(game.runFragments, 40);
    assert.equal(getRuneForgeCount(game), 1);
    assert.equal(next.phase, 'prepare');
});

test('paid reroll shares the round counter, keeps grade, rolls back on rejected save and clears only the offer', () => {
    const game = { round: 2, runFragments: 200, sys_saveRunState: () => true };
    const session = createRuneForgeSession();
    assert.ok(igniteRuneForge(session, game).ok);
    strikeRuneAnvil(session, session.sweetSpot.center, { rng: () => 0.8 });
    session.phase = 'finalized';
    const original = session.currentRune;
    game.sys_saveRunState = () => false;
    assert.equal(rerollForgedRune(game, session), false);
    assert.equal(session.currentRune, original);
    assert.equal(game.runFragments, 180);
    game.sys_saveRunState = () => true;
    assert.ok(rerollForgedRune(game, session, () => 0.2));
    assert.equal(game.runFragments, 140);
    assert.notEqual(session.currentRune.id, original.id);
    assert.equal(session.currentRune.rarity, original.rarity);
    assert.equal(session.currentRune.level, original.level);
    assert.ok(claimForgedRune(session, game).ok);
    clearRuneForgeOffer(game);
    assert.equal(game._paidRuneOffer.currentRune, undefined);
    assert.equal(createRuneForgeSession({ game }).fuelCost, 80);
});

test('launcher and anvil consume the data model and expose disclosure without native popups', () => {
    const read = name => readFileSync(new URL('../src/ui/' + name + '.js', import.meta.url), 'utf8');
    const launcher = read('rune_launcher');
    const anvil = read('rune_anvil_ui');
    assert.match(launcher, /renderColumnBoard\(this\)/);
    assert.match(launcher, /calcRuneColumnBonusesForBullet\(game.runeGrid, slotIndex, recipe\)/);
    assert.match(launcher, /rune-cross-combos/);
    assert.match(anvil, /formatDisclosedOddsRows\(game\)/);
    assert.match(anvil, /概率公示/);
    assert.match(anvil, /--pwa-safe-top/);
    assert.doesNotMatch(anvil, /<(dialog|select)\b|\p{Extended_Pictographic}/u);
});
