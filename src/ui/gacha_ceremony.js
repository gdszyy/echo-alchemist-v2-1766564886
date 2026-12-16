/**
 * src/ui/gacha_ceremony.js — [Ver 13.5] 三段式炼金分馏仪（六合彩 40 球摇球釜 → 十二曜黄铜分馏轮 → 秘银裁定钉盘）
 *
 * 三段纯 2D 刚体物理漏斗（实时动画、跳过快算、无头蒙特卡洛 100% 共用同一引擎）：
 *  第 1 段 · 混汞摇球釜（Mark Six Circular 40-Ball Rotary Lottery Drum）：
 *    - 40 颗真实概率漏斗弹珠在圆形琉璃黄铜釜内由双叶搅拌桨物理翻滚搅拌；
 *    - 严格仿六合彩摇球机逐颗从底部出珠嘴析出 N=10 颗候选珠（天赋/遗物可平滑扩容至 15 / 20 颗）排入候审轨；
 *    - 严格执行「出齐了才放行」硬锁：未集齐全部 N 颗（rackedCount < N）绝不开启总闸，齐备后再统一放行！
 *  第 2 段 · 十二曜黄铜分馏轮（12-Bucket Rotary Waterwheel）：
 *    - 12 个均布扇形格交替排布：6 个秘银通行格（open）+ 6 个暗铁滞留格（sealed）；
 *    - 每个滞留格容量严格为 1 颗：落入 1 颗即封锁占位，后续弹珠无法再进入，物理反弹顶滑入相邻通行格；
 *  第 3 段 · 秘银裁定钉盘（5-Row Judgment Pinboard，~50% 出货率）：
 *    - 存活弹珠经中心导流嘴进入 5 行对称物理钉盘，底部 8 格交错排布（4 开放式出货口 + 4 暗铁落空槽）；
 *    - 极小概率 0 颗出货时触发「🔥 炼金余烬补偿」赠送 1 枚纯净白胚珠防软锁！
 */
import { CONFIG, RELIC_DB } from '../config.js';
import { audio } from '../audio.js';
import { drawCompositeAmmo } from '../render/composite_ammo_visuals.js';
import {
    drawMetallicMarble,
    resolveMarbleTier,
    resolveMarbleInnateStacks,
    getMetallicMarbleCanvas,
    MARBLE_TIER_SPEC,
} from '../render/marble_craft_renderer.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { getAttrMeta } from './bullet_card.js';
import { resolveMarblePackArtSpec } from '../data/stage_shop_catalog.js';
import { showToast } from '../utils/math_utils.js';
import { Z_INDEX } from './kit/tokens.js';
// [Ver 17.1] 超凡珠唯一出货途径之一（分馏仪）共用同一份八大形态契约
import {
    TRANSCENDENT_MARBLE_FORMS,
    TRANSCENDENT_FORM_KEYS,
    clampSingleLayerStackCount,
    isTranscendentMarbleType,
    makeTranscendentMarbleType,
    pickTranscendentForm,
    resolveTranscendentForm,
} from '../workshop_flow.js';

/**
 * [Ver 17.1] 分馏仪 8 大超凡形态出货池（顺序即摇球釜内的等概率抽取顺序）
 * 元数据含中文名 / 图标 / 主色 / 签名基础属性，与弹珠包侧完全同源。
 */
export const TRANSCENDENT_GACHA_POOL = TRANSCENDENT_FORM_KEYS;
export const TRANSCENDENT_GACHA_META = TRANSCENDENT_MARBLE_FORMS;
export const TRANSCENDENT_GACHA_ORIGIN = 'distillation';

export const MIRACLE_UNLOCK_CHANCE = 0.025; // 未解锁稀有弹珠 2.5% 物理出货率（40 颗球舱含 1 颗奇迹珠）
const CHAMBER_BALL_COUNT = 40;

export const ARCADE_WATERWHEEL_SLOTS = 12;
export const ARCADE_SEALED_SLOTS = 6;
export const ARCADE_PINBOARD_SLOTS = 8;
export const ARCADE_BASE_CANDIDATE_COUNT = 10;
export const ARCADE_MAX_CANDIDATE_COUNT = 20;

const TRACK_W = 340;
const TRACK_H = 920;
const CX = TRACK_W / 2; // 170

// Stage 1: Mark Six 40-Ball Circular Rotary Lottery Drum + 10-Slot Holding Rack (混汞摇球釜 + 齐备候审轨)
const DRUM_CX = CX;
const DRUM_CY = 96;
const DRUM_R = 56;
const DRUM_BALL_R = 4.9;
const RACK_LEFT = 24;
const RACK_RIGHT = 316;
const RACK_TOP = 166;
const RACK_BOTTOM = 202;
const RACK_Y = 184;
const SHAKER_BOTTOM = RACK_BOTTOM; // 底部总闸出口对齐候审轨底口
const SHAKER_GATE_HALF_W = 24;

// Stage 2: 12-Bucket Rotary Waterwheel
const WHEEL_CX = 170;
const WHEEL_CY = 388;
const WHEEL_R = 108;
const WHEEL_HUB_R = 40;
const BUCKET_MID_R = 76;
const SECTOR_ANG = (Math.PI * 2) / ARCADE_WATERWHEEL_SLOTS;

// Stage 3: 5-Row Final Judgment Pinboard (8 alternating slots: 4 win + 4 miss)
// 两侧留出 28px 空间，右侧精准排布黄金边缘直通密道（Bypass Express Rail）
const BOARD_LEFT = 38;
const BOARD_RIGHT = 302;
const BOARD_W = BOARD_RIGHT - BOARD_LEFT; // 264
const SLOT_W = BOARD_W / ARCADE_PINBOARD_SLOTS; // 33
const PIN_ENTRY_Y = 556;
const PEG_R = 4.2;
const SLOT_DIV_TOP_Y = 796;
const SLOT_FLOOR_Y = 876;
const PINBOARD_SLOTS = Object.freeze(['win', 'miss', 'win', 'miss', 'win', 'miss', 'win', 'miss']);

// Stage 2 → Stage 3 物理过渡分流区 & 黄金边缘直通导轨（Bypass Express Rail）
const EXPRESS_RAIL_X = 317;
const EXPRESS_WALL_MAX_X = 326;
const EXPRESS_SPLIT_X = 307;
const EXPRESS_SPLIT_Y = 468;
const EXPRESS_SPLIT_R = 4.2;
const EXPRESS_OUTLET_X = 315;
const EXPRESS_RAIL_POINTS = Object.freeze([
    { x: 316, y: 472 },
    { x: 318, y: 506 },
    { x: EXPRESS_RAIL_X, y: 556 },
    { x: EXPRESS_RAIL_X, y: 838 },
    { x: 316, y: 862 },
    { x: EXPRESS_OUTLET_X, y: SLOT_FLOOR_Y },
]);
// 过渡区纯 2D 刚体导流墙段（顶部弧罩 + 外壁 + 主斜滑道 + 中心垂直导流喉，全程与分馏轮保持 >=31px 净宽杜绝卡珠）
const TRANSITION_WALLS = Object.freeze([
    // 顶部右侧弧形黄铜导流罩（承接分馏轮切向甩出的高速外轨弹珠）
    { x1: 238, y1: 266, x2: 296, y2: 306, rest: 0.48 },
    { x1: 296, y1: 306, x2: 324, y2: 366, rest: 0.46 },
    { x1: 324, y1: 366, x2: EXPRESS_WALL_MAX_X, y2: 484, rest: 0.42 },
    // 主斜滑道底板（从黄金分流锋尖斜向导入 Stage 3 中心导流喉右侧）
    { x1: EXPRESS_SPLIT_X, y1: EXPRESS_SPLIT_Y, x2: 248, y2: 506, rest: 0.36 },
    { x1: 248, y1: 506, x2: CX + 17, y2: 534, rest: 0.30 },
    // 中心垂直收束喉右侧壁与左侧壁（抵消右向左横冲，确保进入钉盘零左右偏置）
    { x1: CX + 17, y1: 534, x2: CX + 15, y2: PIN_ENTRY_Y + 2, rest: 0.26 },
    { x1: CX - 17, y1: 506, x2: CX - 15, y2: PIN_ENTRY_Y + 2, rest: 0.24 },
    // 左侧防溢出护板（防止高反弹球越过中心喉飞到左侧）
    { x1: 112, y1: 484, x2: CX - 17, y2: 506, rest: 0.32 },
]);
const EXPRESS_RAIL_CLAMP_YS = Object.freeze([528, 608, 688, 768, 838]);

const BASE_STARTER_POOL = ['white', 'damage', 'bounce'];
const RARE_ELEMENTAL_POOL = ['pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom'];
const ULTRA_RARE_POOL = ['laser', 'explosive', 'echo', 'resonance', 'rainbow', 'matryoshka'];
const ALL_ELEMENTAL_POOL = [
    'pyro', 'cryo', 'lightning', 'venom', 'pierce', 'bounce',
    'scatter', 'laser', 'echo', 'explosive', 'damage',
];

const RARITY_TIER_RANK = Object.freeze({
    common: 0,
    rare: 1,
    epic: 2,
    ultra: 3,
    legendary: 3,
    miracle: 4,
});

// 演出只读取品阶。属性控制珠芯色相，不参与光效、落位或出货文字的选色。
const GOLD_SPOTLIGHT = Object.freeze({
    primary: '#fde047', secondary: '#f59e0b', core: '#fef9c3', halo: '#d97706',
    rays: 12, durations: [0.62, 0.54, 0.68],
    banner: '✦ 传说现世!', delivery: '✦ 传说金光出货!', closeup: '金光慢动作特写',
});
export const GACHA_SPOTLIGHT_PALETTES = Object.freeze({
    rare: Object.freeze({
        primary: '#38bdf8', secondary: '#60a5fa', core: '#e0f2fe', halo: '#0284c7',
        rays: 6, durations: [0.42, 0.36, 0.48],
        banner: '✦ 稀有蓝光!', delivery: '✦ 稀有蓝光出货!', closeup: '蓝光慢动作特写',
    }),
    epic: Object.freeze({
        primary: '#c084fc', secondary: '#a855f7', core: '#f3e8ff', halo: '#7e22ce',
        rays: 9, durations: [0.52, 0.46, 0.60],
        banner: '✦ 史诗紫光!', delivery: '✦ 史诗紫光出货!', closeup: '紫光慢动作特写',
    }),
    ultra: GOLD_SPOTLIGHT,
    legendary: GOLD_SPOTLIGHT,
    miracle: Object.freeze({
        ...GOLD_SPOTLIGHT, rays: 14, durations: [0.72, 0.64, 0.78],
        banner: '✦ 奇迹金珠现世!', delivery: '✦ 奇迹金光出货!',
    }),
    transcendent: Object.freeze({
        ...GOLD_SPOTLIGHT, secondary: '#fff7cc', core: '#ffffff', rays: 16, durations: [0.86, 0.78, 0.92],
        banner: '✦✦ 超凡珠现世!', delivery: '✦✦ 超凡珠现世!', closeup: '圣金慢动作特写',
    }),
});

function spotlightPalette(tier, isTranscendent = false) {
    return GACHA_SPOTLIGHT_PALETTES[isTranscendent ? 'transcendent' : tier];
}

function ballPalette(ball) {
    return spotlightPalette(getGachaMarbleRarityTier(ball), ball.isTranscendent || ball.transcendentForm);
}

function lightTint(hex, alpha) {
    return hex + Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0');
}

/**
 * [Ver 16.6] 判定抽奖弹珠稀有度层级（驱动三阶段高稀有度慢动作与炫光演出）
 * @param {object|string} ball
 * @returns {'miracle' | 'legendary' | 'epic' | 'rare' | 'common'}
 */
export function getGachaMarbleRarityTier(ball) {
    if (!ball) return 'common';
    if (typeof ball === 'object') {
        if (ball.miracle || ball.isTranscendent || ball.transcendentForm || isTranscendentMarbleType(ball.type)) return 'miracle';
        const explicit = String(ball.rarity || ball.tier || '').toLowerCase();
        if (explicit === 'transcendent' || explicit === 'miracle' || explicit === 'mythic') return 'miracle';
        if (explicit === 'legendary' || explicit === 'ultra') return 'legendary';
        if (explicit === 'epic') return 'epic';
        if (explicit === 'rare') return 'rare';
    }
    const type = typeof ball === 'string' ? ball : ball.type;
    if (ULTRA_RARE_POOL.includes(type)) return 'legendary';
    if (RARE_ELEMENTAL_POOL.includes(type)) return 'rare';
    return 'common';
}

/**
 * [Ver 13.4] 是否为触发慢动作与品阶光特效的高稀有度弹珠（稀有元素 / 超凡高阶 / 奇迹金珠）
 */
export function isHighRarityGachaBall(ball) {
    return getGachaMarbleRarityTier(ball) !== 'common';
}

const DEFAULT_GACHA_CHAMBER = Object.freeze({
    totalBalls: CHAMBER_BALL_COUNT,
    miracleBallCount: 1,
    miracleChance: MIRACLE_UNLOCK_CHANCE,
    starterQuotas: { bounce: 5, damage: 3 },
    bounceQuotaByRound: { early: 5, mid: 4, late: 4 },
    damageQuotaByRound: { early: 3, mid: 3, late: 2 },
    unlockedCategoryQuotas: {
        rareCore: {
            types: RARE_ELEMENTAL_POOL,
            baseCount: 1,
            lateRoundThreshold: 8,
            lateCount: 2,
            maxPerType: 2,
            totalCapEarly: 4,
            totalCapLate: 8,
        },
        highSpecial: {
            types: ULTRA_RARE_POOL,
            baseCount: 1,
            maxPerType: 1,
            totalCapEarly: 1,
            totalCapMid: 2,
            totalCapLate: 3,
        },
    },
    minWhiteByRound: [
        { maxRound: 4, minWhite: 28 },
        { maxRound: 9, minWhite: 25 },
        { maxRound: 14, minWhite: 22 },
        { maxRound: 999, minWhite: 20 },
    ],
});

const MARBLE_NAMES = {
    white: '纯净胚珠',
    damage: '赤裂增伤珠',
    bounce: '粉弹回弹珠',
    pierce: '紫锋穿透珠',
    pyro: '炽焰火种珠',
    cryo: '霜晶冰核珠',
    lightning: '金弧雷霆珠',
    venom: '翠蚀剧毒珠',
    scatter: '簇叠散射珠',
    laser: '虹核激光珠',
    echo: '幻影回响珠',
    explosive: '高爆火药珠',
    resonance: '共鸣星尘珠',
    rainbow: '七彩棱镜珠',
    matryoshka: '嵌套魔偶珠',
};

function normalizeAngle(ang) {
    const twoPi = Math.PI * 2;
    return ((ang % twoPi) + twoPi) % twoPi;
}

function getGachaChamberConfig() {
    const raw = CONFIG?.balance?.v12Funnel?.gachaChamber || {};
    const rawCats = raw.unlockedCategoryQuotas || {};
    return {
        ...DEFAULT_GACHA_CHAMBER,
        ...raw,
        starterQuotas: { ...DEFAULT_GACHA_CHAMBER.starterQuotas, ...(raw.starterQuotas || {}) },
        bounceQuotaByRound: { ...DEFAULT_GACHA_CHAMBER.bounceQuotaByRound, ...(raw.bounceQuotaByRound || {}) },
        damageQuotaByRound: { ...DEFAULT_GACHA_CHAMBER.damageQuotaByRound, ...(raw.damageQuotaByRound || {}) },
        unlockedCategoryQuotas: {
            rareCore: { ...DEFAULT_GACHA_CHAMBER.unlockedCategoryQuotas.rareCore, ...(rawCats.rareCore || {}) },
            highSpecial: { ...DEFAULT_GACHA_CHAMBER.unlockedCategoryQuotas.highSpecial, ...(rawCats.highSpecial || {}) },
        },
        minWhiteByRound: Array.isArray(raw.minWhiteByRound) && raw.minWhiteByRound.length > 0
            ? raw.minWhiteByRound
            : DEFAULT_GACHA_CHAMBER.minWhiteByRound,
    };
}

function resolveMinWhiteForRound(minWhiteByRound, round) {
    for (const tier of minWhiteByRound) {
        if (round <= (Number(tier?.maxRound) || 999)) {
            return Math.max(0, Math.floor(Number(tier?.minWhite) || 20));
        }
    }
    return 20;
}

/**
 * 解析当前局内「遗物已解锁」与「未解锁稀有」两个弹珠池
 * [Ver 12.0 保持] 仅认遗物 unlock_marble / 显式解锁 / 局外显著加权(>基础表) 属性。
 */
export function resolveRelicMarblePools(game) {
    const unlocked = new Set(BASE_STARTER_POOL);
    const owned = new Set(Array.isArray(game?.ownedRelics) ? game.ownedRelics : []);
    for (const relic of (RELIC_DB || [])) {
        if (relic?.effect === 'unlock_marble' && relic.marbleType && owned.has(relic.id)) {
            unlocked.add(relic.marbleType);
        }
    }
    if (Array.isArray(game?.unlockedMarbles)) {
        for (const t of game.unlockedMarbles) {
            if (ALL_ELEMENTAL_POOL.includes(t) || ULTRA_RARE_POOL.includes(t)) unlocked.add(t);
        }
    }
    if (game?.unlockedWeights && typeof game.unlockedWeights === 'object') {
        const baseProbs = CONFIG?.probabilities || {};
        for (const [k, w] of Object.entries(game.unlockedWeights)) {
            const baseW = Number(baseProbs[k]) || 0;
            const curW = Number(w) || 0;
            if (curW > baseW && (ALL_ELEMENTAL_POOL.includes(k) || ULTRA_RARE_POOL.includes(k))) {
                unlocked.add(k);
            }
        }
    }
    const unlockedList = Array.from(unlocked);
    const lockedList = ALL_ELEMENTAL_POOL.filter(t => !unlocked.has(t));
    return { unlockedList, lockedList };
}

/**
 * [Ver 12.0] 计算 40 颗物理球舱的真实概率漏斗配比（直接消费 CONFIG.balance.v12Funnel.gachaChamber）
 */
export function computeChamberDistribution(game, pack = null) {
    const cfg = getGachaChamberConfig();
    const totalBalls = Math.max(10, Math.floor(Number(cfg.totalBalls) || CHAMBER_BALL_COUNT));
    const { unlockedList, lockedList } = resolveRelicMarblePools(game);
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const rareCoreCfg = cfg.unlockedCategoryQuotas.rareCore;
    const highSpecialCfg = cfg.unlockedCategoryQuotas.highSpecial;
    const rareCoreTypes = Array.isArray(rareCoreCfg.types) ? rareCoreCfg.types : RARE_ELEMENTAL_POOL;
    const highSpecialTypes = Array.isArray(highSpecialCfg.types) ? highSpecialCfg.types : ULTRA_RARE_POOL;

    const isMaterialPack = !!(
        pack
        && Array.isArray(pack.marbleTypes)
        && pack.marbleTypes.length > 0
        && (
            pack.preservePackSize === true
            || pack.source === 'grind_material_pack'
            || pack.source === 'boss_pack_choice'
            || !!pack.packDirection
        )
    );
    if (isMaterialPack) {
        const miracleCount = lockedList.length > 0
            ? Math.min(1, Math.max(0, Math.floor(Number(cfg.miracleBallCount ?? 1))))
            : 0;
        const poolSlots = Math.max(1, totalBalls - miracleCount);
        const packTypes = pack.marbleTypes.map(t => (t === 'normal' ? 'white' : (t || 'white')));
        const rawFreq = {};
        for (const t of packTypes) rawFreq[t] = (rawFreq[t] || 0) + 1;

        const counts = {};
        let allocated = 0;
        const entries = Object.entries(rawFreq);
        for (const [t, cnt] of entries) {
            const scaled = Math.max(1, Math.round((cnt / packTypes.length) * poolSlots));
            counts[t] = scaled;
            allocated += scaled;
        }
        // 精确对齐到 poolSlots
        while (allocated > poolSlots) {
            const largest = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
            if (!largest || largest[1] <= 1) break;
            counts[largest[0]] -= 1;
            allocated -= 1;
        }
        while (allocated < poolSlots) {
            const targetKey = pack.biasMarble && counts[pack.biasMarble] != null ? pack.biasMarble : (entries[0]?.[0] || 'white');
            counts[targetKey] = (counts[targetKey] || 0) + 1;
            allocated += 1;
        }

        const whiteCount = counts.white || 0;
        const rareTotal = Object.entries(counts)
            .filter(([k]) => rareCoreTypes.includes(k))
            .reduce((s, [, v]) => s + v, 0);
        const ultraTotal = Object.entries(counts)
            .filter(([k]) => highSpecialTypes.includes(k))
            .reduce((s, [, v]) => s + v, 0);
        const artSpec = resolveMarblePackArtSpec(pack);
        return {
            totalBalls,
            counts,
            whiteCount,
            minWhite: whiteCount,
            bounceCount: counts.bounce || 0,
            damageCount: counts.damage || 0,
            specialCount: Math.max(0, poolSlots - whiteCount - (counts.bounce || 0) - (counts.damage || 0)),
            rareTotal,
            ultraTotal,
            miracleCount,
            unlockedList,
            lockedList,
            packMeta: {
                name: pack.sourceLabel || pack.name || artSpec.title,
                rarity: pack.rarity || artSpec.rarity || 'rare',
                packDirection: pack.packDirection || null,
                biasMarble: pack.biasMarble || null,
                artSpec,
                targetDrawCount: packTypes.length,
            },
        };
    }

    const unlockedRare = unlockedList.filter(t => rareCoreTypes.includes(t));
    const unlockedUltra = unlockedList.filter(t => highSpecialTypes.includes(t));
    const hasSpecialUnlocked = unlockedRare.length > 0 || unlockedUltra.length > 0;

    const counts = {};
    const addCount = (type, n) => {
        const v = Math.max(0, Math.floor(n));
        if (v > 0) counts[type] = (counts[type] || 0) + v;
    };

    const miracleCount = lockedList.length > 0
        ? Math.min(1, Math.max(0, Math.floor(Number(cfg.miracleBallCount ?? 1))))
        : 0;
    const minWhite = Math.min(
        totalBalls - miracleCount,
        resolveMinWhiteForRound(cfg.minWhiteByRound, round)
    );
    let remainingNonWhiteBudget = Math.max(0, totalBalls - miracleCount - minWhite);

    const phaseKey = round <= 4 ? 'early' : (round <= 11 ? 'mid' : 'late');

    const bounceTarget = (!hasSpecialUnlocked && round <= 2)
        ? Math.floor(Number(cfg.starterQuotas.bounce ?? 5))
        : Math.floor(Number(cfg.bounceQuotaByRound[phaseKey] ?? cfg.starterQuotas.bounce ?? 4));
    const bounceCount = Math.min(Math.max(0, bounceTarget), remainingNonWhiteBudget);
    addCount('bounce', bounceCount);
    remainingNonWhiteBudget -= bounceCount;

    const damageTarget = (!hasSpecialUnlocked && round <= 2)
        ? Math.floor(Number(cfg.starterQuotas.damage ?? 3))
        : Math.floor(Number(cfg.damageQuotaByRound[phaseKey] ?? cfg.starterQuotas.damage ?? 2));
    const damageCount = Math.min(Math.max(0, damageTarget), remainingNonWhiteBudget);
    addCount('damage', damageCount);
    remainingNonWhiteBudget -= damageCount;

    const ultraPhaseCap = round <= 7
        ? Number(highSpecialCfg.totalCapEarly ?? 1)
        : (round <= 13 ? Number(highSpecialCfg.totalCapMid ?? 2) : Number(highSpecialCfg.totalCapLate ?? 3));
    let ultraBudget = Math.min(remainingNonWhiteBudget, Math.max(0, Math.floor(ultraPhaseCap)));
    let ultraTotal = 0;
    const perUltra = Math.min(
        Math.max(0, Math.floor(Number(highSpecialCfg.maxPerType ?? 1))),
        Math.max(0, Math.floor(Number(highSpecialCfg.baseCount ?? 1)))
    );
    for (const type of unlockedUltra) {
        if (ultraBudget <= 0 || perUltra <= 0) break;
        const alloc = Math.min(perUltra, ultraBudget);
        addCount(type, alloc);
        ultraTotal += alloc;
        ultraBudget -= alloc;
        remainingNonWhiteBudget -= alloc;
    }

    const lateThreshold = Math.max(1, Math.floor(Number(rareCoreCfg.lateRoundThreshold ?? 8)));
    const isLateRare = round >= lateThreshold;
    const rareCap = isLateRare
        ? Number(rareCoreCfg.totalCapLate ?? 8)
        : Number(rareCoreCfg.totalCapEarly ?? 4);
    let rareBudget = Math.min(remainingNonWhiteBudget, Math.max(0, Math.floor(rareCap)));
    let rareTotal = 0;
    if (unlockedRare.length > 0 && rareBudget > 0) {
        const basePer = Math.max(1, Math.floor(Number(rareCoreCfg.baseCount ?? 1)));
        const targetPer = isLateRare
            ? Math.min(Math.floor(Number(rareCoreCfg.maxPerType ?? 2)), Math.floor(Number(rareCoreCfg.lateCount ?? 2)))
            : basePer;
        for (const type of unlockedRare) {
            if (rareBudget <= 0) break;
            const alloc = Math.min(basePer, rareBudget);
            addCount(type, alloc);
            rareTotal += alloc;
            rareBudget -= alloc;
            remainingNonWhiteBudget -= alloc;
        }
        if (rareBudget > 0 && targetPer > basePer) {
            for (const type of unlockedRare) {
                if (rareBudget <= 0) break;
                const current = counts[type] || 0;
                if (current >= targetPer) continue;
                const extra = Math.min(targetPer - current, rareBudget, 1);
                addCount(type, extra);
                rareTotal += extra;
                rareBudget -= extra;
                remainingNonWhiteBudget -= extra;
            }
        }
    }

    const allocatedNonWhite = Object.values(counts).reduce((sum, n) => sum + n, 0);
    const whiteCount = Math.max(0, totalBalls - miracleCount - allocatedNonWhite);
    counts.white = whiteCount;

    const specialTotal = rareTotal + ultraTotal;
    return {
        totalBalls,
        counts,
        whiteCount,
        minWhite,
        bounceCount: counts.bounce || 0,
        damageCount: counts.damage || 0,
        specialCount: specialTotal,
        rareTotal,
        ultraTotal,
        miracleCount,
        unlockedList,
        lockedList,
    };
}

/**
 * 格式化分馏仪顶栏透明概率构成文案，如「白31 · 弹5 · 伤3 · ✦1」
 */
export function formatChamberDistributionSummary(plan) {
    if (!plan) return '';
    const parts = [
        `白${plan.whiteCount}`,
        `弹${plan.bounceCount}`,
        `伤${plan.damageCount}`,
    ];
    if (plan.specialCount > 0) parts.push(`特${plan.specialCount}`);
    if (plan.miracleCount > 0) parts.push(`✦${plan.miracleCount}`);
    return parts.join(' · ');
}

/**
 * [Ver 13.6] 渲染分馏仪顶栏「像素弹珠 ICON 插画 + 数量」配比条（替代纯文字简写）
 */
export function renderChamberCompositionChipsHtml(plan) {
    if (!plan) return '';
    const items = [];
    const pushItem = (type, count, opts = {}) => {
        if (!count || count <= 0) return;
        let url = '';
        try {
            const c = getMetallicMarbleCanvas({ type, miracle: !!opts.miracle }, 16)
                || getAmmoTokenCanvas(makePreviewRecipe(type), 16);
            if (typeof c?.toDataURL === 'function') url = c.toDataURL();
        } catch { /* headless fallback */ }
        const label = opts.label || MARBLE_NAMES[type] || type;
        const iconHtml = url
            ? `<img src="${url}" alt="${label}" class="gacha-comp-img" />`
            : `<span class="gacha-comp-dot" style="background:${opts.color || '#cbd5e1'};"></span>`;
        items.push(`<span class="gacha-comp-chip${opts.miracle ? ' is-miracle' : ''}" title="${label} ×${count}">${iconHtml}<span>×${count}</span></span>`);
    };
    pushItem('white', plan.whiteCount, { color: '#e2e8f0' });
    pushItem('bounce', plan.bounceCount, { color: '#f472b6' });
    pushItem('damage', plan.damageCount, { color: '#ef4444' });
    const counts = plan.counts || {};
    const specialKeys = Object.keys(counts).filter(k => k !== 'white' && k !== 'bounce' && k !== 'damage' && counts[k] > 0);
    if (specialKeys.length > 0 && specialKeys.length <= 3) {
        for (const k of specialKeys) {
            pushItem(k, counts[k], { color: getAttrMeta(k).color });
        }
    } else if (plan.specialCount > 0) {
        pushItem(specialKeys[0] || 'pyro', plan.specialCount, { label: '稀有属性珠', color: '#fb923c' });
    }
    if (plan.miracleCount > 0) {
        items.push(`<span class="gacha-comp-chip is-miracle" title="奇迹金珠 ×${plan.miracleCount}"><span class="gacha-comp-star">✦</span><span>×${plan.miracleCount}</span></span>`);
    }
    return items.join('');
}

function enrichGachaMarbleMeta(entry) {
    const type = entry?.type || 'white';
    // [Ver 17.1] 超凡珠（transcendent:<formKey>）统一走「奇迹金珠」金光演出与 transcendent 品阶
    const transcendentMeta = resolveTranscendentForm(entry?.transcendentForm || type);
    const isTranscendent = !!transcendentMeta;
    const miracle = !!entry?.miracle || isTranscendent;
    const rarity = (miracle || isTranscendent)
        ? 'transcendent'
        : resolveMarbleTier({ type, rarity: entry?.rarity });
    // 单层特殊属性（laser / overcharge / echo）自带层数严格钳制为 1
    const innateStacks = isTranscendent
        ? 1
        : clampSingleLayerStackCount(type, resolveMarbleInnateStacks({ type, rarity, miracle }, entry?.innateStacks));
    return {
        ...entry,
        type,
        miracle,
        rarity,
        innateStacks,
        ...(isTranscendent ? {
            transcendentForm: transcendentMeta.key,
            transcendentFormName: transcendentMeta.name,
            transcendentOrigin: entry?.transcendentOrigin || TRANSCENDENT_GACHA_ORIGIN,
        } : {}),
        name: entry?.name || (isTranscendent ? transcendentMeta.name : (MARBLE_NAMES[type] || type)),
    };
}

/**
 * [Ver 17.1] 判定一颗命中出货口的弹珠最终落盘的「超凡形态」
 *  - 弹珠自带 transcendentForm（奇迹金珠在摇球釜内已锁定形态）→ 直接采用
 *  - 弹珠本身 type 已是 transcendent:<formKey>（弹珠包出货）→ 沿用
 *  - 其它奇迹金珠兜底 → 从 8 大池即时摇 1 个（保证永不产出无形态的超凡珠）
 */
function resolveTranscendentDeliveryMeta(ball, rng = Math.random) {
    if (!ball) return null;
    const locked = resolveTranscendentForm(ball.transcendentForm);
    if (locked) return locked;
    if (isTranscendentMarbleType(ball.type)) return resolveTranscendentForm(ball.type);
    if (ball.miracle) return resolveTranscendentForm(pickTranscendentForm(rng));
    return null;
}

/**
 * [Ver 17.1] 把命中出货口的弹珠落盘成最终结果条目（超凡珠在此唯一转正）
 */
function buildDeliveredMarbleItem(ball, extra = {}, rng = Math.random) {
    const transcendentMeta = resolveTranscendentDeliveryMeta(ball, rng);
    if (!transcendentMeta) {
        return enrichGachaMarbleMeta({
            type: ball.type,
            miracle: ball.miracle,
            rarity: ball.rarity,
            innateStacks: ball.innateStacks,
            name: ball.name,
            ...extra,
        });
    }
    ball.transcendentForm = transcendentMeta.key;
    ball.name = transcendentMeta.name;
    ball.transcendentDelivered = true;
    return enrichGachaMarbleMeta({
        type: makeTranscendentMarbleType(transcendentMeta.key),
        miracle: true,
        rarity: 'transcendent',
        innateStacks: 1,
        name: transcendentMeta.name,
        transcendentForm: transcendentMeta.key,
        transcendentOrigin: TRANSCENDENT_GACHA_ORIGIN,
        ...extra,
    });
}

