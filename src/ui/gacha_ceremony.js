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
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { getAttrMeta } from './bullet_card.js';
import { showToast } from '../utils/math_utils.js';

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
    ultra: 2,
    miracle: 3,
});

/**
 * [Ver 13.4] 判定抽奖弹珠稀有度层级（驱动三阶段高稀有度慢动作与金光演出）
 * @param {object|string} ball
 * @returns {'miracle' | 'ultra' | 'rare' | 'common'}
 */
export function getGachaMarbleRarityTier(ball) {
    if (!ball) return 'common';
    if (typeof ball === 'object' && ball.miracle) return 'miracle';
    const type = typeof ball === 'string' ? ball : ball.type;
    if (ULTRA_RARE_POOL.includes(type)) return 'ultra';
    if (RARE_ELEMENTAL_POOL.includes(type)) return 'rare';
    return 'common';
}

/**
 * [Ver 13.4] 是否为触发慢动作与金光特效的高稀有度弹珠（稀有元素 / 超凡高阶 / 奇迹金珠）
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
export function computeChamberDistribution(game) {
    const cfg = getGachaChamberConfig();
    const totalBalls = Math.max(10, Math.floor(Number(cfg.totalBalls) || CHAMBER_BALL_COUNT));
    const { unlockedList, lockedList } = resolveRelicMarblePools(game);
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const rareCoreCfg = cfg.unlockedCategoryQuotas.rareCore;
    const highSpecialCfg = cfg.unlockedCategoryQuotas.highSpecial;
    const rareCoreTypes = Array.isArray(rareCoreCfg.types) ? rareCoreCfg.types : RARE_ELEMENTAL_POOL;
    const highSpecialTypes = Array.isArray(highSpecialCfg.types) ? highSpecialCfg.types : ULTRA_RARE_POOL;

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
            const c = getAmmoTokenCanvas(makePreviewRecipe(type), 16);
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

function buildFunnelBag(plan, rng = Math.random) {
    const bag = [];
    for (const [type, qty] of Object.entries(plan.counts || {})) {
        for (let i = 0; i < qty; i++) {
            bag.push({ type, miracle: false, name: MARBLE_NAMES[type] || type });
        }
    }
    for (let i = 0; i < (plan.miracleCount || 0); i++) {
        const pick = plan.lockedList?.[Math.floor(rng() * plan.lockedList.length)] || 'pyro';
        bag.push({ type: pick, miracle: true, name: MARBLE_NAMES[pick] || pick });
    }
    return bag;
}

/**
 * 兜底无头抽取函数（与 40 球物理漏斗共用同一份配比，确保概率 100% 一致）
 */
