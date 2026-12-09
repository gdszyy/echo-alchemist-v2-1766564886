/**
 * src/data/stage_shop_catalog.js — [Ver 15.3] 阶段纯卖商店商品目录与阵型直购配置
 *
 * 职责：
 *  1. 定义 BUYABLE_BOARD_LAYOUTS（5 种直购钉盘阵型，无抽卡券）：
 *     - triangle (三角共鸣阵, rare, 32 碎片)
 *     - diamond (菱形折返阵, rare, 34 碎片)
 *     - sparse (疏星通道阵, common, 24 碎片)
 *     - mirror_sync (镜像同调阵, epic, 46 碎片)
 *     - wide_narrow (沙漏收束阵, epic, 44 碎片)
 *  2. 定义 STAGE_SHOP_PROFILES（7 档章节/阶段货架与世界观文案：提灯拾荒商）
 *  3. 导出 getStageShopProfile(round, chapter), BUYABLE_BOARD_LAYOUTS, generateStageShopInventory(game, count = 6)
 *     - 保证：每次至少 1 个未拥有的直购 board_layout、阶段特色 pinboard_module、
 *       未解锁特殊槽 (recall/split/wheel) 或 slot_count / slot_expand、阶段技能解锁、阶段符文
 *     - R3 首访含免费 starter_boost
 *     - 绝对零 marble_pack 或抽卡券
 */

import { CONFIG, SKILL_DB } from '../config.js';
import { RUNE_DB } from '../rune_config.js';
import { MODULE_DEFS } from '../pinboard_modules.js';
// [Ver 17.1] 超凡珠唯一出货途径：与分馏仪共用同一份八大形态契约（workshop_flow.js）
import {
    TRANSCENDENT_DIRECTION_POOLS,
    TRANSCENDENT_PACK_CHANCE,
    isTranscendentMarbleType,
    makeTranscendentMarbleType,
    pickTranscendentFormForDirection,
    resolveTranscendentForm,
} from '../workshop_flow.js';

export const BUYABLE_BOARD_LAYOUTS = Object.freeze([
    Object.freeze({
        id: 'sparse',
        layoutId: 'sparse',
        name: '疏星通道阵',
        icon: '🌠',
        rarity: 'common',
        price: 20,
        summary: '极速直穿稳保底',
        desc: '稀疏排布拉开通道，弹珠高速直穿稳定触发底部收益，适合稳健保底。',
    }),
    Object.freeze({
        id: 'triangle',
        layoutId: 'triangle',
        name: '三角共鸣阵',
        icon: '🔺',
        rarity: 'rare',
        price: 28,
        summary: '底部双倍转盘聚流',
        desc: '倒三角引导弹珠聚流向下，底部双倍转盘高频触发，放大单珠充能收益。',
    }),
    Object.freeze({
        id: 'diamond',
        layoutId: 'diamond',
        name: '菱形折返阵',
        icon: '💠',
        rarity: 'rare',
        price: 30,
        summary: '中心高密度连撞',
        desc: '菱形中腹形成高密度折返区，大幅提升单次下落的连撞次数与叠层效率。',
    }),
    Object.freeze({
        id: 'wide_narrow',
        layoutId: 'wide_narrow',
        name: '沙漏收束阵',
        icon: '⏳',
        rarity: 'epic',
        price: 38,
        summary: '上宽下窄聚能收束',
        desc: '上宽广接引、下收束聚能，将散落弹道强行汇入中下核心区爆发。',
    }),
    Object.freeze({
        id: 'mirror_sync',
        layoutId: 'mirror_sync',
        name: '镜像同调阵',
        icon: '🪞',
        rarity: 'epic',
        price: 40,
        summary: '左右对称双轨充能',
        desc: '左右镜像对称结构，命中任意侧镜像钉同步激活对侧共鸣充能。',
    }),
]);