function buildFunnelBag(plan, rng = Math.random, round = 1) {
    const bag = [];
    const nonWhiteIndices = [];
    const packRar = plan?.packMeta?.rarity || null;
    for (const [type, qty] of Object.entries(plan.counts || {})) {
        for (let i = 0; i < qty; i++) {
            let rarity = resolveMarbleTier({ type });
            if (type !== 'white' && type !== 'normal') {
                const roll = Number(rng()) || 0;
                if (packRar === 'legendary') {
                    rarity = roll < 0.50 ? 'legendary' : 'epic';
                } else if (packRar === 'epic') {
                    if (roll < 0.20) rarity = 'legendary';
                    else if (roll < 0.85) rarity = 'epic';
                    else if (rarity === 'common') rarity = 'rare';
                } else if (packRar === 'rare') {
                    if (roll < 0.10) rarity = 'legendary';
                    else if (roll < 0.55) rarity = 'epic';
                    else if (rarity === 'common') rarity = 'rare';
                } else {
                    if (round >= 4 && roll < 0.10) rarity = 'legendary';
                    else if (roll < 0.34) rarity = 'epic';
                    else if (roll < 0.72 && rarity === 'common') rarity = 'rare';
                }
            }
            const idx = bag.length;
            bag.push(enrichGachaMarbleMeta({ type, rarity, miracle: false, name: MARBLE_NAMES[type] || type }));
            if (type !== 'white' && type !== 'normal') nonWhiteIndices.push(idx);
        }
    }

    // 保底让 40 球分馏釜中始终可见 >=2 枚史诗(3层)与 >=3 枚稀有(2层)弹珠，避免高阶稀有度长期隐身
    const shuffleIndices = nonWhiteIndices.slice();
    for (let i = shuffleIndices.length - 1; i > 0; i--) {
        const j = Math.floor((Number(rng()) || 0) * (i + 1));
        const tmp = shuffleIndices[i];
        shuffleIndices[i] = shuffleIndices[j];
        shuffleIndices[j] = tmp;
    }
    let epicCount = bag.filter(b => b.rarity === 'epic' || b.rarity === 'legendary').length;
    for (const idx of shuffleIndices) {
        if (epicCount >= 2) break;
        if (bag[idx] && bag[idx].rarity !== 'epic' && bag[idx].rarity !== 'legendary') {
            bag[idx] = enrichGachaMarbleMeta({ ...bag[idx], rarity: 'epic', innateStacks: undefined });
            epicCount++;
        }
    }
    let rarePlusCount = bag.filter(b => b.rarity !== 'common').length;
    for (const idx of shuffleIndices) {
        if (rarePlusCount >= 5) break;
        if (bag[idx] && bag[idx].rarity === 'common') {
            bag[idx] = enrichGachaMarbleMeta({ ...bag[idx], rarity: 'rare', innateStacks: undefined });
            rarePlusCount++;
        }
    }

    for (let i = 0; i < (plan.miracleCount || 0); i++) {
        const pick = plan.lockedList?.[Math.floor(rng() * plan.lockedList.length)] || 'pyro';
        // [Ver 17.1] 摇球釜内 1 颗「奇迹金珠」预先锁定 8 大超凡形态之一，命中出货口即转正
        const formMeta = resolveTranscendentForm(pickTranscendentForm(rng)) || TRANSCENDENT_GACHA_META.wind;
        bag.push(enrichGachaMarbleMeta({
            type: pick,
            miracle: true,
            name: formMeta.name,
            transcendentForm: formMeta.key,
            transcendentOrigin: TRANSCENDENT_GACHA_ORIGIN,
        }));
    }
    return bag;
}

/**
 * 兜底无头抽取函数（与 40 球物理漏斗共用同一份配比，确保概率 100% 一致）
 */
export function rollRelicGatedMarbles(game, count = 3, rng = Math.random, pack = null) {
    const plan = computeChamberDistribution(game, pack);
    const bag = buildFunnelBag(plan, rng, Math.max(1, Math.floor(Number(game?.round) || 1)));
    const results = [];
    const drawCount = Math.max(1, Math.floor(Number(count) || 3));
    for (let i = 0; i < drawCount; i++) {
        if (bag.length === 0) bag.push(...buildFunnelBag(plan, rng));
        const idx = Math.floor(rng() * bag.length);
        const [picked] = bag.splice(idx, 1);
        if (picked) results.push(picked);
    }
    return results;
}

/**
 * [Ver 13.0] 计算第 1 层骰盅摇珠池的候选弹珠总数 N（基础 10 颗，天赋/遗物可平滑扩容至 15 / 20 颗）
 */
export function getArcadeGachaCandidateCount(game) {
    const cfg = getGachaChamberConfig();
    const base = Math.max(8, Math.floor(Number(cfg.arcadeBaseCandidates ?? ARCADE_BASE_CANDIDATE_COUNT) || ARCADE_BASE_CANDIDATE_COUNT));
    const maxCap = Math.max(base, Math.floor(Number(cfg.arcadeMaxCandidates ?? ARCADE_MAX_CANDIDATE_COUNT) || ARCADE_MAX_CANDIDATE_COUNT));

    if (!game || typeof game !== 'object') return base;

    const explicitOverride = Number(game.arcadeGachaCandidateCount);
    if (Number.isInteger(explicitOverride) && explicitOverride >= 1) {
        return Math.min(30, explicitOverride);
    }

    const upgradeLevel = Math.max(
        0,
        Math.floor(Number(
            game.saveData?.upgrades?.gacha_pool_expand
            ?? game.saveData?.permanentUpgrades?.gacha_pool_expand
            ?? game.upgrades?.gacha_pool_expand
            ?? game.gachaPoolExpandLevel
            ?? CONFIG?.gacha?.poolExpandLevel
            ?? 0
        ) || 0)
    );

    let relicBonus = 0;
    const ownedRelics = Array.isArray(game.ownedRelics) ? game.ownedRelics : [];
    if (ownedRelics.length > 0) {
        const relicMap = new Map((RELIC_DB || []).map(r => [r.id, r]));
        for (const relicId of ownedRelics) {
            const def = relicMap.get(relicId);
            if (def && (def.effect === 'gacha_pool_expand' || Number(def.gachaPoolBonus) > 0)) {
                relicBonus += Math.max(0, Math.floor(Number(def.gachaPoolBonus ?? 5) || 5));
            } else if (relicId === 'gacha_pool_expand' || relicId === 'relic_gacha_pool_expand' || relicId === 'brass_hopper') {
                relicBonus += 5;
            }
        }
    }

    const flatBonus = Math.max(0, Math.floor(Number(game.arcadeGachaCandidateBonus ?? 0) || 0));
    return Math.max(base, Math.min(maxCap, base + upgradeLevel * 5 + relicBonus + flatBonus));
}

function makePreviewRecipe(type, meta = null) {
    // [Ver 17.1] 超凡珠预览：按签名基础属性出图（金光 + 元素主色）
    const transcendentMeta = resolveTranscendentForm(meta?.transcendentForm || type);
    if (transcendentMeta) {
        return {
            damage: transcendentMeta.baseDamage,
            ...transcendentMeta.attrs,
            _marbleType: type,
            _marbleRarity: 'transcendent',
            _innateStacks: 1,
            _isMarblePreview: true,
            _isMiracle: true,
            _transcendentForm: transcendentMeta.key,
            isTranscendent: true,
        };
    }
    const rarity = meta?.miracle ? 'transcendent' : resolveMarbleTier(meta || type);
    // 单层特殊属性弹珠的自带层数严格钳制为 1
    const innateStacks = clampSingleLayerStackCount(type, resolveMarbleInnateStacks(meta || { type, rarity }));
    const base = {
        damage: 1,
        _marbleType: type,
        _marbleRarity: rarity,
        _innateStacks: innateStacks,
        _isMarblePreview: true,
    };
    if (meta?.miracle) base._isMiracle = true;
    if (type === 'damage') base.damage = 1 + innateStacks;
    else if (type === 'laser') { base.laser = Math.min(1, innateStacks); base.isLaser = true; }
    else if (type === 'explosive') { base.explosive = true; base.damage = Math.max(1, innateStacks); }
    else if (type !== 'white' && type !== 'normal') base[type] = innateStacks;
    return base;
}

// [Ver 13.4] 已彻底移除零散本地 AudioContext，所有抽奖音效统一经 src/audio.js 炼金音频引擎发声

/**
 * [Ver 12.0 兼容保留] 构建 40 颗真实概率漏斗物理球舱实体池
 */
export function buildPhysicalChamberBalls(game, domeR = 72, existingPlan = null) {
    const plan = existingPlan || computeChamberDistribution(game);
    const entries = buildFunnelBag(plan, Math.random);

    for (let i = entries.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = entries[i];
        entries[i] = entries[j];
        entries[j] = tmp;
    }

    const r = Math.max(6.2, Math.min(7.8, domeR * 0.105));
    const maxPlaceR = Math.max(18, domeR - r - 5);
    return entries.map((entry, idx) => {
        const ring = Math.sqrt((idx + 0.5) / entries.length) * maxPlaceR;
        const ang = idx * 2.39996 + Math.random() * 0.45;
        return {
            ...entry,
            id: idx,
            recipe: makePreviewRecipe(entry.type),
            r,
            x: Math.cos(ang) * ring,
            y: Math.sin(ang) * ring * 0.85 - 6,
            vx: (Math.random() - 0.5) * 140,
            vy: (Math.random() - 0.5) * 120,
            state: 'dome',
            chuteT: 0,
            slotIdx: -1,
        };
    });
}

/**
 * 构建第 3 层 5 行镜面对称物理钉盘几何（7 / 6 / 7 / 6 / 7 共 33 颗钉子 + 7 道槽隔板）
 * 任意相邻钉与边墙净宽 >= 28.6px（> 1.8× 弹珠直径），物理上彻底杜绝卡珠。
 */
function buildStage3PinboardGeometry() {
    const pegs = [];
    const rowYs = [602, 642, 682, 722, 762];
    for (let row = 0; row < rowYs.length; row++) {
        const y = rowYs[row];
        const evenRow = row % 2 === 0;
        const count = evenRow ? 7 : 6;
        for (let k = 0; k < count; k++) {
            const x = evenRow
                ? BOARD_LEFT + (k + 1) * SLOT_W
                : BOARD_LEFT + (k + 1.5) * SLOT_W;
            pegs.push({
                id: pegs.length,
                row,
                col: k,
                x,
                y,
                r: PEG_R,
                hitFlash: 0,
            });
        }
    }
    const dividers = [];
    for (let k = 1; k < ARCADE_PINBOARD_SLOTS; k++) {
        dividers.push({
            x: BOARD_LEFT + k * SLOT_W,
            topY: SLOT_DIV_TOP_Y,
            bottomY: SLOT_FLOOR_Y,
            halfThick: 2.8,
        });
    }
    return { pegs, dividers };
}

function quadBezierPoint(p0, p1, p2, t) {
    const mt = 1 - t;
    return {
        x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
        y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    };
}

// 预计算黄金边缘直通导轨弧长表（供零瞬移物理滑行插值）
const EXPRESS_RAIL_ARC = (() => {
    const segs = [];
    let total = 0;
    for (let i = 0; i < EXPRESS_RAIL_POINTS.length - 1; i++) {
        const a = EXPRESS_RAIL_POINTS[i];
        const b = EXPRESS_RAIL_POINTS[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        segs.push({ a, b, len, startDist: total, tx: dx / len, ty: dy / len });
        total += len;
    }
    return { segs, total };
})();

function sampleExpressRail(dist) {
    const d = Math.max(0, Math.min(EXPRESS_RAIL_ARC.total, dist));
    for (let i = 0; i < EXPRESS_RAIL_ARC.segs.length; i++) {
        const seg = EXPRESS_RAIL_ARC.segs[i];
        if (d <= seg.startDist + seg.len || i === EXPRESS_RAIL_ARC.segs.length - 1) {
            const u = Math.max(0, Math.min(1, (d - seg.startDist) / seg.len));
            return {
                x: seg.a.x + (seg.b.x - seg.a.x) * u,
                y: seg.a.y + (seg.b.y - seg.a.y) * u,
                tx: seg.tx,
                ty: seg.ty,
                progress: d / EXPRESS_RAIL_ARC.total,
            };
        }
    }
    const last = EXPRESS_RAIL_POINTS[EXPRESS_RAIL_POINTS.length - 1];
    return { x: last.x, y: last.y, tx: 0, ty: 1, progress: 1 };
}

function collideBallWithSegment(b, seg, radius) {
    const abx = seg.x2 - seg.x1;
    const aby = seg.y2 - seg.y1;
    const abLenSq = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((b.x - seg.x1) * abx + (b.y - seg.y1) * aby) / abLenSq));
    const cx = seg.x1 + abx * t;
    const cy = seg.y1 + aby * t;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const distSq = dx * dx + dy * dy;
    const minD = radius;
    if (distSq >= minD * minD) return false;
    const dist = Math.sqrt(distSq) || 0.001;
    const nx = dx / dist;
    const ny = dy / dist;
    b.x += nx * (minD - dist + 0.15);
    b.y += ny * (minD - dist + 0.15);
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
        const rest = seg.rest ?? 0.45;
        b.vx -= (1 + rest) * vn * nx;
        b.vy -= (1 + rest) * vn * ny;
        // 轻微滚动切向衰减
        const tx = -ny;
        const ty = nx;
        const vt = b.vx * tx + b.vy * ty;
        b.vx -= vt * 0.04 * tx;
        b.vy -= vt * 0.04 * ty;
    }
    return true;
}

function collideBallWithCirclePin(b, px, py, pinR, rest, rng) {
    const dx = b.x - px;
    const dy = b.y - py;
    const minD = b.r + pinR;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minD * minD) return false;
    let dist = Math.sqrt(distSq);
    let nx, ny;
    if (dist < 1e-4) {
        nx = rng() < 0.5 ? -0.707 : 0.707;
        ny = -0.707;
        dist = 0.01;
    } else {
        nx = dx / dist;
        ny = dy / dist;
    }
    b.x += nx * (minD - dist + 0.2);
    b.y += ny * (minD - dist + 0.2);
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
        b.vx -= (1 + rest) * vn * nx;
        b.vy -= (1 + rest) * vn * ny;
        if (Math.abs(nx) < 0.12) {
            b.vx += (rng() < 0.5 ? -1 : 1) * (14 + rng() * 12);
        }
    }
    return true;
}

/**
 * [Ver 14.1] 分馏仪画布弹珠渲染：
 * 统一委托全站唯一共享 5 档金属立体弹珠渲染器 `drawMetallicMarble(ctx, opts)`：
 * - 仅内部属性纹理、核心与超凡棱镜刻面随 ball.rot 物理滚动旋转；
 * - 外部 5 档金属外环、左上角主高光、菲涅耳边缘光、右下暗部阴影与接触投影 100% 锁定世界坐标系绝对静止！
 */
export function drawMarble(ctx, ball, opts = {}) {
    if (!ctx || !ball) return;
    const isMiracle = !!ball.miracle;
    const tier = isMiracle
        ? 'transcendent'
        : resolveMarbleTier(ball);
    drawMetallicMarble(ctx, {
        x: opts.x ?? ball.x ?? 0,
        y: opts.y ?? ball.y ?? 0,
        radius: Math.max(2.5, opts.radius ?? ball.r ?? 7),
        rot: Number.isFinite(opts.rot) ? opts.rot : (Number.isFinite(ball.rot) ? ball.rot : 0),
        marble: ball,
        type: ball.type || 'white',
        tier,
        miracle: isMiracle,
        expressRail: !!ball.expressRail,
        dimmed: !!opts.dimmed,
        shadow: opts.shadow !== false,
        showRarityRing: opts.showRarityRing !== false,
        ts: opts.ts || 0,
    });
}

// ── 立体锻铁/古铜工艺构件 & 矢量 ICON 绘制原语 ──
function drawRivet(ctx, x, y, r = 2.2, tone = 'brass') {
    ctx.save();
    // 凹槽投影
    ctx.fillStyle = 'rgba(2, 4, 10, 0.75)';
    ctx.beginPath();
    ctx.arc(x + 0.5, y + 0.6, r + 0.6, 0, Math.PI * 2);
    ctx.fill();
    // 金属半球本体
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0.2, x, y, r);
    if (tone === 'iron') {
        g.addColorStop(0, '#94a3b8');
        g.addColorStop(0.55, '#475569');
        g.addColorStop(1, '#1e293b');
    } else if (tone === 'gold') {
        g.addColorStop(0, '#fef9c3');
        g.addColorStop(0.52, '#f59e0b');
        g.addColorStop(1, '#78350f');
    } else {
        g.addColorStop(0, '#fde68a');
        g.addColorStop(0.55, '#b47c2b');
        g.addColorStop(1, '#4a2e0b');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function drawBeveledPlate(ctx, x, y, w, h, opts = {}) {
    const tone = opts.tone || 'iron';
    const bevel = opts.bevel ?? 2.2;
    ctx.save();
    if (opts.shadow !== false) {
        ctx.fillStyle = 'rgba(2, 4, 10, 0.56)';
        ctx.fillRect(x + 2, y + 3, w, h);
    }
    const g = ctx.createLinearGradient(x, y, x, y + h);
    if (tone === 'bronze') {
        g.addColorStop(0, '#9b7232');
        g.addColorStop(0.42, '#6c4c1e');
        g.addColorStop(1, '#3b260d');
    } else if (tone === 'gold') {
        g.addColorStop(0, '#f5c756');
        g.addColorStop(0.45, '#b88022');
        g.addColorStop(1, '#66400c');
    } else if (tone === 'emerald') {
        g.addColorStop(0, '#1e5746');
        g.addColorStop(0.5, '#12382e');
        g.addColorStop(1, '#0a201b');
    } else {
        g.addColorStop(0, '#313a4c');
        g.addColorStop(0.48, '#1e2533');
        g.addColorStop(1, '#111622');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // 双层斜面倒角：左上高光 + 右下深影
    ctx.fillStyle = tone === 'gold' ? 'rgba(255, 250, 210, 0.58)' : (tone === 'bronze' ? 'rgba(253, 224, 152, 0.40)' : 'rgba(203, 213, 225, 0.24)');
    ctx.fillRect(x, y, w, bevel);
    ctx.fillRect(x, y, bevel, h);
    ctx.fillStyle = 'rgba(2, 5, 12, 0.68)';
    ctx.fillRect(x, y + h - bevel, w, bevel);
    ctx.fillRect(x + w - bevel, y, bevel, h);

    // 内层细倒角槽线
    if (w >= 14 && h >= 12) {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + bevel + 0.5, y + bevel + 0.5, w - bevel * 2 - 1, h - bevel * 2 - 1);
    }

    if (opts.rivets) {
        const inset = Math.min(6, Math.max(3.5, Math.min(w, h) * 0.22));
        const rr = opts.rivetR ?? 1.8;
        const rTone = tone === 'iron' ? 'iron' : 'brass';
        drawRivet(ctx, x + inset, y + inset, rr, rTone);
        drawRivet(ctx, x + w - inset, y + inset, rr, rTone);
        if (h >= 16) {
            drawRivet(ctx, x + inset, y + h - inset, rr, rTone);
            drawRivet(ctx, x + w - inset, y + h - inset, rr, rTone);
        }
    }
    ctx.restore();
}

function drawPadlockIcon(ctx, x, y, size = 10, opts = {}) {
    const mode = opts.mode || 'iron'; // 'iron' | 'locked' | 'unlocked' | 'gold'
    const s = size * 0.5;
    ctx.save();
    ctx.translate(x, y);

    const bodyFill = mode === 'locked'
        ? '#dc2626'
        : (mode === 'unlocked' ? '#34d399' : (mode === 'gold' ? '#f4c856' : '#64748b'));
    const bodyStroke = mode === 'locked'
        ? '#fecaca'
        : (mode === 'unlocked' ? '#a7f3d0' : (mode === 'gold' ? '#fef08a' : '#cbd5e1'));
    const shackleColor = mode === 'locked' ? '#fca5a5' : (mode === 'unlocked' ? '#6ee7b7' : '#cbd5e1');

    // 锁环（开启态向右侧弹开）
    ctx.strokeStyle = shackleColor;
    ctx.lineWidth = Math.max(1.4, size * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (mode === 'unlocked') {
        ctx.arc(s * 0.24, -s * 0.42, s * 0.48, Math.PI * 1.15, Math.PI * 1.98);
    } else {
        ctx.arc(0, -s * 0.26, s * 0.48, Math.PI, 0);
        ctx.lineTo(s * 0.48, s * 0.04);
        ctx.moveTo(-s * 0.48, -s * 0.26);
        ctx.lineTo(-s * 0.48, s * 0.04);
    }
    ctx.stroke();

    // 锁体底影 + 倒角锁身
    const bw = s * 1.48;
    const bh = s * 1.12;
    ctx.fillStyle = 'rgba(2, 5, 12, 0.72)';
    ctx.fillRect(-bw * 0.5 + 0.8, -s * 0.02 + 1.0, bw, bh);
    ctx.fillStyle = bodyFill;
    ctx.fillRect(-bw * 0.5, -s * 0.02, bw, bh);
    ctx.strokeStyle = bodyStroke;
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-bw * 0.5, -s * 0.02, bw, bh);

    // 锁孔小图标
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.arc(0, s * 0.44, Math.max(1.0, s * 0.19), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-Math.max(0.6, s * 0.10), s * 0.48, Math.max(1.2, s * 0.20), s * 0.36);

    ctx.restore();
}

function drawChevronArrow(ctx, x, y, size, angle, color, lineWidth = 1.8) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.55, -size * 0.42);
    ctx.lineTo(0, size * 0.26);
    ctx.lineTo(size * 0.55, -size * 0.42);
    ctx.stroke();
    ctx.restore();
}

// @perf-impact: 出货槽按当前出货珠换色，低档不启用阴影。
function drawWinChuteIcon(ctx, cx, topY, floorY, pulse, ts, palette, isLowPerf) {
    ctx.save();
    const iconY = topY + 18;
    const primary = palette?.primary || '#fbbf24';
    const glowColor = palette?.primary || '#34d399';
    const liquidColor = palette?.secondary || '#10b981';

    // 璀璨古铜炼金烧瓶图标（完全替代“出货”文字）
    ctx.save();
    ctx.translate(cx, iconY);
    if (!isLowPerf && pulse > 0.05) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 5 * pulse;
    }
    // 瓶颈与古铜口沿
    ctx.fillStyle = '#d4a644';
    ctx.fillRect(-3.6, -9.5, 7.2, 2.2);
    ctx.fillStyle = '#926828';
    ctx.fillRect(-2.4, -7.3, 4.8, 3.2);
    // 圆底炼金玻璃烧瓶身
    ctx.beginPath();
    ctx.moveTo(-2.4, -4.1);
    ctx.lineTo(-6.6, 4.2);
    ctx.quadraticCurveTo(-7.2, 7.4, -3.5, 7.8);
    ctx.lineTo(3.5, 7.8);
    ctx.quadraticCurveTo(7.2, 7.4, 6.6, 4.2);
    ctx.lineTo(2.4, -4.1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12, 24, 30, 0.85)';
    ctx.fill();
    // 烧瓶内发光炼金药液
    ctx.save();
    ctx.clip();
    ctx.fillStyle = liquidColor;
    ctx.fillRect(-8, 1.2, 16, 8);
    ctx.fillStyle = primary;
    ctx.fillRect(-8, 0.8, 16, 1.5);
    ctx.restore();
    // 瓶身古铜金描边 + 玻璃左侧高光
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-4.2, 3.2);
    ctx.lineTo(-2.2, -2.0);
    ctx.stroke();
    ctx.restore();

    // 底部动态金色双向下指引箭头
    const shift = ((ts * 0.028) % 9);
    for (let k = 0; k < 2; k++) {
        const ay = floorY - 24 + ((shift + k * 5.5) % 11);
        const alpha = 0.45 + 0.55 * (1 - Math.abs(ay - (floorY - 18)) / 8);
        drawChevronArrow(
            ctx,
            cx,
            ay,
            9,
            0,
            lightTint(primary, alpha),
            2.0
        );
    }
    ctx.restore();
}

// ── [Ver 15.1] 最终出货口距离感应发光（纯表现层，绝不改变概率/物理/出货判定） ──
export const CHUTE_PROXIMITY_RADIUS_RATIO = 0.18; // 18% 机箱高度（同步落于 375×667~390×844 屏高 19.7%~24.9% 区间）
export const CHUTE_PROXIMITY_RADIUS = Math.round(TRACK_H * CHUTE_PROXIMITY_RADIUS_RATIO); // 166 世界像素
export const CHUTE_PROXIMITY_EXPONENT = 1.6; // 非线性幂次：接近入洞时才明显亮起
const CHUTE_PROXIMITY_RISE_TAU = 0.035;  // 上升平滑时间常数 35ms
const CHUTE_PROXIMITY_DECAY_TAU = 0.042; // 入洞/离口衰减时间常数 42ms（120~200ms 内平滑衰减至 0）
const CHUTE_PROXIMITY_SNAP_EPS = 0.012;  // 衰减尾段归零阈值（<1.2% 暗场不可见）
const CHUTE_PROXIMITY_PRED_MAX_T = 0.24; // 落点预测前瞻时间上限（秒）
const CHUTE_PROXIMITY_G_PIN = 570;       // 第 3 段裁定钉盘重力加速度（仅用于落点预测）
const CHUTE_PROXIMITY_BEAM_MAX_H = 68;   // 标准槽向上柔和光柱满载高度（30%→100% 即 20.4→68）
const EXPRESS_PROXIMITY_BEAM_MAX_H = 54; // 黄金密道口向上柔和光柱满载高度（30%→100% 即 16.2→54）

/**
 * 暗黑炼金出货口四档倍率主题配色（×0 灰蓝 / ×1 绿 / ×2 金 / ×3 紫），严禁出现纯白刺眼
 */
export const CHUTE_PROXIMITY_THEMES = Object.freeze({
    0: Object.freeze({
        key: 'x0',
        label: '×0 灰蓝',
        rgb: Object.freeze([122, 148, 184]),
        wallRgb: Object.freeze([98, 122, 156]),
        rimIdle: '#64748b',
        rimBright: '#9cb3cf',
        beamCore: 'rgba(136, 162, 198, 0.42)',
        beamMid: 'rgba(94, 118, 150, 0.18)',
        beamEdge: 'rgba(51, 65, 85, 0)',
        intensityCap: 0.62,
    }),
    1: Object.freeze({
        key: 'x1',
        label: '×1 绿',
        rgb: Object.freeze([52, 211, 153]),
        wallRgb: Object.freeze([28, 176, 126]),
        rimIdle: '#34d399',
        rimBright: '#8ef0cb',
        beamCore: 'rgba(74, 222, 168, 0.56)',
        beamMid: 'rgba(16, 185, 129, 0.24)',
        beamEdge: 'rgba(6, 78, 59, 0)',
        intensityCap: 1.0,
    }),
    2: Object.freeze({
        key: 'x2',
        label: '×2 金',
        rgb: Object.freeze([244, 192, 68]),
        wallRgb: Object.freeze([212, 150, 38]),
        rimIdle: '#d4a644',
        rimBright: '#f9df8b',
        beamCore: 'rgba(248, 204, 88, 0.62)',
        beamMid: 'rgba(212, 146, 36, 0.26)',
        beamEdge: 'rgba(120, 53, 15, 0)',
        intensityCap: 1.0,
    }),
    3: Object.freeze({
        key: 'x3',
        label: '×3 紫',
        rgb: Object.freeze([196, 126, 248]),
        wallRgb: Object.freeze([154, 78, 224]),
        rimIdle: '#a855f7',
        rimBright: '#dfb6fc',
        beamCore: 'rgba(208, 138, 252, 0.64)',
        beamMid: 'rgba(147, 51, 234, 0.28)',
        beamEdge: 'rgba(76, 29, 149, 0)',
        intensityCap: 1.0,
    }),
    4: Object.freeze({
        key: 'rare', label: '稀有蓝光',
        rgb: Object.freeze([56, 189, 248]), wallRgb: Object.freeze([2, 132, 199]),
        rimIdle: '#60a5fa', rimBright: '#e0f2fe',
        beamCore: '#38bdf89e', beamMid: '#60a5fa42', beamEdge: '#0284c700', intensityCap: 0.85,
    }),
});

const FINAL_CHUTE_GEOMETRIES = Object.freeze([
    ...Array.from({ length: ARCADE_PINBOARD_SLOTS }, (_, i) => {
        const xMin = BOARD_LEFT + i * SLOT_W;
        const xMax = xMin + SLOT_W;
        const kind = PINBOARD_SLOTS[i];
        return Object.freeze({
            index: i,
            id: `slot_${i}`,
            kind,
            baseTier: kind === 'win' ? 1 : 0,
            xMin,
            xMax,
            cx: xMin + SLOT_W * 0.5,
            halfW: SLOT_W * 0.5,
            width: SLOT_W,
            topY: SLOT_DIV_TOP_Y,
            floorY: SLOT_FLOOR_Y,
            beamMaxH: CHUTE_PROXIMITY_BEAM_MAX_H,
        });
    }),
    Object.freeze({
        index: ARCADE_PINBOARD_SLOTS,
        id: 'express_outlet',
        kind: 'express',
        baseTier: 2,
        xMin: EXPRESS_OUTLET_X - 12,
        xMax: EXPRESS_OUTLET_X + 12,
        cx: EXPRESS_OUTLET_X,
        halfW: 12,
        width: 24,
        topY: SLOT_FLOOR_Y - 8,
        floorY: SLOT_FLOOR_Y,
        beamMaxH: EXPRESS_PROXIMITY_BEAM_MAX_H,
    }),
]);

const CHUTE_BEAM_GRAD_CACHE = new WeakMap();

export function getFinalChuteGeometries() {
    return FINAL_CHUTE_GEOMETRIES;
}

export function resolveChuteGlowTier(chute, ball = null) {
    if (!chute) return 1;
    if (Number.isInteger(chute.multiplier) && chute.multiplier >= 0 && chute.multiplier <= 3) {
        return chute.multiplier;
    }
    if (chute.kind === 'miss') return 0;
    const rarityTier = ball ? getGachaMarbleRarityTier(ball) : 'common';
    if (rarityTier === 'rare') return 4;
    if (rarityTier === 'epic') return 3;
    if (chute.kind === 'express' || rarityTier !== 'common') return 2;
    return 1;
}

export function computeBallChuteProximity(ball, chute, radius = CHUTE_PROXIMITY_RADIUS) {
    if (!ball || !chute || !(radius > 0)) return 0;
    const st = ball.state;
    if (st !== 'pinboard' && st !== 'express_rail') return 0;

    if (st === 'express_rail') {
        if (chute.kind !== 'express') return 0;
        if (ball.y >= chute.floorY - 1) return 0;
        const dy = Math.max(0, chute.topY - ball.y);
        if (dy >= radius) return 0;
        const raw = Math.max(0, Math.min(1, 1 - dy / radius));
        return Math.pow(raw, CHUTE_PROXIMITY_EXPONENT);
    }

    if (chute.kind === 'express') return 0;
    const rBall = Number.isFinite(ball.r) ? ball.r : 7;
    if (ball.y >= chute.floorY - rBall) return 0;

    if (ball.y > chute.topY) {
        const ballSlotIdx = Math.max(
            0,
            Math.min(ARCADE_PINBOARD_SLOTS - 1, Math.floor((ball.x - BOARD_LEFT) / SLOT_W))
        );
        return ballSlotIdx === chute.index ? 1 : 0;
    }

    const dy = chute.topY - ball.y;
    if (dy >= radius) return 0;

    const vx = Number.isFinite(ball.vx) ? ball.vx : 0;
    const vy = Number.isFinite(ball.vy) ? ball.vy : 0;
    const tFallRaw = (-vy + Math.sqrt(vy * vy + 2 * CHUTE_PROXIMITY_G_PIN * dy)) / CHUTE_PROXIMITY_G_PIN;
    const tPred = Math.min(CHUTE_PROXIMITY_PRED_MAX_T, Math.max(0, tFallRaw));
    const predX = Math.max(BOARD_LEFT, Math.min(BOARD_RIGHT, ball.x + vx * tPred));

    const dxMouth = predX < chute.xMin
        ? (chute.xMin - predX)
        : (predX > chute.xMax ? (predX - chute.xMax) : 0);
    const dxCenter = Math.abs(predX - chute.cx);
    const dx = dxMouth * 7.2 + dxCenter * 0.55;

    const dist = Math.hypot(dx, dy);
    if (dist >= radius) return 0;
    const raw = Math.max(0, Math.min(1, 1 - dist / radius));
    return Math.pow(raw, CHUTE_PROXIMITY_EXPONENT);
}