export function rollRelicGatedMarbles(game, count = 3, rng = Math.random) {
    const plan = computeChamberDistribution(game);
    const bag = buildFunnelBag(plan, rng);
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

function makePreviewRecipe(type) {
    const base = { damage: 1, _marbleType: type, _isMarblePreview: true };
    if (type === 'damage') base.damage = 3;
    else if (type === 'laser') { base.laser = 1; base.isLaser = true; }
    else if (type === 'explosive') { base.explosive = true; }
    else if (type !== 'white') base[type] = 2;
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

// ── [Ver 14.0] 炼金分馏仪立体锻铁/古铜材质、去文字矢量 ICON 与世界固定光影弹珠渲染器 ──
const MARBLE_VISUAL_PALETTE = Object.freeze({
    white:      { lit: '#f8fafc', mid: '#94a3b8', deep: '#334155', rim: '#e2e8f0', core: '#ffffff', accent: '#cbd5e1' },
    damage:     { lit: '#fca5a5', mid: '#dc2626', deep: '#5c0b0b', rim: '#f87171', core: '#fef2f2', accent: '#ef4444' },
    bounce:     { lit: '#fbcfe8', mid: '#ec4899', deep: '#701a4a', rim: '#f9a8d4', core: '#fff1f2', accent: '#f472b6' },
    pierce:     { lit: '#e9d5ff', mid: '#9333ea', deep: '#3b0764', rim: '#c084fc', core: '#faf5ff', accent: '#a855f7' },
    pyro:       { lit: '#fed7aa', mid: '#ea580c', deep: '#6c1a09', rim: '#fb923c', core: '#fef08a', accent: '#fb923c' },
    cryo:       { lit: '#cffafe', mid: '#06b6d4', deep: '#0c4a6e', rim: '#67e8f9', core: '#ecfeff', accent: '#67e8f9' },
    lightning:  { lit: '#fef9c3', mid: '#eab308', deep: '#713f12', rim: '#fde047', core: '#ffffff', accent: '#facc15' },
    venom:      { lit: '#bbf7d0', mid: '#16a34a', deep: '#052e16', rim: '#4ade80', core: '#dcfce7', accent: '#4ade80' },
    scatter:    { lit: '#fde68a', mid: '#d97706', deep: '#612c06', rim: '#fbbf24', core: '#fffbeb', accent: '#f59e0b' },
    laser:      { lit: '#e0f2fe', mid: '#0284c7', deep: '#0c2d52', rim: '#7dd3fc', core: '#ffffff', accent: '#38bdf8' },
    explosive:  { lit: '#fdba74', mid: '#7c2d12', deep: '#1c0b06', rim: '#fb923c', core: '#fef08a', accent: '#f97316' },
    echo:       { lit: '#f1f5f9', mid: '#64748b', deep: '#1e293b', rim: '#cbd5e1', core: '#ffffff', accent: '#94a3b8' },
    resonance:  { lit: '#ddd6fe', mid: '#6366f1', deep: '#1e1b4b', rim: '#a5b4fc', core: '#eef2ff', accent: '#818cf8' },
    rainbow:    { lit: '#fef3c7', mid: '#c084fc', deep: '#312e81', rim: '#fde68a', core: '#ffffff', accent: '#f472b6' },
    matryoshka: { lit: '#fed7aa', mid: '#b45309', deep: '#451a03', rim: '#fbbf24', core: '#fef3c7', accent: '#f59e0b' },
    miracle:    { lit: '#fffbeb', mid: '#f59e0b', deep: '#78350f', rim: '#fde047', core: '#ffffff', accent: '#fde047' },
});

/**
 * [Ver 14.0] 分馏仪画布弹珠渲染：
 * - 仅内部属性纹理、核心与纹样随 ball.rot 物理滚动旋转；
 * - 外部左上角主高光、菲涅耳边缘光、右下暗部球面阴影与接触投影 100% 锁定世界坐标系绝对静止！
 */
export function drawMarble(ctx, ball, opts = {}) {
    const x = opts.x ?? ball.x ?? 0;
    const y = opts.y ?? ball.y ?? 0;
    const r = Math.max(2.5, opts.radius ?? ball.r ?? 7);
    const rot = Number.isFinite(opts.rot) ? opts.rot : (Number.isFinite(ball.rot) ? ball.rot : 0);
    const isMiracle = !!ball.miracle;
    const type = isMiracle ? 'miracle' : (ball.type || 'white');
    const pal = MARBLE_VISUAL_PALETTE[type] || MARBLE_VISUAL_PALETTE.white;
    const dimmed = !!opts.dimmed;
    const ts = opts.ts || 0;
    const tier = getGachaMarbleRarityTier(ball);
    const isHighRare = tier !== 'common';

    ctx.save();
    ctx.translate(x, y);
    if (dimmed) ctx.globalAlpha *= 0.56;

    // 1. 世界坐标系固定接触阴影（永远落在右下方，不随弹珠旋转）
    if (opts.shadow !== false) {
        const shGrad = ctx.createRadialGradient(r * 0.22, r * 0.28, r * 0.1, r * 0.22, r * 0.28, r * 1.12);
        shGrad.addColorStop(0, 'rgba(2, 5, 14, 0.62)');
        shGrad.addColorStop(0.68, 'rgba(2, 5, 14, 0.26)');
        shGrad.addColorStop(1, 'rgba(2, 5, 14, 0)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.arc(r * 0.22, r * 0.28, r * 1.12, 0, Math.PI * 2);
        ctx.fill();
    }

    // 2. 世界坐标系外层稀有/黄金直通光晕（不随弹珠旋转）
    if (!dimmed && (ball.expressRail || (isHighRare && opts.showRarityRing !== false))) {
        const pulse = 0.62 + 0.38 * Math.sin(ts * (isMiracle ? 0.013 : 0.009) + (ball.id || 0));
        ctx.save();
        ctx.strokeStyle = ball.expressRail
            ? `rgba(253, 224, 71, ${(0.72 + 0.28 * pulse).toFixed(2)})`
            : (isMiracle
                ? `rgba(253, 224, 71, ${pulse.toFixed(2)})`
                : `rgba(251, 191, 36, ${(pulse * 0.80).toFixed(2)})`);
        ctx.lineWidth = (isMiracle || ball.expressRail) ? 2.1 : 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, r + ((isMiracle || ball.expressRail) ? 2.4 : 1.8), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    // 3. 世界坐标系球体主色体积渐变（左上受光、右下暗部，严格锁定世界光向！）
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    const baseGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.34, r * 0.06, 0, 0, r * 1.05);
    baseGrad.addColorStop(0, pal.lit);
    baseGrad.addColorStop(0.42, pal.mid);
    baseGrad.addColorStop(0.84, pal.deep);
    baseGrad.addColorStop(1, '#06080f');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    // 4. 仅内部属性纹理 / 核芯 / 晶体纹样随 ball.rot 物理滚动旋转！
    ctx.save();
    ctx.rotate(rot);
    if (type === 'white') {
        // 纯净胚珠：石英流纹带 + 微珠内含物，清晰呈现滚动旋转感
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = Math.max(1.0, r * 0.22);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(r * 0.12, 0, r * 0.56, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
        ctx.lineWidth = Math.max(0.8, r * 0.14);
        ctx.beginPath();
        ctx.arc(-r * 0.14, 0, r * 0.52, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(r * 0.26, -r * 0.18, Math.max(0.8, r * 0.15), 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'damage') {
        // 赤裂增伤：旋转内部赤红能量裂纹 + 炽核
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = Math.max(0.9, r * 0.16);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3 + 0.2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a + 0.32) * r * 0.44, Math.sin(a + 0.32) * r * 0.44);
            ctx.lineTo(Math.cos(a) * r * 0.80, Math.sin(a) * r * 0.80);
            ctx.stroke();
        }
        ctx.fillStyle = '#fef2f2';
        ctx.beginPath();
        ctx.arc(r * 0.12, 0, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'bounce') {
        // 粉弹回弹：双对称弹性弧带随球自转
        ctx.strokeStyle = 'rgba(255, 241, 242, 0.82)';
        ctx.lineWidth = Math.max(1.0, r * 0.18);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, -0.75, 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, Math.PI - 0.75, Math.PI + 0.75);
        ctx.stroke();
    } else if (type === 'pierce') {
        // 紫锋穿透：内部尖锐紫晶矛菱核随球自转
        ctx.fillStyle = '#f3e8ff';
        ctx.beginPath();
        ctx.moveTo(r * 0.72, 0);
        ctx.lineTo(-r * 0.18, -r * 0.42);
        ctx.lineTo(-r * 0.48, 0);
        ctx.lineTo(-r * 0.18, r * 0.42);
        ctx.closePath();
        ctx.fill();
    } else if (type === 'pyro') {
        // 炽焰火种：双旋熔岩焰舌随球翻滚
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(1.1, r * 0.22);
        ctx.lineCap = 'round';
        for (let k = 0; k < 2; k++) {
            const a0 = k * Math.PI;
            ctx.beginPath();
            ctx.arc(Math.cos(a0) * r * 0.16, Math.sin(a0) * r * 0.16, r * 0.46, a0, a0 + Math.PI * 0.72);
            ctx.stroke();
        }
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'cryo') {
        // 霜晶冰核：6 向雪晶棱线与晶面折射随球转动
        ctx.strokeStyle = 'rgba(236, 254, 255, 0.88)';
        ctx.lineWidth = Math.max(0.85, r * 0.13);
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76);
            ctx.stroke();
        }
    } else if (type === 'lightning') {
        // 金弧雷霆：内部锯齿电浆丝随球翻滚
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.0, r * 0.18);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.68, -r * 0.18);
        ctx.lineTo(-r * 0.12, -r * 0.34);
        ctx.lineTo(r * 0.08, r * 0.28);
        ctx.lineTo(r * 0.66, -r * 0.08);
        ctx.stroke();
    } else if (type === 'venom') {
        // 翠蚀剧毒：悬浮毒泡群随球滚动
        ctx.fillStyle = 'rgba(220, 252, 231, 0.84)';
        const pts = [[0.34, -0.22, 0.22], [-0.30, 0.24, 0.18], [0.06, 0.38, 0.14]];
        for (const [bx, by, br] of pts) {
            ctx.beginPath();
            ctx.arc(bx * r, by * r, Math.max(0.8, br * r), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (type === 'scatter') {
        // 簇叠散射：三枚琥珀子核呈三角编队自转
        ctx.fillStyle = '#fef3c7';
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38, Math.max(1.0, r * 0.22), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (type === 'laser') {
        // 虹核激光：高能光学透镜条带自转
        ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
        ctx.fillRect(-r * 0.78, -r * 0.16, r * 1.56, r * 0.32);
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.30, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'explosive') {
        // 高爆火药：黑曜石熔岩星裂纹自转
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(0.95, r * 0.16);
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2 + 0.35;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
            ctx.stroke();
        }
    } else if (type === 'miracle') {
        // 奇迹金珠：旋转四角星芒圣核
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            const rad = i % 2 === 0 ? r * 0.78 : r * 0.24;
            if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
    } else {
        // 虹彩 / 回响 / 共鸣 / 魔偶：双环流光带自转
        ctx.strokeStyle = pal.core;
        ctx.lineWidth = Math.max(1.0, r * 0.17);
        ctx.beginPath();
        ctx.arc(r * 0.14, 0, r * 0.50, 0, Math.PI * 1.45);
        ctx.stroke();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(-r * 0.24, r * 0.18, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore(); // 内部纹理旋转结束！以下所有外部光影全部严格锁定世界坐标系

    // 5. 世界坐标系锁定：右下暗部球面明暗交界阴影（压暗旋入暗面的内部纹理）
    const shadeGrad = ctx.createRadialGradient(-r * 0.38, -r * 0.40, r * 0.35, r * 0.24, r * 0.26, r * 1.15);
    shadeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shadeGrad.addColorStop(0.58, 'rgba(4, 7, 16, 0.08)');
    shadeGrad.addColorStop(0.86, 'rgba(3, 6, 14, 0.44)');
    shadeGrad.addColorStop(1, 'rgba(2, 4, 10, 0.68)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    // 6. 世界坐标系锁定：菲涅耳边缘光（底部环境反射弧 + 全周微冷反光）
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha *= 0.42;
    ctx.lineWidth = Math.max(0.9, r * 0.15);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, Math.PI * 0.10, Math.PI * 0.56);
    ctx.stroke();
    ctx.restore(); // 结束球体裁剪

    // 7. 世界坐标系锁定：左上角玻璃主高光弧 + 主高光点 + 次高光点（绝对不旋转！）
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = Math.max(0.95, r * 0.14);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, -Math.PI * 0.87, -Math.PI * 0.46);
    ctx.stroke();

    // 左上主高光椭点
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.36, Math.max(1.0, r * 0.22), Math.max(0.75, r * 0.14), -Math.PI * 0.25, 0, Math.PI * 2);
    ctx.fill();

    // 次级微反光点
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.beginPath();
    ctx.arc(-r * 0.12, -r * 0.54, Math.max(0.55, r * 0.08), 0, Math.PI * 2);
    ctx.fill();

    // 8. 世界坐标系锁定：深墨锻铁外廓边线
    ctx.strokeStyle = isMiracle ? '#fef08a' : 'rgba(6, 10, 18, 0.88)';
    ctx.lineWidth = Math.max(1.0, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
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

function drawWinChuteIcon(ctx, cx, topY, floorY, pulse, ts, golden = false) {
    ctx.save();
    const iconY = topY + 18;
    const primary = golden ? '#fde047' : '#fbbf24';
    const glowColor = golden ? '#fde047' : '#34d399';
    const liquidColor = golden ? '#f59e0b' : '#10b981';

    // 璀璨古铜炼金烧瓶图标（完全替代“出货”文字）
    ctx.save();
    ctx.translate(cx, iconY);
    if (pulse > 0.05 || golden) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = golden ? 10 : 8 * pulse;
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
            golden ? `rgba(254, 240, 138, ${alpha.toFixed(2)})` : `rgba(251, 191, 36, ${alpha.toFixed(2)})`,
            2.0
        );
    }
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

/**
 * [Ver 13.5 核心] 创建三段式炼金分馏仪物理引擎实例（Stage 1 六合彩 40 球摇球釜 → 出齐放行 → 12 格分馏轮 → 5 行裁定钉盘）
 * 实机 Canvas 渲染、跳过瞬算、30,000 次蒙特卡洛验算 100% 复用此引擎。
 */
export function createArcadeGachaEngine(game, options = {}) {
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;
    const chamberPlan = options.chamberPlan || computeChamberDistribution(game);
    const candidateCount = Math.max(
        1,
        Math.min(30, Math.floor(Number(options.candidateCount ?? getArcadeGachaCandidateCount(game)) || ARCADE_BASE_CANDIDATE_COUNT))
    );

    // 第 1 段：构建 40 颗真实概率漏斗物理摇球釜实体（与 rollRelicGatedMarbles 同源，无放回抽选 N 颗概率 100% 一致）
    const funnelBag = buildFunnelBag(chamberPlan, rng);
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
            rawCandidates.push({ type: db.type, miracle: db.miracle, name: db.name });
            candidateDrumIndices.push(i);
        } else {
            const extra = rollRelicGatedMarbles(game, 1, rng)[0];
            rawCandidates.push(extra);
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
        slotPulse: new Array(ARCADE_PINBOARD_SLOTS).fill(0),
        slotStackCounts: new Array(ARCADE_PINBOARD_SLOTS).fill(0),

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
     * [Ver 13.4] 触发高稀有度弹珠专属慢动作与金光聚光灯（三阶段通用）
     */
    const triggerRareSpotlight = (ball, stage, bannerText, opts = {}) => {
        const tier = getGachaMarbleRarityTier(ball);
        if (tier === 'common') return false;
        const isMiracle = tier === 'miracle';
        const isUltra = tier === 'ultra';

        // 同级已有更高稀有度聚光灯播放中时，低一档不打断（但第 3 层出货 / 奇迹珠总是优先夺镜）
        if (engine.rareSpotlight.active && stage < 3 && !isMiracle) {
            if (RARITY_TIER_RANK[tier] <= RARITY_TIER_RANK[engine.rareSpotlight.tier]) {
                return false;
            }
        }

        const defaultScale = stage === 3
            ? (isMiracle ? 0.20 : (isUltra ? 0.23 : 0.26))
            : (stage === 2
                ? (isMiracle ? 0.24 : (isUltra ? 0.26 : 0.30))
                : (isMiracle ? 0.24 : (isUltra ? 0.26 : 0.28)));
        const defaultDur = stage === 3
            ? (isMiracle ? 0.78 : (isUltra ? 0.68 : 0.60))
            : (stage === 2
                ? (isMiracle ? 0.64 : 0.54)
                : (isMiracle ? 0.72 : 0.62));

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
        engine.rareSpotlight.bannerText = bannerText || (isMiracle ? '✦ 奇迹金珠现世!' : '✦ 稀有金光!');
        engine.rareSpotlight.subText = opts.subText ?? (ball.name || '');
        engine.rareSpotlight.triggerCount += 1;

        // 璀璨金光冲击波 + 金色火花
        engine.shockwaves.push({
            x: sx,
            y: sy,
            r: 8,
            maxR: isMiracle ? 128 : (stage === 3 ? 112 : 86),
            color: '#fde047',
            life: 1,
        });
        if (stage === 3 || isMiracle) {
            engine.shockwaves.push({
                x: sx,
                y: sy,
                r: 4,
                maxR: isMiracle ? 82 : 68,
                color: '#f59e0b',
                life: 0.92,
            });
        }
        emitSparks(sx, sy, '#fde047', isMiracle ? 24 : (stage === 3 ? 18 : 14), isMiracle ? 1.35 : 1.15);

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
                        tier === 'miracle' ? '✦ 奇迹通行!' : (tier === 'ultra' ? '✦ 超凡通行!' : '✦ 稀有通行!'),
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
                    tier === 'miracle' ? '✦ 奇迹绝境顶滑!' : '✦ 稀有绝境顶滑!',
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
            const emberMarble = {
                type: 'white',
                miracle: false,
                name: MARBLE_NAMES.white,
                emberCompensation: true,
            };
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
                        }
                    }
                }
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
                            emitSparks(DRUM_CX, DRUM_CY + DRUM_R, '#d4a644', 5, 0.75);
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
                                    tier === 'miracle' ? '✦ 奇迹金珠摇出!' : (tier === 'ultra' ? '✦ 超凡金珠摇出!' : '✦ 稀有弹珠摇出!'),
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
                        engine.shockwaves.push({ x: CX, y: RACK_BOTTOM, r: 6, maxR: 54, color: '#f4c856', life: 0.85 });
                        emitSparks(CX, RACK_BOTTOM, '#f4c856', 14, 1.05);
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
                        if (engine.phase === 'waterwheel' && engine.releasedFromShaker >= engine.candidateCount) {
                            engine.phase = 'pinboard';
                        }
                        if (emitEffects) {
                            audio.playGachaGateOpen();
                            audio.playGachaPinTick(4, 6);
                            engine.shockwaves.push({ x: b.x, y: b.y, r: 5, maxR: 46, color: '#fde047', life: 0.9 });
                            emitSparks(b.x, b.y, '#fde047', 14, 1.15);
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
                            color: rng() < 0.55 ? '#fde047' : '#f59e0b',
                        });
                    }
                    if (b.expressTickIdx < EXPRESS_RAIL_CLAMP_YS.length && b.y >= EXPRESS_RAIL_CLAMP_YS[b.expressTickIdx]) {
                        audio.playGachaPinTick(b.expressTickIdx, 6);
                        emitSparks(b.x, EXPRESS_RAIL_CLAMP_YS[b.expressTickIdx], '#fde047', 5, 0.8);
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

                    const item = { type: b.type, miracle: b.miracle, name: b.name, pinSlotIdx: 6, expressRail: true };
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
                                tier === 'miracle' ? '✦ 奇迹密道出货!' : (tier === 'ultra' ? '✦ 超凡密道出货!' : '✦ 稀有密道出货!'),
                                { x: EXPRESS_OUTLET_X, y: SLOT_FLOOR_Y - 12, subText: b.name }
                            );
                        } else {
                            audio.playGachaWinChime(winIdx, true, false);
                            engine.shockwaves.push({ x: EXPRESS_OUTLET_X, y: SLOT_FLOOR_Y, r: 6, maxR: 56, color: '#fde047', life: 0.95 });
                            emitSparks(EXPRESS_OUTLET_X, SLOT_FLOOR_Y, '#fde047', 16, 1.25);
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

                        if (slotKind === 'win') {
                            b.state = 'won';
                            b.exitWorldX = slotCenterX;
                            b.exitWorldY = SLOT_FLOOR_Y + 4;
                            b.droppedOutOfChute = !!emitEffects;
                            const item = { type: b.type, miracle: b.miracle, name: b.name, pinSlotIdx: slotIdx };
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
                                        tier === 'miracle' ? '✦ 奇迹金光出货!' : (tier === 'ultra' ? '✦ 超凡金光出货!' : '✦ 稀有金光出货!'),
                                        { x: slotCenterX, y: SLOT_FLOOR_Y - 12, subText: b.name }
                                    );
                                } else {
                                    audio.playGachaWinChime(winIdx, false, false);
                                    emitSparks(slotCenterX, SLOT_FLOOR_Y, meta.color || '#34d399', 12, 1.0);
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
        expressBypassMarbles: engine.expressBypassBalls.map(b => ({ type: b.type, miracle: b.miracle, name: b.name, expressRail: true })),
        pinboardWins: engine.pinboardWins.map(b => ({ type: b.type, miracle: b.miracle, name: b.name, slotIdx: b.pinSlotIdx, expressRail: !!b.expressRail })),
        pinboardMisses: engine.pinboardMisses.map(b => ({ type: b.type, miracle: b.miracle, name: b.name, slotIdx: b.pinSlotIdx })),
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
export function openGachaDrawCeremony(game, fallbackOrCount = 3, { onComplete = null } = {}) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        const fallback = Array.isArray(fallbackOrCount)
            ? fallbackOrCount
            : simulateArcadeGachaRun(game).finalMarbles;
        onComplete?.(fallback);
        return false;
    }
    document.getElementById('gacha-draw-overlay')?.remove();

    const chamberPlan = computeChamberDistribution(game);
    const compositionText = formatChamberDistributionSummary(chamberPlan);
    const compositionChipsHtml = renderChamberCompositionChipsHtml(chamberPlan);
    const candidateCount = getArcadeGachaCandidateCount(game);
    const engine = createArcadeGachaEngine(game, { chamberPlan, candidateCount });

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
            const recipe = makePreviewRecipe(item.type);
            const tokenCanvas = getAmmoTokenCanvas(recipe, compact ? 24 : 28);
            const url = typeof tokenCanvas?.toDataURL === 'function' ? tokenCanvas.toDataURL() : '';
            const meta = getAttrMeta(item.type);
            const isEmber = !!item.emberCompensation;
            const isIncoming = pendingLandingSlots.has(idx);
            const tier = getGachaMarbleRarityTier(item);
            const isHighRare = tier !== 'common';
            const badgeText = isEmber
                ? '🔥 余烬保底'
                : (item.expressRail
                    ? (tier === 'miracle' ? '⚡✦ 奇迹' : '⚡ 密道')
                    : (tier === 'miracle' ? '✦ 奇迹' : (tier === 'ultra' ? '✦ 超凡' : (tier === 'rare' ? '✦ 稀有' : `#${idx + 1}`))));
            const nameText = isHighRare ? `✦ ${item.name}` : item.name;
            const nameColor = tier === 'miracle' ? '#fde047' : (isHighRare ? '#fef08a' : (isEmber ? '#fdba74' : (meta.color || '#f8fafc')));
            const extraCls = `${tier === 'miracle' ? ' is-miracle' : (isHighRare ? ' is-rare-gold' : '')}${isIncoming ? ' is-incoming' : ' is-landed'}`;
            const borderOverride = isEmber ? 'border-color:#fb923c;background:rgba(124,45,18,0.45);' : '';

            return `
                <div class="gacha-pedestal is-revealed${extraCls}" data-gacha-slot="${idx}" style="flex:1 0 ${compact ? '62px' : '78px'};min-width:${compact ? '60px' : '74px'};padding:${compact ? '5px 3px' : '6px 4px'};${borderOverride}">
                    <div class="gacha-slot-badge" style="color:${isEmber ? '#fdba74' : '#cbd5e1'};">${badgeText}</div>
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

        const recipe = makePreviewRecipe(item.type);
        const tokenCanvas = getAmmoTokenCanvas(recipe, 28);
        const url = typeof tokenCanvas?.toDataURL === 'function' ? tokenCanvas.toDataURL() : '';
        const isHighRare = isHighRarityGachaBall(item);
        const flyer = document.createElement('div');
        flyer.className = `gacha-drop-flyer${isHighRare ? ' is-rare-gold' : ''}`;
        flyer.setAttribute('aria-hidden', 'true');
        flyer.style.cssText = [
            'position:fixed',
            'z-index:10050',
            'width:28px',
            'height:28px',
            'margin-left:-14px',
            'margin-top:-14px',
            'pointer-events:none',
            'will-change:transform,opacity',
            isHighRare
                ? 'filter:drop-shadow(0 0 10px #fde047) drop-shadow(0 0 20px rgba(245,158,11,0.85))'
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
                    audio.playGachaWinChime(winIdx, isHighRare, true);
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
        if (subEl) {
            if (engine.emberCompensation) {
                subEl.textContent = '🔥 终审落空触发「炼金余烬补偿」：赠 1 枚纯净胚珠防软锁！';
                subEl.style.color = '#fdba74';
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
                : `⬇ 携带 ${count} 枚弹珠落入钉盘`;
        }
        if (engine.hasMiracleDelivered) showToast('✦ 奇迹金珠冲破分馏轮与裁定钉盘！成功出货！');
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
            onComplete?.(engine.drawnResults.map(m => ({ ...m })));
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
            casingColor: expressGlow > 0.1 ? '#d49a2a' : '#9c6e22',
            rimHi: expressGlow > 0.1 ? 'rgba(254, 240, 138, 0.85)' : 'rgba(253, 224, 138, 0.56)',
            glassTint: expressGlow > 0.1 ? 'rgba(253, 224, 71, 0.28)' : 'rgba(251, 191, 36, 0.16)',
            boreColor: '#120d05',
            specColor: 'rgba(255, 251, 235, 0.55)',
        });

        // 密道内随弹珠高速滑行的金色能量光浪
        if (engine.expressActiveY > 0) {
            ctx.save();
            const pulseG = ctx.createLinearGradient(0, engine.expressActiveY - 54, 0, engine.expressActiveY + 34);
            pulseG.addColorStop(0, 'rgba(253, 224, 71, 0)');
            pulseG.addColorStop(0.55, 'rgba(253, 224, 71, 0.58)');
            pulseG.addColorStop(1, 'rgba(255, 251, 235, 0)');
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
            drawBeveledPlate(ctx, EXPRESS_RAIL_X - 12, cy - 4, 24, 8, { tone: lit ? 'gold' : 'bronze', bevel: 1.3, shadow: true });
            drawRivet(ctx, EXPRESS_RAIL_X - 8.5, cy, 1.4, 'gold');
            drawRivet(ctx, EXPRESS_RAIL_X + 8.5, cy, 1.4, 'gold');
        }

        // 密道入口嘴动态双金色箭头图标（精巧物理入口指示，零文字）
        const mouthShift = ((ts * 0.025) % 8);
        drawChevronArrow(ctx, 316, 466 + mouthShift * 0.6, 8, 0, engine.expressMouthFlash > 0.1 ? '#fef08a' : 'rgba(251, 191, 36, 0.85)', 1.9);
        drawChevronArrow(ctx, 316, 474 + mouthShift * 0.6, 8, 0, 'rgba(253, 224, 71, 0.55)', 1.6);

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
        spGrad.addColorStop(0.5, engine.expressSplitHitFlash > 0.1 ? '#fde047' : '#f59e0b');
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
        drawChevronArrow(ctx, EXPRESS_OUTLET_X, SLOT_FLOOR_Y - 1 + exitShift, 8.5, 0, '#fde047', 2.0);
        drawChevronArrow(ctx, EXPRESS_OUTLET_X, SLOT_FLOOR_Y + 5 + exitShift, 8.5, 0, 'rgba(254, 240, 138, 0.72)', 1.7);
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
                ctx.strokeStyle = bk.deflectFlash > 0 ? '#fde047' : (bk.locked ? '#ef4444' : '#64748b');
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
                    ctx.strokeStyle = bk.deflectFlash > 0 ? '#fef08a' : '#f87171';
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
                pg.addColorStop(0.45, '#fde047');
                pg.addColorStop(1, '#b45309');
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
                ctx.strokeStyle = `rgba(253, 224, 71, ${(peg.hitFlash * 0.85).toFixed(2)})`;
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

            if (isWin) {
                // 绿金开放式出货漏口：底部真正放开直通下方托盘，配有璀璨古铜炼金烧瓶与动态金色双箭头！
                const chuteG = ctx.createLinearGradient(0, SLOT_DIV_TOP_Y, 0, SLOT_FLOOR_Y + 14);
                chuteG.addColorStop(0, `rgba(16, 185, 129, ${(0.32 + pulse * 0.44).toFixed(2)})`);
                chuteG.addColorStop(0.65, `rgba(10, 96, 72, ${(0.22 + pulse * 0.36).toFixed(2)})`);
                chuteG.addColorStop(1, `rgba(251, 191, 36, ${(0.14 + pulse * 0.32).toFixed(2)})`);
                ctx.fillStyle = chuteG;
                ctx.fillRect(x + 2.5, SLOT_DIV_TOP_Y, SLOT_W - 5, SLOT_FLOOR_Y - SLOT_DIV_TOP_Y + 14);

                // 两侧高光内导轨（底部开放！）
                ctx.strokeStyle = pulse > 0.1 ? '#fde047' : '#34d399';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(x + 3, SLOT_FLOOR_Y + 12);
                ctx.lineTo(x + 3, SLOT_DIV_TOP_Y);
                ctx.moveTo(x + SLOT_W - 3, SLOT_DIV_TOP_Y);
                ctx.lineTo(x + SLOT_W - 3, SLOT_FLOOR_Y + 12);
                ctx.stroke();

                // 璀璨古铜烧瓶 + 向下金色双箭头 ICON（完全替代「出货↓」文字）
                drawWinChuteIcon(ctx, cxSlot, SLOT_DIV_TOP_Y, SLOT_FLOOR_Y, pulse, ts, false);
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
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.14)';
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

        // ── [Ver 13.4] 高稀有度慢动作 & 圣光金芒体积光束特写层 ──
        let spotEnv = 0;
        if (engine.rareSpotlight.active && engine.rareSpotlight.duration > 0) {
            const spot = engine.rareSpotlight;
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
            const isUltra = spot.tier === 'ultra';

            // 1) 克制黑曜石影院压暗，突出焦点金光
            ctx.save();
            ctx.fillStyle = `rgba(4, 7, 15, ${(0.36 * spotEnv).toFixed(3)})`;
            ctx.fillRect(0, 0, TRACK_W, TRACK_H);

            // 2) 旋转体积黄金射线（God-Rays）
            ctx.translate(sx, sy);
            const rayCount = isMiracle ? 14 : (isUltra ? 12 : 10);
            const baseSpin = ts * 0.0011;
            const outerR = isMiracle ? 146 : (spot.stage === 3 ? 132 : 108);
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < rayCount; i++) {
                const ang = baseSpin + (Math.PI * 2 * i) / rayCount;
                const len = outerR * (i % 2 === 0 ? 1.0 : 0.68);
                const halfSpread = (Math.PI / rayCount) * (i % 2 === 0 ? 0.42 : 0.28);
                const rayGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, len);
                rayGrad.addColorStop(0, `rgba(254, 249, 195, ${(0.52 * spotEnv).toFixed(3)})`);
                rayGrad.addColorStop(0.38, `rgba(251, 191, 36, ${(0.24 * spotEnv).toFixed(3)})`);
                rayGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
                ctx.fillStyle = rayGrad;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(ang - halfSpread) * len, Math.sin(ang - halfSpread) * len);
                ctx.lineTo(Math.cos(ang + halfSpread) * len, Math.sin(ang + halfSpread) * len);
                ctx.closePath();
                ctx.fill();
            }

            // 3) 径向金光圣环与四角星芒
            const haloR = isMiracle ? 58 : 46;
            const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, haloR);
            halo.addColorStop(0, `rgba(255, 251, 235, ${(0.65 * spotEnv).toFixed(3)})`);
            halo.addColorStop(0.45, `rgba(253, 224, 71, ${(0.34 * spotEnv).toFixed(3)})`);
            halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(254, 240, 138, ${(0.90 * spotEnv).toFixed(3)})`;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(0, 0, 14 + Math.sin(prog * Math.PI) * 14, 0, Math.PI * 2);
            ctx.stroke();

            // 4角菱形高光星芒
            const starLen = (isMiracle ? 34 : 26) * (0.75 + 0.25 * Math.sin(ts * 0.018));
            ctx.fillStyle = `rgba(255, 251, 235, ${(0.88 * spotEnv).toFixed(3)})`;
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

            // 4) 将焦点高稀有度弹珠放大 1.24× 置顶重绘，立于金光最前景（同样锁定世界固定光影）
            if (ballStillVisible) {
                ctx.save();
                ctx.shadowColor = '#fde047';
                ctx.shadowBlur = 18;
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
            ctx.strokeStyle = isMiracle ? '#fde047' : '#d4a644';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, by, badgeW, badgeH);
            ctx.fillStyle = isMiracle ? '#fde047' : '#d4a644';
            ctx.fillRect(bx + 3, by + 3, 3, 3);
            ctx.fillRect(bx + badgeW - 6, by + 3, 3, 3);

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fde047';
            ctx.font = '900 11px "Fusion Pixel", "Microsoft YaHei", monospace';
            ctx.fillText(spot.bannerText, bx + badgeW * 0.5, by + 12);

            ctx.fillStyle = '#f0e8d4';
            ctx.font = '800 9.5px "Fusion Pixel", "Microsoft YaHei", monospace';
            const subLine = spot.subText ? `${spot.subText} · SLOW-MO` : '金光慢动作特写';
            ctx.fillText(subLine, bx + badgeW * 0.5, by + 24.5);
            ctx.restore();
        }

        ctx.restore();

        // 屏幕空间暖金边晕（慢动作期间整个窗口四周泛起克制金芒）
        if (spotEnv > 0.01) {
            ctx.save();
            const edgeG = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.28, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
            edgeG.addColorStop(0, 'rgba(253, 224, 71, 0)');
            edgeG.addColorStop(1, `rgba(217, 119, 6, ${(0.28 * spotEnv).toFixed(3)})`);
            ctx.fillStyle = edgeG;
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = `rgba(253, 224, 71, ${(0.55 * spotEnv).toFixed(3)})`;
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
