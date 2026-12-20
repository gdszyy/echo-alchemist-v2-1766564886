import { RELIC_DB } from '../config.js';
import { RARITY_DISPLAY } from '../rune_config.js';

const BASE_RARITIES = Object.freeze({ common: 48, rare: 34, epic: 14, legendary: 4 });
const ATTR_WEIGHTS = Object.freeze({
    pyro: 10, cryo: 10, lightning: 10, bounce: 10, pierce: 10,
    scatter: 10, venom: 10, overcharge: 10, echo: 10, laser: 10,
    white: 10, damage: 10, explosive: 10, resonance: 10, rainbow: 10,
    matryoshka: 10, wind: 10, flying_sword: 10, multicast: 10,
});
const RARITY_SHIFTS = {
    mirror_magazine: { common: -6, rare: 3, epic: 2, legendary: 1 },
    fate_reroll_token: { common: -4, rare: 2, epic: 1, legendary: 1 },
};

// Rarity weights are percentage points. Attribute weights are relative to
// the eligible material types (the rune catalogue is sparse by rarity).
export function getUnifiedPoolOdds(game) {
    const rarities = { ...BASE_RARITIES };
    const attrWeights = { ...ATTR_WEIGHTS };
    const relicModifiers = [];
    const owned = new Set(game?.ownedRelics || []);
    for (const relic of RELIC_DB) {
        if (!owned.has(relic.id)) continue;
        const shift = RARITY_SHIFTS[relic.id];
        if (shift) {
            for (const key of Object.keys(rarities)) rarities[key] += shift[key];
            relicModifiers.push({ id: relic.id, label: relic.name, shift: { ...shift } });
        } else if (relic.effect === 'unlock_marble' && Object.hasOwn(attrWeights, relic.marbleType)) {
            attrWeights[relic.marbleType] += relic.boost;
            relicModifiers.push({ id: relic.id, label: relic.name, attr: relic.marbleType, weight: relic.boost });
        }
    }
    return { rarities, attrWeights, relicModifiers, transcendentChance: 0 };
}

function pick(weights, rng) {
    const entries = Object.entries(weights).filter(([, value]) => Number.isFinite(value) && value > 0);
    if (!entries.length) throw new RangeError('Empty loot pool');
    const total = entries.reduce((sum, [, value]) => sum + value, 0);
    let roll = Math.max(0, Math.min(1, rng())) * total;
    for (const [key, weight] of entries) {
        roll -= weight;
        if (roll < 0) return key;
    }
    return entries.at(-1)[0];
}

// A consumer may narrow the four tiers and the available attributes, never add a tier.
export function rollUnifiedAttrAndRarity(game, rng = Math.random, options = {}) {
    const { rarities, attrWeights } = options.odds ?? getUnifiedPoolOdds(game);
    const weights = {};
    for (const key of Object.keys(BASE_RARITIES)) {
        if (!options.allowedRarities || options.allowedRarities.includes(key)) weights[key] = rarities[key];
    }
    const rarity = pick(weights, rng);
    const attrs = options.attributesForRarity?.(rarity, attrWeights) ?? attrWeights;
    return { rarity, attr: pick(attrs, rng) };
}

export function formatDisclosedOddsRows(game) {
    const { rarities, transcendentChance } = getUnifiedPoolOdds(game);
    const rows = Object.entries(rarities).map(([key, pct]) => {
        const bonus = pct - BASE_RARITIES[key];
        return {
            key, label: RARITY_DISPLAY[key].name, pctText: pct + '%',
            bonusText: bonus ? (bonus > 0 ? '+' : '') + bonus + '%' : '',
        };
    });
    rows.push({ key: 'transcendent', label: '超凡', pctText: transcendentChance + '%', bonusText: '' });
    return rows;
}
