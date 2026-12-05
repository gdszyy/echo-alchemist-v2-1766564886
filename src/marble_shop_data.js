export const MARBLE_SHOP_PRICE = 12;
export const MARBLE_SHOP_DRAW_SIZE = 3;

const rarities = [
    {
        id: 'common',
        label: '普通',
        chance: 60,
        choices: [{ type: 'white', effect: '纯净胚珠。研磨时可自由收集钉盘属性。' }],
    },
    {
        id: 'rare',
        label: '稀有',
        chance: 28,
        choices: [
            { type: 'pyro', effect: '自带 1 层火焰，研磨后保留。' },
            { type: 'cryo', effect: '自带 1 层冰霜，研磨后保留。' },
        ],
    },
    {
        id: 'epic',
        label: '史诗',
        chance: 10,
        choices: [{ type: 'explosive', effect: '自带爆破，命中可波及附近敌人。' }],
    },
    {
        id: 'legendary',
        label: '传奇',
        chance: 2,
        choices: [{ type: 'laser', effect: '自带 1 层激光，发射时形成激光。' }],
    },
];

export const MARBLE_SHOP_RARITIES = rarities;
export const MARBLE_SHOP_RARITY_BY_ID = Object.fromEntries(rarities.map(rarity => [rarity.id, rarity]));

export function rollMarbleShopRarity(rng = Math.random) {
    const roll = rng() * 100;
    let threshold = 0;
    return rarities.find(tier => {
        threshold += tier.chance;
        return roll < threshold;
    }) || rarities.at(-1);
}

export function rollMarbleShopDraw(rng = Math.random) {
    return Array.from({ length: MARBLE_SHOP_DRAW_SIZE }, () => {
        const rarity = rollMarbleShopRarity(rng);
        const choiceIndex = rarity.choices.length === 1 ? 0 : Math.floor(rng() * rarity.choices.length);
        const choice = rarity.choices[choiceIndex] || rarity.choices[0];
        return { ...choice, rarity: rarity.id };
    });
}

export function isMarbleShopDraw(pack) {
    return pack?.source === 'marble_shop_purchase'
        && Array.isArray(pack.marbleTypes) && pack.marbleTypes.length === MARBLE_SHOP_DRAW_SIZE
        && Array.isArray(pack.marbleRarities) && pack.marbleRarities.length === MARBLE_SHOP_DRAW_SIZE
        && Array.from(pack.marbleTypes).every((type, index) =>
            MARBLE_SHOP_RARITY_BY_ID[pack.marbleRarities[index]]?.choices?.some(choice => choice.type === type));
}
