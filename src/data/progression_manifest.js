// Guided Standard runs only. From round five the normal gameplay gates take over.
export const ONBOARDING_FEATURE_KEYS = Object.freeze([
    'fractionator_feed', 'merchant_shop', 'rune_anvil', 'rune_launcher',
    'furnace_reforge', 'pinboard_edit', 'potions', 'refinement_quench', 'boss_weakness',
]);

export const ONBOARDING_STAGE_RULES = Object.freeze({
    starter_pick: { round: 1 },
    combat_first_shot: { round: 1 },
    first_post_r1_workshop: {
        minRound: 2, feature: 'fractionator_feed', copy: 'first_workshop_feed',
        when: game => game?.round >= 2 && !!game.onboardingRun?.active && !game.onboardingRun.r1WorkshopEssenceUsed,
    },
    r2_merchant: { round: 2, feature: 'merchant_shop' },
    r3_anvil_gift: { round: 3, feature: 'rune_anvil' },
    r3_rune_col1: { round: 3, feature: 'rune_launcher' },
    r4_boss: { round: 4, feature: 'boss_weakness' },
    native_gates: { minRound: 5, features: ONBOARDING_FEATURE_KEYS },
});

export const ONBOARDING_GIFT_RUNES_BY_STARTER = Object.freeze({
    heavy: 'rune_bounce_1',
    fan: 'rune_pierce_1',
    ignition: 'rune_pyro_1',
});

export const ONBOARDING_COPY = Object.freeze({
    starter_pick: '挑一套顺手的弹匣',
    combat_first_shot: '按住战场瞄准，松手开火',
    first_workshop_feed: '把素材喂给一号弹',
    r2_merchant: '碎片能换来下一次机会',
    r3_anvil_gift: '这次炉火算我的',
    r3_rune_col1: '放进第一列，点亮同系共鸣',
    first_gameover: '带走碎片，强化下一局',
});