export function createChuteProximityState() {
    const chutes = FINAL_CHUTE_GEOMETRIES;
    const n = chutes.length;
    const tiers = new Uint8Array(n);
    const targetTiers = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
        tiers[i] = chutes[i].baseTier;
        targetTiers[i] = chutes[i].baseTier;
    }
    return {
        chutes,
        values: new Float32Array(n),
        targets: new Float32Array(n),
        tiers,
        targetTiers,
        activeCount: 0,
    };
}

export function resetChuteProximityState(proxState) {
    if (!proxState) return;
    const { chutes, values, targets, tiers, targetTiers } = proxState;
    for (let i = 0; i < chutes.length; i++) {
        values[i] = 0;
        targets[i] = 0;
        tiers[i] = chutes[i].baseTier;
        targetTiers[i] = chutes[i].baseTier;
    }
    proxState.activeCount = 0;
}

export function updateChuteProximityGlow(proxState, balls, dt, opts = {}) {
    if (!proxState) return proxState;
    const { chutes, values, targets, tiers, targetTiers } = proxState;
    const chuteCount = chutes.length;
    const radius = Number.isFinite(opts.radius) && opts.radius > 0 ? opts.radius : CHUTE_PROXIMITY_RADIUS;
    const safeDt = Math.max(0.001, Math.min(0.1, Number.isFinite(dt) ? dt : 0.016));
    const list = Array.isArray(balls) ? balls : [];
    const ballCount = list.length;

    // 1) O(球数 × 口数) 几何接近度计算：多球严格取最大值，每口独立
    for (let c = 0; c < chuteCount; c++) {
        const chute = chutes[c];
        let maxVal = 0;
        let bestTier = chute.baseTier;
        for (let bIdx = 0; bIdx < ballCount; bIdx++) {
            const b = list[bIdx];
            if (!b || (b.state !== 'pinboard' && b.state !== 'express_rail')) continue;
            const v = computeBallChuteProximity(b, chute, radius);
            if (v > maxVal) {
                maxVal = v;
                bestTier = resolveChuteGlowTier(chute, b);
            } else if (v > 0 && v === maxVal) {
                const candTier = resolveChuteGlowTier(chute, b);
                if (candTier > bestTier) bestTier = candTier;
            }
        }
        targets[c] = maxVal;
        targetTiers[c] = bestTier;
    }

    // 2) 平滑指数 lerp：逼近响应快，入洞/移除后 120~200ms 内平滑衰减归零
    const riseAlpha = 1 - Math.exp(-safeDt / CHUTE_PROXIMITY_RISE_TAU);
    const decayAlpha = 1 - Math.exp(-safeDt / CHUTE_PROXIMITY_DECAY_TAU);
    let activeCount = 0;
    for (let c = 0; c < chuteCount; c++) {
        const tgt = targets[c];
        let cur = values[c];
        if (tgt > 0.015) {
            tiers[c] = targetTiers[c];
        }
        if (tgt >= cur) {
            cur += (tgt - cur) * riseAlpha;
        } else {
            cur += (tgt - cur) * decayAlpha;
            if (tgt === 0 && cur < CHUTE_PROXIMITY_SNAP_EPS) {
                cur = 0;
                tiers[c] = chutes[c].baseTier;
            }
        }
        values[c] = cur;
        if (cur > 0.005) activeCount++;
    }
    proxState.activeCount = activeCount;
    return proxState;
}

function getCachedChuteBeamGradient(ctx, tier) {
    if (!ctx || typeof ctx.createLinearGradient !== 'function') return null;
    let map = CHUTE_BEAM_GRAD_CACHE.get(ctx);
    if (!map) {
        map = Object.create(null);
        CHUTE_BEAM_GRAD_CACHE.set(ctx, map);
    }
    const key = CHUTE_PROXIMITY_THEMES[tier] ? tier : 1;
    if (!map[key]) {
        const theme = CHUTE_PROXIMITY_THEMES[key] || CHUTE_PROXIMITY_THEMES[1];
        const g = ctx.createLinearGradient(0, 0, 0, -100);
        g.addColorStop(0, theme.beamCore);
        g.addColorStop(0.45, theme.beamMid);
        g.addColorStop(1, theme.beamEdge);
        map[key] = g;
    }
    return map[key];
}

function resolveGachaPerfQuality(game) {
    const q = game?.perfQualityLevel
        || (typeof globalThis !== 'undefined' && globalThis.window?.game?.perfQualityLevel)
        || 'high';
    return (q === 'low' || q === 'medium' || q === 'high') ? q : 'high';
}

export function drawChuteProximityInteriorGlow(ctx, chute, glow, tier, ts, isLowPerf = false) {
    if (!ctx || !chute || !(glow > 0.005)) return;
    const theme = CHUTE_PROXIMITY_THEMES[tier] || CHUTE_PROXIMITY_THEMES[chute.baseTier] || CHUTE_PROXIMITY_THEMES[1];
    const g = Math.min(1, glow) * theme.intensityCap;
    if (g <= 0.005) return;

    const breath = 0.88 + 0.12 * Math.sin((ts || 0) * 0.0085 + chute.index * 1.15);
    const [r, gr, b] = theme.rgb;
    const [wr, wg, wb] = theme.wallRgb;

    const isExpress = chute.kind === 'express';
    const xLeft = isExpress ? (chute.xMin + 2) : (chute.xMin + 3);
    const xRight = isExpress ? (chute.xMax - 2) : (chute.xMax - 3);
    const innerW = Math.max(4, xRight - xLeft);
    const yTop = chute.topY;
    const yBot = isExpress ? (chute.floorY + 2) : (chute.kind === 'win' ? chute.floorY + 12 : chute.floorY - 11);
    const depth = Math.max(10, yBot - yTop);

    ctx.save();

    // 口内壁金属高光呼吸增强（low 画质跳过内壁渐变，降级为仅描边亮度）
    if (!isLowPerf) {
        const beamGrad = getCachedChuteBeamGradient(ctx, tier);
        if (beamGrad) {
            ctx.save();
            ctx.translate(xLeft, yTop);
            ctx.scale(1, -(depth / 100));
            ctx.globalAlpha = Math.min(0.68, g * breath * 0.60);
            ctx.fillStyle = beamGrad;
            ctx.fillRect(0, -100, innerW, 100);
            ctx.restore();
        }
        const stripW = 1.3 + g * 1.5;
        const wallAlpha = (0.16 + g * 0.48) * breath;
        ctx.fillStyle = `rgba(${wr}, ${wg}, ${wb}, ${wallAlpha.toFixed(3)})`;
        ctx.fillRect(xLeft + 0.5, yTop + 1, stripW, depth * (0.45 + 0.45 * g));
        ctx.fillRect(xRight - 0.5 - stripW, yTop + 1, stripW, depth * (0.45 + 0.45 * g));
    }

    // 口沿描边亮度与线宽按 proximity 提升（高/中/低画质均保留）
    const rimAlpha = Math.min(0.95, (isLowPerf ? 0.34 : 0.28) + g * 0.64 * breath);
    const rimLineW = 1.6 + g * 2.0;
    ctx.strokeStyle = `rgba(${r}, ${gr}, ${b}, ${rimAlpha.toFixed(3)})`;
    ctx.lineWidth = rimLineW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(xLeft, yBot);
    ctx.lineTo(xLeft, yTop);
    ctx.lineTo(xRight, yTop);
    ctx.lineTo(xRight, yBot);
    ctx.stroke();

    if (g > 0.12) {
        ctx.strokeStyle = theme.rimBright;
        ctx.globalAlpha = Math.min(0.85, g * breath * 0.82);
        ctx.lineWidth = 1.0 + g * 0.9;
        ctx.beginPath();
        ctx.moveTo(xLeft + 2, yTop + 0.6);
        ctx.lineTo(xRight - 2, yTop + 0.6);
        ctx.stroke();
    }

    ctx.restore();
}

export function drawChuteProximityBeam(ctx, chute, glow, tier, ts, isLowPerf = false) {
    if (isLowPerf || !ctx || !chute || !(glow > 0.005)) return;
    const theme = CHUTE_PROXIMITY_THEMES[tier] || CHUTE_PROXIMITY_THEMES[chute.baseTier] || CHUTE_PROXIMITY_THEMES[1];
    const g = Math.min(1, glow) * theme.intensityCap;
    if (g <= 0.005) return;

    const beamGrad = getCachedChuteBeamGradient(ctx, tier);
    if (!beamGrad) return;

    const breath = 0.88 + 0.12 * Math.sin((ts || 0) * 0.0085 + chute.index * 1.15);
    const heightFrac = 0.30 + 0.70 * Math.min(1, glow);
    const beamH = (chute.beamMaxH || CHUTE_PROXIMITY_BEAM_MAX_H) * heightFrac;
    const baseHalfW = Math.max(4, chute.halfW - 3);
    const flareHalfW = baseHalfW + 3.5 + g * 3.0;
    const coreHalfW = baseHalfW * 0.50;

    ctx.save();
    ctx.translate(chute.cx, chute.topY);
    ctx.scale(1, beamH / 100);
    ctx.fillStyle = beamGrad;

    // 外层柔和散射光柱（克制暗黑炼金质感，无纯白过曝）
    ctx.globalAlpha = Math.min(0.62, g * breath * 0.56);
    ctx.beginPath();
    ctx.moveTo(-baseHalfW, 0);
    ctx.lineTo(baseHalfW, 0);
    ctx.lineTo(flareHalfW, -100);
    ctx.lineTo(-flareHalfW, -100);
    ctx.closePath();
    ctx.fill();

    // 内核柔和收束光柱
    ctx.globalAlpha = Math.min(0.46, g * breath * 0.42);
    ctx.beginPath();
    ctx.moveTo(-coreHalfW, 0);
    ctx.lineTo(coreHalfW, 0);
    ctx.lineTo(coreHalfW * 0.68, -82);
    ctx.lineTo(-coreHalfW * 0.68, -82);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
}

function drawGlassConduit(ctx, pathFn, opts = {}) {
    const outerW = opts.outerW ?? 22;
    const innerW = opts.innerW ?? 14;
    const casingColor = opts.casingColor || '#7c5823';
    const rimHi = opts.rimHi || 'rgba(253, 224, 148, 0.55)';
    const glassTint = opts.glassTint || 'rgba(120, 210, 195, 0.14)';
    const boreColor = opts.boreColor || '#080c14';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. 深色底影（赋予管道浮空立体厚度）
    ctx.save();
    ctx.translate(2.5, 3.5);
    ctx.strokeStyle = 'rgba(2, 5, 12, 0.65)';
    ctx.lineWidth = outerW + 2;
    pathFn(ctx);
    ctx.stroke();
    ctx.restore();

    // 2. 厚实古铜外管壳 + 外高光斜边
    ctx.strokeStyle = '#2a1c0a';
    ctx.lineWidth = outerW + 2;
    pathFn(ctx);
    ctx.stroke();

    ctx.strokeStyle = casingColor;
    ctx.lineWidth = outerW;
    pathFn(ctx);
    ctx.stroke();

    ctx.save();
    ctx.translate(-1.2, -1.2);
    ctx.strokeStyle = rimHi;
    ctx.lineWidth = outerW - 3;
    pathFn(ctx);
    ctx.stroke();
    ctx.restore();

    // 3. 管内深邃通道
    ctx.strokeStyle = boreColor;
    ctx.lineWidth = innerW;
    pathFn(ctx);
    ctx.stroke();

    // 4. 半透明炼金玻璃管壁反光层
    ctx.strokeStyle = glassTint;
    ctx.lineWidth = innerW - 2;
    pathFn(ctx);
    ctx.stroke();

    // 5. 管壁偏左上方锐利玻璃高光细线
    ctx.save();
    ctx.translate(-innerW * 0.24, -innerW * 0.14);
    ctx.strokeStyle = opts.specColor || 'rgba(255, 250, 232, 0.34)';
    ctx.lineWidth = 2.0;
    pathFn(ctx);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
}

// ── [Ver 15.1] 炼金分馏仪 · 暗黑炼金蒸馏实验室工坊背景装饰层（WeakMap 渐变缓存，零逐帧分配） ──
const FRACTIONATOR_BACKDROP_CACHE = new WeakMap();

function getFractionatorBackdropCache(ctx, W, H) {
    if (!ctx) return null;
    const key = `${Math.round(W)}x${Math.round(H)}`;
    let entry = FRACTIONATOR_BACKDROP_CACHE.get(ctx);
    if (entry && entry.key === key) return entry;

    const canRad = typeof ctx.createRadialGradient === 'function';
    const canLin = typeof ctx.createLinearGradient === 'function';
    const cx = W * 0.5;

    let wallVignette = null;
    if (canLin) {
        wallVignette = ctx.createLinearGradient(0, 12, 0, H - 12);
        wallVignette.addColorStop(0, 'rgba(6, 9, 16, 0.36)');
        wallVignette.addColorStop(0.24, 'rgba(10, 14, 24, 0.06)');
        wallVignette.addColorStop(0.76, 'rgba(8, 11, 20, 0.10)');
        wallVignette.addColorStop(1, 'rgba(4, 6, 12, 0.44)');
    }

    let lanternHaloL = null;
    let lanternHaloR = null;
    if (canRad) {
        lanternHaloL = ctx.createRadialGradient(50, 52, 3, 50, 52, 62);
        lanternHaloL.addColorStop(0, 'rgba(224, 170, 74, 0.17)');
        lanternHaloL.addColorStop(0.45, 'rgba(182, 120, 38, 0.065)');
        lanternHaloL.addColorStop(1, 'rgba(12, 16, 26, 0)');

        lanternHaloR = ctx.createRadialGradient(W - 50, 52, 3, W - 50, 52, 62);
        lanternHaloR.addColorStop(0, 'rgba(224, 170, 74, 0.17)');
        lanternHaloR.addColorStop(0.45, 'rgba(182, 120, 38, 0.065)');
        lanternHaloR.addColorStop(1, 'rgba(12, 16, 26, 0)');
    }

    let emeraldElixir = null;
    let amberElixir = null;
    let alcoveDepth = null;
    if (canLin) {
        emeraldElixir = ctx.createLinearGradient(0, -16, 0, 16);
        emeraldElixir.addColorStop(0, 'rgba(52, 211, 153, 0.42)');
        emeraldElixir.addColorStop(0.55, 'rgba(16, 185, 129, 0.30)');
        emeraldElixir.addColorStop(1, 'rgba(6, 78, 59, 0.48)');

        amberElixir = ctx.createLinearGradient(0, -16, 0, 16);
        amberElixir.addColorStop(0, 'rgba(251, 191, 36, 0.40)');
        amberElixir.addColorStop(0.55, 'rgba(217, 119, 6, 0.30)');
        amberElixir.addColorStop(1, 'rgba(120, 53, 15, 0.46)');

        alcoveDepth = ctx.createLinearGradient(0, -34, 0, 34);
        alcoveDepth.addColorStop(0, '#04060c');
        alcoveDepth.addColorStop(0.55, '#090d16');
        alcoveDepth.addColorStop(1, '#111725');
    }

    let drumAura = null;
    if (canRad) {
        drumAura = ctx.createRadialGradient(cx, DRUM_CY, 30, cx, DRUM_CY, 96);
        drumAura.addColorStop(0, 'rgba(196, 154, 69, 0.06)');
        drumAura.addColorStop(1, 'rgba(10, 13, 22, 0)');
    }

    entry = {
        key,
        wallVignette,
        lanternHaloL,
        lanternHaloR,
        emeraldElixir,
        amberElixir,
        alcoveDepth,
        drumAura,
    };
    FRACTIONATOR_BACKDROP_CACHE.set(ctx, entry);
    return entry;
}

function drawBackdropBrassPipe(ctx, points, width = 6, isLowPerf = false) {
    if (!points || points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 低对比投射影
    if (!isLowPerf) {
        ctx.strokeStyle = 'rgba(2, 4, 10, 0.56)';
        ctx.lineWidth = width + 2.6;
        ctx.beginPath();
        ctx.moveTo(points[0][0] + 1.4, points[0][1] + 1.6);
        for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0] + 1.4, points[i][1] + 1.6);
        ctx.stroke();
    }
    // 暗旧黄铜管壳
    ctx.strokeStyle = '#38250e';
    ctx.lineWidth = width + 1.2;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.stroke();

    ctx.strokeStyle = '#6b4c1f';
    ctx.lineWidth = Math.max(2, width - 1.2);
    ctx.stroke();

    // 固定世界左上方向暗金微光棱
    if (!isLowPerf) {
        ctx.strokeStyle = 'rgba(218, 174, 96, 0.34)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(points[0][0] - 1.1, points[0][1] - 1.1);
        for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0] - 1.1, points[i][1] - 1.1);
        ctx.stroke();
    }
    ctx.restore();
}

function drawBackdropPipeFlange(ctx, x, y, horizontal = true, isLowPerf = false) {
    ctx.save();
    const w = horizontal ? 12 : 5.5;
    const h = horizontal ? 5.5 : 12;
    ctx.fillStyle = '#4e3514';
    ctx.strokeStyle = '#1b1106';
    ctx.lineWidth = 1;
    ctx.fillRect(x - w * 0.5, y - h * 0.5, w, h);
    ctx.strokeRect(x - w * 0.5, y - h * 0.5, w, h);
    if (!isLowPerf) {
        ctx.fillStyle = 'rgba(226, 184, 108, 0.42)';
        ctx.fillRect(x - w * 0.5 + 0.8, y - h * 0.5 + 0.7, horizontal ? w - 1.6 : 1.4, horizontal ? 1.3 : h - 1.6);
        // 双铆钉
        ctx.fillStyle = '#b48335';
        const dx = horizontal ? w * 0.32 : 0;
        const dy = horizontal ? 0 : h * 0.32;
        ctx.beginPath();
        ctx.arc(x - dx, y - dy, 1.05, 0, Math.PI * 2);
        ctx.arc(x + dx, y + dy, 1.05, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawBackdropPressureGauge(ctx, cx, cy, r, drumOmega, ts, phase, isLowPerf) {
    ctx.save();
    // 底部阴影
    if (!isLowPerf) {
        ctx.fillStyle = 'rgba(2, 4, 10, 0.62)';
        ctx.beginPath();
        ctx.arc(cx + 1.4, cy + 1.8, r + 2.2, 0, Math.PI * 2);
        ctx.fill();
    }
    // 复古暗黄铜外环
    ctx.fillStyle = '#5a3d16';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9c7130';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 烟熏羊皮/暗石表盘面
    ctx.fillStyle = '#141923';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.2, 0, Math.PI * 2);
    ctx.fill();

    // 刻度线（右上方微红高压区）
    const tickCount = isLowPerf ? 5 : 9;
    for (let i = 0; i < tickCount; i++) {
        const u = i / (tickCount - 1);
        const a = -Math.PI * 0.82 + u * Math.PI * 1.18;
        const inner = r - (i % 2 === 0 ? 4.4 : 3.2);
        const outer = r - 1.8;
        ctx.strokeStyle = u >= 0.72 ? 'rgba(185, 72, 62, 0.65)' : 'rgba(196, 168, 114, 0.44)';
        ctx.lineWidth = i % 2 === 0 ? 1.1 : 0.7;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        ctx.stroke();
    }

    // 表针随混汞摇球转速微微摆动
    const safeOmega = Number.isFinite(drumOmega) ? Math.max(0, drumOmega) : 1.0;
    const speedNorm = Math.min(1, safeOmega / 4.0);
    const flutter = isLowPerf
        ? 0
        : Math.sin(ts * (0.010 + speedNorm * 0.015) + phase) * (0.055 + speedNorm * 0.13)
          + Math.sin(ts * 0.029 + phase * 1.9) * (0.02 + speedNorm * 0.045);
    const needleAng = -Math.PI * 0.80 + speedNorm * Math.PI * 1.08 + flutter;

    ctx.strokeStyle = '#d99b44';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleAng) * 2.4, cy - Math.sin(needleAng) * 2.4);
    ctx.lineTo(cx + Math.cos(needleAng) * (r - 3.6), cy + Math.sin(needleAng) * (r - 3.6));
    ctx.stroke();

    // 表心黄铜轴帽与微弱玻璃反光
    ctx.fillStyle = '#c89643';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.0, 0, Math.PI * 2);
    ctx.fill();

    if (!isLowPerf) {
        ctx.strokeStyle = 'rgba(226, 240, 255, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r - 2.6, Math.PI * 1.08, Math.PI * 1.48);
        ctx.stroke();
    }
    ctx.restore();
}

function drawBackdropElixirAlcove(ctx, cx, cy, w, h, kind, ts, isLowPerf, cache) {
    ctx.save();
    ctx.translate(cx, cy);
    const hw = w * 0.5;
    const hh = h * 0.5;
    const archR = hw;

    // 1. 凹嵌暗石拱形壁龛
    ctx.beginPath();
    ctx.moveTo(-hw, hh);
    ctx.lineTo(-hw, -hh + archR);
    ctx.arc(0, -hh + archR, archR, Math.PI, 0, false);
    ctx.lineTo(hw, hh);
    ctx.closePath();
    ctx.fillStyle = cache?.alcoveDepth || '#070a12';
    ctx.fill();
    ctx.strokeStyle = 'rgba(62, 74, 96, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // 底部石台檐
    ctx.fillStyle = '#1b2232';
    ctx.fillRect(-hw - 2, hh - 3, w + 4, 4);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.fillRect(-hw - 2, hh - 3, w + 4, 1);

    // 2. 玻璃曲颈烧瓶 / 蒸馏管（盛装幽绿与琥珀炼金药液 + 缓慢上升微小气泡）
    const drawRisingBubbles = (bx, botY, topY, spanX, color, seedOffset, count) => {
        if (isLowPerf) return;
        ctx.fillStyle = color;
        for (let i = 0; i < count; i++) {
            const period = 2600 + i * 520;
            const prog = ((ts + seedOffset * 730 + i * 640) % period) / period;
            const py = botY - prog * (botY - topY);
            const px = bx + Math.sin(prog * Math.PI * 3 + i * 1.7 + seedOffset) * spanX;
            const br = 0.95 + (i % 2) * 0.55;
            ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.58;
            ctx.beginPath();
            ctx.arc(px, py, br, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    };

    if (kind === 'retort_emerald') {
        // 幽绿药液曲颈烧瓶
        const bulbY = hh - 16;
        const bulbR = 12.5;
        // 曲颈导气管（玻璃弯颈向右上方引出）
        ctx.strokeStyle = 'rgba(186, 220, 236, 0.24)';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, bulbY - bulbR + 2);
        ctx.quadraticCurveTo(2, -hh + 10, hw - 3, -hh + 15);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.16)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // 烧瓶球体与幽绿药液
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, bulbY, bulbR, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = 'rgba(10, 20, 28, 0.55)';
        ctx.fillRect(-bulbR, bulbY - bulbR, bulbR * 2, bulbR * 2);
        const liqTop = bulbY - 2 + (isLowPerf ? 0 : Math.sin(ts * 0.0024) * 1.1);
        ctx.save();
        ctx.translate(0, bulbY + 2);
        ctx.fillStyle = cache?.emeraldElixir || 'rgba(16, 185, 129, 0.34)';
        ctx.fillRect(-bulbR, liqTop - (bulbY + 2), bulbR * 2, bulbR * 2);
        ctx.restore();
        // 液面微光弯月线
        ctx.strokeStyle = 'rgba(110, 231, 183, 0.42)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(-bulbR + 1, liqTop);
        ctx.quadraticCurveTo(0, liqTop + 1.8, bulbR - 1, liqTop);
        ctx.stroke();
        drawRisingBubbles(0, bulbY + bulbR - 2.5, liqTop + 1.5, 4.5, 'rgba(167, 243, 208, 0.85)', 1, 4);
        ctx.restore();

        // 玻璃外壳轮廓与左上反光
        ctx.strokeStyle = 'rgba(196, 228, 242, 0.30)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(0, bulbY, bulbR, 0, Math.PI * 2);
        ctx.stroke();
        if (!isLowPerf) {
            ctx.strokeStyle = 'rgba(240, 250, 255, 0.32)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(0, bulbY, bulbR - 2.6, Math.PI * 1.10, Math.PI * 1.46);
            ctx.stroke();
        }
        // 微型铁质支架脚
        ctx.strokeStyle = '#333b4a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-7, bulbY + bulbR - 1);
        ctx.lineTo(-9, hh - 3);
        ctx.moveTo(7, bulbY + bulbR - 1);
        ctx.lineTo(9, hh - 3);
        ctx.stroke();
    } else if (kind === 'distill_amber') {
        // 琥珀药液锥形蒸馏烧瓶 + 冷凝管
        const botY = hh - 4;
        const neckTop = -hh + 13;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-4, neckTop);
        ctx.lineTo(4, neckTop);
        ctx.lineTo(4, neckTop + 11);
        ctx.lineTo(12, botY - 3);
        ctx.quadraticCurveTo(12.5, botY, 9, botY);
        ctx.lineTo(-9, botY);
        ctx.quadraticCurveTo(-12.5, botY, -12, botY - 3);
        ctx.lineTo(-4, neckTop + 11);
        ctx.closePath();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = 'rgba(12, 16, 24, 0.55)';
        ctx.fillRect(-14, neckTop, 28, botY - neckTop + 2);
        const liqTop = botY - 17 + (isLowPerf ? 0 : Math.sin(ts * 0.0021 + 1.4) * 1.0);
        ctx.save();
        ctx.translate(0, botY - 8);
        ctx.fillStyle = cache?.amberElixir || 'rgba(217, 119, 6, 0.34)';
        ctx.fillRect(-14, liqTop - (botY - 8), 28, 26);
        ctx.restore();
        ctx.strokeStyle = 'rgba(253, 224, 138, 0.40)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(-11, liqTop);
        ctx.quadraticCurveTo(0, liqTop + 1.4, 11, liqTop);
        ctx.stroke();
        drawRisingBubbles(0, botY - 2, liqTop + 1.5, 4.2, 'rgba(254, 240, 178, 0.82)', 3, 4);
        ctx.restore();
        ctx.strokeStyle = 'rgba(206, 228, 242, 0.28)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        // 瓶口黄铜塞环
        ctx.fillStyle = '#6c4d1f';
        ctx.fillRect(-5.5, neckTop - 2, 11, 3.2);
        ctx.restore();
    } else {
        // 双管蒸馏架（左幽绿 + 右琥珀）
        const tubes = [
            { x: -8.5, elixir: cache?.emeraldElixir || 'rgba(16, 185, 129, 0.34)', hi: 'rgba(110, 231, 183, 0.42)', bub: 'rgba(167, 243, 208, 0.80)', fillH: 22, seed: 5 },
            { x: 8.5, elixir: cache?.amberElixir || 'rgba(217, 119, 6, 0.34)', hi: 'rgba(253, 224, 138, 0.40)', bub: 'rgba(254, 240, 178, 0.80)', fillH: 18, seed: 8 },
        ];
        const topY = -hh + 14;
        const botY = hh - 6;
        for (const tb of tubes) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(tb.x - 4.8, topY);
            ctx.lineTo(tb.x + 4.8, topY);
            ctx.lineTo(tb.x + 4.8, botY - 4.5);
            ctx.arc(tb.x, botY - 4.5, 4.8, 0, Math.PI, false);
            ctx.closePath();
            ctx.save();
            ctx.clip();
            const liqTop = botY - tb.fillH + (isLowPerf ? 0 : Math.sin(ts * 0.0025 + tb.seed) * 0.9);
            ctx.save();
            ctx.translate(tb.x, botY - 10);
            ctx.fillStyle = tb.elixir;
            ctx.fillRect(-6, liqTop - (botY - 10), 12, tb.fillH + 4);
            ctx.restore();
            ctx.strokeStyle = tb.hi;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(tb.x - 4.5, liqTop);
            ctx.lineTo(tb.x + 4.5, liqTop);
            ctx.stroke();
            drawRisingBubbles(tb.x, botY - 3, liqTop + 1.5, 2.0, tb.bub, tb.seed, 3);
            ctx.restore();
            ctx.strokeStyle = 'rgba(196, 226, 240, 0.28)';
            ctx.lineWidth = 1.0;
            ctx.stroke();
            // 顶部软木黄铜塞
            ctx.fillStyle = '#5a3d17';
            ctx.fillRect(tb.x - 3.6, topY - 2.5, 7.2, 3);
            ctx.restore();
        }
        // 横向黄铜管架
        ctx.fillStyle = '#4e3514';
        ctx.fillRect(-16, botY - 15, 32, 2.5);
    }

    ctx.restore();
}