export const STAGE_SHOP_PROFILES = Object.freeze({
    act1_early: Object.freeze({
        id: 'act1_early',
        chapter: 1,
        roundMin: 1,
        roundMax: 5,
        stallName: '余烬行商摊·浅层',
        loreQuote: '「Alpha 晶石提灯驱开了浅层寄生孢子，旧纪工匠遗落的刻板还带着余温。」',
        layoutIds: ['sparse', 'triangle', 'diamond'],
        moduleIds: ['baffle', 'pop_bumper_module'],
        runeRarities: ['common', 'rare'],
        skillIds: ['skill_alchemy_aegis', 'skill_fortune_strike'],
        slotTypes: ['recall', 'split'],
    }),
    act1_mid: Object.freeze({
        id: 'act1_mid',
        chapter: 1,
        roundMin: 6,
        roundMax: 12,
        stallName: '余烬行商摊·中层',
        loreQuote: '「提灯火光在实验竖井中摇曳，我只回收不被晶石同化的纯粹造物。」',
        layoutIds: ['triangle', 'diamond', 'sparse', 'wide_narrow'],
        moduleIds: ['pop_bumper_module', 'slingshot_left_module', 'slingshot_right_module', 'spinner_gate_module', 'kickout_infusion_module', 'wheel_module'],
        runeRarities: ['common', 'rare', 'epic'],
        skillIds: ['skill_alchemy_aegis', 'skill_fortune_strike', 'skill_prism_overload'],
        slotTypes: ['recall', 'split', 'wheel'],
    }),
    act1_late: Object.freeze({
        id: 'act1_late',
        chapter: 1,
        roundMin: 13,
        roundMax: 20,
        stallName: '余烬行商摊·深层',
        loreQuote: '「深层回声越来越密，挑好阵型与秘技，再往下便是母体守门之处。」',
        layoutIds: ['triangle', 'diamond', 'wide_narrow', 'mirror_sync', 'sparse'],
        moduleIds: ['drop_target_bank_module', 'kickout_infusion_module', 'alchemy_flipper_left_module', 'alchemy_flipper_right_module', 'fixed_slot', 'pinwheel_capacitor_module'],
        runeRarities: ['rare', 'epic'],
        skillIds: ['skill_prism_overload', 'skill_meteor_strike', 'skill_fortune_strike', 'skill_alchemy_aegis'],
        slotTypes: ['recall', 'split', 'wheel'],
    }),
    act2: Object.freeze({
        id: 'act2',
        chapter: 2,
        roundMin: 21,
        roundMax: 40,
        stallName: '霜晶回廊·寒雾货棚',
        loreQuote: '「寒雾冻住了大部分回声，唯独提灯芯火仍能唤醒冻土下的旧日钉盘。」',
        layoutIds: ['diamond', 'wide_narrow', 'mirror_sync', 'triangle', 'sparse'],
        moduleIds: ['triple_bumper_module', 'drop_target_bank_module', 'magnet_lock_module', 'turbine_loop_module', 'kickout_infusion_module'],
        runeRarities: ['rare', 'epic', 'legendary'],
        skillIds: ['skill_prism_overload', 'skill_meteor_strike', 'skill_alchemy_aegis'],
        slotTypes: ['recall', 'split', 'wheel'],
    }),
    act3: Object.freeze({
        id: 'act3',
        chapter: 3,
        roundMin: 41,
        roundMax: 60,
        stallName: '裂变温室·菌脉黑市',
        loreQuote: '「菌丝爬满了实验舱壁，幸好 Alpha 晶石的余烬让这方货棚成了唯一的净土。」',
        layoutIds: ['mirror_sync', 'wide_narrow', 'diamond', 'triangle', 'sparse'],
        moduleIds: ['triple_bumper_module', 'magnet_lock_module', 'drop_target_bank_module', 'launcher_gate_module', 'double_wheel_module'],
        runeRarities: ['rare', 'epic', 'legendary'],
        skillIds: ['skill_meteor_strike', 'skill_prism_overload', 'skill_fortune_strike'],
        slotTypes: ['recall', 'split', 'wheel'],
    }),
    act4: Object.freeze({
        id: 'act4',
        chapter: 4,
        roundMin: 61,
        roundMax: 80,
        stallName: '磁暴深井·高压商亭',
        loreQuote: '「高压电弧在井壁间游走，这些从旧代残骸里抢出的镜像阵图正合时宜。」',
        layoutIds: ['mirror_sync', 'wide_narrow', 'diamond', 'triangle', 'sparse'],
        moduleIds: ['triple_bumper_module', 'magnet_lock_module', 'drop_target_bank_module', 'turbine_loop_module', 'twin_wheel_bridge_module'],
        runeRarities: ['epic', 'legendary'],
        skillIds: ['skill_meteor_strike', 'skill_prism_overload', 'skill_alchemy_aegis'],
        slotTypes: ['recall', 'split', 'wheel'],
    }),
    act5: Object.freeze({
        id: 'act5',
        chapter: 5,
        roundMin: 81,
        roundMax: 999,
        stallName: '永恒回声核·终局秘柜',
        loreQuote: '「提灯拾荒商的最后一站——所有旧纪持钥者留下的终局遗物皆陈列于此。」',
        layoutIds: ['mirror_sync', 'wide_narrow', 'diamond', 'triangle', 'sparse'],
        moduleIds: ['triple_bumper_module', 'magnet_lock_module', 'drop_target_bank_module', 'turbine_loop_module', 'twin_wheel_bridge_module'],
        runeRarities: ['epic', 'legendary'],
        skillIds: ['skill_meteor_strike', 'skill_prism_overload', 'skill_fortune_strike', 'skill_alchemy_aegis'],
        slotTypes: ['recall', 'split', 'wheel'],
    }),
});

