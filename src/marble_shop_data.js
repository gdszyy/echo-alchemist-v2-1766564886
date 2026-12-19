export const MARBLE_SHOP_PRICE = 12;
export const MARBLE_SHOP_DRAW_SIZE = 3;

const rarities = [
    {
        id: 'common',
        label: '普通',
        chance: 35,
        choices: [{ type: 'white', effect: '纯净胚珠。研磨时可自由收集钉盘属性。' }],
    },
    {
        id: 'rare',
        label: '稀有',
        chance: 48,
        choices: [
            { type: 'pyro', effect: '自带 1 层火焰，研磨后保留。' },
            { type: 'lightning', effect: '自带 1 层闪电。' },
            { type: 'venom', effect: '自带 1 层剧毒。' },
            { type: 'cryo', effect: '自带 1 层冰霜，研磨后保留。' },
            { type: 'bounce', effect: '自带 1 层弹射。' },
            { type: 'pierce', effect: '自带 1 层穿透。' },
            { type: 'scatter', effect: '自带 1 层散射。' },
        ],
    },
    {
        id: 'epic',
        label: '史诗',
        chance: 14,
        choices: [
            { type: 'explosive', effect: '自带爆破，命中可波及附近敌人。' },
            { type: 'echo', effect: '自带 1 层回响。' },
        ],
    },
    {
        id: 'legendary',
        label: '传奇',
        chance: 3,
        choices: [{ type: 'laser', effect: '自带 1 层激光，发射时形成激光。' }],
    },
];

for (const tier of rarities) {
    tier.choices.forEach(Object.freeze);
    Object.freeze(tier.choices);
    Object.freeze(tier);
}
export const MARBLE_SHOP_RARITIES = Object.freeze(rarities);
export const MARBLE_SHOP_RARITY_BY_ID = Object.freeze(Object.fromEntries(rarities.map(rarity => [rarity.id, rarity])));

function locateRoll(roll) {
    let threshold = 0;
    for (const tier of rarities) {
        if (roll < threshold + tier.chance) return { tier, fraction: (roll - threshold) / tier.chance };
        threshold += tier.chance;
    }
    return { tier: rarities.at(-1), fraction: 0 };
}

export function rollMarbleShopRarity(rng = Math.random) {
    return locateRoll(rng() * 100).tier;
}

export function rollMarbleShopDraw(rng = Math.random) {
    return Array.from({ length: MARBLE_SHOP_DRAW_SIZE }, () => {
        const { tier: rarity, fraction } = locateRoll(rng() * 100);
        // Only rare used a second roll in existing seeded runs. Split the epic
        // interval evenly without advancing the RNG for the next bead.
        const choiceIndex = Math.floor((rarity.id === 'rare' ? rng() : fraction) * rarity.choices.length);
        const choice = rarity.choices[choiceIndex] || rarity.choices[0];
        return { ...choice, rarity: rarity.id };
    });
}

export function isMarbleShopDraw(pack) {
    return pack?.source === 'marble_shop_purchase' && !pack.hasTranscendent && !pack.transcendentForm
        && Array.isArray(pack.marbleTypes) && pack.marbleTypes.length === MARBLE_SHOP_DRAW_SIZE
        && Array.isArray(pack.marbleRarities) && pack.marbleRarities.length === MARBLE_SHOP_DRAW_SIZE
        && Array.from(pack.marbleTypes).every((type, index) =>
            MARBLE_SHOP_RARITY_BY_ID[pack.marbleRarities[index]]?.choices?.some(choice => choice.type === type));
}