function drawBackdropWallLantern(ctx, x, y, side, wallW, ts, isLowPerf, cache) {
    ctx.save();
    // 1. 柔和低饱和暖光晕（固定世界光感，低配跳过径向光晕）
    if (!isLowPerf) {
        const halo = side < 0 ? cache?.lanternHaloL : cache?.lanternHaloR;
        if (halo) {
            const flicker = 0.88 + 0.12 * Math.sin(ts * 0.0046 + (side < 0 ? 0.3 : 2.2));
            ctx.save();
            ctx.globalAlpha = flicker;
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(x, y + 4, 62, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    // 2. 锻铁壁挂托架
    const anchorX = side < 0 ? 12 : wallW - 12;
    ctx.strokeStyle = '#363d4d';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(anchorX, y - 8);
    ctx.quadraticCurveTo((anchorX + x) * 0.5, y - 13, x, y - 7);
    ctx.stroke();
    ctx.strokeStyle = '#252a36';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(anchorX, y + 1);
    ctx.quadraticCurveTo((anchorX + x) * 0.52, y - 2, x - side * 5, y - 8);
    ctx.stroke();

    // 3. 暗古铜提灯顶帽、灯笼体与暖金玻璃灯芯
    ctx.fillStyle = '#5a3e17';
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 2);
    ctx.lineTo(x, y - 7.5);
    ctx.lineTo(x + 7, y - 2);
    ctx.closePath();
    ctx.fill();

    // 灯体暖金微光玻璃腔
    ctx.fillStyle = isLowPerf ? '#8c6122' : '#c68a32';
    ctx.beginPath();
    ctx.moveTo(x - 5.2, y - 2);
    ctx.lineTo(x + 5.2, y - 2);
    ctx.lineTo(x + 4.0, y + 9.5);
    ctx.lineTo(x - 4.0, y + 9.5);
    ctx.closePath();
    ctx.fill();

    // 左上一致光感暖芯
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(x - 0.8, y + 3.2, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // 提灯金属细肋与底托
    ctx.strokeStyle = '#3b260c';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x - 5.2, y - 2);
    ctx.lineTo(x - 4.0, y + 9.5);
    ctx.moveTo(x + 5.2, y - 2);
    ctx.lineTo(x + 4.0, y + 9.5);
    ctx.moveTo(x, y - 2);
    ctx.lineTo(x, y + 9.5);
    ctx.stroke();
    ctx.fillStyle = '#4a3110';
    ctx.fillRect(x - 5.5, y + 9.2, 11, 2.4);
    ctx.restore();
}

function drawBackdropEtchedStarChart(ctx, cx, cy, outerR, isLowPerf) {
    ctx.save();
    ctx.translate(cx, cy);
    // 微弱暗金星图同心圆阵（严格低对比，不抢前景滚珠与轮盘）
    ctx.strokeStyle = 'rgba(196, 154, 69, 0.11)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.stroke();

    if (isLowPerf) {
        ctx.restore();
        return;
    }

    const midR = outerR - 10;
    const innerR = outerR - 20;
    ctx.strokeStyle = 'rgba(196, 154, 69, 0.08)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, midR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(196, 154, 69, 0.055)';
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.stroke();

    // 十二宫微弱刻度与刻线星芒
    ctx.strokeStyle = 'rgba(196, 154, 69, 0.09)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 12; i++) {
        const a = (Math.PI * 2 * i) / 12;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(c * innerR, s * innerR);
        ctx.lineTo(c * outerR, s * outerR);
        ctx.stroke();
    }

    // 声学共振校准环与四向正交刻度（替代原六芒三角）
    ctx.strokeStyle = 'rgba(196, 154, 69, 0.065)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, midR, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (midR * 0.72), Math.sin(a) * (midR * 0.72));
        ctx.lineTo(Math.cos(a) * midR, Math.sin(a) * midR);
        ctx.stroke();
    }

    // 方位小星点
    ctx.fillStyle = 'rgba(218, 178, 96, 0.14)';
    for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + Math.PI / 6;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (outerR - 5), Math.sin(a) * (outerR - 5), 1.6, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawBackdropSteamWisps(ctx, joints, ts) {
    ctx.save();
    for (let j = 0; j < joints.length; j++) {
        const [jx, jy, dirX, seed] = joints[j];
        const cycle = 5200 + j * 900;
        const localT = (ts + seed * 1300) % cycle;
        const activeDur = 2700;
        if (localT > activeDur) continue;
        const u = localT / activeDur;
        for (let p = 0; p < 3; p++) {
            const pu = Math.max(0, Math.min(1, u * 1.25 - p * 0.16));
            if (pu <= 0 || pu >= 1) continue;
            const alpha = Math.sin(pu * Math.PI) * 0.085;
            const wx = jx + dirX * (4 + pu * 11) + Math.sin(pu * 5.2 + seed + p) * 3.2;
            const wy = jy - pu * 26 - p * 3.5;
            const rx = 2.6 + pu * 5.4;
            const ry = 2.0 + pu * 4.2;
            ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            if (typeof ctx.ellipse === 'function') {
                ctx.ellipse(wx, wy, rx, ry, 0, 0, Math.PI * 2);
            } else {
                ctx.arc(wx, wy, (rx + ry) * 0.5, 0, Math.PI * 2);
            }
            ctx.fill();
        }
    }
    ctx.restore();
}

/**
 * [Ver 15.1] 绘制炼金分馏仪内部的暗黑炼金蒸馏实验室工坊背景装饰层：
 * - 拱形暗石实验室砖墙与顶部拱券石；
 * - 左右黄铜铆钉导气管、弯头法兰与复古气压表（表针随混汞摇球转速微微摆动）；
 * - 两侧壁龛内嵌玻璃曲颈烧瓶/蒸馏管（幽绿与琥珀药液 + 缓慢上升微小气泡）；
 * - 上方左右两盏暖金壁挂炼金提灯（柔和低饱和暖光晕）；
 * - 摇球釜与分馏轮后方石壁淡刻炼金几何星图圆阵；
 * - 管口接头偶有极轻柔的半透明蒸汽缕升腾；
 * - perfQualityLevel === 'low' 自动降级为静态石拱 + 铜管轮廓（跳过气泡、蒸汽与径向光晕）。
 */
export function drawFractionatorWorkshopBackdrop(ctx, opts = {}) {
    if (!ctx) return;
    const cfg = (opts && typeof opts === 'object') ? opts : {};
    const W = Number.isFinite(cfg.width) && cfg.width > 0 ? cfg.width : TRACK_W;
    const H = Number.isFinite(cfg.height) && cfg.height > 0 ? cfg.height : TRACK_H;
    const ts = Number.isFinite(cfg.ts) ? cfg.ts : 0;
    const drumOmega = Number.isFinite(cfg.drumOmega) ? cfg.drumOmega : 3.35;
    const perfQuality = cfg.perfQualityLevel || (cfg.isLowPerf ? 'low' : 'high');
    const isLowPerf = cfg.isLowPerf === true || perfQuality === 'low';
    const cx = W * 0.5;
    const cache = getFractionatorBackdropCache(ctx, W, H);

    ctx.save();
    // 裁切在机箱外框内侧，确保绝不越出暗金锻铁外框
    ctx.beginPath();
    ctx.rect(11, 12, Math.max(0, W - 22), Math.max(0, H - 24));
    ctx.clip();

    // 1. 拱形暗石实验室砖墙（交错灰黑砖缝，极低对比暗影层级）
    const brickH = 22;
    const brickW = 40;
    if (isLowPerf) {
        // 低配降级：稀疏暗石水平砖缝与纵向交错缝
        ctx.strokeStyle = 'rgba(4, 6, 12, 0.58)';
        ctx.lineWidth = 1;
        for (let y = 34; y < H - 14; y += brickH * 2) {
            ctx.beginPath();
            ctx.moveTo(11, y);
            ctx.lineTo(W - 11, y);
            ctx.stroke();
        }
    } else {
        const stoneTones = ['#101522', '#0d111c', '#121827', '#0e131f', '#131928'];
        const rows = Math.ceil((H - 24) / brickH);
        for (let r = 0; r < rows; r++) {
            const by = 12 + r * brickH;
            const rowOff = (r % 2) * (brickW * 0.5);
            for (let bx = 11 - rowOff; bx < W - 11; bx += brickW) {
                const hash = Math.abs((r * 17 + Math.round(bx) * 7) % stoneTones.length);
                ctx.fillStyle = stoneTones[hash];
                ctx.fillRect(bx + 1, by + 1, brickW - 2, brickH - 2);
                // 极微弱左上石面受光边
                ctx.fillStyle = 'rgba(148, 163, 184, 0.032)';
                ctx.fillRect(bx + 1, by + 1, brickW - 2, 1);
            }
        }
        // 深暗砖缝网格
        ctx.strokeStyle = 'rgba(3, 5, 10, 0.68)';
        ctx.lineWidth = 1.1;
        for (let r = 1; r < rows; r++) {
            const by = 12 + r * brickH;
            ctx.beginPath();
            ctx.moveTo(11, by);
            ctx.lineTo(W - 11, by);
            ctx.stroke();
        }
    }

    // 顶部拱券石（拱形暗石穹顶 + 放射梯形拱券石块 + 拱心石）
    const archCenterY = 322;
    const archInnerR = 294;
    const archOuterR = 312;
    const archSpan = 0.54; // 覆盖左右两侧石壁
    // 顶部拱外暗石三角墙肩
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.moveTo(11, 12);
    ctx.lineTo(W - 11, 12);
    ctx.lineTo(W - 11, 74);
    ctx.arc(cx, archCenterY, archInnerR, -Math.PI / 2 + archSpan, -Math.PI / 2 - archSpan, true);
    ctx.closePath();
    ctx.fill();

    // 放射梯形拱券石块（Voussoirs）
    const stoneCount = isLowPerf ? 7 : 11;
    for (let i = 0; i < stoneCount; i++) {
        const a0 = -Math.PI / 2 - archSpan + (i / stoneCount) * (archSpan * 2);
        const a1 = -Math.PI / 2 - archSpan + ((i + 1) / stoneCount) * (archSpan * 2);
        const isKeystone = i === Math.floor(stoneCount / 2);
        ctx.beginPath();
        ctx.arc(cx, archCenterY, isKeystone ? archOuterR + 3 : archOuterR, a0 + 0.006, a1 - 0.006);
        ctx.arc(cx, archCenterY, isKeystone ? archInnerR - 3 : archInnerR, a1 - 0.006, a0 + 0.006, true);
        ctx.closePath();
        ctx.fillStyle = isKeystone ? '#1d2434' : (i % 2 === 0 ? '#161c2a' : '#121724');
        ctx.fill();
        ctx.strokeStyle = 'rgba(4, 6, 12, 0.82)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        if (!isLowPerf) {
            ctx.strokeStyle = isKeystone ? 'rgba(196, 154, 69, 0.22)' : 'rgba(148, 163, 184, 0.07)';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(cx, archCenterY, isKeystone ? archInnerR - 2 : archInnerR + 1, a0 + 0.012, a1 - 0.012);
            ctx.stroke();
        }
    }

    // 中层与下层石砌过梁暗拱（分隔三段工坊空间）
    for (const lintelY of [214, 526]) {
        ctx.fillStyle = '#0e131e';
        ctx.fillRect(11, lintelY, W - 22, 8);
        ctx.strokeStyle = 'rgba(3, 5, 10, 0.72)';
        ctx.lineWidth = 1;
        ctx.strokeRect(11, lintelY, W - 22, 8);
    }

    // 2. 摇球釜与分馏轮后方石壁淡刻炼金几何星图圆阵（微弱暗金线条）
    if (!isLowPerf && cache?.drumAura) {
        ctx.fillStyle = cache.drumAura;
        ctx.beginPath();
        ctx.arc(cx, DRUM_CY, 96, 0, Math.PI * 2);
        ctx.fill();
    }
    drawBackdropEtchedStarChart(ctx, cx, DRUM_CY, 82, isLowPerf);
    drawBackdropEtchedStarChart(ctx, cx, WHEEL_CY, 134, isLowPerf);

    // 3. 两侧壁龛内嵌透明玻璃曲颈烧瓶/蒸馏管（幽绿与琥珀药液 + 缓慢上升微小气泡）
    if (!isLowPerf) {
        drawBackdropElixirAlcove(ctx, 40, 350, 42, 74, 'retort_emerald', ts, false, cache);
        drawBackdropElixirAlcove(ctx, W - 82, 240, 40, 56, 'distill_amber', ts, false, cache);
        drawBackdropElixirAlcove(ctx, 48, 486, 46, 62, 'twin_tubes', ts, false, cache);
    } else {
        // 低配保留静态拱形壁龛轮廓与简易烧瓶剪影（无气泡动画）
        drawBackdropElixirAlcove(ctx, 40, 350, 42, 74, 'retort_emerald', 0, true, cache);
        drawBackdropElixirAlcove(ctx, W - 82, 240, 40, 56, 'distill_amber', 0, true, cache);
    }

    // 4. 左右两侧黄铜铆钉导气管、弯头法兰与复古气压表（表针随混汞摇球转速微微摆动）
    // 左侧主管路：顶部拱肩下垂 -> 摇球釜下弯头 -> 气压表支管 -> 沿左石壁贯通至底部
    drawBackdropBrassPipe(ctx, [[22, 66], [22, 138], [56, 138], [56, 158]], 5.5, isLowPerf);
    drawBackdropBrassPipe(ctx, [[22, 138], [22, 236], [56, 236]], 5.5, isLowPerf);
    drawBackdropBrassPipe(ctx, [[22, 236], [22, 294], [48, 294]], 5.0, isLowPerf);
    drawBackdropBrassPipe(ctx, [[22, 294], [22, 536], [22, 892], [72, 892]], 5.5, isLowPerf);
    // 右侧主管路：顶部拱肩下垂 -> 右下弯头 -> 右侧气压表 -> 侧壁总管
    drawBackdropBrassPipe(ctx, [[W - 22, 66], [W - 22, 138], [W - 56, 138], [W - 56, 158]], 5.5, isLowPerf);
    drawBackdropBrassPipe(ctx, [[W - 22, 138], [W - 22, 240], [W - 42, 240]], 5.5, isLowPerf);
    drawBackdropBrassPipe(ctx, [[W - 22, 240], [W - 22, 292], [W - 46, 292]], 5.0, isLowPerf);

    // 管道接头法兰盘与铆钉
    for (const [fx, fy, horiz] of [
        [22, 102, true], [22, 146, true], [22, 212, true], [22, 294, true],
        [22, 418, true], [22, 624, true], [22, 768, true],
        [W - 22, 102, true], [W - 22, 146, true], [W - 22, 212, true],
    ]) {
        drawBackdropPipeFlange(ctx, fx, fy, horiz, isLowPerf);
    }

    // 左右两枚复古黄铜气压表（表针随混汞摇球转速微微摆动）
    drawBackdropPressureGauge(ctx, 56, 236, 13.5, drumOmega, ts, 0.4, isLowPerf);
    drawBackdropPressureGauge(ctx, W - 42, 240, 13.5, drumOmega, ts, 2.1, isLowPerf);

    // 5. 上方左右两盏暖金壁挂炼金提灯（低饱和暖光晕）
    drawBackdropWallLantern(ctx, 50, 48, -1, W, ts, isLowPerf, cache);
    drawBackdropWallLantern(ctx, W - 50, 48, 1, W, ts, isLowPerf, cache);

    // 6. 管口接头偶有极轻柔的半透明蒸汽缕升腾（low 画质自动跳过）
    if (!isLowPerf) {
        drawBackdropSteamWisps(ctx, [
            [24, 146, 1, 0.4],
            [W - 24, 146, -1, 2.3],
            [24, 294, 1, 4.1],
            [24, 624, 1, 1.5],
        ], ts);
    }

    // 整体纵深暗角压暗（严格锁住背景明度，绝不抢弹珠与出货口焦点）
    if (cache?.wallVignette) {
        ctx.fillStyle = cache.wallVignette;
        ctx.fillRect(11, 12, W - 22, H - 24);
    }

    ctx.restore();
}

/**
 * [Ver 13.5 核心] 创建三段式炼金分馏仪物理引擎实例（Stage 1 六合彩 40 球摇球釜 → 出齐放行 → 12 格分馏轮 → 5 行裁定钉盘）
 * 实机 Canvas 渲染、跳过瞬算、30,000 次蒙特卡洛验算 100% 复用此引擎。
 */