const RUNE_PRICE_BY_RARITY = {
    common: 15,
    rare: 28,
    epic: 48,
    legendary: 75,
};

const SLOT_EXPAND_PRICE = 36;
const SLOT_UNLOCK_PRICE = 30;
const SLOT_COUNT_PRICE = 26;
const STARTER_BOOST_ID = 'starter_aid_bundle';

export const GRIND_MATERIAL_PACK_DIRECTIONS = Object.freeze({
    firepower: Object.freeze({
        key: 'firepower',
        label: '火力',
        icon: '🔥',
        biasPool: Object.freeze(['damage', 'explosive', 'laser', 'echo']),
        // [Ver 17.1] 火力方向的超凡出货池：熔核 / 星雨
        transcendentPool: TRANSCENDENT_DIRECTION_POOLS.firepower,
    }),
    ballistics: Object.freeze({
        key: 'ballistics',
        label: '弹道',
        icon: '🌀',
        biasPool: Object.freeze(['bounce', 'pierce', 'scatter', 'wind', 'flying_sword']),
        // [Ver 17.1] 弹道方向的超凡出货池：疾风 / 飞剑
        transcendentPool: TRANSCENDENT_DIRECTION_POOLS.ballistics,
    }),
    elements: Object.freeze({
        key: 'elements',
        label: '元素',
        icon: '⚗️',
        biasPool: Object.freeze(['pyro', 'cryo', 'lightning', 'venom']),
        // [Ver 17.1] 元素方向的超凡出货池：冰棺 / 磁暴 / 瘟疫 / 棱镜
        transcendentPool: TRANSCENDENT_DIRECTION_POOLS.elements,
    }),
});

export const GRIND_MATERIAL_PACK_RARITIES = Object.freeze({
    common: Object.freeze({ rarity: 'common', label: '普通', totalCount: 4, pureCount: 1, nonPureCount: 3, price: 18 }),
    rare: Object.freeze({ rarity: 'rare', label: '稀有', totalCount: 6, pureCount: 2, nonPureCount: 4, price: 32 }),
    epic: Object.freeze({ rarity: 'epic', label: '史诗', totalCount: 8, pureCount: 2, nonPureCount: 6, price: 52 }),
    legendary: Object.freeze({ rarity: 'legendary', label: '传说', totalCount: 10, pureCount: 3, nonPureCount: 7, price: 78 }),
});

export const MARBLE_PACK_ART_PATHS = Object.freeze({
    standard: 'assets/ui/marble_packs/pack_standard.png',
    firepower: 'assets/ui/marble_packs/pack_firepower.png',
    ballistics: 'assets/ui/marble_packs/pack_ballistics.png',
    elements: 'assets/ui/marble_packs/pack_elements.png',
    boss_legendary: 'assets/ui/marble_packs/pack_boss_legendary.png',
});

const PACK_RARITY_VISUALS = Object.freeze({
    common: Object.freeze({ label: '普通', border: '#94a3b8', glow: 'rgba(148, 163, 184, 0.72)', bg: 'linear-gradient(160deg,#1e293b 0%,#0f172a 60%,#020617 100%)' }),
    rare: Object.freeze({ label: '稀有', border: '#38bdf8', glow: 'rgba(56, 189, 248, 0.85)', bg: 'linear-gradient(160deg,#0c4a6e 0%,#082f49 60%,#020617 100%)' }),
    epic: Object.freeze({ label: '史诗', border: '#c084fc', glow: 'rgba(192, 132, 252, 0.90)', bg: 'linear-gradient(160deg,#3b0764 0%,#1e1b4b 60%,#090418 100%)' }),
    legendary: Object.freeze({ label: '传说', border: '#fbbf24', glow: 'rgba(251, 191, 36, 0.94)', bg: 'linear-gradient(160deg,#78350f 0%,#3b0764 60%,#12061a 100%)' }),
});

