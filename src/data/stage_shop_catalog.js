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
 *  3. 按回合渐进开放 3 / 5 / 6 / 7 席。R3 首访援助占一个席位。
 *     货架、刷新、旧存档过滤共用同一套解锁规则。
 */

import { CONFIG, SKILL_DB, RELIC_DB } from '../config.js';
import { relicUnavailableReason } from '../relic_choices.js';
import { SHOP_ALLOWED_ATTR_TYPES, SHOP_RELIC_PRICE_BY_RARITY, COMBAT_POTION_CATALOG,
    runShelfCapacity, REFORGE_TICKET_PRICE, getTargetedMarblePrice } from './run_economy_config.js';
import { getRefinementCatalystOffer } from '../combat/ammo_refinement.js';
import { rollUnifiedAttrAndRarity } from './unified_loot_pool.js';
import { RUNE_DB } from '../rune_config.js';
import { MODULE_DEFS } from '../pinboard_modules.js';
import { isTranscendentMarbleType } from '../workshop_flow.js';

export function containsTranscendent(item) {
    if (typeof item === 'string') return isTranscendentMarbleType(item) || /^transcendent(?::|$)/i.test(item.trim());
    if (!item || typeof item !== 'object') return false;
    if (item.hasTranscendent || item.isTranscendent || item.transcendentForm || item._transcendentForm || item.refinedForm || item._refine
        || item.allowTranscendent || item.transcendentChance > 0) return true;
    return Object.values(item).some(containsTranscendent);
}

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

    }),
    ballistics: Object.freeze({
        key: 'ballistics',
        label: '弹道',
        icon: '🌀',
        biasPool: Object.freeze(['bounce', 'pierce', 'scatter', 'wind', 'flying_sword']),

    }),
    elements: Object.freeze({
        key: 'elements',
        label: '元素',
        icon: '⚗️',
        biasPool: Object.freeze(['pyro', 'cryo', 'lightning', 'venom']),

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

// Compatibility exports for existing pack callers. No paid or boss pack upgrades.
export function resolveTranscendentPackChance() { return 0; }

export function applyTranscendentPackUpgrade(marbleTypes) {
    const types = Array.isArray(marbleTypes) ? marbleTypes.filter(type => !containsTranscendent(type)) : [];
    return { marbleTypes: types, hasTranscendent: false, transcendentForm: null, transcendentIndex: -1 };
}

export function createGrindMaterialPackItem(directionKey = 'firepower', rarityKey = 'rare', rng = Math.random) {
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

    const biasLabel = MARBLE_BIAS_LABELS[biasMarble] || biasMarble;
    const purePct = Math.round((rar.pureCount / Math.max(1, rar.totalCount)) * 100);
    return {
        kind: 'grind_material_pack',
        packDirection: dir.key,
        biasMarble,
        rarity: rar.rarity,
        rarityLabel: rar.label,
        preservePackSize: true,
        marbleTypes, allowTranscendent: false, transcendentChance: 0, hasTranscendent: false,
        name: `${rar.label}·${dir.label}料包（${biasLabel}偏向）`,
        icon: dir.icon,
        summary: `${rar.totalCount}珠：${rar.pureCount}纯净+${rar.nonPureCount}${biasLabel}偏向`,
        desc: `研磨材料包（${rar.label}）：共 ${rar.totalCount} 枚原料弹珠，其中纯净白珠占 ${purePct}%（${rar.pureCount} 枚），其余 ${rar.nonPureCount} 枚偏向「${biasLabel}」方向。`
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
        const item = createGrindMaterialPackItem(dirKey, rarity, rng);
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
    return !game.runShopStarterBoostClaimed && (game.round ?? game.runShopLastArrivalRound) === 3;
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

// Only sell ongoing passives. One-shot reward scenes (injection, slot selection, etc.)
// require the relic overlay and must not be silently consumed by a merchant.
export function availableShopRelic(game, relic) {
    return !!relic && !relic.cursed && SHOP_RELIC_PRICE_BY_RARITY[relic.rarity] > 0
        && !(game.ownedRelics || []).includes(relic.id) && !containsTranscendent(relic)
        && ((game.round || 1) >= 6 || relic.rarity === 'common'
            || ['mirror_magazine', 'fate_reroll_token'].includes(relic.id))
        && ['selection_reroll', 'relic_reroll', 'flat_damage_up', 'early_temp_shield', 'mirror_magazine',
            'pink_peg_up', 'unlock_skill', 'permanent_size_up', 'unlock_marble'].includes(relic.effect)
        && !relicUnavailableReason(game, relic);
}

export function isShelfItemUnlocked(game, item) {
    if (!item || containsTranscendent(item)) return false;
    const round = game.round || 1;
    switch (item.kind) {
    case 'combat_potion': case 'targeted_marble': return true;
    case 'shop_relic': return availableShopRelic(game, RELIC_DB.find(r => r.id === item.relicId));
    case 'starter_boost': return isStarterBoostVisit(game);
    case 'pinboard_module': case 'board_layout': case 'rune': case 'grind_material_pack':
    case 'slot_count': case 'slot_expand': case 'slot_unlock': return round >= 3;
    case 'skill_unlock': case 'reforge_ticket': return round >= 6;
    case 'refinement_catalyst': return round >= 11;
    default: return false;
    }
}

export function getShelfCatalyst(game) {
    const magazine = game.workshopRun?.baseMagazine || game.ammoQueue || [];
    const choices = [];
    magazine.slice(0, 3).forEach((recipe, slot) => {
        if (!recipe || containsTranscendent(recipe)) return;
        for (const key of SHOP_ALLOWED_ATTR_TYPES) {
            const offer = getRefinementCatalystOffer(recipe, key, game);
            if (offer.eligible) choices.push({ ...offer, slot });
        }
    });
    return choices.sort((a, b) => b.available - a.available)[0];
}

function addSupplyShelf(items, game, round) {
    const rng = resolveRng(game);
    const potionId = takeRandom(Object.keys(COMBAT_POTION_CATALOG), rng);
    const potion = COMBAT_POTION_CATALOG[potionId];
    items.push(isStarterBoostVisit(game) ? createStarterBoostItem() : {
        kind: 'combat_potion', potionId, name: potion.name, desc: potion.desc,
        rarity: 'common', price: potion.price(round),
    });
    const roll = rollUnifiedAttrAndRarity(game, rng, {
        attributesForRarity: (_, weights) => Object.fromEntries(SHOP_ALLOWED_ATTR_TYPES.map(key => [key, weights[key]])),
    });
    const marbleType = roll.attr;
    items.push({ kind: 'targeted_marble', marbleType, name: '定向珠 · ' + MARBLE_BIAS_LABELS[marbleType],
        desc: '一枚指定属性珠，直接加入待研磨队列。', rarity: 'rare',
        price: getTargetedMarblePrice(game.runShopTargetedMarblesBoughtThisRound) });
    const eligible = RELIC_DB.filter(r => availableShopRelic(game, r));
    const tier = eligible.filter(r => r.rarity === roll.rarity);
    const relic = takeRandom(tier.length ? tier : eligible, rng);
    if (relic) items.push({ kind: 'shop_relic', relicId: relic.id, name: relic.name, desc: relic.desc,
        rarity: relic.rarity, price: SHOP_RELIC_PRICE_BY_RARITY[relic.rarity] });
}

export const RUN_SHELF_SIZE = runShelfCapacity(11);
export function generateStageShopInventory(game = {}, count = RUN_SHELF_SIZE) {
    const cfg = CONFIG.gameplay || {};
    const round = Math.max(1, Math.floor(Number(game.round) || 1));
    const targetCount = Math.min(runShelfCapacity(round), Math.max(0, Math.floor(count)));
    const profile = getStageShopProfile(round, game.chapter);
    const items = [];
    addSupplyShelf(items, game, round);
    if (round <= 2) return items.slice(0, targetCount);
    const rng = resolveRng(game);
    const runes = RUNE_DB.filter(r => r.id && !containsTranscendent(r));
    const preferred = runes.filter(r => profile.runeRarities.includes(r.rarity));
    const rune = takeRandom(preferred.length ? preferred : runes, rng);
    if (rune) items.push(makeRuneItem(rune));
    const equipment = [];


    // 1. 直购钉盘阵型：每次至少上架 1 个尚未拥有的直购 board_layout
    const ownedLayouts = new Set(Array.isArray(game?.ownedBoardLayouts) ? game.ownedBoardLayouts : []);
    if (game?.boardLayout && game.boardLayout !== 'default') ownedLayouts.add(game.boardLayout);
    const stageLayouts = BUYABLE_BOARD_LAYOUTS.filter(l => profile.layoutIds.includes(l.id) && !ownedLayouts.has(l.id));
    const fallbackLayouts = BUYABLE_BOARD_LAYOUTS.filter(l => !ownedLayouts.has(l.id));
    const layoutPool = (stageLayouts.length > 0 ? stageLayouts : fallbackLayouts).slice();
    const chosenLayout = takeRandom(layoutPool, resolveRng(game));
    if (chosenLayout) equipment.push(makeBoardLayoutItem(chosenLayout));

    // 2. 阶段特色钉板组件（pinboard_module）
    const buyableModules = Object.values(MODULE_DEFS || {}).filter(m => m && !m.retired && Number(m.price) > 0);
    const stageModules = buyableModules.filter(m => profile.moduleIds.includes(m.id));
    const modPool = (stageModules.length > 0 ? stageModules : buyableModules).slice();
    const chosenMod = takeRandom(modPool, resolveRng(game));
    if (chosenMod) equipment.push(makePinboardModuleItem(chosenMod));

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
    if (chosenUtility && round >= 6) equipment.push(chosenUtility);

    // 5. 阶段技能解锁（source === 'shop'）
    const purchasedSkillSet = new Set(game?.purchasedSkillIds || []);
    const allShopSkills = (SKILL_DB || []).filter(s => s && s.source === 'shop' && !purchasedSkillSet.has(s.id));
    const stageSkills = allShopSkills.filter(s => profile.skillIds.includes(s.id));
    const skillPool = (stageSkills.length > 0 ? stageSkills : allShopSkills).slice();
    const chosenSkill = takeRandom(skillPool, resolveRng(game));
    if (chosenSkill && round >= 6) equipment.push(makeSkillUnlockItem(chosenSkill));
    if (round >= 6) {
        const direction = takeRandom(Object.keys(GRIND_MATERIAL_PACK_DIRECTIONS), rng);
        equipment.push(createGrindMaterialPackItem(direction, round >= 11 ? 'epic' : 'rare', rng));
    }
    if (equipment.length) items.push(takeRandom(equipment, rng));
    if (round >= 6) items.push({ kind: 'reforge_ticket', name: '基底重铸券', price: REFORGE_TICKET_PRICE,
        rarity: 'rare', desc: '下次研磨首颗必出新基底，可继承旧弹 40% 层数或熔炼。' });
    if (round >= 11) {
        const offer = getShelfCatalyst(game);
        items.push({ kind: 'refinement_catalyst', name: '碎片专精催化剂', rarity: 'epic',
            price: offer?.cost ?? 35, slot: offer?.slot, attrKey: offer?.attrKey, rank: offer?.rank,
            desc: offer ? '主力弹 ' + (offer.slot + 1) + ' · ' + offer.affixName + '，立即催化，不消耗层数。'
                : '需要主力弹属性达到专精门槛，强化后刷新货架。' });
    }
    return items.filter(item => isShelfItemUnlocked(game, item)).slice(0, targetCount);
}