export function createArcadeGachaEngine(game, options = {}) {
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;
    const chamberPlan = options.chamberPlan || computeChamberDistribution(game, options.pack || null);
    const candidateCount = Math.max(
        1,
        Math.min(30, Math.floor(Number(options.candidateCount ?? getArcadeGachaCandidateCount(game)) || ARCADE_BASE_CANDIDATE_COUNT))
    );

    const roundNow = Math.max(1, Math.floor(Number(game?.round) || 1));
    // 第 1 段：构建 40 颗真实概率漏斗物理摇球釜实体（与 rollRelicGatedMarbles 同源，无放回抽选 N 颗概率 100% 一致）
    const funnelBag = buildFunnelBag(chamberPlan, rng, roundNow);
    for (let i = funnelBag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = funnelBag[i];
        funnelBag[i] = funnelBag[j];
        funnelBag[j] = tmp;
    }

    const maxPlaceR = Math.max(18, DRUM_R - DRUM_BALL_R - 4);
    const drumBalls = funnelBag.map((entry, idx) => {
        const ring = Math.sqrt((idx + 0.5) / Math.max(1, funnelBag.length)) * maxPlaceR;
        const ang = idx * 2.39996 + rng() * 0.45;
        return {
            ...entry,
            id: idx,
            recipe: makePreviewRecipe(entry.type),
            r: DRUM_BALL_R,
            x: DRUM_CX + Math.cos(ang) * ring,
            y: DRUM_CY + Math.sin(ang) * ring,
            vx: (rng() - 0.5) * 190,
            vy: (rng() - 0.5) * 170 - 30,
            rot: rng() * Math.PI * 2,
            drawn: false,
        };
    });

    // 严格从 40 球摇球釜中无放回抽取 N 颗候选珠（N > 40 时安全补袋）
    const rawCandidates = [];
    const candidateDrumIndices = [];
    for (let i = 0; i < candidateCount; i++) {
        if (i < drumBalls.length) {
            const db = drumBalls[i];
            rawCandidates.push({
                type: db.type,
                miracle: db.miracle,
                rarity: db.rarity,
                innateStacks: db.innateStacks,
                name: db.name,
                // [Ver 17.1] 奇迹金珠在摇球釜内已锁定的超凡形态必须带入候选轨
                ...(db.transcendentForm ? {
                    transcendentForm: db.transcendentForm,
                    transcendentOrigin: db.transcendentOrigin || TRANSCENDENT_GACHA_ORIGIN,
                } : {}),
            });
            candidateDrumIndices.push(i);
        } else {
            const extra = rollRelicGatedMarbles(game, 1, rng)[0];
            rawCandidates.push(enrichGachaMarbleMeta(extra));
            candidateDrumIndices.push(-1);
        }
    }

    const ballRadius = candidateCount <= 12 ? 7.4 : (candidateCount <= 16 ? 6.8 : 6.2);
    const rackPad = Math.max(14, ballRadius + 8);
    const rackSpan = Math.max(20, (RACK_RIGHT - RACK_LEFT) - rackPad * 2);
    const rackSlotX = (idx) => candidateCount <= 1
        ? CX
        : RACK_LEFT + rackPad + (idx / (candidateCount - 1)) * rackSpan;

    const balls = rawCandidates.map((entry, idx) => {
        const drumIdx = candidateDrumIndices[idx];
        const paired = drumIdx >= 0 ? drumBalls[drumIdx] : null;
        return {
            ...entry,
            id: idx,
            drumBallIdx: drumIdx,
            rackSlotIdx: idx,
            rackTargetX: rackSlotX(idx),
            rackTargetY: RACK_Y,
            recipe: makePreviewRecipe(entry.type),
            r: ballRadius,
            x: paired ? paired.x : DRUM_CX,
            y: paired ? paired.y : DRUM_CY,
            vx: 0,
            vy: 0,
            rot: paired ? paired.rot : rng() * Math.PI * 2,
            // 'in_drum' | 'drum_to_rack' | 'rack_waiting' | 'chute_to_wheel' | 'wheel_deflect' | 'wheel_ride' | 'wheel_trapped' | 'wheel_to_pinboard' | 'express_rail' | 'pinboard' | 'won' | 'missed'
            state: 'in_drum',
            extractT: 0,
            extractDur: 0.16,
            extractStartX: DRUM_CX,
            extractStartY: DRUM_CY + DRUM_R - 4,
            chuteT: 0,
            chuteDur: 0.32,
            bucketIdx: -1,
            bucketLocalOffset: 0,
            bucketAngOffset: 0,
            wheelTravelRad: 0,
            wheelEjecting: false,
            wheelEjectR: BUCKET_MID_R,
            wheelEjectSpeed: 0,
            deflectT: 0,
            deflectStartX: 0,
            deflectStartY: 0,
            fromBucketIdx: -1,
            targetBucketIdx: -1,
            transitionTimer: 0,
            expressRail: false,
            expressDist: 0,
            expressSpeed: 0,
            expressEntryX: 0,
            expressEntryY: 0,
            expressTickIdx: 0,
            expressSparkAcc: 0,
            pinSlotIdx: -1,
            stallTimer: 0,
        };
    });

    // 第 2 段：十二曜黄铜分馏轮（偶数 = 通行格 open；奇数 = 暗铁滞留格 sealed，容量恒为 1）
    const wheelBuckets = Array.from({ length: ARCADE_WATERWHEEL_SLOTS }, (_, idx) => ({
        idx,
        kind: idx % 2 === 0 ? 'open' : 'sealed',
        locked: false,
        sealedOccupant: null,
        lockFlash: 0,
        deflectFlash: 0,
    }));

    const { pegs, dividers } = buildStage3PinboardGeometry();

    // 按 N 动态匹配机械擒纵节奏（含 40 球六合彩出珠间隔 + 齐备停顿，总步数远小于 3600 上限）
    const extractInterval = candidateCount <= 10
        ? 0.145
        : (candidateCount <= 15 ? 0.105 : 0.085);
    const feedIntervalBase = candidateCount <= 11
        ? 0.205
        : (candidateCount <= 16 ? 0.160 : 0.128);

    const engine = {
        rng,
        chamberPlan,
        candidateCount,
        drumTotalCount: drumBalls.length,
        drumBalls,
        candidates: rawCandidates.map(c => ({ ...c })),
        balls,
        wheelBuckets,
        pegs,
        dividers,
        slotPalettes: new Array(ARCADE_PINBOARD_SLOTS).fill(null),
        slotPulse: new Array(ARCADE_PINBOARD_SLOTS).fill(0),
        slotStackCounts: new Array(ARCADE_PINBOARD_SLOTS).fill(0),
        chuteProximity: createChuteProximityState(),

        // 阶段状态机：'shaking'（摇球釜出珠+齐备候审） -> 'waterwheel' -> 'pinboard' -> 'ready'
        phase: 'shaking',
        elapsed: 0,
        drumAngle: rng() * Math.PI * 2,
        drumOmega: 3.35,
        shakerOffsetX: 0,
        shakerOffsetY: 0,
        extractWarmup: 0.26,
        extractInterval,
        extractCooldown: 0.26,
        extractedCount: 0,
        rackedCount: 0,
        rackReadyHold: 0,
        rackReadyDuration: 0.44,
        gateReleased: false,
        gateReleasedBeforeFull: false,
        gateOpenAnim: 0,
        feedCooldown: 0,
        feedIntervalBase,
        wheelAngle: rng() * Math.PI * 2,
        wheelOmega: 2.22,

        // 实时统计与输出
        releasedFromShaker: 0,
        waterwheelSurvivors: [],
        waterwheelTrapped: [],
        waterwheelDeflectedCount: 0,
        expressBypassCount: 0,
        expressBypassBalls: [],
        expressMouthFlash: 0,
        expressExitPulse: 0,
        expressSplitHitFlash: 0,
        expressActiveY: -1,
        pinboardWins: [],
        pinboardMisses: [],
        drawnResults: [],
        emberCompensation: false,
        hasMiracleInCandidates: rawCandidates.some(c => c.miracle),
        hasMiracleDelivered: false,
        outOfBoundsCount: 0,

        // 视觉反馈池
        sparks: [],
        shockwaves: [],
        floatingTags: [],
        rareSpotlight: {
            active: false,
            realTimer: 0,
            duration: 0,
            timeScale: 1.0,
            ballId: -1,
            x: CX,
            y: 120,
            tier: 'rare',
            stage: 1,
            bannerText: '',
            subText: '',
            triggerCount: 0,
        },
        _stage1RareSpotDone: false,
        _stage1RareSpotCount: 0,
        _stage2RareSpotCount: 0,
        _stage3RareSpotCount: 0,
        onWinBall: null,
        onReady: null,
    };

    const emitSparks = (x, y, color, count = 10, spdScale = 1) => {
        for (let k = 0; k < count; k++) {
            const a = (Math.PI * 2 * k) / count + rng() * 0.4;
            const sp = (1.6 + rng() * 3.0) * spdScale;
            engine.sparks.push({
                x,
                y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp - 1.1,
                life: 1,
                color,
            });
        }
    };

    const emitFloatingTag = (x, y, text, color) => {
        engine.floatingTags.push({ x, y, text, color, life: 1 });
    };

    /**
     * @perf-impact: 三段共用色板与短时包络，保持原有火花预算和随机数消费次数。
     */
    const triggerRareSpotlight = (ball, stage, opts = {}) => {
        const tier = getGachaMarbleRarityTier(ball);
        if (tier === 'common') return false;
        const isMiracle = tier === 'miracle';
        const isUltra = tier === 'ultra' || tier === 'legendary';
        const isEpic = tier === 'epic';
        // [Ver 17.1] 超凡珠：专属金光慢动作（比普通奇迹金珠更慢、光更盛）
        const transcendentMeta = isMiracle
            ? (resolveTranscendentForm(ball?.transcendentForm) || (isTranscendentMarbleType(ball?.type) ? resolveTranscendentForm(ball.type) : null))
            : null;
        const isTranscendent = !!(transcendentMeta || ball.isTranscendent);
        const palette = spotlightPalette(tier, isTranscendent);

        // 同级已有更高稀有度聚光灯播放中时，低一档不打断（但第 3 层出货 / 奇迹珠总是优先夺镜）
        if (engine.rareSpotlight.active && stage < 3 && !isMiracle) {
            if (RARITY_TIER_RANK[tier] <= RARITY_TIER_RANK[engine.rareSpotlight.tier]) {
                return false;
            }
        }

        const defaultScale = stage === 3
            ? (isTranscendent ? 0.18 : (isMiracle ? 0.20 : (isUltra ? 0.22 : (isEpic ? 0.24 : 0.26))))
            : (stage === 2
                ? (isTranscendent ? 0.22 : (isMiracle ? 0.24 : (isUltra ? 0.26 : (isEpic ? 0.28 : 0.30))))
                : (isTranscendent ? 0.22 : (isMiracle ? 0.24 : (isUltra ? 0.26 : 0.28))));
        const defaultDur = palette.durations[stage - 1];

        const sx = opts.x ?? ball.x ?? CX;
        const sy = opts.y ?? ball.y ?? 120;
        engine.rareSpotlight.active = true;
        engine.rareSpotlight.realTimer = 0;
        engine.rareSpotlight.duration = opts.duration ?? defaultDur;
        engine.rareSpotlight.timeScale = opts.timeScale ?? defaultScale;
        engine.rareSpotlight.ballId = ball.id ?? -1;
        engine.rareSpotlight.x = sx;
        engine.rareSpotlight.y = sy;
        engine.rareSpotlight.tier = tier;
        engine.rareSpotlight.stage = stage;
        engine.rareSpotlight.isTranscendent = isTranscendent;
        engine.rareSpotlight.transcendentForm = transcendentMeta?.key || null;
        engine.rareSpotlight.bannerText = stage === 3 ? palette.delivery : palette.banner;
        engine.rareSpotlight.subText = opts.subText ?? (ball.name || '');
        engine.rareSpotlight.triggerCount += 1;

        // 同色冲击波和火花
        engine.shockwaves.push({
            x: sx,
            y: sy,
            r: 8,
            maxR: isTranscendent ? 148 : (isMiracle ? 128 : (stage === 3 ? 112 : 86)),
            color: palette.primary,
            life: 1,
        });
        if (stage === 3 || isMiracle) {
            engine.shockwaves.push({
                x: sx,
                y: sy,
                r: 4,
                maxR: isTranscendent ? 96 : (isMiracle ? 82 : 68),
                color: palette.secondary,
                life: 0.92,
            });
        }
        emitSparks(sx, sy, palette.primary, isTranscendent ? 30 : (isMiracle ? 24 : (stage === 3 ? 18 : 14)), isTranscendent ? 1.5 : (isMiracle ? 1.35 : 1.15));
        if (isTranscendent) emitSparks(sx, sy, palette.secondary, 12, 1.1);

        if (stage === 3) {
            audio.playGachaGoldenReveal(tier);
        } else {
            audio.playGachaRareSlowMo(tier, stage);
        }
        return true;
    };

    const bucketCenterPos = (bucketIdx, radialOffset = 0, angOffset = 0) => {
        const ang = engine.wheelAngle + (bucketIdx + 0.5) * SECTOR_ANG + angOffset;
        const r = BUCKET_MID_R + radialOffset;
        return {
            ang: normalizeAngle(ang),
            x: WHEEL_CX + Math.cos(ang) * r,
            y: WHEEL_CY + Math.sin(ang) * r,
        };
    };

    const resolveWaterwheelEntry = (b, emitEffects) => {
        // 以弹珠抵达 9 点钟进料口时的真实几何角度定位所落扇形格
        const entryWorldAng = normalizeAngle(Math.atan2(b.y - WHEEL_CY, b.x - WHEEL_CX));
        const relAng = normalizeAngle(entryWorldAng - engine.wheelAngle);
        const exactSector = relAng / SECTOR_ANG;
        const bucketIdx = Math.floor(exactSector) % ARCADE_WATERWHEEL_SLOTS;
        const sectorFrac = exactSector - Math.floor(exactSector);
        const bucket = engine.wheelBuckets[bucketIdx];

        if (bucket.kind === 'open') {
            b.state = 'wheel_ride';
            b.bucketIdx = bucketIdx;
            b.wheelTravelRad = 0;
            const occupantsInSame = engine.balls.filter(o => o.state === 'wheel_ride' && o.bucketIdx === bucketIdx && o.id !== b.id).length;
            // 由真实入槽相位与槽内对称错位决定弹珠在扇叶内的径向/角向落位（决定离轮切向速度与弧线）
            const stackSpread = occupantsInSame === 0 ? 0 : (occupantsInSame % 2 === 1 ? 4.5 : -4.5);
            b.bucketLocalOffset = Math.max(-14, Math.min(18, stackSpread + (sectorFrac - 0.5) * 24));
            b.bucketAngOffset = (sectorFrac - 0.5) * SECTOR_ANG * 0.42;
            if (emitEffects) {
                audio.playGachaWheelSlot('open');
                const tier = getGachaMarbleRarityTier(b);
                if (tier !== 'common' && !b._rareSpotStage2 && (tier === 'miracle' || engine._stage2RareSpotCount < 2)) {
                    b._rareSpotStage2 = true;
                    engine._stage2RareSpotCount += 1;
                    triggerRareSpotlight(
                        b,
                        2,
                        { subText: b.name }
                    );
                }
            }
            return;
        }

        // 暗铁固定死挡板格（sealed）：容量严格为 1 颗！
        if (!bucket.locked && bucket.sealedOccupant === null) {
            bucket.locked = true;
            bucket.sealedOccupant = b.id;
            bucket.lockFlash = 1.0;
            b.state = 'wheel_trapped';
            b.bucketIdx = bucketIdx;
            b.bucketLocalOffset = 0;
            b.bucketAngOffset = 0;
            engine.waterwheelTrapped.push(b);
            if (emitEffects) {
                audio.playGachaWheelSlot('locked');
                emitSparks(b.x, b.y, '#ef4444', 12, 1.0);
            }
            return;
        }

        // 死格已被 1 颗弹珠封堵占位 -> 物理反弹顶滑入相邻绿金通行格！
        const adjOpenIdx = sectorFrac < 0.5
            ? (bucketIdx + ARCADE_WATERWHEEL_SLOTS - 1) % ARCADE_WATERWHEEL_SLOTS
            : (bucketIdx + 1) % ARCADE_WATERWHEEL_SLOTS;
        bucket.deflectFlash = 1.0;
        bucket.flashColor = ballPalette(b)?.primary;
        engine.waterwheelDeflectedCount += 1;
        b.state = 'wheel_deflect';
        b.fromBucketIdx = bucketIdx;
        b.targetBucketIdx = adjOpenIdx;
        b.deflectT = 0;
        b.deflectStartX = b.x;
        b.deflectStartY = b.y;
        b.bucketAngOffset = (sectorFrac - 0.5) * SECTOR_ANG * 0.36;
        if (emitEffects) {
            audio.playGachaWheelSlot('deflect');
            const tier = getGachaMarbleRarityTier(b);
            if (tier !== 'common' && !b._rareSpotStage2 && (tier === 'miracle' || engine._stage2RareSpotCount < 2)) {
                b._rareSpotStage2 = true;
                engine._stage2RareSpotCount += 1;
                triggerRareSpotlight(
                    b,
                    2,
                    { subText: b.name }
                );
            } else {
                emitSparks(b.x, b.y, '#34d399', 14, 1.15);
            }
        }
    };

    const finalizeMachineIfComplete = (emitEffects) => {
        if (engine.phase === 'ready') return;
        const resolvedCount = engine.waterwheelTrapped.length + engine.pinboardWins.length + engine.pinboardMisses.length;
        if (resolvedCount < engine.candidateCount) return;

        // 极小概率出现 0 颗出货时，触发「🔥 炼金余烬补偿」赠送 1 枚纯净白胚珠防流程软锁
        if (engine.pinboardWins.length === 0) {
            engine.emberCompensation = true;
            const emberMarble = enrichGachaMarbleMeta({
                type: 'white',
                miracle: false,
                rarity: 'common',
                innateStacks: 1,
                name: MARBLE_NAMES.white,
                emberCompensation: true,
            });
            engine.drawnResults.push(emberMarble);
            if (emitEffects) {
                audio.playGachaEmberPity();
                engine.shockwaves.push({ x: CX, y: SLOT_FLOOR_Y - 26, r: 10, maxR: 120, color: '#fb923c', life: 1 });
                emitSparks(CX, SLOT_FLOOR_Y - 26, '#fb923c', 26, 1.4);
                emitFloatingTag(CX, SLOT_FLOOR_Y - 52, '🔥 +1', '#fdba74');
                engine.onWinBall?.(emberMarble, 0);
            }
        }

        engine.phase = 'ready';
        engine.onReady?.();
    };

    /**
     * 核心 2D 刚体三段式物理引擎步进函数（实机 / 跳过 / 蒙特卡洛统一入口）
     */
    const stepGachaPhysics = (dt, emitEffects = true) => {
        const clampedDt = Math.min(0.035, Math.max(0.001, dt));
        engine.elapsed += clampedDt;

        // 衰减视觉闪烁
        for (const bk of engine.wheelBuckets) {
            if (bk.lockFlash > 0) bk.lockFlash = Math.max(0, bk.lockFlash - clampedDt * 2.4);
            if (bk.deflectFlash > 0) bk.deflectFlash = Math.max(0, bk.deflectFlash - clampedDt * 2.8);
        }
        for (const peg of engine.pegs) {
            if (peg.hitFlash > 0) peg.hitFlash = Math.max(0, peg.hitFlash - clampedDt * 4.0);
        }
        for (let i = 0; i < engine.slotPulse.length; i++) {
            if (engine.slotPulse[i] > 0) engine.slotPulse[i] = Math.max(0, engine.slotPulse[i] - clampedDt * 2.2);
        }
        if (engine.expressMouthFlash > 0) engine.expressMouthFlash = Math.max(0, engine.expressMouthFlash - clampedDt * 2.4);
        if (engine.expressExitPulse > 0) engine.expressExitPulse = Math.max(0, engine.expressExitPulse - clampedDt * 2.0);
        if (engine.expressSplitHitFlash > 0) engine.expressSplitHitFlash = Math.max(0, engine.expressSplitHitFlash - clampedDt * 3.8);

        // ── 1) 第 1 段：六合彩 40 球混汞摇球釜物理翻滚 + 逐颗抽满 N 颗入候审轨（出齐了才开闸放行！）──
        const activeDrumOmega = engine.phase === 'shaking'
            ? (engine.extractedCount < engine.candidateCount ? engine.drumOmega : 1.1)
            : 0.35;
        engine.drumAngle = normalizeAngle(engine.drumAngle + activeDrumOmega * clampedDt);

        if (emitEffects) {
            // 实机渲染：对釜内剩余 40→30 颗物理球执行真实旋转搅拌桨 + 重力 + 圆形琉璃壁 + 球-球碰撞
            const activeDrumBalls = engine.drumBalls.filter(db => !db.drawn);
            const paddleAng1 = engine.drumAngle;
            const paddleAng2 = engine.drumAngle + Math.PI;
            const maxR = DRUM_R - DRUM_BALL_R - 2;
            const isAgitating = engine.phase === 'shaking' && engine.extractedCount < engine.candidateCount;

            for (let i = 0; i < activeDrumBalls.length; i++) {
                const db = activeDrumBalls[i];
                db.vy += 430 * clampedDt;
                const dx = db.x - DRUM_CX;
                const dy = db.y - DRUM_CY;
                const dist = Math.hypot(dx, dy) || 0.01;
                const bAng = Math.atan2(dy, dx);

                if (isAgitating) {
                    // 双叶黄铜搅拌桨沿切线向上兜起弹珠，呈现真实六合彩摇球翻滚感
                    const diff1 = Math.abs(Math.atan2(Math.sin(bAng - paddleAng1), Math.cos(bAng - paddleAng1)));
                    const diff2 = Math.abs(Math.atan2(Math.sin(bAng - paddleAng2), Math.cos(bAng - paddleAng2)));
                    if ((diff1 < 0.30 || diff2 < 0.30) && dist > 10) {
                        const tx = -dy / dist;
                        const ty = dx / dist;
                        db.vx += (tx * 340 + (rng() - 0.5) * 90) * clampedDt * 8;
                        db.vy += (ty * 340 - 150) * clampedDt * 8;
                    }
                    // 底部气流微扰动，防止底部堆积静止
                    if (dy > DRUM_R * 0.48 && rng() < 0.14) {
                        db.vy -= 140 + rng() * 120;
                        db.vx += (rng() - 0.5) * 140;
                    }
                }

                const drag = Math.pow(isAgitating ? 0.986 : 0.93, clampedDt * 60);
                db.vx *= drag;
                db.vy *= drag;
                const spd = Math.hypot(db.vx, db.vy);
                if (spd > 320) {
                    db.vx = (db.vx / spd) * 320;
                    db.vy = (db.vy / spd) * 320;
                }
                db.x += db.vx * clampedDt;
                db.y += db.vy * clampedDt;
                // 仅更新内部滚动角（世界光影绝对静止）
                db.rot = (db.rot || 0) + ((db.vx * 0.72 + db.vy * 0.28) / Math.max(2.5, db.r)) * clampedDt;

                const ndx = db.x - DRUM_CX;
                const ndy = db.y - DRUM_CY;
                const ndist = Math.hypot(ndx, ndy);
                if (ndist > maxR && ndist > 0.01) {
                    const nx = ndx / ndist;
                    const ny = ndy / ndist;
                    db.x = DRUM_CX + nx * maxR;
                    db.y = DRUM_CY + ny * maxR;
                    const vn = db.vx * nx + db.vy * ny;
                    if (vn > 0) {
                        db.vx -= 1.62 * vn * nx;
                        db.vy -= 1.62 * vn * ny;
                    }
                }
            }

            // 釜内 40 球弹性碰撞
            let drumCollisionImpulse = 0;
            for (let i = 0; i < activeDrumBalls.length; i++) {
                const a = activeDrumBalls[i];
                for (let j = i + 1; j < activeDrumBalls.length; j++) {
                    const b = activeDrumBalls[j];
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const minD = a.r + b.r;
                    const dSq = dx * dx + dy * dy;
                    if (dSq < minD * minD && dSq > 1e-6) {
                        const d = Math.sqrt(dSq);
                        const nx = dx / d;
                        const ny = dy / d;
                        const ov = (minD - d) * 0.52;
                        a.x -= nx * ov;
                        a.y -= ny * ov;
                        b.x += nx * ov;
                        b.y += ny * ov;
                        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                        if (vn < 0) {
                            const imp = -0.68 * vn;
                            a.vx -= imp * nx;
                            a.vy -= imp * ny;
                            b.vx += imp * nx;
                            b.vy += imp * ny;
                            if (imp > drumCollisionImpulse) drumCollisionImpulse = imp;
                        }
                    }
                }
            }
            if (emitEffects && drumCollisionImpulse > 85 && (engine.elapsed - (engine._lastDrumHitSfx || 0)) > 0.16) {
                engine._lastDrumHitSfx = engine.elapsed;
                audio.playGachaShakerClink?.(Math.min(1, drumCollisionImpulse / 240));
            }
        }

        // 阶段 1 控制：逐颗从 40 球摇球釜抽出 candidateCount(默认10) 颗落入候审轨，全部集齐后停顿展示再统一开闸！
        if (engine.phase === 'shaking') {
            engine.shakerOffsetX = 0;
            engine.shakerOffsetY = 0;

            if (engine.extractedCount < engine.candidateCount) {
                engine.extractCooldown -= clampedDt;
                if (engine.extractCooldown <= 0) {
                    const nextBall = engine.balls[engine.extractedCount];
                    if (nextBall && nextBall.state === 'in_drum') {
                        if (nextBall.drumBallIdx >= 0 && engine.drumBalls[nextBall.drumBallIdx]) {
                            engine.drumBalls[nextBall.drumBallIdx].drawn = true;
                        }
                        nextBall.state = 'drum_to_rack';
                        nextBall.extractT = 0;
                        nextBall.extractStartX = DRUM_CX;
                        nextBall.extractStartY = DRUM_CY + DRUM_R - 2;
                        nextBall.x = nextBall.extractStartX;
                        nextBall.y = nextBall.extractStartY;
                        engine.extractedCount += 1;
                        engine.extractCooldown = engine.extractInterval;
                        if (emitEffects) {
                            audio.playGachaPinTick(0, engine.extractedCount % 7);
                            emitSparks(DRUM_CX, DRUM_CY + DRUM_R, ballPalette(nextBall)?.primary || '#d4a644', 5, 0.75);
                        }
                    }
                }
            }

            // 同步尚在釜内的候选珠坐标 & 推进正滑入候审轨的弹珠
            for (const b of engine.balls) {
                if (b.state === 'in_drum') {
                    const db = b.drumBallIdx >= 0 ? engine.drumBalls[b.drumBallIdx] : null;
                    if (db) {
                        b.x = db.x;
                        b.y = db.y;
                    }
                } else if (b.state === 'drum_to_rack') {
                    b.extractT += clampedDt / b.extractDur;
                    const t = Math.min(1, b.extractT);
                    const ease = 1 - Math.pow(1 - t, 3);
                    const midX = (b.extractStartX + b.rackTargetX) * 0.5;
                    const midY = RACK_TOP + 6;
                    const pt = quadBezierPoint(
                        { x: b.extractStartX, y: b.extractStartY },
                        { x: midX, y: midY },
                        { x: b.rackTargetX, y: b.rackTargetY },
                        ease
                    );
                    const prevX = b.x;
                    const prevY = b.y;
                    b.x = pt.x;
                    b.y = pt.y;
                    const ddx = b.x - prevX;
                    const ddy = b.y - prevY;
                    b.rot = (b.rot || 0) + (ddx >= 0 ? 1 : -1) * (Math.hypot(ddx, ddy) / Math.max(3, b.r));
                    if (b.extractT >= 1) {
                        b.state = 'rack_waiting';
                        b.x = b.rackTargetX;
                        b.y = b.rackTargetY;
                        engine.rackedCount += 1;
                        if (emitEffects) {
                            const tier = getGachaMarbleRarityTier(b);
                            if (tier !== 'common' && !b._rareSpotStage1 && (tier === 'miracle' || engine._stage1RareSpotCount < 2)) {
                                b._rareSpotStage1 = true;
                                engine._stage1RareSpotCount += 1;
                                engine._stage1RareSpotDone = true;
                                triggerRareSpotlight(
                                    b,
                                    1,
                                    { x: b.rackTargetX, y: b.rackTargetY, subText: b.name }
                                );
                            }
                        }
                    }
                }
            }

            // 严格硬锁：仅当全部 N 颗（rackedCount === candidateCount）在候审轨排齐后才计时开闸放行！
            if (engine.rackedCount >= engine.candidateCount) {
                engine.rackReadyHold += clampedDt;
                if (engine.rackReadyHold >= engine.rackReadyDuration) {
                    if (engine.rackedCount < engine.candidateCount) {
                        engine.gateReleasedBeforeFull = true;
                    }
                    engine.gateReleased = true;
                    engine.phase = 'waterwheel';
                    engine.feedCooldown = 0.05;
                    if (emitEffects) {
                        audio.playGachaGateOpen();
                        const gateColor = spotlightPalette(engine.rareSpotlight.tier)?.primary || '#f4c856';
                        engine.shockwaves.push({ x: CX, y: RACK_BOTTOM, r: 6, maxR: 54, color: gateColor, life: 0.85 });
                        emitSparks(CX, RACK_BOTTOM, gateColor, 14, 1.05);
                    }
                }
            }
        } else {
            engine.shakerOffsetX = 0;
            engine.shakerOffsetY = 0;
        }

        // 水车持续旋转（完成阶段放慢以便展示）
        const activeOmega = engine.phase === 'ready' ? 0.35 : engine.wheelOmega;
        const deltaWheelAng = activeOmega * clampedDt;
        engine.wheelAngle = normalizeAngle(engine.wheelAngle + deltaWheelAng);

        const gateTarget = engine.gateReleased && engine.releasedFromShaker < engine.candidateCount ? 1 : 0;
        engine.gateOpenAnim += (gateTarget - engine.gateOpenAnim) * Math.min(1, clampedDt * 12);
        if (engine.feedCooldown > 0) engine.feedCooldown = Math.max(0, engine.feedCooldown - clampedDt);

        // 候审轨开闸后：10 颗齐备候选珠从中心黄铜闸口依次滑入第 2 段分馏轮进料滑道
        if (engine.gateReleased && engine.releasedFromShaker < engine.candidateCount) {
            const waitingBalls = engine.balls.filter(b => b.state === 'rack_waiting');
            for (const b of waitingBalls) {
                // 向中心总闸轻微收拢，直观呈现排队放行
                const prevX = b.x;
                b.x += (CX - b.x) * Math.min(1, clampedDt * 2.2);
                b.rot = (b.rot || 0) + ((b.x - prevX) / Math.max(3, b.r));
            }
            if (engine.feedCooldown <= 0 && waitingBalls.length > 0) {
                // 优先放出最接近中心闸口的弹珠（并保持顺序清晰）
                waitingBalls.sort((a, b) => Math.abs(a.x - CX) - Math.abs(b.x - CX));
                const nextBall = waitingBalls[0];
                if (nextBall) {
                    if (engine.rackedCount < engine.candidateCount) {
                        engine.gateReleasedBeforeFull = true;
                    }
                    nextBall.state = 'chute_to_wheel';
                    nextBall.chuteT = 0;
                    nextBall.chuteDur = 0.28 + rng() * 0.08;
                    nextBall.chuteStartX = nextBall.x;
                    nextBall.chuteStartY = RACK_BOTTOM - 2;
                    engine.releasedFromShaker += 1;
                    engine.feedCooldown = engine.feedIntervalBase * (0.78 + rng() * 0.44);
                    if (emitEffects) audio.playGachaPinTick(0, engine.releasedFromShaker % 6);
                }
            }
        }

        // ── 2) 第 2 层：左侧进料滑道 -> 12 格黄铜水车（6 通 6 堵）-> 物理过渡分流区（主钉盘 / 右侧黄金边缘直通导轨）──
        const intakeP1 = { x: 48, y: 276 };
        const intakeP2 = { x: WHEEL_CX - BUCKET_MID_R - 4, y: WHEEL_CY + 2 };

        for (const b of engine.balls) {
            if (b.state === 'chute_to_wheel') {
                b.chuteT += clampedDt / b.chuteDur;
                const t = Math.min(1, b.chuteT);
                const ease = t * (0.45 + 0.55 * t);
                const pt = quadBezierPoint(
                    { x: b.chuteStartX ?? CX, y: b.chuteStartY ?? SHAKER_BOTTOM },
                    intakeP1,
                    intakeP2,
                    ease
                );
                const ddx = pt.x - b.x;
                const ddy = pt.y - b.y;
                b.x = pt.x;
                b.y = pt.y;
                b.rot = (b.rot || 0) + ((ddx <= 0 ? -1 : 1) * Math.hypot(ddx, ddy) / Math.max(3, b.r));
                if (b.chuteT >= 1) {
                    resolveWaterwheelEntry(b, emitEffects);
                }
            } else if (b.state === 'wheel_deflect') {
                // 物理顶滑弧线：从封死红锁格弹起并滑入相邻绿金通行格
                b.deflectT += clampedDt / 0.19;
                const t = Math.min(1, b.deflectT);
                const target = bucketCenterPos(b.targetBucketIdx, 2, b.bucketAngOffset || 0);
                const arcLift = Math.sin(t * Math.PI) * 24;
                const midX = b.deflectStartX + (target.x - b.deflectStartX) * t;
                const midY = b.deflectStartY + (target.y - b.deflectStartY) * t;
                const outX = midX - WHEEL_CX;
                const outY = midY - WHEEL_CY;
                const outD = Math.hypot(outX, outY) || 1;
                const nx = midX + (outX / outD) * arcLift;
                const ny = midY + (outY / outD) * arcLift;
                b.rot = (b.rot || 0) + (Math.hypot(nx - b.x, ny - b.y) / Math.max(3, b.r));
                b.x = nx;
                b.y = ny;
                if (b.deflectT >= 1) {
                    b.state = 'wheel_ride';
                    b.bucketIdx = b.targetBucketIdx;
                    b.wheelTravelRad = 0;
                    const sameOpen = engine.balls.filter(o => o.state === 'wheel_ride' && o.bucketIdx === b.bucketIdx && o.id !== b.id).length;
                    const stackSpread = sameOpen === 0 ? 0 : (sameOpen % 2 === 1 ? 4.5 : -4.5);
                    b.bucketLocalOffset = Math.max(-14, Math.min(18, stackSpread + (rng() - 0.5) * 24));
                }
            } else if (b.state === 'wheel_trapped') {
                // 滞留封死格中随水车转动（实心锁板封口永不倾倒）
                const pos = bucketCenterPos(b.bucketIdx, -3, 0);
                b.x = pos.x;
                b.y = pos.y;
                b.rot = (b.rot || 0) + deltaWheelAng;
            // 绿金通道格顺时针抬升至右侧倾倒口（1:50–3:15 点钟），先沿扇叶真实向外滑离轮缘，再以真实离轮切向速度飞入过渡区！
            } else if (b.state === 'wheel_ride') {
                b.wheelTravelRad += deltaWheelAng;
                if (!b.wheelEjecting) {
                    const pos = bucketCenterPos(b.bucketIdx, b.bucketLocalOffset, b.bucketAngOffset || 0);
                    b.x = pos.x;
                    b.y = pos.y;
                    b.rot = (b.rot || 0) + deltaWheelAng * 1.15;
                    // 靠外圈落位的弹珠在倾倒口更早开始外滑（2:00 点钟附近），靠内圈落位则更晚滑出（2:40–3:05 点钟）
                    const radialNorm = Math.max(0, Math.min(1, (b.bucketLocalOffset + 14) / 32));
                    const startDumpAng = Math.PI * (1.853 - radialNorm * 0.14);
                    if (b.wheelTravelRad >= 0.35 && pos.ang >= startDumpAng && pos.ang <= Math.PI * 1.99) {
                        b.wheelEjecting = true;
                        b.wheelEjectR = Math.hypot(b.x - WHEEL_CX, b.y - WHEEL_CY);
                        // 靠外圈珠离心加速更快，容易以更大右向切速掠过黄金分流锋尖进入右侧密道
                        b.wheelEjectSpeed = 126 + radialNorm * 68 + (rng() - 0.5) * 38;
                    }
                } else {
                    // 顺着旋转扇叶平滑向外滑至外轮缘（无任何瞬移跳变）
                    b.wheelEjectSpeed += 240 * clampedDt;
                    b.wheelEjectR += b.wheelEjectSpeed * clampedDt;
                    const ang = normalizeAngle(engine.wheelAngle + (b.bucketIdx + 0.5) * SECTOR_ANG + (b.bucketAngOffset || 0));
                    b.x = WHEEL_CX + Math.cos(ang) * b.wheelEjectR;
                    b.y = WHEEL_CY + Math.sin(ang) * b.wheelEjectR;
                    b.rot = (b.rot || 0) + (b.wheelEjectSpeed / Math.max(3, b.r)) * clampedDt;

                    const rimClearR = WHEEL_R + b.r + 3;
                    if (b.wheelEjectR >= rimClearR) {
                        // 真正脱离分馏轮外缘：顺时针切向 (tx=-sin, ty=cos) + 扇叶外倾滑移速度
                        // 2:15–2:35 提前离轮的珠带正 vx 弧向右外侧密道；2:55–3:20 离轮的珠切向竖直/微向内落入主滑道！
                        const tx = -Math.sin(ang);
                        const ty = Math.cos(ang);
                        const rx = Math.cos(ang);
                        const ry = Math.sin(ang);
                        const vTang = engine.wheelOmega * rimClearR * 0.68;
                        const vRad = Math.max(0, (b.wheelEjectSpeed - 210) * 0.42) + (rng() - 0.5) * 26;
                        b.state = 'wheel_to_pinboard';
                        b.wheelEjecting = false;
                        b.vx = tx * vTang + rx * vRad;
                        b.vy = Math.max(48, ty * vTang + ry * vRad);
                        b.transitionTimer = 0;
                        b.stallTimer = 0;
                        engine.waterwheelSurvivors.push(b);
                        if (engine.phase === 'waterwheel') {
                            if (engine.releasedFromShaker >= engine.candidateCount && !engine.balls.some(o => o.state === 'wheel_ride' || o.state === 'chute_to_wheel' || o.state === 'wheel_deflect')) {
                                engine.phase = 'pinboard';
                            }
                        }
                        if (emitEffects) audio.playGachaPinTick(1, 3);
                    }
                }
            } else if (b.state === 'wheel_to_pinboard') {
                // 纯 2D 刚体过渡分流区：由离轮切向速度与弧线自然决定落入主钉盘或被右侧黄金边缘密道物理捕获！
                const SUB_TR = 2;
                const subDt = clampedDt / SUB_TR;
                const G_TR = 560;
                b.transitionTimer = (b.transitionTimer || 0) + clampedDt;

                for (let s = 0; s < SUB_TR; s++) {
                    if (b.state !== 'wheel_to_pinboard') break;
                    b.vy += G_TR * subDt;
                    const drag = Math.pow(0.996, subDt * 60);
                    b.vx *= drag;
                    b.vy *= drag;
                    const spd = Math.hypot(b.vx, b.vy);
                    if (spd > 420) {
                        b.vx = (b.vx / spd) * 420;
                        b.vy = (b.vy / spd) * 420;
                    }
                    b.x += b.vx * subDt;
                    b.y += b.vy * subDt;
                    b.rot = (b.rot || 0) + (b.vx / Math.max(3, b.r)) * subDt;

                    // 1. 顶部与右侧弧形黄铜导流罩 + 主斜滑道 + 中心垂直导流喉刚体碰撞
                    for (let w = 0; w < TRANSITION_WALLS.length; w++) {
                        collideBallWithSegment(b, TRANSITION_WALLS[w], b.r + 1.5);
                    }

                    // 2. 分馏轮外缘护壳防回穿（y > 350 区域严禁弹回轮内）
                    if (b.y > 352) {
                        const wdx = b.x - WHEEL_CX;
                        const wdy = b.y - WHEEL_CY;
                        const wDist = Math.hypot(wdx, wdy) || 1;
                        const minWheelD = WHEEL_R + b.r + 3;
                        if (wDist < minWheelD) {
                            const wnx = wdx / wDist;
                            const wny = wdy / wDist;
                            b.x = WHEEL_CX + wnx * minWheelD;
                            b.y = WHEEL_CY + wny * minWheelD;
                            const wn = b.vx * wnx + b.vy * wny;
                            if (wn < 0) {
                                b.vx -= 1.42 * wn * wnx;
                                b.vy -= 1.42 * wn * wny;
                            }
                        }
                    }

                    // 3. 黄金分流锋尖圆钉物理碰撞（仅高切速外轨珠越过其右侧进入边缘直通导轨）
                    if (collideBallWithCirclePin(b, EXPRESS_SPLIT_X, EXPRESS_SPLIT_Y, EXPRESS_SPLIT_R, 0.52, rng)) {
                        engine.expressSplitHitFlash = 1.0;
                        engine.splitColor = ballPalette(b)?.primary;
                        if (emitEffects && s === 0) audio.playGachaPinTick(1, 6);
                    }

                    // 硬边界防护（零越界）
                    if (b.x > EXPRESS_WALL_MAX_X - b.r) {
                        b.x = EXPRESS_WALL_MAX_X - b.r;
                        if (b.vx > 0) b.vx = -b.vx * 0.48;
                    }
                    if (b.x < BOARD_LEFT + b.r && b.y > 470) {
                        b.x = BOARD_LEFT + b.r;
                        if (b.vx < 0) b.vx = Math.abs(b.vx) * 0.45 + 12;
                    }

                    // 4. 物理捕获判定：自然越过黄金分流锋尖右侧进入边缘直通导轨入口嘴！
                    if (b.x >= EXPRESS_SPLIT_X + 1 && b.y >= EXPRESS_SPLIT_Y + 3) {
                        b.state = 'express_rail';
                        b.expressRail = true;
                        b.expressEntryX = b.x;
                        b.expressEntryY = b.y;
                        b.expressDist = Math.max(0, b.y - EXPRESS_RAIL_POINTS[0].y);
                        b.expressSpeed = Math.max(150, Math.min(310, Math.hypot(b.vx, b.vy)));
                        b.expressTickIdx = 0;
                        b.expressSparkAcc = 0;
                        engine.expressBypassCount += 1;
                        engine.expressBypassBalls.push(b);
                        engine.expressMouthFlash = 1.0;
                        engine.expressPalette = ballPalette(b) || GOLD_SPOTLIGHT;
                        if (engine.phase === 'waterwheel' && engine.releasedFromShaker >= engine.candidateCount) {
                            engine.phase = 'pinboard';
                        }
                        if (emitEffects) {
                            audio.playGachaGateOpen?.();
                            if (typeof audio.playGachaExpressRail === 'function') {
                                audio.playGachaExpressRail(0);
                            } else {
                                audio.playGachaPinTick?.(4, 6);
                            }
                            engine.shockwaves.push({ x: b.x, y: b.y, r: 5, maxR: 46, color: engine.expressPalette.primary, life: 0.9 });
                            emitSparks(b.x, b.y, engine.expressPalette.primary, 14, 1.15);
                        }
                        break;
                    }

                    // 5. 常规路径：经中心垂直导流喉落入第 3 段裁定钉盘（零左右偏置）
                    if (b.y >= PIN_ENTRY_Y && b.x < EXPRESS_SPLIT_X - 6) {
                        b.state = 'pinboard';
                        b.x = Math.max(CX - 14, Math.min(CX + 14, b.x));
                        b.y = PIN_ENTRY_Y + 2;
                        // 喉管整流：保留轻微随机对称横速，消除右斜坡带来的左偏
                        b.vx = Math.max(-28, Math.min(28, b.vx * 0.14 + (rng() - 0.5) * 44));
                        b.vy = Math.max(58, Math.min(120, Math.abs(b.vy) * 0.45 + 48));
                        b.stallTimer = 0;
                        if (engine.phase === 'waterwheel' && engine.releasedFromShaker >= engine.candidateCount) {
                            engine.phase = 'pinboard';
                        }
                        break;
                    }

                    // 过渡区防卡死安全护航
                    if (Math.hypot(b.vx, b.vy) < 18 || b.transitionTimer > 2.4) {
                        b.stallTimer += subDt;
                        if (b.stallTimer > 0.18 || b.transitionTimer > 2.6) {
                            b.vx += b.x > CX ? -68 : 42;
                            b.vy += 84;
                            b.stallTimer = 0;
                        }
                    } else {
                        b.stallTimer = 0;
                    }
                }
            } else if (b.state === 'express_rail') {
                // 黄金边缘直通导轨（Bypass Express Rail）：纯弧长重力加速滑行，绕过第 3 段全部钉子与陷阱直通出货口！
                b.expressSpeed = Math.min(490, b.expressSpeed + 540 * clampedDt);
                b.expressDist += b.expressSpeed * clampedDt;
                const sample = sampleExpressRail(b.expressDist);
                // 入口前 24px 平滑从实际入嘴坐标过渡到管轴中心（杜绝任何瞬移跳变）
                const blend = Math.min(1, b.expressDist / 24);
                const smoothX = b.expressEntryX + (sample.x - b.expressEntryX) * blend;
                b.x = smoothX;
                b.y = sample.y;
                b.vx = sample.tx * b.expressSpeed;
                b.vy = sample.ty * b.expressSpeed;
                b.rot = (b.rot || 0) + (b.expressSpeed / Math.max(3, b.r)) * clampedDt;
                engine.expressActiveY = b.y;
                const railPalette = ballPalette(b) || GOLD_SPOTLIGHT;
                engine.expressPalette = railPalette;

                // 越界巡检
                if (b.x < 0 || b.x > TRACK_W || b.y < 0 || b.y > TRACK_H + 10) {
                    engine.outOfBoundsCount += 1;
                }

                // 沿途金色火花拖尾与过管箍叮当音效
                if (emitEffects) {
                    b.expressSparkAcc = (b.expressSparkAcc || 0) + clampedDt;
                    if (b.expressSparkAcc >= 0.032) {
                        b.expressSparkAcc = 0;
                        engine.sparks.push({
                            x: b.x + (rng() - 0.5) * 4,
                            y: b.y - b.r * 0.6,
                            vx: (rng() - 0.5) * 1.4,
                            vy: -1.4 - rng() * 1.2,
                            life: 0.75,
                            color: rng() < 0.55 ? railPalette.primary : railPalette.secondary,
                        });
                    }
                    if (b.expressTickIdx < EXPRESS_RAIL_CLAMP_YS.length && b.y >= EXPRESS_RAIL_CLAMP_YS[b.expressTickIdx]) {
                        if (typeof audio.playGachaExpressRail === 'function') {
                            audio.playGachaExpressRail(b.expressTickIdx + 1);
                        } else {
                            audio.playGachaPinTick?.(b.expressTickIdx, 6);
                        }
                        emitSparks(b.x, EXPRESS_RAIL_CLAMP_YS[b.expressTickIdx], railPalette.primary, 5, 0.8);
                        b.expressTickIdx += 1;
                    }
                }

                // 抵达底部黄金直通出货口：计为正常出货！
                if (b.expressDist >= EXPRESS_RAIL_ARC.total || b.y >= SLOT_FLOOR_Y - 1) {
                    b.state = 'won';
                    b.x = EXPRESS_OUTLET_X;
                    b.y = SLOT_FLOOR_Y - b.r;
                    b.vx = 0;
                    b.vy = 0;
                    b.pinSlotIdx = 6;
                    b.exitWorldX = EXPRESS_OUTLET_X;
                    b.exitWorldY = SLOT_FLOOR_Y + 4;
                    b.droppedOutOfChute = !!emitEffects;
                    engine.expressExitPulse = 1.0;

                    // [Ver 17.1] 命中黄金直通出货口：奇迹金珠在此转正为 transcendent:<formKey>
                    const item = buildDeliveredMarbleItem(b, {
                        pinSlotIdx: 6,
                        expressRail: true,
                    });
                    const winIdx = engine.pinboardWins.length;
                    engine.pinboardWins.push(b);
                    engine.drawnResults.push(item);
                    if (b.miracle) engine.hasMiracleDelivered = true;
                    if (emitEffects) {
                        const tier = getGachaMarbleRarityTier(b);
                        const isHighRare = tier !== 'common';
                        if (isHighRare && (tier === 'miracle' || engine._stage3RareSpotCount < 3)) {
                            engine._stage3RareSpotCount += 1;
                            triggerRareSpotlight(
                                b,
                                3,
                                { x: EXPRESS_OUTLET_X, y: SLOT_FLOOR_Y - 12, subText: b.name }
                            );
                        } else {
                            audio.playGachaWinChime(winIdx, true, false);
                            engine.shockwaves.push({ x: EXPRESS_OUTLET_X, y: SLOT_FLOOR_Y, r: 6, maxR: 56, color: railPalette.primary, life: 0.95 });
                            emitSparks(EXPRESS_OUTLET_X, SLOT_FLOOR_Y, railPalette.primary, 16, 1.25);
                        }
                        engine.onWinBall?.(item, winIdx, {
                            worldX: EXPRESS_OUTLET_X,
                            worldY: SLOT_FLOOR_Y + 4,
                            slotIdx: 6,
                            expressRail: true,
                        });
                    }
                }
            }
        }
        if (!engine.balls.some(o => o.state === 'express_rail')) {
            engine.expressActiveY = -1;
        }

        // ── 3) 第 3 层：终审 5 行钉盘纯 2D 刚体物理收口（8 槽：4 绿金出货 + 4 暗灰落空）──
        const pinBalls = engine.balls.filter(b => b.state === 'pinboard');
        if (pinBalls.length > 0) {
            const SUB = 2;
            const subDt = clampedDt / SUB;
            const G_PIN = 570;

            for (let s = 0; s < SUB; s++) {
                for (const b of pinBalls) {
                    if (b.state !== 'pinboard') continue;

                    b.vy += G_PIN * subDt;
                    const drag = Math.pow(0.996, subDt * 60);
                    b.vx *= drag;
                    b.vy *= drag;
                    const spd = Math.hypot(b.vx, b.vy);
                    if (spd > 430) {
                        b.vx = (b.vx / spd) * 430;
                        b.vy = (b.vy / spd) * 430;
                    }
                    b.x += b.vx * subDt;
                    b.y += b.vy * subDt;
                    b.rot = (b.rot || 0) + (b.vx / Math.max(3, b.r)) * subDt;

                    // 两侧坚固黄铜边墙反弹（零越界）
                    const minX = BOARD_LEFT + b.r;
                    const maxX = BOARD_RIGHT - b.r;
                    if (b.x < minX) {
                        b.x = minX;
                        b.vx = Math.abs(b.vx) * 0.66 + 10;
                    } else if (b.x > maxX) {
                        b.x = maxX;
                        b.vx = -Math.abs(b.vx) * 0.66 - 10;
                    }
                    if (b.y < PIN_ENTRY_Y - 14) {
                        b.y = PIN_ENTRY_Y - 14;
                        b.vy = Math.abs(b.vy) * 0.4;
                    }

                    // 5 行物理钉子刚体圆-圆弹性碰撞
                    for (let p = 0; p < engine.pegs.length; p++) {
                        const peg = engine.pegs[p];
                        const dx = b.x - peg.x;
                        const dy = b.y - peg.y;
                        const minD = b.r + peg.r;
                        const distSq = dx * dx + dy * dy;
                        if (distSq < minD * minD) {
                            let dist = Math.sqrt(distSq);
                            let nx, ny;
                            if (dist < 1e-4) {
                                nx = rng() < 0.5 ? -0.707 : 0.707;
                                ny = -0.707;
                                dist = 0.01;
                            } else {
                                nx = dx / dist;
                                ny = dy / dist;
                            }
                            b.x += nx * (minD - dist + 0.2);
                            b.y += ny * (minD - dist + 0.2);
                            const vn = b.vx * nx + b.vy * ny;
                            if (vn < 0) {
                                const restitution = 0.60;
                                b.vx -= (1 + restitution) * vn * nx;
                                b.vy -= (1 + restitution) * vn * ny;
                                // 极微小对称扰动，杜绝正中钉顶平衡死锁
                                if (Math.abs(nx) < 0.14) {
                                    b.vx += (rng() < 0.5 ? -1 : 1) * (16 + rng() * 14);
                                } else {
                                    b.vx += (rng() - 0.5) * 10;
                                }
                            }
                            peg.hitFlash = 1.0;
                            peg.flashPalette = ballPalette(b);
                            if (emitEffects && s === 0) {
                                audio.playGachaPinTick(peg.row, peg.col);
                            }
                        }
                    }

                    // 底部 7 道槽隔板碰撞（圆顶帽 + 垂直挡板）
                    if (b.y + b.r >= SLOT_DIV_TOP_Y - 4) {
                        for (let d = 0; d < engine.dividers.length; d++) {
                            const div = engine.dividers[d];
                            if (b.y < div.topY) {
                                // 圆顶帽碰撞
                                const dx = b.x - div.x;
                                const dy = b.y - div.topY;
                                const minD = b.r + div.halfThick;
                                const distSq = dx * dx + dy * dy;
                                if (distSq < minD * minD) {
                                    const dist = Math.sqrt(distSq) || 0.01;
                                    const nx = Math.abs(dx) < 0.2 ? (rng() < 0.5 ? -0.8 : 0.8) : dx / dist;
                                    const ny = dy / dist;
                                    b.x += nx * (minD - dist + 0.25);
                                    b.y += ny * (minD - dist + 0.25);
                                    const vn = b.vx * nx + b.vy * ny;
                                    if (vn < 0) {
                                        b.vx -= 1.48 * vn * nx;
                                        b.vy -= 1.48 * vn * ny;
                                    }
                                    if (Math.abs(b.vx) < 16) b.vx += (nx >= 0 ? 1 : -1) * 24;
                                }
                            } else {
                                // 垂直隔板壁碰撞
                                const dx = b.x - div.x;
                                const minDX = b.r + div.halfThick;
                                if (Math.abs(dx) < minDX) {
                                    const dir = dx === 0 ? (rng() < 0.5 ? -1 : 1) : (dx > 0 ? 1 : -1);
                                    b.x = div.x + dir * minDX;
                                    if (b.vx * dir < 0) b.vx = -b.vx * 0.55;
                                }
                            }
                        }
                    }

                    // 防停滞保护（零卡死硬保底）
                    if (Math.hypot(b.vx, b.vy) < 16 && b.y < SLOT_FLOOR_Y - b.r - 4) {
                        b.stallTimer += subDt;
                        if (b.stallTimer > 0.22) {
                            b.vx += (rng() < 0.5 ? -1 : 1) * 44;
                            b.vy += 52;
                            b.stallTimer = 0;
                        }
                    } else {
                        b.stallTimer = 0;
                    }

                    // 越界巡检计数
                    if (b.x < BOARD_LEFT - 1 || b.x > BOARD_RIGHT + 1 || b.y > TRACK_H + 10) {
                        engine.outOfBoundsCount += 1;
                        b.x = Math.max(minX, Math.min(maxX, b.x));
                    }

                    // 底部 8 槽收口判定
                    if (b.y >= SLOT_FLOOR_Y - b.r) {
                        const slotIdx = Math.max(0, Math.min(ARCADE_PINBOARD_SLOTS - 1, Math.floor((b.x - BOARD_LEFT) / SLOT_W)));
                        const slotKind = PINBOARD_SLOTS[slotIdx];
                        const stackIdx = engine.slotStackCounts[slotIdx];
                        engine.slotStackCounts[slotIdx] += 1;

                        const slotCenterX = BOARD_LEFT + (slotIdx + 0.5) * SLOT_W;
                        b.x = slotCenterX + (stackIdx % 2 === 0 ? -1 : 1) * Math.min(5, stackIdx * 2);
                        b.y = SLOT_FLOOR_Y - b.r - Math.min(28, stackIdx * (b.r * 1.15));
                        b.vx = 0;
                        b.vy = 0;
                        b.pinSlotIdx = slotIdx;
                        engine.slotPulse[slotIdx] = 1.0;
                        engine.slotPalettes[slotIdx] = ballPalette(b);

                        if (slotKind === 'win') {
                            b.state = 'won';
                            b.exitWorldX = slotCenterX;
                            b.exitWorldY = SLOT_FLOOR_Y + 4;
                            b.droppedOutOfChute = !!emitEffects;
                            // [Ver 17.1] 命中终审出货口：奇迹金珠在此转正为 transcendent:<formKey>
                            const item = buildDeliveredMarbleItem(b, { pinSlotIdx: slotIdx });
                            const winIdx = engine.pinboardWins.length;
                            engine.pinboardWins.push(b);
                            engine.drawnResults.push(item);
                            if (b.miracle) engine.hasMiracleDelivered = true;
                            if (emitEffects) {
                                const meta = getAttrMeta(b.type);
                                const tier = getGachaMarbleRarityTier(b);
                                const isHighRare = tier !== 'common';
                                if (isHighRare && (tier === 'miracle' || engine._stage3RareSpotCount < 3)) {
                                    engine._stage3RareSpotCount += 1;
                                    triggerRareSpotlight(
                                        b,
                                        3,
                                        { x: slotCenterX, y: SLOT_FLOOR_Y - 12, subText: b.name }
                                    );
                                } else {
                                    audio.playGachaWinChime(winIdx, false, false);
                                    emitSparks(slotCenterX, SLOT_FLOOR_Y, engine.slotPalettes[slotIdx]?.primary || meta.color || '#34d399', 12, 1.0);
                                }
                                engine.onWinBall?.(item, winIdx, {
                                    worldX: slotCenterX,
                                    worldY: SLOT_FLOOR_Y + 4,
                                    slotIdx,
                                });
                            }
                        } else {
                            b.state = 'missed';
                            engine.pinboardMisses.push(b);
                            if (emitEffects) {
                                audio.playFusionSlotLand(0, 0);
                                emitSparks(b.x, b.y, '#64748b', 6, 0.7);
                            }
                        }
                    }
                }

                // 钉盘内活跃弹珠温和球-球碰撞
                for (let i = 0; i < pinBalls.length; i++) {
                    const a = pinBalls[i];
                    if (a.state !== 'pinboard') continue;
                    for (let j = i + 1; j < pinBalls.length; j++) {
                        const b = pinBalls[j];
                        if (b.state !== 'pinboard') continue;
                        const dx = b.x - a.x;
                        const dy = b.y - a.y;
                        const minD = a.r + b.r;
                        const distSq = dx * dx + dy * dy;
                        if (distSq < minD * minD && distSq > 1e-6) {
                            const dist = Math.sqrt(distSq);
                            const nx = dx / dist;
                            const ny = dy / dist;
                            const overlap = (minD - dist) * 0.5;
                            a.x -= nx * overlap;
                            a.y -= ny * overlap;
                            b.x += nx * overlap;
                            b.y += ny * overlap;
                            const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                            if (vn < 0) {
                                const imp = -0.55 * vn;
                                a.vx -= imp * nx;
                                a.vy -= imp * ny;
                                b.vx += imp * nx;
                                b.vy += imp * ny;
                            }
                        }
                    }
                }
            }
        }

        // 更新粒子与飘字
        if (emitEffects) {
            for (let i = engine.shockwaves.length - 1; i >= 0; i--) {
                const sw = engine.shockwaves[i];
                sw.r += (sw.maxR - sw.r) * Math.min(1, clampedDt * 6);
                sw.life -= clampedDt * 1.6;
                if (sw.life <= 0) engine.shockwaves.splice(i, 1);
            }
            for (let i = engine.sparks.length - 1; i >= 0; i--) {
                const sp = engine.sparks[i];
                sp.x += sp.vx;
                sp.y += sp.vy;
                sp.vy += 0.12;
                sp.life -= clampedDt * 1.8;
                if (sp.life <= 0) engine.sparks.splice(i, 1);
            }
            for (let i = engine.floatingTags.length - 1; i >= 0; i--) {
                const ft = engine.floatingTags[i];
                ft.y -= clampedDt * 28;
                ft.life -= clampedDt * 1.15;
                if (ft.life <= 0) engine.floatingTags.splice(i, 1);
            }
        }

        finalizeMachineIfComplete(emitEffects);
    };

    engine.stepGachaPhysics = stepGachaPhysics;
    return engine;
}