/**
 * [Ver 16.6] 根据弹珠包方向 / 来源 / 稀有度解析专属美术卡片资源与主题框色
 */
export function resolveMarblePackArtSpec(packOrReward = null) {
    const dir = String(packOrReward?.packDirection || packOrReward?.packId || '').toLowerCase();
    const src = String(packOrReward?.source || '').toLowerCase();
    const rarKey = PACK_RARITY_VISUALS[packOrReward?.rarity] ? packOrReward.rarity : (src.includes('boss') ? 'rare' : 'common');
    const rarMeta = PACK_RARITY_VISUALS[rarKey] || PACK_RARITY_VISUALS.common;
    let imgSrc = MARBLE_PACK_ART_PATHS.standard;
    if (dir === 'firepower') imgSrc = MARBLE_PACK_ART_PATHS.firepower;
    else if (dir === 'ballistics') imgSrc = MARBLE_PACK_ART_PATHS.ballistics;
    else if (dir === 'elements') imgSrc = MARBLE_PACK_ART_PATHS.elements;
    else if (src.includes('boss') || rarKey === 'legendary' || rarKey === 'epic') imgSrc = MARBLE_PACK_ART_PATHS.boss_legendary;

    const marbleTypes = Array.isArray(packOrReward?.marbleTypes) ? packOrReward.marbleTypes : null;
    const totalCount = marbleTypes ? marbleTypes.length : (GRIND_MATERIAL_PACK_RARITIES[rarKey]?.totalCount || 3);
    const title = packOrReward?.sourceLabel || packOrReward?.name || (src.includes('boss') ? '首领战利弹珠包' : '炼金分馏弹珠包');
    return {
        imgSrc,
        rarity: rarKey,
        rarityLabel: rarMeta.label,
        border: rarMeta.border,
        glow: rarMeta.glow,
        bg: rarMeta.bg,
        title,
        subtitle: `${totalCount} 枚原料弹珠`,
    };
}

const MARBLE_BIAS_LABELS = Object.freeze({
    damage: '增幅', explosive: '爆破', laser: '激光', echo: '回响',
    bounce: '弹射', pierce: '穿透', scatter: '散射', wind: '风息', flying_sword: '飞剑',
    pyro: '火焰', cryo: '冰霜', lightning: '闪电', venom: '剧毒',
});

/**
 * [Ver 17.1] 解析某稀有度弹珠包的超凡出货概率
 *  - epic       → 20%
 *  - legendary  → 50%（大首领传说包 100% 保底 1 枚）
 *  - common/rare→ 0%（超凡珠绝不能从低阶包白拿）
 */
export function resolveTranscendentPackChance(rarityKey, options = {}) {
    if (options && options.forceTranscendent === true) return 1;
    const rarity = String(rarityKey || '').toLowerCase();
    if (rarity === 'legendary') {
        return options && options.isBigBoss
            ? TRANSCENDENT_PACK_CHANCE.legendaryBigBoss
            : TRANSCENDENT_PACK_CHANCE.legendary;
    }
    if (rarity === 'epic') return TRANSCENDENT_PACK_CHANCE.epic;
    return 0;
}

/**
 * [Ver 17.1] 超凡珠唯一出货途径之二：把料包里 1 枚「非纯净珠」升级为同方向超凡珠
 *  - 只升级非纯净珠，纯净白胚珠数量不变（50% 纯净率契约不被破坏）
 *  - 已在包内的超凡珠不会被二次升级
 * @returns {{ marbleTypes: string[], hasTranscendent: boolean, transcendentForm: string|null, transcendentIndex: number }}
 */
export function applyTranscendentPackUpgrade(marbleTypes, directionKey, chance, rng = Math.random, options = {}) {
    const types = Array.isArray(marbleTypes) ? marbleTypes.slice() : [];
    const result = { marbleTypes: types, hasTranscendent: false, transcendentForm: null, transcendentIndex: -1 };
    const safeChance = Math.max(0, Math.min(1, Number(chance) || 0));
    if (safeChance <= 0 || types.length === 0) return result;

    const rollRaw = Number(typeof rng === 'function' ? rng() : rng);
    const roll = Number.isFinite(rollRaw) ? Math.min(0.999999, Math.max(0, rollRaw)) : 0;
    if (roll >= safeChance) return result;

    const candidates = [];
    for (let i = 0; i < types.length; i++) {
        const t = types[i];
        if (t === 'white' || t === 'normal' || isTranscendentMarbleType(t)) continue;
        candidates.push(i);
    }
    if (candidates.length === 0) return result;

    const idxRaw = Number(typeof rng === 'function' ? rng() : rng);
    const idxRoll = Number.isFinite(idxRaw) ? Math.min(0.999999, Math.max(0, idxRaw)) : 0;
    const targetIdx = candidates[Math.floor(idxRoll * candidates.length)] ?? candidates[0];

    const form = pickTranscendentFormForDirection(directionKey, rng);
    const marbleType = makeTranscendentMarbleType(form);
    if (!marbleType) return result;

    types[targetIdx] = marbleType;
    result.hasTranscendent = true;
    result.transcendentForm = form;
    result.transcendentIndex = targetIdx;
    return result;
}

export function createGrindMaterialPackItem(directionKey = 'firepower', rarityKey = 'rare', rng = Math.random, options = {}) {
    const dir = GRIND_MATERIAL_PACK_DIRECTIONS[directionKey] || GRIND_MATERIAL_PACK_DIRECTIONS.firepower;
    const rar = GRIND_MATERIAL_PACK_RARITIES[rarityKey] || GRIND_MATERIAL_PACK_RARITIES.rare;
    const pool = dir.biasPool;
    const biasIdx = Math.floor(Math.min(0.999999, Math.max(0, Number(rng()) || 0)) * pool.length);
    const biasMarble = pool[biasIdx] || pool[0];
    const siblingPool = pool.filter(m => m !== biasMarble);
    const primaryBiasCount = Math.max(1, Math.ceil(rar.nonPureCount * 0.67));
    const secondaryCount = Math.max(0, rar.nonPureCount - primaryBiasCount);

    const marbleTypes = [];
    for (let i = 0; i < rar.pureCount; i++) marbleTypes.push('white');
    for (let i = 0; i < primaryBiasCount; i++) marbleTypes.push(biasMarble);
    for (let i = 0; i < secondaryCount; i++) {
        const sib = siblingPool[i % Math.max(1, siblingPool.length)] || biasMarble;
        marbleTypes.push(sib);
    }

    // ── [Ver 17.1] 超凡出货判定（唯一出货途径之二）──
    const transcendentChance = resolveTranscendentPackChance(rar.rarity, options);
    const upgrade = applyTranscendentPackUpgrade(marbleTypes, dir.key, transcendentChance, rng, options);
    const finalTypes = upgrade.marbleTypes;
    const transcendentMeta = upgrade.hasTranscendent ? resolveTranscendentForm(upgrade.transcendentForm) : null;
    const transcendentNote = transcendentMeta ? ` · ✦${transcendentMeta.shortName}` : '';

    const biasLabel = MARBLE_BIAS_LABELS[biasMarble] || biasMarble;
    const purePct = Math.round((rar.pureCount / Math.max(1, rar.totalCount)) * 100);
    const chancePct = Math.round(transcendentChance * 100);
    return {
        kind: 'grind_material_pack',
        packDirection: dir.key,
        biasMarble,
        rarity: rar.rarity,
        rarityLabel: rar.label,
        preservePackSize: true,
        marbleTypes: finalTypes,
        // 超凡出货留档（供 UI 金徽 / 存档复算使用）
        transcendentChance,
        hasTranscendent: upgrade.hasTranscendent,
        transcendentForm: upgrade.transcendentForm,
        transcendentIndex: upgrade.transcendentIndex,
        transcendentOrigin: 'marble_pack',
        name: `${rar.label}·${dir.label}料包（${biasLabel}偏向${transcendentNote}）`,
        icon: dir.icon,
        summary: `${rar.totalCount}珠：${rar.pureCount}纯净+${rar.nonPureCount}${biasLabel}偏向${transcendentMeta ? ` · ✦ 含超凡出货（${transcendentMeta.name}）` : ''}`,
        desc: `研磨材料包（${rar.label}）：共 ${rar.totalCount} 枚原料弹珠，其中纯净白珠占 ${purePct}%（${rar.pureCount} 枚），其余 ${rar.nonPureCount} 枚偏向「${biasLabel}」方向。`
            + (chancePct > 0
                ? `本包有 ${chancePct}% 概率把 1 枚非纯净珠炼成同方向超凡珠${transcendentMeta ? `（本次已产出 ${transcendentMeta.name}）` : ''}。`
                : '')
            + '购入后下次进入分馏研磨立即投入使用。',
        price: rar.price,
    };
}

/**
 * [Ver 16.0] 按击败 Boss 的回合数与阶位决定免费赠送弹珠包的稀有度梯度
 */