/**
 * [Ver 17.1] 蒙特卡洛/摘要用的弹珠快照：已转正的超凡珠按 transcendent:<formKey> 记录
 */
function summarizeChamberBall(ball, extra = {}) {
    if (!ball) return null;
    if (ball.transcendentDelivered && ball.transcendentForm) {
        return enrichGachaMarbleMeta({
            type: makeTranscendentMarbleType(ball.transcendentForm),
            miracle: true,
            rarity: 'transcendent',
            innateStacks: 1,
            name: ball.name,
            transcendentForm: ball.transcendentForm,
            transcendentOrigin: TRANSCENDENT_GACHA_ORIGIN,
            ...extra,
        });
    }
    return enrichGachaMarbleMeta({
        type: ball.type,
        miracle: ball.miracle,
        rarity: ball.rarity,
        innateStacks: ball.innateStacks,
        name: ball.name,
        ...extra,
    });
}

/**
 * [Ver 13.0] 纯物理无头仿真接口（供 10,000 次蒙特卡洛验算脚本与自动化门禁调用）
 * @param {object} game - 游戏状态（用于解析遗物池、40球配比、扩容等级）
 * @param {object} options - { candidateCount, rng, maxSteps }
 */
export function simulateArcadeGachaRun(game = {}, options = {}) {
    const maxSteps = Math.max(600, Math.floor(Number(options.maxSteps) || 3600));
    const engine = createArcadeGachaEngine(game, options);

    let steps = 0;
    while (engine.phase !== 'ready' && steps < maxSteps) {
        engine.stepGachaPhysics(1 / 60, false);
        steps++;
    }

    const terminalStates = new Set(['wheel_trapped', 'won', 'missed']);
    const stuckCount = engine.balls.filter(b => !terminalStates.has(b.state)).length;
    const sealedLockedCount = engine.wheelBuckets.filter(bk => bk.kind === 'sealed' && bk.locked).length;

    return {
        candidateCount: engine.candidateCount,
        drumTotalCount: engine.drumTotalCount,
        extractedCount: engine.extractedCount,
        rackedCount: engine.rackedCount,
        gateReleased: engine.gateReleased,
        gateReleasedBeforeFull: engine.gateReleasedBeforeFull,
        candidates: engine.candidates,
        waterwheelSurvivors: engine.waterwheelSurvivors.map(b => ({ type: b.type, miracle: b.miracle, name: b.name })),
        waterwheelTrapped: engine.waterwheelTrapped.map(b => ({ type: b.type, miracle: b.miracle, name: b.name })),
        waterwheelDeflectedCount: engine.waterwheelDeflectedCount,
        sealedLockedCount,
        expressBypassCount: engine.expressBypassCount,
        expressBypassMarbles: engine.expressBypassBalls.map(b => summarizeChamberBall(b, { expressRail: true })),
        pinboardWins: engine.pinboardWins.map(b => summarizeChamberBall(b, { slotIdx: b.pinSlotIdx, expressRail: !!b.expressRail })),
        pinboardMisses: engine.pinboardMisses.map(b => summarizeChamberBall(b, { slotIdx: b.pinSlotIdx })),
        emberCompensation: engine.emberCompensation,
        finalMarbles: engine.drawnResults.map(m => ({ ...m })),
        miracleInCandidates: engine.hasMiracleInCandidates,
        miracleDelivered: engine.hasMiracleDelivered,
        steps,
        stuckCount,
        outOfBoundsCount: engine.outOfBoundsCount,
        chamberPlan: engine.chamberPlan,
    };
}

/**
 * 全屏「三段式炼金分馏仪」演出 + 平滑镜头追踪 + 向下运镜落入钉盘（严格适配 375×667）
 * @param {object} game
 * @param {Array|number} fallbackOrCount - 兼容旧参数（若无 DOM 且传入数组则直返数组；浏览器实机按扩容等级启动 10/15/20 候选池）
 * @param {object} opts - { onComplete(physicallyDrawnMarbles) }
 */
function syncDrawnMarbleMetadataToGame(game, drawnList) {
    if (!game || !Array.isArray(drawnList) || drawnList.length === 0) return;
    if (Array.isArray(game.marbleQueue)) {
        for (let i = 0; i < drawnList.length && i < game.marbleQueue.length; i++) {
            const item = drawnList[i];
            const m = game.marbleQueue[i];
            if (!item || !m) continue;
            if (typeof m.applyRarityTier === 'function') {
                m.applyRarityTier(item.rarity, item.innateStacks, { miracle: !!item.miracle });
            } else {
                m.rarity = item.rarity;
                m.innateStacks = item.innateStacks;
                if (item.miracle) m.miracle = true;
            }
            // [Ver 17.1] 超凡珠落盘：弹珠本体也带上形态与出处（存档/重载后仍是超凡珠）
            if (item.transcendentForm) {
                const transcendentType = makeTranscendentMarbleType(item.transcendentForm);
                m._transcendentForm = item.transcendentForm;
                m._transcendentOrigin = item.transcendentOrigin || TRANSCENDENT_GACHA_ORIGIN;
                m.isTranscendent = true;
                m.rarity = 'transcendent';
                if (transcendentType) m.type = transcendentType;
            }
        }
    }
    if (game.workshopState && typeof game.workshopState === 'object') {
        game.workshopState.marbleRarities = drawnList.map(d => d?.rarity || 'common');
        if (Array.isArray(game.workshopState.marbleTypes)) {
            for (let i = 0; i < drawnList.length && i < game.workshopState.marbleTypes.length; i++) {
                const item = drawnList[i];
                if (item?.transcendentForm) {
                    const tType = makeTranscendentMarbleType(item.transcendentForm);
                    if (tType) game.workshopState.marbleTypes[i] = tType;
                }
            }
            if (game.workshopState.pack && Array.isArray(game.workshopState.pack.marbleTypes)) {
                game.workshopState.pack.marbleTypes = game.workshopState.marbleTypes.slice();
            }
        }
    }
}