export function getBossRewardPackRarity(round = 1, options = {}) {
    const r = Math.max(1, Math.floor(Number(round) || 1));
    const isBigBoss = Boolean(options?.isBigBoss);
    if (r >= 40 || (r >= 20 && isBigBoss)) return 'legendary';
    if ((r <= 39 && r > 12 && !isBigBoss) || (r < 20 && isBigBoss)) return 'epic';
    return 'rare';
}

/**
 * [Ver 16.0] 生成 Boss 击杀免费赠送「稀有弹珠包 · 三选一」（火力 / 弹道 / 元素三方向各 1 份）
 */
export function createBossRewardPackChoices(round = 1, options = {}, rng = Math.random) {
    const rarity = options?.rarity || getBossRewardPackRarity(round, options);
    const dirs = ['firepower', 'ballistics', 'elements'];
    const isBigBoss = Boolean(options?.isBigBoss);
    return dirs.map((dirKey) => {
        // [Ver 17.1] 首领传说弹珠包：50% 含超凡珠，大首领传说包 100% 保底 1 枚
        const item = createGrindMaterialPackItem(dirKey, rarity, rng, {
            ...options,
            isBigBoss,
            forceTranscendent: options?.forceTranscendent === true,
        });
        return {
            ...item,
            price: 0,
            isFreeBossReward: true,
            source: 'boss_pack_choice',
            preservePackSize: true,
            isBigBoss,
        };
    });
}

const SLOT_TYPE_META = {
    recall: { name: '解锁回溯槽', icon: '⏳', summary: '奖池加入回溯特殊槽', desc: '解锁「回溯」特殊槽进入局内奖池，弹珠命中后可回溯重落一次。' },
    split: { name: '解锁分裂槽', icon: '☢️', summary: '奖池加入分裂特殊槽', desc: '解锁「分裂」特殊槽进入局内奖池，弹珠穿过时分裂为双珠。' },
    wheel: { name: '解锁转盘槽', icon: '🎡', summary: '奖池加入倍率转盘槽', desc: '解锁「转盘」特殊槽进入局内奖池，命中触发随机倍率轮盘奖励。' },
    multicast: { name: '解锁连射槽', icon: '♊', summary: '奖池加入连射特殊槽', desc: '解锁「连射」特殊槽进入局内奖池，提升弹药连射次数。' },
};

function resolveRng(game) {
    const fn = game?.runRng;
    return typeof fn === 'function' ? fn : Math.random;
}

function takeRandom(pool, rng = Math.random) {
    if (!pool || pool.length === 0) return null;
    const raw = Number(rng());
    const roll = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
    const idx = Math.floor(roll * pool.length);
    return pool.splice(idx, 1)[0];
}

function resolveChapter(round, chapter) {
    if (Number.isFinite(Number(chapter)) && Number(chapter) >= 1) {
        return Math.max(1, Math.min(5, Math.floor(Number(chapter))));
    }
    const r = Math.max(1, Math.floor(Number(round) || 1));
    if (r <= 20) return 1;
    if (r <= 40) return 2;
    if (r <= 60) return 3;
    if (r <= 80) return 4;
    return 5;
}

/**
 * 按回合与章节获取当前阶段货架配置
 * @param {number} round
 * @param {number} [chapter]
 */
export function getStageShopProfile(round = 1, chapter = null) {
    const r = Math.max(1, Math.floor(Number(round) || 1));
    const ch = resolveChapter(r, chapter);
    if (ch === 1) {
        if (r <= 5) return STAGE_SHOP_PROFILES.act1_early;
        if (r <= 12) return STAGE_SHOP_PROFILES.act1_mid;
        return STAGE_SHOP_PROFILES.act1_late;
    }
    if (ch === 2) return STAGE_SHOP_PROFILES.act2;
    if (ch === 3) return STAGE_SHOP_PROFILES.act3;
    if (ch === 4) return STAGE_SHOP_PROFILES.act4;
    return STAGE_SHOP_PROFILES.act5;
}

function isStarterBoostVisit(game) {
    const cfg = CONFIG.gameplay || {};
    const firstRound = cfg.runShopFirstOfferRound || 3;
    return !!game && !game.runShopStarterBoostClaimed && (game.runShopLastArrivalRound || 0) === firstRound;
}

function createStarterBoostItem() {
    const cfg = CONFIG.gameplay || {};
    const shield = cfg.runShopStarterBoostShield || 2;
    const damage = cfg.runShopStarterBoostFlatDamage || 1;
    const damageRounds = cfg.runShopStarterBoostDamageRounds || 2;
    const fragments = cfg.runShopStarterBoostFragments || 12;
    return {
        kind: 'starter_boost',
        boostId: STARTER_BOOST_ID,
        name: '提灯应急补给',
        icon: '✦',
        summary: `免费 +${shield}盾 +${fragments}碎`,
        desc: `免费援助：获得 ${shield} 层防线护盾、基础伤害 +${damage}（持续 ${damageRounds} 回合），并补给 ${fragments} 局内碎片。`,
        price: 0,
        rarity: 'rare',
    };
}

function makeBoardLayoutItem(layout) {
    return {
        kind: 'board_layout',
        layoutId: layout.layoutId,
        name: layout.name,
        icon: layout.icon,
        summary: layout.summary,
        desc: layout.desc,
        price: layout.price,
        rarity: layout.rarity,
    };
}

function makePinboardModuleItem(mod) {
    return {
        kind: 'pinboard_module',
        moduleId: mod.id,
        name: `钉板件·${mod.name || mod.id}`,
        icon: mod.icon || '🧩',
        summary: (mod.summary || mod.desc || '装入钉板改变落弹收益').slice(0, 18),
        desc: mod.desc || '装入钉板后改变弹珠下落与碰撞收益。',
        price: mod.price || 20,
        rarity: mod.rarity || 'rare',
    };
}

function makeSkillUnlockItem(skill) {
    return {
        kind: 'skill_unlock',
        skillId: skill.id,
        name: skill.name,
        icon: skill.icon || '⚡',
        summary: `消耗 ${skill.cost} SP 释放`,
        desc: `${skill.desc}（释放需消耗 ${skill.cost} SP）`,
        price: skill.shopPrice || 75,
        rarity: 'epic',
    };
}

function makeRuneItem(r) {
    const price = RUNE_PRICE_BY_RARITY[r.rarity] || 25;
    const elemName = (CONFIG.ui?.attributeDisplay?.[r.element] || {}).name || r.element;
    const statBonus = Number(r.baseStatPerLevel) || 1;
    const summary = `${elemName} +${statBonus} 层`;
    const fallbackDesc = `提供「${elemName}」属性加成 +${statBonus}，放入炼金盘生效。`;
    return {
        kind: 'rune',
        runeId: r.id,
        element: r.element,
        name: r.name || r.id,
        icon: r.icon || '🔮',
        summary,
        desc: r.desc || fallbackDesc,
        price,
        rarity: r.rarity || 'common',
    };
}

/**
 * 生成阶段纯卖商店货架（无 marble_pack，无抽卡券）
 * @param {object} game
 * @param {number} [count=6]
 */