export function openGachaDrawCeremony(game, fallbackOrCount = 3, { onComplete = null, pack = null } = {}) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        const fallback = (Array.isArray(fallbackOrCount)
            ? fallbackOrCount
            : simulateArcadeGachaRun(game, { pack }).finalMarbles).map(m => enrichGachaMarbleMeta(m));
        onComplete?.(fallback);
        syncDrawnMarbleMetadataToGame(game, fallback);
        return false;
    }
    document.getElementById('gacha-draw-overlay')?.remove();

    const activePack = pack || game?.workshopState?.pack || null;
    const chamberPlan = computeChamberDistribution(game, activePack);
    const compositionText = formatChamberDistributionSummary(chamberPlan);
    const compositionChipsHtml = renderChamberCompositionChipsHtml(chamberPlan);
    const candidateCount = chamberPlan.packMeta?.targetDrawCount
        ? Math.max(chamberPlan.packMeta.targetDrawCount, getArcadeGachaCandidateCount(game))
        : getArcadeGachaCandidateCount(game);
    const engine = createArcadeGachaEngine(game, { chamberPlan, candidateCount, pack: activePack });

    const packBannerHtml = chamberPlan.packMeta?.artSpec
        ? `<div class="gacha-active-pack-banner" style="display:flex;align-items:center;gap:8px;width:100%;padding:4px 8px;margin-top:4px;border-radius:6px;background:rgba(15,23,42,0.85);border:1px solid ${chamberPlan.packMeta.artSpec.border};">
            <img src="${chamberPlan.packMeta.artSpec.imgSrc}" alt="${chamberPlan.packMeta.name}" width="26" height="34" style="width:26px;height:34px;object-fit:cover;border-radius:4px;border:1px solid ${chamberPlan.packMeta.artSpec.border};image-rendering:pixelated;flex-shrink:0;" />
            <div style="min-width:0;flex:1;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-size:10px;padding:1px 5px;border-radius:999px;background:rgba(9,13,22,0.8);border:1px solid ${chamberPlan.packMeta.artSpec.border};color:${chamberPlan.packMeta.artSpec.border};font-weight:700;">${chamberPlan.packMeta.artSpec.rarityLabel}料包</span>
                <span style="font-size:11px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${chamberPlan.packMeta.name}</span>
            </div>
        </div>`
        : '';

    const root = document.createElement('div');
    root.id = 'gacha-draw-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '三段式炼金分馏仪');

    // G3 门禁：阻断全部底层穿透事件
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopLeak, { passive: true });
    });

    root.innerHTML = `
        <div class="gacha-shell">
            <div class="gacha-header" style="flex-wrap:wrap;row-gap:4px;">
                <div class="pf-title" style="flex-wrap:wrap;">
                    <span>⚗️ 炼金分馏仪</span>
                    <span class="gacha-comp-strip" data-gacha-composition title="当前 40 颗炼金球舱构成：${compositionText}">${compositionChipsHtml}</span>
                </div>
                <div style="display:flex;align-items:center;gap:4px;">
                    <button type="button" class="pf-mini-btn gacha-codex-btn" data-gacha-codex aria-label="查看分馏仪图鉴说明" title="图鉴说明">📖</button>
                    <button type="button" class="pf-mini-btn" data-gacha-skip>跳过</button>
                </div>
                ${packBannerHtml}
            </div>
            <div class="gacha-phase-bar" data-gacha-stage-bar>
                <span class="gacha-phase-pill is-active" data-stage-pill="1">① 摇球釜(0/${candidateCount})</span>
                <span class="gacha-phase-pill" data-stage-pill="2">② 分馏轮(6通6滞)</span>
                <span class="gacha-phase-pill" data-stage-pill="3">③ 裁定盘(出货0)</span>
            </div>
            <div class="gacha-subtitle" data-gacha-sub>① 混汞摇球釜 · 40→${candidateCount}（0/${candidateCount}）</div>
            <div class="gacha-stage" style="min-height:220px;">
                <canvas id="gacha-machine-canvas"></canvas>
            </div>
            <div class="gacha-pity-banner" data-gacha-pity hidden>🔥 炼金余烬补偿：终审 0 颗出货，自动赠送 1 枚纯净白胚珠防软锁！</div>
            <div class="gacha-reveal-row is-variable" data-gacha-row>
                <div class="gacha-pedestal" style="flex:1 1 auto;justify-content:center;">
                    <div class="gacha-slot-badge">析出托盘</div>
                    <div class="gacha-slot-name" style="color:#cbd5e1;">等待第 3 段秘银裁定钉盘落珠…</div>
                </div>
            </div>
            <div class="pf-footer-actions">
                <button type="button" class="pf-btn-primary" data-gacha-go disabled>⏳ 摇球釜出珠中 (0/${candidateCount})…</button>
            </div>
        </div>
    `;

    const canvas = root.querySelector('#gacha-machine-canvas');
    const subEl = root.querySelector('[data-gacha-sub]');
    const pityEl = root.querySelector('[data-gacha-pity]');
    const rowEl = root.querySelector('[data-gacha-row]');
    const goBtn = root.querySelector('[data-gacha-go]');
    const skipBtn = root.querySelector('[data-gacha-skip]');
    const pill1 = root.querySelector('[data-stage-pill="1"]');
    const pill2 = root.querySelector('[data-stage-pill="2"]');
    const pill3 = root.querySelector('[data-stage-pill="3"]');

    let cameraY = 0;
    let lastDrawTransform = { scale: 1, offsetX: 0, cameraY: 0 };
    const pendingLandingSlots = new Set();
    const activeDropFlyers = new Set();
    let rafId = null;
    let lastTs = 0;
    let lastClink = 0;
    let done = false;

    const clearDropFlyers = () => {
        for (const f of activeDropFlyers) {
            try { f.el?.remove(); } catch { /* ignore */ }
            if (f.raf) cancelAnimationFrame(f.raf);
        }
        activeDropFlyers.clear();
        pendingLandingSlots.clear();
    };

    const updateStageBar = () => {
        const remainingForWheel = Math.max(0, candidateCount - engine.waterwheelTrapped.length);
        const deliveredCount = engine.drawnResults.length;
        const activeStage = engine.phase === 'shaking'
            ? 1
            : ((engine.phase === 'waterwheel' && engine.pinboardWins.length === 0 && engine.pinboardMisses.length === 0 && !engine.balls.some(b => b.state === 'pinboard' || b.state === 'express_rail')) ? 2 : 3);

        const applyPillState = (el, isActive, isDone) => {
            if (!el) return;
            el.classList.toggle('is-active', !!isActive);
            el.classList.toggle('is-done', !!isDone);
        };

        if (pill1) pill1.textContent = `① 摇球釜(${engine.rackedCount}/${candidateCount})`;
        if (pill2) {
            const trapped = engine.waterwheelTrapped.length;
            pill2.textContent = engine.releasedFromShaker > 0
                ? `② 分馏轮(剩${remainingForWheel}${trapped > 0 ? `/滞${trapped}` : ''})`
                : `② 分馏轮(6通6滞)`;
        }
        if (pill3) {
            pill3.textContent = engine.emberCompensation
                ? `③ 裁定盘(余烬+1)`
                : `③ 裁定盘(出货${deliveredCount})`;
        }

        if (engine.phase === 'shaking') {
            if (subEl) {
                subEl.textContent = engine.rackedCount >= candidateCount
                    ? `✦ ${candidateCount}/${candidateCount} 齐备 · 开闸放行`
                    : `① 混汞摇球釜 · 40→${candidateCount}（${engine.rackedCount}/${candidateCount}）`;
            }
            if (goBtn && goBtn.disabled) {
                goBtn.textContent = engine.rackedCount >= candidateCount
                    ? `✦ ${candidateCount}/${candidateCount} 齐备 · 开闸…`
                    : `⏳ 摇球釜 (${engine.rackedCount}/${candidateCount})…`;
            }
        }

        applyPillState(pill1, activeStage === 1, activeStage > 1);
        applyPillState(pill2, activeStage === 2, activeStage > 2);
        applyPillState(pill3, activeStage === 3 && engine.phase !== 'ready', engine.phase === 'ready');
    };

    const renderRevealTray = () => {
        if (!rowEl) return;
        const list = engine.drawnResults;
        if (list.length === 0) return;

        const compact = list.length >= 5;
        rowEl.innerHTML = list.map((item, idx) => {
            const enriched = enrichGachaMarbleMeta(item);
            const recipe = makePreviewRecipe(enriched.type, enriched);
            const orbSize = compact ? 24 : 28;
            const tokenCanvas = getMetallicMarbleCanvas(enriched, orbSize) || getAmmoTokenCanvas(recipe, orbSize);
            const url = typeof tokenCanvas?.toDataURL === 'function' ? tokenCanvas.toDataURL() : '';
            const meta = getAttrMeta(enriched.type);
            const isEmber = !!enriched.emberCompensation;
            const isIncoming = pendingLandingSlots.has(idx);
            const tier = getGachaMarbleRarityTier(enriched);
            const craftTier = enriched.rarity || resolveMarbleTier(enriched);
            const tierSpec = MARBLE_TIER_SPEC[craftTier] || MARBLE_TIER_SPEC.common;
            const isHighRare = tier !== 'common' || craftTier !== 'common';
            const isTranscendentMarble = !!enriched.transcendentForm;
            const badgeText = isEmber
                ? '🔥 余烬保底'
                : (isTranscendentMarble
                    ? '✦✦ 超凡'
                    : (enriched.expressRail
                        ? (craftTier === 'transcendent' ? '⚡✦ 超凡' : '⚡ 密道')
                        : (craftTier !== 'common' ? `✦ ${tierSpec.label}` : `#${idx + 1}`)));
            const stackSuffix = (!isTranscendentMarble && enriched.type && enriched.type !== 'white' && enriched.type !== 'normal')
                ? ` · ${enriched.innateStacks}层`
                : '';
            const nameText = `${isHighRare ? '✦ ' : ''}${enriched.name}${stackSuffix}`;
            const palette = ballPalette(enriched);
            const nameColor = isEmber ? '#fdba74' : (palette?.primary || meta.color || '#f8fafc');
            const goldClass = tier === 'legendary' ? ' is-rare-gold' : '';
            const extraCls = `${tier === 'miracle' ? ' is-miracle' : goldClass}${isIncoming ? ' is-incoming' : ' is-landed'}`;
            const borderOverride = isEmber
                ? 'border-color:#fb923c;background:rgba(124,45,18,0.45);'
                : `border-color:${tierSpec.badgeColor};${palette ? `box-shadow:inset 0 0 8px ${palette.halo}55;` : ''}`;

            return `
                <div class="gacha-pedestal is-revealed${extraCls}" data-gacha-slot="${idx}" data-marble-tier="${craftTier}" style="flex:1 0 ${compact ? '62px' : '78px'};min-width:${compact ? '60px' : '74px'};padding:${compact ? '5px 3px' : '6px 4px'};${borderOverride}">
                    <div class="gacha-slot-badge" style="color:${isEmber ? '#fdba74' : tierSpec.badgeColor};">${badgeText}</div>
                    <div class="gacha-slot-orb" style="width:${compact ? '28px' : '32px'};height:${compact ? '28px' : '32px'};opacity:${isIncoming ? '0.16' : '1'};transform:${isIncoming ? 'scale(0.62)' : 'scale(1)'};transition:opacity 140ms ease,transform 220ms cubic-bezier(0.22,1.4,0.36,1);">${url ? `<img src="${url}" alt="" class="gacha-orb-img" style="width:${compact ? '24px' : '28px'};height:${compact ? '24px' : '28px'};"/>` : '●'}</div>
                    <div class="gacha-slot-name" style="color:${nameColor};opacity:${isIncoming ? '0.55' : '1'};">${nameText}</div>
                </div>
            `;
        }).join('');
    };

    /**
     * [Ver 13.2] 物理出货口真正放开并掉入下方实际对应托盘槽位：
     * 从第 3 层绿金「出货」漏口底部真实屏幕坐标释放弹珠，沿重力抛物弧精准落进目标槽位并点亮落槽反馈。
     */
    const launchChuteToPedestalDrop = (item, winIdx, chuteInfo) => {
        if (!chuteInfo || !canvas || !rowEl || done) return;
        const canvasRect = canvas.getBoundingClientRect();
        if (!canvasRect.width || !canvasRect.height) return;

        pendingLandingSlots.add(winIdx);
        renderRevealTray();

        const targetSlot = rowEl.querySelector(`[data-gacha-slot="${winIdx}"]`);
        const targetOrb = targetSlot?.querySelector('.gacha-slot-orb') || targetSlot;
        if (!targetOrb) {
            pendingLandingSlots.delete(winIdx);
            renderRevealTray();
            return;
        }
        const targetRect = targetOrb.getBoundingClientRect();
        const startX = canvasRect.left + lastDrawTransform.offsetX + chuteInfo.worldX * lastDrawTransform.scale;
        const rawStartY = canvasRect.top + (chuteInfo.worldY - lastDrawTransform.cameraY) * lastDrawTransform.scale;
        const startY = Math.max(canvasRect.top + 16, Math.min(canvasRect.bottom - 2, rawStartY));
        const endX = targetRect.left + targetRect.width * 0.5;
        const endY = targetRect.top + targetRect.height * 0.5;

        const enrichedItem = enrichGachaMarbleMeta(item);
        const recipe = makePreviewRecipe(enrichedItem.type, enrichedItem);
        const tokenCanvas = getMetallicMarbleCanvas(enrichedItem, 28) || getAmmoTokenCanvas(recipe, 28);
        const url = typeof tokenCanvas?.toDataURL === 'function' ? tokenCanvas.toDataURL() : '';
        const palette = ballPalette(enrichedItem);
        const isHighRare = !!palette;
        const flyer = document.createElement('div');
        flyer.className = `gacha-drop-flyer${palette === GOLD_SPOTLIGHT ? ' is-rare-gold' : ''}`;
        flyer.setAttribute('aria-hidden', 'true');
        flyer.style.cssText = [
            'position:fixed',
            `z-index:${Z_INDEX.OVERLAY_GACHA_FLYER}`,
            'width:28px',
            'height:28px',
            'margin-left:-14px',
            'margin-top:-14px',
            'pointer-events:none',
            'will-change:transform,opacity',
            isHighRare
                ? `filter:drop-shadow(0 0 7px ${palette.primary}) drop-shadow(0 0 12px ${palette.halo}ae)`
                : 'filter:drop-shadow(0 0 8px #34d399)',
        ].join(';');
        flyer.innerHTML = url
            ? `<img src="${url}" alt="" style="width:28px;height:28px;display:block;"/>`
            : '●';
        root.appendChild(flyer);

        const flyerState = { el: flyer, raf: 0 };
        activeDropFlyers.add(flyerState);

        const durMs = isHighRare ? 540 : 420;
        const t0 = performance.now();
        // 先竖直从出货口向下放开落出，再顺弧线拐进实际对应的托盘槽位
        const ctrlX = startX + (endX - startX) * 0.18;
        const ctrlY = Math.max(startY + 34, (startY + endY) * 0.56);

        const stepFlyer = (now) => {
            if (done || !activeDropFlyers.has(flyerState)) {
                flyer.remove();
                return;
            }
            const rawT = Math.min(1, (now - t0) / durMs);
            // 重力加速入槽曲线
            const u = rawT * rawT * (2.2 - 1.2 * rawT);
            const mt = 1 - u;
            const px = mt * mt * startX + 2 * mt * u * ctrlX + u * u * endX;
            const py = mt * mt * startY + 2 * mt * u * ctrlY + u * u * endY;
            const sc = 0.86 + Math.sin(rawT * Math.PI) * 0.24;
            flyer.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${sc.toFixed(2)})`;

            if (rawT < 1) {
                flyerState.raf = requestAnimationFrame(stepFlyer);
            } else {
                activeDropFlyers.delete(flyerState);
                flyer.remove();
                pendingLandingSlots.delete(winIdx);
                const slotEl = rowEl.querySelector(`[data-gacha-slot="${winIdx}"]`);
                if (slotEl) {
                    slotEl.classList.remove('is-incoming');
                    slotEl.classList.add('is-landed');
                    const orbEl = slotEl.querySelector('.gacha-slot-orb');
                    const nameEl = slotEl.querySelector('.gacha-slot-name');
                    if (orbEl) {
                        orbEl.style.opacity = '1';
                        orbEl.style.transform = 'scale(1.16)';
                        setTimeout(() => { if (orbEl) orbEl.style.transform = 'scale(1)'; }, 140);
                    }
                    if (nameEl) nameEl.style.opacity = '1';
                    audio.playGachaWinChime?.(winIdx, isHighRare, true);
                    audio.playCatchSlotLatch?.(winIdx);
                } else {
                    renderRevealTray();
                }
            }
        };
        flyerState.raf = requestAnimationFrame(stepFlyer);
    };

    const markReady = () => {
        updateStageBar();
        renderRevealTray();
        if (pityEl) pityEl.hidden = !engine.emberCompensation;
        const count = engine.drawnResults.length;
        // [Ver 17.1] 超凡珠出货播报（八形态名精确到枚）
        const transcendentDrawn = engine.drawnResults.filter(m => m && m.transcendentForm);
        if (subEl) {
            if (engine.emberCompensation) {
                subEl.textContent = '🔥 终审落空触发「炼金余烬补偿」：赠 1 枚纯净胚珠防软锁！';
                subEl.style.color = '#fdba74';
            } else if (transcendentDrawn.length > 0) {
                const names = transcendentDrawn.map(m => m.transcendentFormName || m.name).join(' · ');
                subEl.textContent = `✦✦ 超凡珠出货！${names}（共析出 ${count} 枚弹珠）`;
                subEl.style.color = '#fde047';
            } else if (engine.hasMiracleDelivered) {
                subEl.textContent = `✨ 物理奇迹突破！共筛出 ${count} 枚弹珠（含奇迹金珠）！`;
                subEl.style.color = '#fde047';
            } else {
                const overNote = count > 3 ? '（丰收溢仓：多出弹药自动入库）' : '';
                subEl.textContent = `✦ 炼金分馏完成！共析出 ${count} 枚弹珠${overNote}`;
                subEl.style.color = '#6ee7b7';
            }
        }
        if (goBtn) {
            goBtn.disabled = false;
            goBtn.textContent = engine.emberCompensation
                ? '🔥 携带余烬白胚落入钉盘'
                : (transcendentDrawn.length > 0
                    ? `✦✦ 携带 ${count} 枚弹珠（含超凡）落入钉盘`
                    : `⬇ 携带 ${count} 枚弹珠落入钉盘`);
        }
        if (transcendentDrawn.length > 0) {
            const first = transcendentDrawn[0];
            showToast(`✦✦ 超凡珠现世：${first.transcendentFormName || first.name}！`);
        } else if (engine.hasMiracleDelivered) showToast('✦ 奇迹金珠冲破分馏轮与裁定钉盘！成功出货！');
        else if (engine.emberCompensation) showToast('🔥 炼金余烬补偿生效：赠送 1 枚纯净白胚珠！');
    };

    engine.onWinBall = (item, winIdx, chuteInfo) => {
        updateStageBar();
        if (chuteInfo) {
            launchChuteToPedestalDrop(item, winIdx, chuteInfo);
        } else {
            renderRevealTray();
        }
    };
    engine.onReady = markReady;

    // 跳过按钮：同步完整步进同一套物理水车+钉盘引擎，绝不作假！
    const finishInstantPhysics = () => {
        if (engine.phase === 'ready') return;
        engine.rareSpotlight.active = false;
        engine.rareSpotlight.realTimer = 0;
        clearDropFlyers();
        let guard = 0;
        while (engine.phase !== 'ready' && guard < 3600) {
            engine.stepGachaPhysics(1 / 60, false);
            guard++;
        }
        resetChuteProximityState(engine.chuteProximity);
        cameraY = TRACK_H;
        markReady();
    };

    const triggerDownwardPanAndExit = () => {
        if (done) return;
        done = true;
        clearDropFlyers();
        if (rafId) cancelAnimationFrame(rafId);
        root.classList.add('is-panning-down');
        setTimeout(() => {
            root.remove();
            const finalResults = engine.drawnResults.map(m => enrichGachaMarbleMeta({ ...m }));
            onComplete?.(finalResults);
            syncDrawnMarbleMetadataToGame(game, finalResults);
        }, 400);
    };

    root.querySelector('[data-gacha-codex]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick('tap');
        game?.ui_openTruthBook?.({ fromOverlay: true, entryId: 'truth_core_fractionator' });
    });
    skipBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick('tap');
        if (engine.phase !== 'ready') finishInstantPhysics();
        else triggerDownwardPanAndExit();
    });
    goBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick('confirm');
        if (engine.phase === 'ready') triggerDownwardPanAndExit();
    });
    root.querySelector('.gacha-stage')?.addEventListener('click', () => {
        if (engine.phase === 'shaking') {
            // 点击加速第 1 段：依然严格遵守「出齐了才放行」，先将剩余弹珠瞬时全部摇入候审轨再统一开闸！
            engine.rareSpotlight.active = false;
            for (const b of engine.balls) {
                if (b.state === 'in_drum' || b.state === 'drum_to_rack') {
                    if (b.drumBallIdx >= 0 && engine.drumBalls[b.drumBallIdx]) {
                        engine.drumBalls[b.drumBallIdx].drawn = true;
                    }
                    b.state = 'rack_waiting';
                    b.x = b.rackTargetX;
                    b.y = b.rackTargetY;
                }
            }
            engine.extractedCount = engine.candidateCount;
            engine.rackedCount = engine.candidateCount;
            engine.rackReadyHold = engine.rackReadyDuration;
            engine.gateReleased = true;
            engine.phase = 'waterwheel';
            engine.feedCooldown = 0.04;
            audio.playGachaGateOpen();
            updateStageBar();
        } else if (engine.phase !== 'ready') {
            finishInstantPhysics();
        }
    });

    const computeTargetCameraY = (viewH) => {
        const maxCam = Math.max(0, TRACK_H - viewH);
        if (engine.rareSpotlight.active) {
            const spotBall = engine.balls.find(b => b.id === engine.rareSpotlight.ballId);
            const focusY = (spotBall && !(spotBall.state === 'won' && spotBall.droppedOutOfChute))
                ? spotBall.y
                : engine.rareSpotlight.y;
            return Math.max(0, Math.min(maxCam, focusY - viewH * 0.48));
        }
        if (engine.phase === 'shaking') return 0;
        if (engine.phase === 'ready') return maxCam;

        const movingPin = engine.balls.filter(b => b.state === 'pinboard' || b.state === 'wheel_to_pinboard' || b.state === 'express_rail');
        const movingWheel = engine.balls.filter(b => b.state === 'chute_to_wheel' || b.state === 'wheel_deflect' || b.state === 'wheel_ride');
        const focusGroup = movingPin.length > 0
            ? movingPin
            : (movingWheel.length > 0 ? movingWheel : engine.balls.filter(b => b.state === 'rack_waiting'));

        if (focusGroup.length === 0) return maxCam;
        const avgY = focusGroup.reduce((sum, b) => sum + b.y, 0) / focusGroup.length;
        const desired = avgY - viewH * 0.46;
        return Math.max(0, Math.min(maxCam, desired));
    };

    const drawArcadeMachine = (ctx, W, H, ts) => {
        const scale = Math.min(W / TRACK_W, 1.15);
        const viewH = H / scale;
        const offsetX = (W - TRACK_W * scale) * 0.5;
        const maxCam = Math.max(0, TRACK_H - viewH);
        const isLowPerf = resolveGachaPerfQuality(game) === 'low';
        const chuteProx = engine.chuteProximity;

        const targetCam = computeTargetCameraY(viewH);
        cameraY += (targetCam - cameraY) * Math.min(1, 0.10);
        cameraY = Math.max(0, Math.min(maxCam, cameraY));
        lastDrawTransform = { scale, offsetX, cameraY };

        ctx.save();
        ctx.translate(offsetX, -cameraY * scale);
        ctx.scale(scale, scale);

        // 0. 厚重黑曜石锻铁机箱背板 + 双层斜面倒角古铜护框 + 铆钉角板
        const bgGrad = ctx.createLinearGradient(0, 0, TRACK_W, TRACK_H);
        bgGrad.addColorStop(0, '#121724');
        bgGrad.addColorStop(0.5, '#0b0e18');
        bgGrad.addColorStop(1, '#070911');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(4, 4, TRACK_W - 8, TRACK_H - 8);

        // 0.5 [Ver 15.1] 暗黑炼金蒸馏实验室工坊背景装饰层（严格位于背板之上、机械主体与滚珠之下）
        const activeDrumOmega = engine.phase === 'shaking'
            ? (engine.extractedCount < engine.candidateCount ? engine.drumOmega : 1.1)
            : 0.35;
        drawFractionatorWorkshopBackdrop(ctx, {
            width: TRACK_W,
            height: TRACK_H,
            ts,
            drumOmega: activeDrumOmega,
            wheelAngle: engine.wheelAngle,
            perfQualityLevel: resolveGachaPerfQuality(game),
            isLowPerf,
        });

        // 锻铁背板纵横铆接装甲缝（增添工业立体质感，告别单调纯色底板）
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.lineWidth = 1;
        for (const seamY of [224, 520]) {
            ctx.beginPath();
            ctx.moveTo(14, seamY);
            ctx.lineTo(TRACK_W - 14, seamY);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
            ctx.beginPath();
            ctx.moveTo(14, seamY + 1.5);
            ctx.lineTo(TRACK_W - 14, seamY + 1.5);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
        }
        ctx.restore();

        // 厚实锻铁外框立柱（上下左右立体倒角护条）
        drawBeveledPlate(ctx, 4, 4, TRACK_W - 8, 8, { tone: 'bronze', bevel: 1.6, shadow: false });
        drawBeveledPlate(ctx, 4, TRACK_H - 12, TRACK_W - 8, 8, { tone: 'bronze', bevel: 1.6, shadow: false });
        drawBeveledPlate(ctx, 4, 12, 7, TRACK_H - 24, { tone: 'iron', bevel: 1.5, shadow: false });
        drawBeveledPlate(ctx, TRACK_W - 11, 12, 7, TRACK_H - 24, { tone: 'iron', bevel: 1.5, shadow: false });
        // 四角古铜加固角板与立体铆钉
        for (const [gx, gy] of [[4, 4], [TRACK_W - 22, 4], [4, TRACK_H - 22], [TRACK_W - 22, TRACK_H - 22]]) {
            drawBeveledPlate(ctx, gx, gy, 18, 18, { tone: 'bronze', bevel: 1.8, shadow: true });
            drawRivet(ctx, gx + 9, gy + 9, 2.6, 'gold');
        }
        // 机身两侧纵列古铜铆钉
        for (let ry = 80; ry <= TRACK_H - 80; ry += 120) {
            drawRivet(ctx, 7.5, ry, 1.8, 'brass');
            drawRivet(ctx, TRACK_W - 7.5, ry, 1.8, 'brass');
        }

        // 左侧极简罗马数字阶段铜徽章（替代旧版挡视线的大段文字横幅！）
        const drawStageEmblem = (y, numeral, active, accent) => {
            drawBeveledPlate(ctx, 13, y - 10, 18, 20, { tone: active ? 'bronze' : 'iron', bevel: 1.5, shadow: true });
            ctx.save();
            ctx.fillStyle = active ? accent : '#94a3b8';
            ctx.font = '900 9.5px "Fusion Pixel", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(numeral, 22, y + 0.5);
            ctx.restore();
        };

        // ── STAGE 1: 六合彩 40 球圆形混汞摇球釜 + 10 槽齐备候审轨（厚实古铜琉璃质感，去文字化）──
        ctx.save();
        // 底部立体投影
        ctx.fillStyle = 'rgba(2, 4, 10, 0.72)';
        ctx.beginPath();
        ctx.arc(DRUM_CX + 3, DRUM_CY + 4, DRUM_R + 9, 0, Math.PI * 2);
        ctx.fill();

        // 厚重铸铜外法兰环（双层斜面倒角立体圈）
        const drumRimGrad = ctx.createLinearGradient(DRUM_CX - DRUM_R, DRUM_CY - DRUM_R, DRUM_CX + DRUM_R, DRUM_CY + DRUM_R);
        drumRimGrad.addColorStop(0, '#c6933d');
        drumRimGrad.addColorStop(0.35, '#865d20');
        drumRimGrad.addColorStop(0.75, '#4e3310');
        drumRimGrad.addColorStop(1, '#2b1b07');
        ctx.fillStyle = drumRimGrad;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R + 8, 0, Math.PI * 2);
        ctx.fill();

        // 外法兰外斜边高光 & 内凹暗槽
        ctx.strokeStyle = 'rgba(255, 240, 195, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R + 7.2, Math.PI * 0.82, Math.PI * 1.72);
        ctx.stroke();

        // 深邃釜腔内壁
        const drumBg = ctx.createRadialGradient(DRUM_CX - 18, DRUM_CY - 20, 6, DRUM_CX, DRUM_CY, DRUM_R);
        drumBg.addColorStop(0, '#222e44');
        drumBg.addColorStop(0.62, '#101624');
        drumBg.addColorStop(0.92, '#080b13');
        drumBg.addColorStop(1, '#04060b');
        ctx.fillStyle = drumBg;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R, 0, Math.PI * 2);
        ctx.fill();

        // 釜内厚实铸铜双叶搅拌桨（立体斜角金属臂 + 弧形兜球勺 + 铆钉，告别 4px 细线！）
        ctx.save();
        ctx.translate(DRUM_CX, DRUM_CY);
        ctx.rotate(engine.drumAngle);
        const armLen = DRUM_R - 7;
        // 桨臂投影
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        ctx.fillRect(-armLen + 2, -4 + 2, armLen * 2, 8);
        // 立体倒角铜桨臂
        const paddleGrad = ctx.createLinearGradient(0, -5, 0, 5);
        paddleGrad.addColorStop(0, '#f0c45c');
        paddleGrad.addColorStop(0.45, '#9d7026');
        paddleGrad.addColorStop(1, '#4a310d');
        ctx.fillStyle = paddleGrad;
        ctx.beginPath();
        ctx.moveTo(-armLen, -3.5);
        ctx.lineTo(armLen, -3.5);
        ctx.lineTo(armLen, 3.5);
        ctx.lineTo(-armLen, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 245, 200, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-armLen + 2, -3);
        ctx.lineTo(armLen - 2, -3);
        ctx.stroke();
        // 左右厚实兜球铜勺端板
        drawBeveledPlate(ctx, -armLen - 1, -8, 8, 16, { tone: 'bronze', bevel: 1.5, shadow: false });
        drawBeveledPlate(ctx, armLen - 7, -8, 8, 16, { tone: 'bronze', bevel: 1.5, shadow: false });
        drawRivet(ctx, -armLen + 3, 0, 1.5, 'gold');
        drawRivet(ctx, armLen - 3, 0, 1.5, 'gold');
        ctx.restore();

        // 釜内 40→30 颗物理弹珠（使用世界光影锁定版 drawMarble，仅内部纹理旋转！）
        for (const db of engine.drumBalls) {
            if (db.drawn) continue;
            drawMarble(ctx, db, {
                x: db.x,
                y: db.y,
                radius: db.r,
                rot: db.rot,
                ts,
                shadow: true,
                showRarityRing: true,
            });
        }

        // 釜心厚实古铜轴承帽 + 立体铆钉
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.beginPath();
        ctx.arc(DRUM_CX + 1.5, DRUM_CY + 2, 11.5, 0, Math.PI * 2);
        ctx.fill();
        const capGrad = ctx.createRadialGradient(DRUM_CX - 3, DRUM_CY - 3, 1.5, DRUM_CX, DRUM_CY, 11);
        capGrad.addColorStop(0, '#f5d06e');
        capGrad.addColorStop(0.55, '#8c6222');
        capGrad.addColorStop(1, '#2f1e08');
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, 11, 0, Math.PI * 2);
        ctx.fill();
        drawRivet(ctx, DRUM_CX, DRUM_CY, 3.2, 'gold');

        // 釜体半透明琉璃球罩反光（左上弯曲玻璃主高光带 + 右下微光）
        ctx.save();
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 1, 0, Math.PI * 2);
        ctx.clip();
        const glassWash = ctx.createRadialGradient(DRUM_CX - 22, DRUM_CY - 24, 4, DRUM_CX, DRUM_CY, DRUM_R);
        glassWash.addColorStop(0, 'rgba(224, 242, 254, 0.14)');
        glassWash.addColorStop(0.45, 'rgba(224, 242, 254, 0.03)');
        glassWash.addColorStop(1, 'rgba(2, 6, 14, 0.28)');
        ctx.fillStyle = glassWash;
        ctx.fillRect(DRUM_CX - DRUM_R, DRUM_CY - DRUM_R, DRUM_R * 2, DRUM_R * 2);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.34)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 7, Math.PI * 1.12, Math.PI * 1.44);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(253, 224, 148, 0.18)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 6, Math.PI * 0.12, Math.PI * 0.42);
        ctx.stroke();
        ctx.restore();

        // 釜内沿金属收口圈 + 12 颗立体黄铜铆钉
        ctx.strokeStyle = '#d4a644';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R, 0, Math.PI * 2);
        ctx.stroke();
        for (let k = 0; k < 12; k++) {
            const a = (Math.PI * 2 * k) / 12;
            drawRivet(ctx, DRUM_CX + Math.cos(a) * (DRUM_R + 4.2), DRUM_CY + Math.sin(a) * (DRUM_R + 4.2), 1.9, 'gold');
        }

        // 左右两侧极简铜制仪表盘（纯 ICON + 数字，零汉字标签！）
        const remainDrum = engine.drumBalls.filter(db => !db.drawn).length;
        // 左仪表：球釜余珠图标 + 数字
        drawBeveledPlate(ctx, 18, DRUM_CY - 19, 70, 38, { tone: 'iron', bevel: 1.8, rivets: true, rivetR: 1.4 });
        ctx.save();
        // 微型球釜 ICON
        ctx.strokeStyle = '#f4c856';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(32, DRUM_CY - 5, 5.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(30.5, DRUM_CY - 6.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(33.5, DRUM_CY - 3.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4c856';
        ctx.font = '900 11.5px "Fusion Pixel", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${remainDrum}/${engine.drumTotalCount}`, 54, DRUM_CY + 7);
        ctx.restore();

        // 右仪表：候审槽 ICON + 数字
        const isRackFull = engine.rackedCount >= engine.candidateCount;
        drawBeveledPlate(ctx, TRACK_W - 88, DRUM_CY - 19, 70, 38, { tone: isRackFull ? 'emerald' : 'iron', bevel: 1.8, rivets: true, rivetR: 1.4 });
        ctx.save();
        // 微型排队球轨 ICON（3 颗小珠）
        for (let d = 0; d < 3; d++) {
            ctx.fillStyle = isRackFull ? '#6ee7b7' : '#f4c856';
            ctx.beginPath();
            ctx.arc(TRACK_W - 72 + d * 6.2, DRUM_CY - 6, 2.2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = isRackFull ? '#6ee7b7' : '#f4c856';
        ctx.font = '900 11.5px "Fusion Pixel", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${engine.rackedCount}/${engine.candidateCount}`, TRACK_W - 53, DRUM_CY + 7);
        ctx.restore();

        // 底部厚实铸铜出珠喉管（连接圆釜底口 → 候审轨，带玻璃反光与法兰铆钉）
        drawBeveledPlate(ctx, DRUM_CX - 13, DRUM_CY + DRUM_R + 1, 26, RACK_TOP - (DRUM_CY + DRUM_R) + 1, { tone: 'bronze', bevel: 1.6, shadow: true });
        ctx.fillStyle = '#090d16';
        ctx.fillRect(DRUM_CX - 7, DRUM_CY + DRUM_R + 2, 14, RACK_TOP - (DRUM_CY + DRUM_R) - 1);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(DRUM_CX - 5, DRUM_CY + DRUM_R + 3, 2.5, RACK_TOP - (DRUM_CY + DRUM_R) - 3);
        drawRivet(ctx, DRUM_CX - 10, DRUM_CY + DRUM_R + 7, 1.5, 'gold');
        drawRivet(ctx, DRUM_CX + 10, DRUM_CY + DRUM_R + 7, 1.5, 'gold');

        // ── 10 槽齐备候审轨（厚实锻铁古铜槽体 + 进度灯条 + 矢量锁扣，零挡板文字！）──
        drawBeveledPlate(ctx, RACK_LEFT - 4, RACK_TOP - 4, (RACK_RIGHT - RACK_LEFT) + 8, (RACK_BOTTOM - RACK_TOP) + 8, {
            tone: isRackFull ? 'bronze' : 'iron',
            bevel: 2.2,
            rivets: true,
            rivetR: 1.8,
        });
        // 内部深槽凹腔
        const rackInnerG = ctx.createLinearGradient(0, RACK_TOP, 0, RACK_BOTTOM);
        rackInnerG.addColorStop(0, '#05070d');
        rackInnerG.addColorStop(0.5, '#0d121e');
        rackInnerG.addColorStop(1, '#151c2d');
        ctx.fillStyle = rackInnerG;
        ctx.fillRect(RACK_LEFT, RACK_TOP, RACK_RIGHT - RACK_LEFT, RACK_BOTTOM - RACK_TOP);

        // 顶部细长金色齐备进度能流条（纯视觉进度，零文字）
        const fillRatio = Math.min(1, engine.rackedCount / Math.max(1, engine.candidateCount));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(RACK_LEFT + 4, RACK_TOP + 2, (RACK_RIGHT - RACK_LEFT) - 8, 3);
        ctx.fillStyle = isRackFull ? '#34d399' : '#f4c856';
        ctx.fillRect(RACK_LEFT + 4, RACK_TOP + 2, ((RACK_RIGHT - RACK_LEFT) - 8) * fillRatio, 3);

        // N 个凹陷锻铁弹珠座孔
        for (let i = 0; i < engine.candidateCount; i++) {
            const sx = engine.balls[i]?.rackTargetX ?? CX;
            const seatR = Math.max(5.8, (engine.balls[0]?.r || 7) + 1.2);
            const seatG = ctx.createRadialGradient(sx + 1, RACK_Y + 1, 1, sx, RACK_Y, seatR);
            seatG.addColorStop(0, '#04060c');
            seatG.addColorStop(1, i < engine.rackedCount ? 'rgba(212, 166, 68, 0.35)' : 'rgba(71, 85, 105, 0.25)');
            ctx.fillStyle = seatG;
            ctx.beginPath();
            ctx.arc(sx, RACK_Y, seatR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = i < engine.rackedCount ? 'rgba(244, 200, 86, 0.65)' : 'rgba(100, 116, 139, 0.32)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        // 底部厚实双扇铸铜滑动总闸 + 极简锁头 ICON（未齐备前始终闭锁！）
        const slide = engine.gateOpenAnim * (SHAKER_GATE_HALF_W + 4);
        const gateTone = engine.gateOpenAnim > 0.25 ? 'emerald' : 'gold';
        drawBeveledPlate(ctx, CX - SHAKER_GATE_HALF_W - slide, SHAKER_BOTTOM - 4, SHAKER_GATE_HALF_W, 9, { tone: gateTone, bevel: 1.5, shadow: true });
        drawBeveledPlate(ctx, CX + slide, SHAKER_BOTTOM - 4, SHAKER_GATE_HALF_W, 9, { tone: gateTone, bevel: 1.5, shadow: true });
        drawRivet(ctx, CX - SHAKER_GATE_HALF_W - slide + 5, SHAKER_BOTTOM + 0.5, 1.5, 'brass');
        drawRivet(ctx, CX + slide + SHAKER_GATE_HALF_W - 5, SHAKER_BOTTOM + 0.5, 1.5, 'brass');
        if (engine.gateOpenAnim < 0.4) {
            drawPadlockIcon(ctx, CX, SHAKER_BOTTOM + 0.5, 9, { mode: isRackFull ? 'gold' : 'iron' });
        } else {
            drawChevronArrow(ctx, CX, SHAKER_BOTTOM + 1, 8, 0, '#6ee7b7', 2.0);
        }
        ctx.restore();

        // ── 连接管道：进料古铜琉璃管（Stage 1 候审轨底闸 -> Stage 2 9 点钟进料口）──
        drawGlassConduit(ctx, (c) => {
            c.beginPath();
            c.moveTo(CX, SHAKER_BOTTOM + 4);
            c.quadraticCurveTo(48, 276, WHEEL_CX - BUCKET_MID_R - 4, WHEEL_CY + 2);
        }, {
            outerW: 22,
            innerW: 14,
            casingColor: '#8c6122',
            rimHi: 'rgba(253, 224, 152, 0.52)',
            glassTint: 'rgba(212, 166, 68, 0.14)',
        });
        // 进料管道古铜法兰箍
        for (const t of [0.28, 0.62]) {
            const pt = quadBezierPoint({ x: CX, y: SHAKER_BOTTOM + 4 }, { x: 48, y: 276 }, { x: WHEEL_CX - BUCKET_MID_R - 4, y: WHEEL_CY + 2 }, t);
            drawBeveledPlate(ctx, pt.x - 12, pt.y - 4, 24, 8, { tone: 'bronze', bevel: 1.2, shadow: true });
            drawRivet(ctx, pt.x - 8, pt.y, 1.4, 'gold');
            drawRivet(ctx, pt.x + 8, pt.y, 1.4, 'gold');
        }

        // ── Stage 2 → Stage 3 物理过渡分流室 & 右侧黄金边缘直通导轨（Bypass Express Rail）──
        ctx.save();
        // 1. 过渡室深色锻铁腔底（承接轮缘右侧抛出的弹珠）
        ctx.fillStyle = '#070b14';
        ctx.beginPath();
        ctx.moveTo(234, 266);
        ctx.lineTo(296, 306);
        ctx.lineTo(326, 366);
        ctx.lineTo(326, 486);
        ctx.lineTo(306, 476);
        ctx.lineTo(248, 514);
        ctx.lineTo(CX + 18, 556);
        ctx.lineTo(CX - 18, 556);
        ctx.lineTo(CX - 18, 504);
        ctx.lineTo(212, 474);
        ctx.closePath();
        ctx.fill();

        // 2. 主出料滑道琉璃光底（通往 Stage 3 中心导流喉）
        drawGlassConduit(ctx, (c) => {
            c.beginPath();
            c.moveTo(296, 466);
            c.lineTo(246, 502);
            c.lineTo(CX + 2, 534);
            c.lineTo(CX, PIN_ENTRY_Y);
        }, {
            outerW: 24,
            innerW: 16,
            casingColor: '#366859',
            rimHi: 'rgba(110, 231, 183, 0.42)',
            glassTint: 'rgba(52, 211, 153, 0.14)',
            boreColor: '#061213',
        });

        // 3. 顶部与右侧厚实铸铜弧形导流罩（真实物理墙体视觉化！）
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 阴影
        ctx.strokeStyle = 'rgba(2, 5, 12, 0.72)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(238, 266);
        ctx.lineTo(296, 306);
        ctx.lineTo(324, 366);
        ctx.lineTo(EXPRESS_WALL_MAX_X, 484);
        ctx.stroke();
        // 古铜实板本体
        ctx.strokeStyle = '#7c5620';
        ctx.lineWidth = 7;
        ctx.stroke();
        // 斜面倒角高光脊
        ctx.strokeStyle = '#f3cc6d';
        ctx.lineWidth = 2;
        ctx.stroke();
        // 导流罩折点立体铆钉
        for (const [rx, ry] of [[242, 268], [296, 306], [324, 366], [325, 424]]) {
            drawRivet(ctx, rx, ry, 2.2, 'gold');
        }
        ctx.restore();

        // 4. 黄金边缘直通导轨（Bypass Express Rail — 右侧全长高亮古铜玻璃管道！）
        // @perf-impact: 密道动态脉冲使用当前珠色，不改变静态黄铜机架。
        const rail = engine.expressPalette || GOLD_SPOTLIGHT;
        const expressGlow = Math.max(engine.expressMouthFlash, engine.expressExitPulse, engine.expressActiveY > 0 ? 0.85 : 0);
        drawGlassConduit(ctx, (c) => {
            c.beginPath();
            for (let i = 0; i < EXPRESS_RAIL_POINTS.length; i++) {
                const p = EXPRESS_RAIL_POINTS[i];
                if (i === 0) c.moveTo(p.x, p.y);
                else c.lineTo(p.x, p.y);
            }
        }, {
            outerW: 22,
            innerW: 14,
            casingColor: expressGlow > 0.1 ? rail.halo : '#9c6e22',
            rimHi: expressGlow > 0.1 ? lightTint(rail.core, 0.85) : 'rgba(253, 224, 138, 0.56)',
            glassTint: expressGlow > 0.1 ? lightTint(rail.primary, 0.28) : 'rgba(251, 191, 36, 0.16)',
            boreColor: '#120d05',
            specColor: 'rgba(255, 251, 235, 0.55)',
        });

        // 密道内随弹珠高速滑行的金色能量光浪
        if (engine.expressActiveY > 0) {
            ctx.save();
            const pulseG = ctx.createLinearGradient(0, engine.expressActiveY - 54, 0, engine.expressActiveY + 34);
            pulseG.addColorStop(0, lightTint(rail.primary, 0));
            pulseG.addColorStop(0.55, lightTint(rail.primary, 0.58));
            pulseG.addColorStop(1, lightTint(rail.core, 0));
            ctx.strokeStyle = pulseG;
            ctx.lineWidth = 10;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(EXPRESS_RAIL_X, Math.max(478, engine.expressActiveY - 50));
            ctx.lineTo(EXPRESS_RAIL_X, Math.min(SLOT_FLOOR_Y - 4, engine.expressActiveY + 26));
            ctx.stroke();
            ctx.restore();
        }

        // 密道管壁 5 道铸铜铆钉抱箍（分段质感 + 叮当触发位置可视化）
        for (const cy of EXPRESS_RAIL_CLAMP_YS) {
            const lit = engine.expressActiveY > 0 && Math.abs(engine.expressActiveY - cy) < 26;
            drawBeveledPlate(ctx, EXPRESS_RAIL_X - 12, cy - 4, 24, 8, { tone: lit && rail === GOLD_SPOTLIGHT ? 'gold' : 'bronze', bevel: 1.3, shadow: true });
            drawRivet(ctx, EXPRESS_RAIL_X - 8.5, cy, 1.4, 'gold');
            drawRivet(ctx, EXPRESS_RAIL_X + 8.5, cy, 1.4, 'gold');
        }

        // 密道入口嘴动态双金色箭头图标（精巧物理入口指示，零文字）
        const mouthShift = ((ts * 0.025) % 8);
        drawChevronArrow(ctx, 316, 466 + mouthShift * 0.6, 8, 0, engine.expressMouthFlash > 0.1 ? rail.core : 'rgba(251, 191, 36, 0.85)', 1.9);
        drawChevronArrow(ctx, 316, 474 + mouthShift * 0.6, 8, 0, lightTint(rail.primary, 0.55), 1.6);

        // 黄金分流锋尖楔板 + 3D 鎏金分流圆钉（真实碰撞边界视觉化）
        ctx.save();
        ctx.fillStyle = '#5c3c12';
        ctx.beginPath();
        ctx.moveTo(EXPRESS_SPLIT_X, EXPRESS_SPLIT_Y);
        ctx.lineTo(EXPRESS_SPLIT_X + 4, EXPRESS_SPLIT_Y + 18);
        ctx.lineTo(EXPRESS_SPLIT_X - 10, EXPRESS_SPLIT_Y + 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // 锋尖圆钉
        const splitR = EXPRESS_SPLIT_R + engine.expressSplitHitFlash * 1.4;
        const spGrad = ctx.createRadialGradient(EXPRESS_SPLIT_X - 1.5, EXPRESS_SPLIT_Y - 1.5, 0.5, EXPRESS_SPLIT_X, EXPRESS_SPLIT_Y, splitR);
        spGrad.addColorStop(0, '#fffbeb');
        spGrad.addColorStop(0.5, engine.expressSplitHitFlash > 0.1 ? (engine.splitColor || '#fde047') : '#f59e0b');
        spGrad.addColorStop(1, '#78350f');
        ctx.fillStyle = spGrad;
        ctx.beginPath();
        ctx.arc(EXPRESS_SPLIT_X, EXPRESS_SPLIT_Y, splitR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 底部开放式黄金直通出货喷嘴（直通托盘，零文字，璀璨金色向下双箭头）
        drawBeveledPlate(ctx, EXPRESS_OUTLET_X - 12, SLOT_FLOOR_Y - 8, 24, 10, { tone: 'gold', bevel: 1.5, shadow: true });
        ctx.fillStyle = '#090704';
        ctx.fillRect(EXPRESS_OUTLET_X - 7, SLOT_FLOOR_Y - 6, 14, 12);
        const exitShift = ((ts * 0.03) % 7);
        drawChevronArrow(ctx, EXPRESS_OUTLET_X, SLOT_FLOOR_Y - 1 + exitShift, 8.5, 0, rail.primary, 2.0);
        drawChevronArrow(ctx, EXPRESS_OUTLET_X, SLOT_FLOOR_Y + 5 + exitShift, 8.5, 0, lightTint(rail.core, 0.72), 1.7);
        if (chuteProx) {
            const exIdx = ARCADE_PINBOARD_SLOTS;
            const exGlow = chuteProx.values[exIdx] || 0;
            if (exGlow > 0.005) {
                drawChuteProximityInteriorGlow(ctx, chuteProx.chutes[exIdx], exGlow, chuteProx.tiers[exIdx], ts, isLowPerf);
                drawChuteProximityBeam(ctx, chuteProx.chutes[exIdx], exGlow, chuteProx.tiers[exIdx], ts, isLowPerf);
            }
        }
        ctx.restore();

        // ── STAGE 2: 十二曜黄铜分馏轮（厚实铸铁/古铜立体扇叶 + 实心锻铁锁板 + 纯矢量 ICON）──
        ctx.save();
        ctx.translate(WHEEL_CX, WHEEL_CY);

        // 轮井深色投影与厚实铸铁基座凹环
        ctx.fillStyle = 'rgba(2, 4, 10, 0.72)';
        ctx.beginPath();
        ctx.arc(3, 4, WHEEL_R + 10, 0, Math.PI * 2);
        ctx.fill();
        const wellGrad = ctx.createRadialGradient(-20, -24, 12, 0, 0, WHEEL_R + 8);
        wellGrad.addColorStop(0, '#131b2c');
        wellGrad.addColorStop(0.82, '#080c16');
        wellGrad.addColorStop(1, '#04060b');
        ctx.fillStyle = wellGrad;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R + 7, 0, Math.PI * 2);
        ctx.fill();

        // 12 个均布扇形格（6 翡翠琉璃通行格 + 6 厚实锻铁铆钉实心锁板死格）
        for (const bk of engine.wheelBuckets) {
            const a0 = engine.wheelAngle + bk.idx * SECTOR_ANG;
            const a1 = a0 + SECTOR_ANG;
            const aMid = (a0 + a1) * 0.5;
            const isOpen = bk.kind === 'open';

            ctx.save();
            ctx.beginPath();
            ctx.arc(0, 0, WHEEL_R - 4, a0 + 0.035, a1 - 0.035);
            ctx.arc(0, 0, WHEEL_HUB_R + 3, a1 - 0.035, a0 + 0.035, true);
            ctx.closePath();

            if (isOpen) {
                // 通行格：半透明翡翠炼金琉璃通道 + 立体微光槽壁
                const openG = ctx.createRadialGradient(0, 0, WHEEL_HUB_R, 0, 0, WHEEL_R);
                openG.addColorStop(0, 'rgba(6, 78, 59, 0.34)');
                openG.addColorStop(0.65, 'rgba(16, 185, 129, 0.24)');
                openG.addColorStop(1, 'rgba(52, 211, 153, 0.34)');
                ctx.fillStyle = openG;
                ctx.fill();
                ctx.strokeStyle = 'rgba(110, 231, 183, 0.58)';
                ctx.lineWidth = 1.4;
                ctx.stroke();

                // 通行矢量折箭 ICON（沿顺时针旋转切向指向，绝不写字）
                const iconR = WHEEL_R - 17;
                drawChevronArrow(ctx, Math.cos(aMid) * iconR, Math.sin(aMid) * iconR, 7.5, aMid, '#6ee7b7', 1.8);
            } else {
                // 封闭死格：厚实锻铁铆钉实心锁板（双层斜角 + 铆钉 + 极简锁头矢量 ICON，绝不在挡板上写字！）
                const plateG = ctx.createRadialGradient(-10, -10, WHEEL_HUB_R * 0.6, 0, 0, WHEEL_R);
                if (bk.locked) {
                    const f = bk.lockFlash > 0 ? 1 : 0;
                    plateG.addColorStop(0, f ? '#7f1d1d' : '#4a151b');
                    plateG.addColorStop(0.6, '#2b1218');
                    plateG.addColorStop(1, '#1a0a0f');
                } else {
                    plateG.addColorStop(0, '#364154');
                    plateG.addColorStop(0.55, '#212838');
                    plateG.addColorStop(1, '#111622');
                }
                ctx.fillStyle = plateG;
                ctx.fill();

                // 锁板内侧斜面倒角阴影与亮边
                ctx.strokeStyle = bk.deflectFlash > 0 ? (bk.flashColor || '#fde047') : (bk.locked ? '#ef4444' : '#64748b');
                ctx.lineWidth = bk.deflectFlash > 0 ? 2.6 : 1.5;
                ctx.stroke();

                // 锁板斜向锻铁加强筋（赋予实心厚重感）
                ctx.save();
                ctx.clip();
                ctx.strokeStyle = bk.locked ? 'rgba(248, 113, 113, 0.22)' : 'rgba(148, 163, 184, 0.16)';
                ctx.lineWidth = 2.2;
                const ribR = (WHEEL_HUB_R + WHEEL_R) * 0.5;
                ctx.beginPath();
                ctx.arc(0, 0, ribR, a0, a1);
                ctx.stroke();
                ctx.restore();

                // 锁板内外两端铆钉圆点
                const rIn = WHEEL_HUB_R + 10;
                const rOut = WHEEL_R - 10;
                drawRivet(ctx, Math.cos(aMid - 0.08) * rIn, Math.sin(aMid - 0.08) * rIn, 1.5, bk.locked ? 'brass' : 'iron');
                drawRivet(ctx, Math.cos(aMid + 0.08) * rIn, Math.sin(aMid + 0.08) * rIn, 1.5, bk.locked ? 'brass' : 'iron');

                // 极简锁头矢量 ICON（锁定态亮红锁，空置态冷铁锁）
                const iconR = WHEEL_R - 17;
                drawPadlockIcon(ctx, Math.cos(aMid) * iconR, Math.sin(aMid) * iconR, 9.5, {
                    mode: bk.locked ? 'locked' : 'iron',
                });

                // 已滞留 1 颗后的厚实外沿实心铁挡块（物理顶滑阻隔视觉化）
                if (bk.locked) {
                    ctx.strokeStyle = '#7f1d1d';
                    ctx.lineWidth = 7;
                    ctx.lineCap = 'butt';
                    ctx.beginPath();
                    ctx.arc(0, 0, WHEEL_R - 3, a0 + 0.05, a1 - 0.05);
                    ctx.stroke();
                    ctx.strokeStyle = bk.deflectFlash > 0 ? (bk.flashColor || '#fef08a') : '#f87171';
                    ctx.lineWidth = 2.4;
                    ctx.beginPath();
                    ctx.arc(0, 0, WHEEL_R - 1.2, a0 + 0.06, a1 - 0.06);
                    ctx.stroke();
                    drawRivet(ctx, Math.cos(aMid) * rOut, Math.sin(aMid) * rOut, 1.7, 'gold');
                }
            }
            ctx.restore();
        }

        // 12 片厚实楔形铸铜辐条扇叶（带高光棱边与暗影面，彻底告别 2px 细线！）
        for (let k = 0; k < ARCADE_WATERWHEEL_SLOTS; k++) {
            const a = engine.wheelAngle + k * SECTOR_ANG;
            ctx.save();
            ctx.rotate(a);
            // 辐条底影
            ctx.fillStyle = 'rgba(2, 5, 12, 0.55)';
            ctx.fillRect(WHEEL_HUB_R, -2.5 + 1.5, WHEEL_R - WHEEL_HUB_R, 5.5);
            // 梯形厚铜扇叶板件
            const spokeG = ctx.createLinearGradient(0, -3.5, 0, 3.5);
            spokeG.addColorStop(0, '#f7d272');
            spokeG.addColorStop(0.45, '#a87624');
            spokeG.addColorStop(1, '#472c09');
            ctx.fillStyle = spokeG;
            ctx.beginPath();
            ctx.moveTo(WHEEL_HUB_R - 1, -3.2);
            ctx.lineTo(WHEEL_R + 1, -2.2);
            ctx.lineTo(WHEEL_R + 1, 2.2);
            ctx.lineTo(WHEEL_HUB_R - 1, 3.2);
            ctx.closePath();
            ctx.fill();
            // 辐条尖端铆钉
            drawRivet(ctx, WHEEL_R - 1, 0, 1.8, 'gold');
            ctx.restore();
        }

        // 厚实铸铜外轮缘环（双层斜角立体金属圈）
        ctx.strokeStyle = '#3b2408';
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#b47d28';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2);
        ctx.stroke();
        // 外轮缘左上倒角反光弧
        ctx.strokeStyle = 'rgba(255, 244, 198, 0.58)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R + 2.2, Math.PI * 0.85, Math.PI * 1.72);
        ctx.stroke();

        // 中心重铸古铜轮毂（多层倒角圆盘 + 6 颗铆钉 + 纯 ICON/数字读数，无“通/堵”汉字！）
        ctx.fillStyle = 'rgba(2, 4, 10, 0.7)';
        ctx.beginPath();
        ctx.arc(2, 3, WHEEL_HUB_R + 2, 0, Math.PI * 2);
        ctx.fill();
        const hubOuterG = ctx.createLinearGradient(-WHEEL_HUB_R, -WHEEL_HUB_R, WHEEL_HUB_R, WHEEL_HUB_R);
        hubOuterG.addColorStop(0, '#dfae4c');
        hubOuterG.addColorStop(0.5, '#7c551c');
        hubOuterG.addColorStop(1, '#311e07');
        ctx.fillStyle = hubOuterG;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_HUB_R + 1, 0, Math.PI * 2);
        ctx.fill();

        const hubInnerG = ctx.createRadialGradient(-8, -10, 4, 0, 0, WHEEL_HUB_R - 5);
        hubInnerG.addColorStop(0, '#273246');
        hubInnerG.addColorStop(0.75, '#111726');
        hubInnerG.addColorStop(1, '#070a13');
        ctx.fillStyle = hubInnerG;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_HUB_R - 5, 0, Math.PI * 2);
        ctx.fill();

        // 轮毂 6 颗固定铆钉
        for (let rIdx = 0; rIdx < 6; rIdx++) {
            const ra = engine.wheelAngle + (rIdx * Math.PI) / 3;
            drawRivet(ctx, Math.cos(ra) * (WHEEL_HUB_R - 2.2), Math.sin(ra) * (WHEEL_HUB_R - 2.2), 1.6, 'gold');
        }

        // 轮毂纯 ICON + 数字计数（上：翡翠箭头 + 存活数；下：红锁图标 + 滞留数/6）
        drawChevronArrow(ctx, -12, -9, 6.5, -Math.PI * 0.5, '#6ee7b7', 1.8);
        ctx.fillStyle = '#ecfdf5';
        ctx.font = '900 11px "Fusion Pixel", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${engine.waterwheelSurvivors.length}`, -4, -8.5);

        drawPadlockIcon(ctx, -12, 9.5, 8.5, { mode: engine.waterwheelTrapped.length > 0 ? 'locked' : 'iron' });
        ctx.fillStyle = '#fecaca';
        ctx.fillText(`${engine.waterwheelTrapped.length}/6`, -4, 9.5);

        ctx.restore();

        // 顶部右侧倾注口纯矢量流动箭头（替代旧版「↘ 秘银倾注口」文字）
        const dumpArrowShift = ((ts * 0.025) % 8);
        drawChevronArrow(ctx, WHEEL_CX + WHEEL_R * 0.78 + dumpArrowShift * 0.4, WHEEL_CY - WHEEL_R * 0.72 + dumpArrowShift * 0.4, 8, -Math.PI * 0.25, '#6ee7b7', 2.0);
        drawChevronArrow(ctx, WHEEL_CX + WHEEL_R * 0.88 + dumpArrowShift * 0.4, WHEEL_CY - WHEEL_R * 0.62 + dumpArrowShift * 0.4, 8, -Math.PI * 0.25, 'rgba(110, 231, 183, 0.55)', 1.6);

        // ── STAGE 3: 秘银裁定钉盘（厚实锻铁护墙 + 立体车削钉 + 实心锁板死槽 + 璀璨烧瓶出货口，零多余文字！）──
        ctx.save();
        // 钉盘底腔（深邃黑曜石板 + 顶部投影）
        const boardBgG = ctx.createLinearGradient(0, PIN_ENTRY_Y - 12, 0, SLOT_FLOOR_Y + 14);
        boardBgG.addColorStop(0, '#0e1320');
        boardBgG.addColorStop(0.55, '#090d16');
        boardBgG.addColorStop(1, '#06080f');
        ctx.fillStyle = boardBgG;
        ctx.fillRect(BOARD_LEFT, PIN_ENTRY_Y - 12, BOARD_W, SLOT_FLOOR_Y - PIN_ENTRY_Y + 26);

        // 钉盘左右厚实锻铁装甲边墙 + 顶部护梁（彻底替代 2px 细线框！）
        drawBeveledPlate(ctx, BOARD_LEFT - 8, PIN_ENTRY_Y - 14, 8, SLOT_FLOOR_Y - PIN_ENTRY_Y + 28, { tone: 'iron', bevel: 1.6, shadow: true });
        drawBeveledPlate(ctx, BOARD_RIGHT, PIN_ENTRY_Y - 14, 8, SLOT_FLOOR_Y - PIN_ENTRY_Y + 28, { tone: 'iron', bevel: 1.6, shadow: true });
        drawBeveledPlate(ctx, BOARD_LEFT - 8, PIN_ENTRY_Y - 16, (CX - 18) - (BOARD_LEFT - 8), 8, { tone: 'bronze', bevel: 1.4, shadow: true });
        drawBeveledPlate(ctx, CX + 18, PIN_ENTRY_Y - 16, (BOARD_RIGHT + 8) - (CX + 18), 8, { tone: 'bronze', bevel: 1.4, shadow: true });
        // 边墙装饰铆钉
        for (let by = PIN_ENTRY_Y + 24; by <= SLOT_FLOOR_Y - 12; by += 68) {
            drawRivet(ctx, BOARD_LEFT - 4, by, 1.5, 'iron');
            drawRivet(ctx, BOARD_RIGHT + 4, by, 1.5, 'iron');
        }

        // 厚实铸铜中心导流漏斗嘴（带双层斜角与铆钉）
        ctx.save();
        ctx.fillStyle = 'rgba(2, 5, 12, 0.62)';
        ctx.beginPath();
        ctx.moveTo(CX - 25, PIN_ENTRY_Y - 16);
        ctx.lineTo(CX + 27, PIN_ENTRY_Y - 16);
        ctx.lineTo(CX + 18, PIN_ENTRY_Y + 1);
        ctx.lineTo(CX - 14, PIN_ENTRY_Y + 1);
        ctx.closePath();
        ctx.fill();

        const hopperG = ctx.createLinearGradient(CX - 24, PIN_ENTRY_Y - 16, CX + 24, PIN_ENTRY_Y);
        hopperG.addColorStop(0, '#f4c856');
        hopperG.addColorStop(0.5, '#9d7025');
        hopperG.addColorStop(1, '#4c320d');
        ctx.fillStyle = hopperG;
        ctx.beginPath();
        ctx.moveTo(CX - 24, PIN_ENTRY_Y - 17);
        ctx.lineTo(CX + 24, PIN_ENTRY_Y - 17);
        ctx.lineTo(CX + 16, PIN_ENTRY_Y - 2);
        ctx.lineTo(CX - 16, PIN_ENTRY_Y - 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.moveTo(CX - 15, PIN_ENTRY_Y - 16);
        ctx.lineTo(CX + 15, PIN_ENTRY_Y - 16);
        ctx.lineTo(CX + 11, PIN_ENTRY_Y - 1);
        ctx.lineTo(CX - 11, PIN_ENTRY_Y - 1);
        ctx.closePath();
        ctx.fill();
        drawRivet(ctx, CX - 19, PIN_ENTRY_Y - 11, 1.5, 'gold');
        drawRivet(ctx, CX + 19, PIN_ENTRY_Y - 11, 1.5, 'gold');
        ctx.restore();

        // 5 行立体秘银车削金属钉（投影 + 凹环 + 世界固定左上高光球面 + 撞击金环）
        for (const peg of engine.pegs) {
            const pr = peg.r + peg.hitFlash * 1.3;
            // 接触投影
            ctx.fillStyle = 'rgba(2, 5, 12, 0.72)';
            ctx.beginPath();
            ctx.arc(peg.x + 1.4, peg.y + 1.8, pr + 1.1, 0, Math.PI * 2);
            ctx.fill();
            // 外法兰铜座环
            ctx.fillStyle = peg.hitFlash > 0.05 ? '#d97706' : '#334155';
            ctx.beginPath();
            ctx.arc(peg.x, peg.y, pr + 1.1, 0, Math.PI * 2);
            ctx.fill();
            // 球面金属高光（左上受光固定）
            const pg = ctx.createRadialGradient(peg.x - pr * 0.35, peg.y - pr * 0.35, 0.4, peg.x, peg.y, pr);
            if (peg.hitFlash > 0.05) {
                pg.addColorStop(0, '#ffffff');
                pg.addColorStop(0.45, peg.flashPalette?.primary || '#fde047');
                pg.addColorStop(1, peg.flashPalette?.halo || '#b45309');
            } else {
                pg.addColorStop(0, '#f8fafc');
                pg.addColorStop(0.48, '#94a3b8');
                pg.addColorStop(1, '#1e293b');
            }
            ctx.fillStyle = pg;
            ctx.beginPath();
            ctx.arc(peg.x, peg.y, pr, 0, Math.PI * 2);
            ctx.fill();
            if (peg.hitFlash > 0.1) {
                ctx.strokeStyle = lightTint(peg.flashPalette?.primary || '#fde047', peg.hitFlash * 0.85);
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(peg.x, peg.y, pr + 2.5 + (1 - peg.hitFlash) * 3, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // 底部 8 格交错收口槽（4 开放式古铜翡翠炼金烧瓶出货漏口 + 4 厚实锻铁铆钉实心锁板死槽，零汉字！）
        for (let i = 0; i < ARCADE_PINBOARD_SLOTS; i++) {
            const x = BOARD_LEFT + i * SLOT_W;
            const cxSlot = x + SLOT_W * 0.5;
            const isWin = PINBOARD_SLOTS[i] === 'win';
            const pulse = engine.slotPulse[i] || 0;
            const slotPalette = pulse > 0 ? engine.slotPalettes[i] : null;
            const proxGlow = chuteProx ? (chuteProx.values[i] || 0) : 0;
            const proxTier = chuteProx ? chuteProx.tiers[i] : (isWin ? 1 : 0);
            const proxChute = chuteProx ? chuteProx.chutes[i] : null;

            if (isWin) {
                // 绿金开放式出货漏口：底部真正放开直通下方托盘，配有璀璨古铜炼金烧瓶与动态金色双箭头！
                const chuteG = ctx.createLinearGradient(0, SLOT_DIV_TOP_Y, 0, SLOT_FLOOR_Y + 14);
                chuteG.addColorStop(0, slotPalette ? lightTint(slotPalette.primary, 0.32 + pulse * 0.44) : `rgba(16, 185, 129, ${(0.32 + pulse * 0.44).toFixed(2)})`);
                chuteG.addColorStop(0.65, slotPalette ? lightTint(slotPalette.halo, 0.22 + pulse * 0.36) : `rgba(10, 96, 72, ${(0.22 + pulse * 0.36).toFixed(2)})`);
                chuteG.addColorStop(1, lightTint(slotPalette?.secondary || '#fbbf24', 0.14 + pulse * 0.32));
                ctx.fillStyle = chuteG;
                ctx.fillRect(x + 2.5, SLOT_DIV_TOP_Y, SLOT_W - 5, SLOT_FLOOR_Y - SLOT_DIV_TOP_Y + 14);

                // 两侧高光内导轨（底部开放！）
                ctx.strokeStyle = pulse > 0.1 ? (slotPalette?.primary || '#fde047') : '#34d399';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(x + 3, SLOT_FLOOR_Y + 12);
                ctx.lineTo(x + 3, SLOT_DIV_TOP_Y);
                ctx.moveTo(x + SLOT_W - 3, SLOT_DIV_TOP_Y);
                ctx.lineTo(x + SLOT_W - 3, SLOT_FLOOR_Y + 12);
                ctx.stroke();

                // [Ver 15.1] 出货口距离感应：口内壁金属高光呼吸 + 口沿描边亮度与线宽提升
                if (proxGlow > 0.005 && proxChute) {
                    drawChuteProximityInteriorGlow(ctx, proxChute, proxGlow, proxTier, ts, isLowPerf);
                }

                // 璀璨古铜烧瓶 + 向下金色双箭头 ICON（完全替代「出货↓」文字）
                drawWinChuteIcon(
                    ctx,
                    cxSlot,
                    SLOT_DIV_TOP_Y,
                    SLOT_FLOOR_Y,
                    isLowPerf ? pulse : Math.max(pulse, proxGlow * 0.65),
                    ts,
                    slotPalette, isLowPerf
                );
            } else {
                // 封闭死槽：深暗铸铁凹槽 + 底部厚实锻铁铆钉实心锁板 + 极简小锁头 ICON（绝不写字！）
                const deadWellG = ctx.createLinearGradient(0, SLOT_DIV_TOP_Y, 0, SLOT_FLOOR_Y);
                deadWellG.addColorStop(0, `rgba(24, 30, 44, ${(0.76 + pulse * 0.18).toFixed(2)})`);
                deadWellG.addColorStop(1, '#0b0f19');
                ctx.fillStyle = deadWellG;
                ctx.fillRect(x + 2.5, SLOT_DIV_TOP_Y, SLOT_W - 5, SLOT_FLOOR_Y - SLOT_DIV_TOP_Y);

                // 槽内竖向锻铁暗栅纹
                ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
                ctx.lineWidth = 1.2;
                for (let gx = x + 9; gx < x + SLOT_W - 6; gx += 7) {
                    ctx.beginPath();
                    ctx.moveTo(gx, SLOT_DIV_TOP_Y + 6);
                    ctx.lineTo(gx, SLOT_FLOOR_Y - 12);
                    ctx.stroke();
                }

                // [Ver 15.1] 落空死槽 ×0 寒铁灰蓝距离感应（克制内壁微光呼吸 + 口沿描边）
                if (proxGlow > 0.005 && proxChute) {
                    drawChuteProximityInteriorGlow(ctx, proxChute, proxGlow, proxTier, ts, isLowPerf);
                }

                // 厚实锻铁铆钉实心底锁板（严密封底）
                drawBeveledPlate(ctx, x + 2, SLOT_FLOOR_Y - 11, SLOT_W - 4, 21, {
                    tone: 'iron',
                    bevel: 1.8,
                    rivets: true,
                    rivetR: 1.2,
                    shadow: true,
                });
                // 锁板中央极简矢量小锁头 ICON
                drawPadlockIcon(ctx, cxSlot, SLOT_FLOOR_Y - 0.5, 9.5, {
                    mode: pulse > 0.1 ? 'locked' : 'iron',
                });
            }
        }

        // 7 道厚实斜角铸铜隔板立柱 + 立体球形铜顶帽 + 底座铆钉
        for (const div of engine.dividers) {
            const w = div.halfThick * 2 + 1.2;
            drawBeveledPlate(ctx, div.x - w * 0.5, div.topY, w, div.bottomY - div.topY + 10, {
                tone: 'bronze',
                bevel: 1.2,
                shadow: true,
            });
            // 立体球形铜顶帽（固定左上高光）
            const capR = div.halfThick + 1.4;
            const capG = ctx.createRadialGradient(div.x - 1.2, div.topY - 1.2, 0.4, div.x, div.topY, capR);
            capG.addColorStop(0, '#fef3c7');
            capG.addColorStop(0.5, '#d97706');
            capG.addColorStop(1, '#451a03');
            ctx.fillStyle = capG;
            ctx.beginPath();
            ctx.arc(div.x, div.topY, capR, 0, Math.PI * 2);
            ctx.fill();
            drawRivet(ctx, div.x, div.bottomY + 3, 1.3, 'gold');
        }

        // [Ver 15.1] 口内向上射出的柔和光柱（高度随 proximity 30%→100%，low 画质不画光柱）
        if (chuteProx && !isLowPerf && chuteProx.activeCount > 0) {
            for (let i = 0; i < ARCADE_PINBOARD_SLOTS; i++) {
                const proxGlow = chuteProx.values[i] || 0;
                if (proxGlow > 0.005) {
                    drawChuteProximityBeam(ctx, chuteProx.chutes[i], proxGlow, chuteProx.tiers[i], ts, false);
                }
            }
        }
        ctx.restore();

        // 左侧三段极简罗马铜徽章（置顶于滑道之上，绝不遮挡机关，无大段文字）
        const activeStageNum = engine.phase === 'shaking' ? 1 : (engine.phase === 'waterwheel' ? 2 : 3);
        drawStageEmblem(34, 'I', activeStageNum === 1, '#f4c856');
        drawStageEmblem(268, 'II', activeStageNum === 2, '#6ee7b7');
        drawStageEmblem(564, 'III', activeStageNum === 3, '#93c5fd');

        // ── 绘制全部已析出或运行中的候选物理弹珠（统一使用世界光影锁定版 drawMarble！）──
        for (const b of engine.balls) {
            if (b.state === 'in_drum') continue;
            if (b.state === 'won' && b.droppedOutOfChute) continue;
            const dimmed = b.state === 'wheel_trapped' || b.state === 'missed';
            drawMarble(ctx, b, {
                x: b.x,
                y: b.y,
                radius: b.r,
                rot: b.rot,
                ts,
                dimmed,
                shadow: true,
                showRarityRing: true,
            });
        }

        // ── 黄金边缘直通导轨外层半透明炼金玻璃管壁反光罩（覆盖在管内滑行弹珠之上，营造真实穿透玻璃管感）──
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255, 250, 224, 0.24)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < EXPRESS_RAIL_POINTS.length; i++) {
            const p = EXPRESS_RAIL_POINTS[i];
            if (i === 0) ctx.moveTo(p.x - 4.2, p.y);
            else ctx.lineTo(p.x - 4.2, p.y);
        }
        ctx.stroke();
        ctx.strokeStyle = lightTint(rail.primary, 0.14);
        ctx.lineWidth = 10;
        ctx.beginPath();
        for (let i = 0; i < EXPRESS_RAIL_POINTS.length; i++) {
            const p = EXPRESS_RAIL_POINTS[i];
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.restore();

        // 冲击波、火花与实时短播报飘字
        for (const sw of engine.shockwaves) {
            ctx.save();
            ctx.strokeStyle = sw.color;
            ctx.globalAlpha = Math.max(0, sw.life);
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        for (const sp of engine.sparks) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, sp.life);
            ctx.fillStyle = sp.color;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 2.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        for (const ft of engine.floatingTags) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, ft.life);
            ctx.font = '900 11px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 3;
            ctx.strokeText(ft.text, ft.x, ft.y);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, ft.x, ft.y);
            ctx.restore();
        }

        // @perf-impact: 低档减半射线并关闭模糊，中档缩减射线与阴影；所有光源共用同一品阶。
        const spot = engine.rareSpotlight;
        const palette = spotlightPalette(spot.tier, spot.isTranscendent);
        let spotEnv = 0;
        if (engine.rareSpotlight.active && engine.rareSpotlight.duration > 0) {
            const prog = Math.min(1, spot.realTimer / spot.duration);
            spotEnv = prog < 0.14
                ? (prog / 0.14)
                : (prog > 0.72 ? Math.max(0, (1 - prog) / 0.28) : 1);

            const spotBall = engine.balls.find(b => b.id === spot.ballId);
            const ballStillVisible = spotBall && spotBall.state !== 'in_drum' && !(spotBall.state === 'won' && spotBall.droppedOutOfChute);
            if (ballStillVisible) {
                spot.x = spotBall.x;
                spot.y = spotBall.y;
            }
            const sx = spot.x;
            const sy = spot.y;
            const isMiracle = spot.tier === 'miracle';
            const quality = resolveGachaPerfQuality(game);

            // 1) 克制黑曜石影院压暗，突出焦点珠
            ctx.save();
            ctx.fillStyle = `rgba(4, 7, 15, ${0.36 * spotEnv})`;
            ctx.fillRect(0, 0, TRACK_W, TRACK_H);

            // 2) 旋转体积射线（God-Rays）
            ctx.translate(sx, sy);
            const rayCount = Math.ceil(palette.rays * (isLowPerf ? 0.5 : (quality === 'medium' ? 0.75 : 1)));
            const baseSpin = ts * 0.0011;
            const outerR = isMiracle ? 146 : (spot.stage === 3 ? 132 : 108);
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < rayCount; i++) {
                const ang = baseSpin + (Math.PI * 2 * i) / rayCount;
                const len = outerR * (i % 2 === 0 ? 1.0 : 0.68);
                const halfSpread = (Math.PI / rayCount) * (i % 2 === 0 ? 0.42 : 0.28);
                const rayGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, len);
                rayGrad.addColorStop(0, lightTint(palette.core, 0.52 * spotEnv));
                rayGrad.addColorStop(0.38, lightTint(palette.secondary, 0.24 * spotEnv));
                rayGrad.addColorStop(1, lightTint(palette.halo, 0));
                ctx.fillStyle = rayGrad;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(ang - halfSpread) * len, Math.sin(ang - halfSpread) * len);
                ctx.lineTo(Math.cos(ang + halfSpread) * len, Math.sin(ang + halfSpread) * len);
                ctx.closePath();
                ctx.fill();
            }

            // 3) 径向光环与四角星芒
            const haloR = isMiracle ? 58 : 46;
            const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, haloR);
            halo.addColorStop(0, lightTint(palette.core, 0.65 * spotEnv));
            halo.addColorStop(0.45, lightTint(palette.primary, 0.34 * spotEnv));
            halo.addColorStop(1, lightTint(palette.halo, 0));
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = lightTint(palette.primary, 0.90 * spotEnv);
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(0, 0, 14 + Math.sin(prog * Math.PI) * 14, 0, Math.PI * 2);
            ctx.stroke();
            if (spot.isTranscendent) {
                ctx.strokeStyle = lightTint(palette.secondary, 0.8 * spotEnv);
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.arc(0, 0, 19 + Math.sin(prog * Math.PI) * 15, 0, Math.PI * 2);
                ctx.stroke();
            }

            // 4角菱形高光星芒
            const starLen = (isMiracle ? 34 : 26) * (0.75 + 0.25 * Math.sin(ts * 0.018));
            ctx.fillStyle = lightTint(palette.core, 0.88 * spotEnv);
            for (let k = 0; k < 2; k++) {
                ctx.save();
                ctx.rotate((k * Math.PI) / 2 + ts * 0.0014);
                ctx.beginPath();
                ctx.moveTo(0, -starLen);
                ctx.lineTo(3.2, 0);
                ctx.lineTo(0, starLen);
                ctx.lineTo(-3.2, 0);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
            ctx.restore();

            // 4) 将焦点高稀有度弹珠放大 1.24× 置顶重绘，立于光束前景（同样锁定世界固定光影）
            if (ballStillVisible) {
                ctx.save();
                ctx.shadowColor = palette.primary;
                ctx.shadowBlur = isLowPerf ? 0 : (quality === 'medium' ? 6 : 10);
                drawMarble(ctx, spotBall, {
                    x: sx,
                    y: sy,
                    radius: spotBall.r * (1 + 0.24 * spotEnv),
                    rot: spotBall.rot,
                    ts,
                    shadow: false,
                    showRarityRing: false,
                });
                ctx.restore();
            }

            // 5) 黑曜石镶金像素慢动作聚光灯横幅徽章
            ctx.save();
            ctx.globalAlpha = spotEnv;
            const badgeW = 166;
            const badgeH = 34;
            const bx = Math.max(18, Math.min(TRACK_W - 18 - badgeW, sx - badgeW * 0.5));
            const by = sy > 76 ? Math.max(16, sy - 58) : sy + 24;
            ctx.fillStyle = '#0c0f18';
            ctx.fillRect(bx, by, badgeW, badgeH);
            ctx.strokeStyle = palette.primary;
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, by, badgeW, badgeH);
            ctx.fillStyle = palette.secondary;
            ctx.fillRect(bx + 3, by + 3, 3, 3);
            ctx.fillRect(bx + badgeW - 6, by + 3, 3, 3);

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = palette.primary;
            ctx.font = '900 11px "Fusion Pixel", "Microsoft YaHei", monospace';
            ctx.fillText(spot.bannerText, bx + badgeW * 0.5, by + 12);

            ctx.fillStyle = palette.core;
            ctx.font = '800 9.5px "Fusion Pixel", "Microsoft YaHei", monospace';
            const subLine = spot.subText ? `${spot.subText} · ${palette.closeup}` : palette.closeup;
            ctx.fillText(subLine, bx + badgeW * 0.5, by + 24.5, badgeW - 10);
            ctx.restore();
        }

        ctx.restore();

        // 屏幕空间暖金边晕（慢动作期间整个窗口四周泛起克制金芒）
        if (spotEnv > 0.01) {
            ctx.save();
            const edgeG = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.28, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
            edgeG.addColorStop(0, lightTint(palette.primary, 0));
            edgeG.addColorStop(1, lightTint(palette.halo, 0.28 * spotEnv));
            ctx.fillStyle = edgeG;
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = lightTint(palette.primary, 0.55 * spotEnv);
            ctx.lineWidth = 2.5;
            ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
            ctx.restore();
        }
    };

    const draw = (ts) => {
        if (done) return;
        const dt = lastTs ? Math.min(0.035, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(240, Math.round(canvas.clientWidth || 330));
        const H = Math.max(210, Math.round(canvas.clientHeight || 340));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }

        // [Ver 13.4] 推进真实时间下的高稀有度慢动作计时器，并对实时渲染物理步长施加平滑时间膨胀
        if (engine.rareSpotlight.active) {
            engine.rareSpotlight.realTimer += dt;
            if (engine.rareSpotlight.realTimer >= engine.rareSpotlight.duration) {
                engine.rareSpotlight.active = false;
                engine.rareSpotlight.realTimer = 0;
            }
        }
        const physicsDt = engine.rareSpotlight.active
            ? dt * engine.rareSpotlight.timeScale
            : dt;

        if (engine.phase === 'shaking' && engine.extractedCount < engine.candidateCount && engine.elapsed - lastClink > 0.14) {
            lastClink = engine.elapsed;
            audio.playGachaShakerClink(0.65);
        }

        const prevPhase = engine.phase;
        engine.stepGachaPhysics(physicsDt, true);
        updateChuteProximityGlow(engine.chuteProximity, engine.balls, dt);

        if (engine.phase !== prevPhase || engine.phase !== 'ready') {
            updateStageBar();
            if (engine.phase === 'waterwheel' && prevPhase === 'shaking') {
                if (subEl) subEl.textContent = '② 十二曜分馏轮 · 6通6滞';
                if (goBtn && goBtn.disabled) goBtn.textContent = '⏳ 分馏轮运转中…';
            } else if (engine.phase === 'pinboard' && prevPhase !== 'pinboard') {
                if (subEl) subEl.textContent = `③ 秘银裁定钉盘 · ${engine.waterwheelSurvivors.length} 珠`;
                if (goBtn && goBtn.disabled) goBtn.textContent = '⏳ 裁定钉盘终审中…';
            }
        }

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);
        drawArcadeMachine(ctx, W, H, ts);
        ctx.restore();

        rafId = requestAnimationFrame(draw);
    };

    document.body.appendChild(root);
    updateStageBar();
    rafId = requestAnimationFrame(draw);
    return true;
}