export function generateStageShopInventory(game = {}, count = 6) {
    const targetCount = Math.max(1, Math.floor(Number(count) || 6));
    const cfg = CONFIG.gameplay || {};
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const profile = getStageShopProfile(round, game?.chapter);
    const items = [];

    // 0. R3 首访免费补给
    if (isStarterBoostVisit(game)) {
        items.push(createStarterBoostItem());
    }

    // 1. 直购钉盘阵型：每次至少上架 1 个尚未拥有的直购 board_layout
    const ownedLayouts = new Set(Array.isArray(game?.ownedBoardLayouts) ? game.ownedBoardLayouts : []);
    if (game?.boardLayout && game.boardLayout !== 'default') ownedLayouts.add(game.boardLayout);
    const stageLayouts = BUYABLE_BOARD_LAYOUTS.filter(l => profile.layoutIds.includes(l.id) && !ownedLayouts.has(l.id));
    const fallbackLayouts = BUYABLE_BOARD_LAYOUTS.filter(l => !ownedLayouts.has(l.id));
    const layoutPool = (stageLayouts.length > 0 ? stageLayouts : fallbackLayouts).slice();
    const chosenLayout = takeRandom(layoutPool, resolveRng(game));
    if (chosenLayout && items.length < targetCount) {
        items.push(makeBoardLayoutItem(chosenLayout));
    }

    // 2. 阶段特色钉板组件（pinboard_module）
    const buyableModules = Object.values(MODULE_DEFS || {}).filter(m => m && !m.retired && Number(m.price) > 0);
    const stageModules = buyableModules.filter(m => profile.moduleIds.includes(m.id));
    const modPool = (stageModules.length > 0 ? stageModules : buyableModules).slice();
    const chosenMod = takeRandom(modPool, resolveRng(game));
    if (chosenMod && items.length < targetCount) {
        items.push(makePinboardModuleItem(chosenMod));
    }

    // 3. 未解锁特殊槽 (recall/split/wheel) 或 slot_count / slot_expand
    const totalSlots = (cfg.moduleCols || 4) * (cfg.moduleRows || 3);
    const utilityItems = [];
    const unlockedSlotSet = new Set(game?.unlockedSlots || []);
    for (const slotType of (profile.slotTypes || ['recall', 'split', 'wheel'])) {
        if (!unlockedSlotSet.has(slotType) && SLOT_TYPE_META[slotType]) {
            const meta = SLOT_TYPE_META[slotType];
            utilityItems.push({
                kind: 'slot_unlock',
                slotType,
                name: meta.name,
                icon: meta.icon,
                summary: meta.summary,
                desc: meta.desc,
                price: SLOT_UNLOCK_PRICE,
                rarity: 'rare',
            });
        }
    }
    if ((game?.slotCount || 0) < 5) {
        utilityItems.push({
            kind: 'slot_count',
            name: '特殊槽数量 +1',
            icon: '🔨',
            summary: `槽位 ${game?.slotCount || 0}/5 → +1`,
            desc: `将本局钉盘特殊槽位上限提升 1 个（当前 ${game?.slotCount || 0}/5）。`,
            price: SLOT_COUNT_PRICE,
            rarity: 'rare',
        });
    }
    if ((game?.unlockedModuleSlots || cfg.moduleDefaultSlots || 3) < totalSlots) {
        utilityItems.push({
            kind: 'slot_expand',
            name: '模块槽位 +1',
            icon: '⊞',
            summary: `模块槽 ${game?.unlockedModuleSlots || cfg.moduleDefaultSlots || 3}/${totalSlots}`,
            desc: `永久扩张本局钉盘可装配模块槽位 +1（当前 ${game?.unlockedModuleSlots || cfg.moduleDefaultSlots || 3}/${totalSlots}）。`,
            price: SLOT_EXPAND_PRICE,
            rarity: 'rare',
        });
    }
    const chosenUtility = takeRandom(utilityItems, resolveRng(game));
    if (chosenUtility && items.length < targetCount) {
        items.push(chosenUtility);
    }

    // 4. 阶段研磨材料包（3 方向 × 稀有度 × 50% 纯净弹珠）
    if (items.length < targetCount) {
        const rng = resolveRng(game);
        const dirs = Object.keys(GRIND_MATERIAL_PACK_DIRECTIONS);
        const dirKey = dirs[Math.floor(Math.min(0.999999, Math.max(0, Number(rng()) || 0)) * dirs.length)] || 'firepower';
        const rRoll = Number(rng()) || 0;
        let rarityKey = 'common';
        if (round >= 41) rarityKey = rRoll < 0.45 ? 'epic' : 'rare';
        else if (round >= 13) rarityKey = rRoll < 0.25 ? 'epic' : (rRoll < 0.75 ? 'rare' : 'common');
        else rarityKey = rRoll < 0.4 ? 'rare' : 'common';
        items.push(createGrindMaterialPackItem(dirKey, rarityKey, rng));
    }

    // 5. 阶段技能解锁（source === 'shop'）
    const purchasedSkillSet = new Set(game?.purchasedSkillIds || []);
    const allShopSkills = (SKILL_DB || []).filter(s => s && s.source === 'shop' && !purchasedSkillSet.has(s.id));
    const stageSkills = allShopSkills.filter(s => profile.skillIds.includes(s.id));
    const skillPool = (stageSkills.length > 0 ? stageSkills : allShopSkills).slice();
    const chosenSkill = takeRandom(skillPool, resolveRng(game));
    if (chosenSkill && items.length < targetCount) {
        items.push(makeSkillUnlockItem(chosenSkill));
    }

    // 5. 阶段符文补齐（绝对不生成 marble_pack 或抽卡券）
    const allRunes = (RUNE_DB || []).filter(r => r && r.id);
    const stageRunes = allRunes.filter(r => profile.runeRarities.includes(r.rarity));
    const runePool = (stageRunes.length > 0 ? stageRunes : allRunes).slice();
    while (items.length < targetCount && runePool.length > 0) {
        const r = takeRandom(runePool, resolveRng(game)) || allRunes[Math.floor(resolveRng(game)() * allRunes.length)];
        if (r) items.push(makeRuneItem(r));
        if (runePool.length === 0 && items.length < targetCount && allRunes.length > 0) {
            runePool.push(...allRunes);
        }
    }

    return items.slice(0, targetCount);
}
