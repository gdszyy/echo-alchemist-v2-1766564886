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
const BOARD_LEFT = 22;
const BOARD_RIGHT = 318;
const BOARD_W = BOARD_RIGHT - BOARD_LEFT; // 296
const SLOT_W = BOARD_W / ARCADE_PINBOARD_SLOTS; // 37
const PIN_ENTRY_Y = 556;
const PEG_R = 4.2;
const SLOT_DIV_TOP_Y = 796;
const SLOT_FLOOR_Y = 876;
const PINBOARD_SLOTS = Object.freeze(['win', 'miss', 'win', 'miss', 'win', 'miss', 'win', 'miss']);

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
            // 'in_drum' | 'drum_to_rack' | 'rack_waiting' | 'chute_to_wheel' | 'wheel_deflect' | 'wheel_ride' | 'wheel_trapped' | 'wheel_to_pinboard' | 'pinboard' | 'won' | 'missed'
            state: 'in_drum',
            extractT: 0,
            extractDur: 0.16,
            extractStartX: DRUM_CX,
            extractStartY: DRUM_CY + DRUM_R - 4,
            chuteT: 0,
            chuteDur: 0.32,
            bucketIdx: -1,
            bucketLocalOffset: 0,
            wheelTravelRad: 0,
            deflectT: 0,
            deflectStartX: 0,
            deflectStartY: 0,
            fromBucketIdx: -1,
            targetBucketIdx: -1,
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
            b.bucketLocalOffset = Math.min(18, occupantsInSame * 9 - 4);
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
            engine.waterwheelTrapped.push(b);
            if (emitEffects) {
                audio.playGachaWheelSlot('locked');
                emitSparks(b.x, b.y, '#ef4444', 12, 1.0);
                emitFloatingTag(b.x - 6, b.y - 12, '🔒 滞留封锁', '#fca5a5');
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
                emitFloatingTag(b.x - 4, b.y - 14, '↗ 顶滑通行!', '#6ee7b7');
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
                emitFloatingTag(CX, SLOT_FLOOR_Y - 52, '🔥 炼金余烬补偿 +1 白胚', '#fdba74');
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
                    b.x = pt.x;
                    b.y = pt.y;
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
                        emitSparks(CX, RACK_BOTTOM, '#f4c856', 14, 1.05);
                        emitFloatingTag(CX, RACK_TOP - 8, `✦ ${engine.candidateCount}/${engine.candidateCount} 齐备放行!`, '#f8e3a8');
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
                b.x += (CX - b.x) * Math.min(1, clampedDt * 2.2);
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

        // ── 2) 第 2 层：左侧进料滑道 -> 12 格黄铜水车（6 通 6 堵）-> 顶部右侧倾倒滑道 ──
        const intakeP1 = { x: 48, y: 276 };
        const intakeP2 = { x: WHEEL_CX - BUCKET_MID_R - 4, y: WHEEL_CY + 2 };

        const dumpStartPos = { x: WHEEL_CX + BUCKET_MID_R * 0.72, y: WHEEL_CY - BUCKET_MID_R * 0.69 };
        const dumpMidPos = { x: WHEEL_CX + WHEEL_R + 24, y: WHEEL_CY + 66 };
        const dumpEndPos = { x: CX, y: PIN_ENTRY_Y };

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
                b.x = pt.x;
                b.y = pt.y;
                if (b.chuteT >= 1) {
                    resolveWaterwheelEntry(b, emitEffects);
                }
            } else if (b.state === 'wheel_deflect') {
                // 物理顶滑弧线：从封死红锁格弹起并滑入相邻绿金通行格
                b.deflectT += clampedDt / 0.19;
                const t = Math.min(1, b.deflectT);
                const target = bucketCenterPos(b.targetBucketIdx, 2, 0);
                const arcLift = Math.sin(t * Math.PI) * 24;
                const midX = b.deflectStartX + (target.x - b.deflectStartX) * t;
                const midY = b.deflectStartY + (target.y - b.deflectStartY) * t;
                const outX = midX - WHEEL_CX;
                const outY = midY - WHEEL_CY;
                const outD = Math.hypot(outX, outY) || 1;
                b.x = midX + (outX / outD) * arcLift;
                b.y = midY + (outY / outD) * arcLift;
                if (b.deflectT >= 1) {
                    b.state = 'wheel_ride';
                    b.bucketIdx = b.targetBucketIdx;
                    b.wheelTravelRad = 0;
                    const sameOpen = engine.balls.filter(o => o.state === 'wheel_ride' && o.bucketIdx === b.bucketIdx && o.id !== b.id).length;
                    b.bucketLocalOffset = Math.min(18, sameOpen * 9 - 4);
                }
            } else if (b.state === 'wheel_trapped') {
                // 滞留封死格中随水车转动（红锁封口永不倾倒）
                const pos = bucketCenterPos(b.bucketIdx, -3, 0);
                b.x = pos.x;
                b.y = pos.y;
            } else if (b.state === 'wheel_ride') {
                // 绿金通道格顺时针抬升至顶部倾倒口（1:30–2:00 点钟，ang ∈ [1.66π, 1.96π]）
                b.wheelTravelRad += deltaWheelAng;
                const pos = bucketCenterPos(b.bucketIdx, b.bucketLocalOffset, 0);
                b.x = pos.x;
                b.y = pos.y;
                if (b.wheelTravelRad >= 0.35 && pos.ang >= Math.PI * 1.66 && pos.ang <= Math.PI * 1.96) {
                    b.state = 'wheel_to_pinboard';
                    b.chuteT = 0;
                    b.chuteDur = 0.42 + rng() * 0.08;
                    b.chuteStartX = b.x;
                    b.chuteStartY = b.y;
                    engine.waterwheelSurvivors.push(b);
                    if (engine.phase === 'waterwheel') {
                        // 只要全部弹珠离开摇盅或已有存活珠进入第 3 层，镜头可平滑跟拍至第 3 层
                        if (engine.releasedFromShaker >= engine.candidateCount && !engine.balls.some(o => o.state === 'wheel_ride' || o.state === 'chute_to_wheel' || o.state === 'wheel_deflect')) {
                            engine.phase = 'pinboard';
                        }
                    }
                    if (emitEffects) audio.playGachaPinTick(1, 3);
                }
            } else if (b.state === 'wheel_to_pinboard') {
                b.chuteT += clampedDt / b.chuteDur;
                const t = Math.min(1, b.chuteT);
                const pt = quadBezierPoint(
                    { x: b.chuteStartX ?? dumpStartPos.x, y: b.chuteStartY ?? dumpStartPos.y },
                    dumpMidPos,
                    dumpEndPos,
                    t
                );
                b.x = pt.x;
                b.y = pt.y;
                if (b.chuteT >= 1) {
                    // 经对称中心导流嘴落入第 3 层 5 行终审钉盘（零左右偏置，保证理论 50% 通过率）
                    b.state = 'pinboard';
                    b.x = CX + (rng() - 0.5) * 30;
                    b.y = PIN_ENTRY_Y + 2;
                    b.vx = (rng() - 0.5) * 52;
                    b.vy = 54 + rng() * 24;
                    b.stallTimer = 0;
                    if (engine.phase === 'waterwheel' && engine.releasedFromShaker >= engine.candidateCount) {
                        engine.phase = 'pinboard';
                    }
                }
            }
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
                                    emitFloatingTag(slotCenterX, SLOT_FLOOR_Y - 18, '✦ 出货!', '#6ee7b7');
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
        pinboardWins: engine.pinboardWins.map(b => ({ type: b.type, miracle: b.miracle, name: b.name, slotIdx: b.pinSlotIdx })),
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
            : ((engine.phase === 'waterwheel' && engine.pinboardWins.length === 0 && engine.pinboardMisses.length === 0 && !engine.balls.some(b => b.state === 'pinboard')) ? 2 : 3);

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
                : (tier === 'miracle' ? '✦ 奇迹' : (tier === 'ultra' ? '✦ 超凡' : (tier === 'rare' ? '✦ 稀有' : `#${idx + 1}`)));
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

        const movingPin = engine.balls.filter(b => b.state === 'pinboard' || b.state === 'wheel_to_pinboard');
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

        // 0. 像素暗黑炼金纵向黑曜石背板 + 古铜铆钉框
        const bgGrad = ctx.createLinearGradient(0, 0, 0, TRACK_H);
        bgGrad.addColorStop(0, '#0e121c');
        bgGrad.addColorStop(0.5, '#0a0d15');
        bgGrad.addColorStop(1, '#07090f');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(8, 6, TRACK_W - 16, TRACK_H - 12);

        // 像素锻铁与古铜双层硬边外框 + 四角铆钉
        ctx.strokeStyle = '#6e5529';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(10, 8, TRACK_W - 20, TRACK_H - 16);
        ctx.strokeStyle = '#252c3b';
        ctx.lineWidth = 1;
        ctx.strokeRect(14, 12, TRACK_W - 28, TRACK_H - 24);
        const rivets = [
            [15, 13], [TRACK_W - 19, 13],
            [15, TRACK_H - 17], [TRACK_W - 19, TRACK_H - 17],
        ];
        ctx.fillStyle = '#d4a644';
        for (const [rx, ry] of rivets) ctx.fillRect(rx, ry, 4, 4);

        // 区域像素铁牌标头（延后至滑道绘制完再绘制，避免被管道遮字；按文本宽自适应防贴边）
        const drawZoneBanner = (y, label, accent) => {
            ctx.save();
            ctx.font = '800 10px "Fusion Pixel", "Microsoft YaHei", monospace';
            const measured = Math.ceil(ctx.measureText(label).width);
            const bw = Math.min(TRACK_W - 28, Math.max(224, measured + 26));
            const bh = 18;
            const bx = CX - bw * 0.5;
            const by = y - bh * 0.5;
            ctx.fillStyle = '#0c0f18';
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.6;
            ctx.strokeRect(bx, by, bw, bh);
            // 左右古铜像素角钉
            ctx.fillStyle = accent;
            ctx.fillRect(bx + 3, by + 3, 3, 3);
            ctx.fillRect(bx + bw - 6, by + 3, 3, 3);
            ctx.fillStyle = '#f0e8d4';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, CX, y + 0.5);
            ctx.restore();
        };

        // ── STAGE 1: 六合彩 40 球圆形混汞摇球釜 + 10 槽齐备候审轨 ──
        ctx.save();
        // 外环暗铁与古铜刻度圈
        ctx.fillStyle = '#070a12';
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R + 5, 0, Math.PI * 2);
        ctx.fill();

        const drumBg = ctx.createRadialGradient(DRUM_CX - 16, DRUM_CY - 18, 6, DRUM_CX, DRUM_CY, DRUM_R);
        drumBg.addColorStop(0, '#1c2536');
        drumBg.addColorStop(0.68, '#0d121d');
        drumBg.addColorStop(1, '#06080e');
        ctx.fillStyle = drumBg;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R, 0, Math.PI * 2);
        ctx.fill();

        // 旋转双叶黄铜搅拌桨（六合彩摇球机械特征）
        ctx.save();
        ctx.translate(DRUM_CX, DRUM_CY);
        ctx.rotate(engine.drumAngle);
        ctx.strokeStyle = 'rgba(212, 166, 68, 0.72)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-(DRUM_R - 7), 0);
        ctx.lineTo(DRUM_R - 7, 0);
        ctx.stroke();
        // 桨叶端钩（兜球翻滚）
        ctx.fillStyle = '#d4a644';
        ctx.fillRect(-(DRUM_R - 7), -6, 6, 12);
        ctx.fillRect(DRUM_R - 13, -6, 6, 12);
        ctx.restore();

        // 釜内 40→30 颗物理弹珠（已摇出的标 drawn=true 即离开球釜，肉眼可见数量递减）
        for (const db of engine.drumBalls) {
            if (db.drawn) continue;
            const tier = getGachaMarbleRarityTier(db);
            if (tier !== 'common') {
                ctx.save();
                ctx.strokeStyle = tier === 'miracle' ? '#fde047' : '#d4a644';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(db.x, db.y, db.r + 1.4, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            drawCompositeAmmo(ctx, db.recipe, {
                x: db.x,
                y: db.y,
                radius: db.r,
                angle: Math.atan2(db.vy || 1, db.vx || 0),
                time: ts / 1000,
                animated: false,
            });
        }

        // 釜心黄铜轴承 + 琉璃外框
        ctx.fillStyle = '#181d25';
        ctx.strokeStyle = '#d4a644';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#c49a45';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R, 0, Math.PI * 2);
        ctx.stroke();

        // 釜外 8 颗黄铜定位铆钉
        ctx.fillStyle = '#f4c856';
        for (let k = 0; k < 8; k++) {
            const a = (Math.PI * 2 * k) / 8;
            ctx.fillRect(DRUM_CX + Math.cos(a) * (DRUM_R + 3) - 1.5, DRUM_CY + Math.sin(a) * (DRUM_R + 3) - 1.5, 3, 3);
        }

        // 釜玻璃高光弧线
        ctx.strokeStyle = 'rgba(240, 232, 212, 0.22)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 5, Math.PI * 1.12, Math.PI * 1.44);
        ctx.stroke();

        // 釜体左右两侧状态读数（清晰表明 40 球摇 10 颗）
        const remainDrum = engine.drumBalls.filter(db => !db.drawn).length;
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '800 9.5px "Fusion Pixel", "Microsoft YaHei", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`釜内余珠`, 20, DRUM_CY - 10);
        ctx.fillStyle = '#f4c856';
        ctx.font = '900 12px "Fusion Pixel", monospace';
        ctx.fillText(`${remainDrum}/${engine.drumTotalCount}`, 20, DRUM_CY + 6);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '800 9.5px "Fusion Pixel", "Microsoft YaHei", monospace';
        ctx.fillText(`已摇候审`, TRACK_W - 20, DRUM_CY - 10);
        ctx.fillStyle = engine.rackedCount >= engine.candidateCount ? '#4ec796' : '#f4c856';
        ctx.font = '900 12px "Fusion Pixel", monospace';
        ctx.fillText(`${engine.rackedCount}/${engine.candidateCount}`, TRACK_W - 20, DRUM_CY + 6);

        // 底部黄铜出珠喉管（连接圆釜底口 → 候审轨）
        ctx.fillStyle = '#242b3a';
        ctx.fillRect(DRUM_CX - 10, DRUM_CY + DRUM_R - 1, 20, RACK_TOP - (DRUM_CY + DRUM_R) + 3);
        ctx.strokeStyle = '#d4a644';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(DRUM_CX - 10, DRUM_CY + DRUM_R - 1, 20, RACK_TOP - (DRUM_CY + DRUM_R) + 3);

        // ── 10 槽齐备候审轨（Holding Rack — 出齐了才开闸放行！）──
        const isRackFull = engine.rackedCount >= engine.candidateCount;
        ctx.fillStyle = '#0c0f18';
        ctx.fillRect(RACK_LEFT, RACK_TOP, RACK_RIGHT - RACK_LEFT, RACK_BOTTOM - RACK_TOP);
        ctx.strokeStyle = isRackFull ? '#4ec796' : '#a6823c';
        ctx.lineWidth = 2;
        ctx.strokeRect(RACK_LEFT, RACK_TOP, RACK_RIGHT - RACK_LEFT, RACK_BOTTOM - RACK_TOP);

        // N 个候审槽位刻痕
        for (let i = 0; i < engine.candidateCount; i++) {
            const sx = engine.balls[i]?.rackTargetX ?? CX;
            ctx.strokeStyle = i < engine.rackedCount ? 'rgba(212, 166, 68, 0.55)' : 'rgba(100, 116, 139, 0.35)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx, RACK_Y, Math.max(5.5, (engine.balls[0]?.r || 7) + 1), 0, Math.PI * 2);
            ctx.stroke();
        }

        // 候审轨右下角齐备状态徽标
        ctx.fillStyle = isRackFull ? '#6ee7b7' : '#e6c068';
        ctx.font = '800 8.5px "Fusion Pixel", "Microsoft YaHei", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
            engine.gateReleased
                ? '▼ 总闸已开 · 依次放行入分馏轮'
                : (isRackFull ? `✦ ${engine.candidateCount}/${engine.candidateCount} 齐备 · 即将开闸！` : `🔒 集齐 ${engine.candidateCount} 颗后统一开闸放行 (${engine.rackedCount}/${engine.candidateCount})`),
            CX,
            RACK_TOP + 6.5
        );

        // 底部双扇黄铜放行总闸（未齐备前始终闭锁！）
        const slide = engine.gateOpenAnim * SHAKER_GATE_HALF_W;
        ctx.fillStyle = engine.gateOpenAnim > 0.25 ? '#4ec796' : '#d4a644';
        ctx.fillRect(CX - SHAKER_GATE_HALF_W - slide, SHAKER_BOTTOM - 3, SHAKER_GATE_HALF_W, 6);
        ctx.fillRect(CX + slide, SHAKER_BOTTOM - 3, SHAKER_GATE_HALF_W, 6);
        ctx.restore();

        // 进料滑道（Stage 1 候审轨底闸 -> Stage 2 左侧 9 点钟进料口）
        ctx.save();
        ctx.strokeStyle = 'rgba(180, 126, 42, 0.72)';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(CX, SHAKER_BOTTOM + 2);
        ctx.quadraticCurveTo(48, 276, WHEEL_CX - BUCKET_MID_R - 4, WHEEL_CY + 2);
        ctx.stroke();
        ctx.strokeStyle = '#090c14';
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.restore();

        // 出料滑道（Stage 2 右上倾注口 -> Stage 3 中心入口）
        ctx.save();
        ctx.strokeStyle = 'rgba(61, 140, 112, 0.65)';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(WHEEL_CX + BUCKET_MID_R * 0.72, WHEEL_CY - BUCKET_MID_R * 0.69);
        ctx.quadraticCurveTo(WHEEL_CX + WHEEL_R + 24, WHEEL_CY + 66, CX, PIN_ENTRY_Y);
        ctx.stroke();
        ctx.strokeStyle = '#071214';
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.restore();

        // 三段像素铁牌标头（绘制在滑道之上，彻底杜绝管道压字！）
        drawZoneBanner(20, `STAGE 1 · 混汞摇球釜（40珠摇${candidateCount} · 齐备放行）`, '#d4a644');
        drawZoneBanner(242, 'STAGE 2 · 十二曜黄铜分馏轮（6通6滞）', '#4ec796');
        drawZoneBanner(534, 'STAGE 3 · 秘银裁定钉盘（~50%出货）', '#60a5fa');

        // ── STAGE 2: 12 格旋转黄铜水车 ──
        ctx.save();
        ctx.translate(WHEEL_CX, WHEEL_CY);

        // 水车背板暗盘
        ctx.fillStyle = '#070d1c';
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R + 5, 0, Math.PI * 2);
        ctx.fill();

        // 12 个均布扇形格
        for (const bk of engine.wheelBuckets) {
            const a0 = engine.wheelAngle + bk.idx * SECTOR_ANG;
            const a1 = a0 + SECTOR_ANG;
            const aMid = (a0 + a1) * 0.5;
            const isOpen = bk.kind === 'open';

            ctx.beginPath();
            ctx.arc(0, 0, WHEEL_R - 2, a0 + 0.03, a1 - 0.03);
            ctx.arc(0, 0, WHEEL_HUB_R + 2, a1 - 0.03, a0 + 0.03, true);
            ctx.closePath();

            if (isOpen) {
                ctx.fillStyle = 'rgba(16, 185, 129, 0.30)';
                ctx.strokeStyle = '#34d399';
            } else if (bk.locked) {
                const pulse = bk.lockFlash > 0 ? 0.45 + bk.lockFlash * 0.4 : 0.45;
                ctx.fillStyle = `rgba(185, 28, 28, ${pulse.toFixed(2)})`;
                ctx.strokeStyle = bk.deflectFlash > 0 ? '#fde047' : '#ef4444';
            } else {
                ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
                ctx.strokeStyle = '#64748b';
            }
            ctx.lineWidth = bk.deflectFlash > 0 ? 2.6 : 1.5;
            ctx.fill();
            ctx.stroke();

            // 格口状态符号（通行箭头 / 死格红锁）
            const iconR = WHEEL_R - 14;
            const ix = Math.cos(aMid) * iconR;
            const iy = Math.sin(aMid) * iconR;
            ctx.fillStyle = isOpen ? '#6ee7b7' : (bk.locked ? '#fecaca' : '#94a3b8');
            ctx.font = '900 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(isOpen ? '✓' : (bk.locked ? '🔒' : '✕'), ix, iy);

            // 暗铁死格封堵后的外沿挡块（直观体现后续弹珠会被顶滑走）
            if (!isOpen && bk.locked) {
                ctx.strokeStyle = '#fca5a5';
                ctx.lineWidth = 3.2;
                ctx.beginPath();
                ctx.arc(0, 0, WHEEL_R - 1, a0 + 0.08, a1 - 0.08);
                ctx.stroke();
            }
        }

        // 黄铜外轮缘与 12 条辐条
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2);
        ctx.stroke();

        for (let k = 0; k < ARCADE_WATERWHEEL_SLOTS; k++) {
            const a = engine.wheelAngle + k * SECTOR_ANG;
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * WHEEL_HUB_R, Math.sin(a) * WHEEL_HUB_R);
            ctx.lineTo(Math.cos(a) * WHEEL_R, Math.sin(a) * WHEEL_R);
            ctx.stroke();
        }

        // 中心黄铜轮毂 + 实时统计
        const hubGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, WHEEL_HUB_R);
        hubGrad.addColorStop(0, '#334155');
        hubGrad.addColorStop(1, '#0f172a');
        ctx.fillStyle = hubGrad;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_HUB_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fef3c7';
        ctx.font = '900 10px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`通 ${engine.waterwheelSurvivors.length}`, 0, -9);
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(`堵 ${engine.waterwheelTrapped.length}/6`, 0, 8);

        ctx.restore();

        // 顶部右侧倾注口标识
        ctx.save();
        ctx.fillStyle = '#4ec796';
        ctx.font = '800 9.5px "Fusion Pixel", "Microsoft YaHei", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('↘ 秘银倾注口', WHEEL_CX + WHEEL_R * 0.62, WHEEL_CY - WHEEL_R * 0.88);
        ctx.restore();

        // ── STAGE 3: 秘银裁定钉盘与 8 个交错收口槽 ──
        ctx.save();
        ctx.fillStyle = '#0a0d16';
        ctx.strokeStyle = '#4a6b8a';
        ctx.lineWidth = 2;
        ctx.fillRect(BOARD_LEFT, PIN_ENTRY_Y - 12, BOARD_W, SLOT_FLOOR_Y - PIN_ENTRY_Y + 26);
        ctx.strokeRect(BOARD_LEFT, PIN_ENTRY_Y - 12, BOARD_W, SLOT_FLOOR_Y - PIN_ENTRY_Y + 26);

        // 中心导流入口嘴
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(CX - 22, PIN_ENTRY_Y - 14);
        ctx.lineTo(CX + 22, PIN_ENTRY_Y - 14);
        ctx.lineTo(CX + 14, PIN_ENTRY_Y - 2);
        ctx.lineTo(CX - 14, PIN_ENTRY_Y - 2);
        ctx.closePath();
        ctx.fill();

        // 5 行物理钉子
        for (const peg of engine.pegs) {
            ctx.fillStyle = peg.hitFlash > 0.05 ? '#fde047' : '#cbd5e1';
            ctx.strokeStyle = peg.hitFlash > 0.05 ? '#fbbf24' : '#475569';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(peg.x, peg.y, peg.r + peg.hitFlash * 1.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }

        // 底部 8 格交错收口槽（4 绿金开放式「出货」漏口 + 4 暗灰封闭「落空」死槽）
        for (let i = 0; i < ARCADE_PINBOARD_SLOTS; i++) {
            const x = BOARD_LEFT + i * SLOT_W;
            const isWin = PINBOARD_SLOTS[i] === 'win';
            const pulse = engine.slotPulse[i] || 0;

            if (isWin) {
                // 绿金开放式出货滑道：底部真正打开直通下方托盘，不再封死！
                const chuteG = ctx.createLinearGradient(0, SLOT_DIV_TOP_Y, 0, SLOT_FLOOR_Y + 14);
                chuteG.addColorStop(0, `rgba(16, 185, 129, ${(0.34 + pulse * 0.44).toFixed(2)})`);
                chuteG.addColorStop(1, `rgba(5, 150, 105, ${(0.12 + pulse * 0.34).toFixed(2)})`);
                ctx.fillStyle = chuteG;
                ctx.fillRect(x + 2, SLOT_DIV_TOP_Y, SLOT_W - 4, SLOT_FLOOR_Y - SLOT_DIV_TOP_Y + 12);

                // 仅画左右两侧导轨，底部保持真正放开！
                ctx.strokeStyle = '#34d399';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(x + 2, SLOT_FLOOR_Y + 12);
                ctx.lineTo(x + 2, SLOT_DIV_TOP_Y);
                ctx.moveTo(x + SLOT_W - 2, SLOT_DIV_TOP_Y);
                ctx.lineTo(x + SLOT_W - 2, SLOT_FLOOR_Y + 12);
                ctx.stroke();

                // 开放漏口向下导引微箭头
                const arrowShift = ((ts * 0.025) % 6);
                ctx.strokeStyle = 'rgba(110, 231, 183, 0.85)';
                ctx.lineWidth = 1.6;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(x + SLOT_W * 0.5 - 5, SLOT_FLOOR_Y - 8 + arrowShift);
                ctx.lineTo(x + SLOT_W * 0.5, SLOT_FLOOR_Y - 3 + arrowShift);
                ctx.lineTo(x + SLOT_W * 0.5 + 5, SLOT_FLOOR_Y - 8 + arrowShift);
                ctx.stroke();

                ctx.fillStyle = '#ecfdf5';
                ctx.font = '900 10.5px "Microsoft YaHei", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('出货↓', x + SLOT_W * 0.5, SLOT_DIV_TOP_Y + 14);
            } else {
                // 暗灰封闭落空槽（底部实板封堵）
                ctx.fillStyle = `rgba(51, 65, 85, ${(0.48 + pulse * 0.25).toFixed(2)})`;
                ctx.fillRect(x + 2, SLOT_DIV_TOP_Y, SLOT_W - 4, SLOT_FLOOR_Y - SLOT_DIV_TOP_Y);

                ctx.strokeStyle = '#64748b';
                ctx.lineWidth = 1.2;
                ctx.strokeRect(x + 2, SLOT_DIV_TOP_Y, SLOT_W - 4, SLOT_FLOOR_Y - SLOT_DIV_TOP_Y);

                ctx.fillStyle = '#475569';
                ctx.fillRect(x + 2, SLOT_FLOOR_Y - 3, SLOT_W - 4, 4);

                ctx.fillStyle = '#94a3b8';
                ctx.font = '900 10.5px "Microsoft YaHei", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('落空', x + SLOT_W * 0.5, SLOT_FLOOR_Y + 8);
            }
        }

        // 7 道隔板立柱与圆顶帽
        for (const div of engine.dividers) {
            ctx.fillStyle = '#fbbf24';
            ctx.fillRect(div.x - div.halfThick, div.topY, div.halfThick * 2, div.bottomY - div.topY);
            ctx.beginPath();
            ctx.arc(div.x, div.topY, div.halfThick + 0.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // ── 绘制全部已析出或运行中的候选物理弹珠（尚在釜内的已由 40 球釜渲染，已从出货口飞落的不再滞留槽内）──
        for (const b of engine.balls) {
            if (b.state === 'in_drum') continue;
            if (b.state === 'won' && b.droppedOutOfChute) continue;
            const bx = b.x;
            const by = b.y;
            const dimmed = b.state === 'wheel_trapped' || b.state === 'missed';
            const tier = getGachaMarbleRarityTier(b);
            const isHighRare = tier !== 'common';

            ctx.save();
            if (dimmed) ctx.globalAlpha = 0.58;
            if (isHighRare && !dimmed) {
                const pulse = 0.58 + 0.42 * Math.sin(ts * (tier === 'miracle' ? 0.013 : 0.009) + b.id);
                ctx.save();
                ctx.strokeStyle = tier === 'miracle'
                    ? `rgba(253, 224, 71, ${pulse.toFixed(2)})`
                    : (tier === 'ultra'
                        ? `rgba(251, 191, 36, ${(pulse * 0.88).toFixed(2)})`
                        : `rgba(253, 230, 138, ${(pulse * 0.72).toFixed(2)})`);
                ctx.shadowColor = '#fde047';
                ctx.shadowBlur = tier === 'miracle' ? 14 : (tier === 'ultra' ? 10 : 7);
                ctx.lineWidth = tier === 'miracle' ? 2.5 : 1.9;
                ctx.beginPath();
                ctx.arc(bx, by, b.r + (tier === 'miracle' ? 2.8 : 2.1), 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            drawCompositeAmmo(ctx, b.recipe, {
                x: bx,
                y: by,
                radius: b.r,
                angle: Math.atan2(b.vy || 1, b.vx || 0),
                time: ts / 1000,
                animated: isHighRare,
            });
            ctx.restore();
        }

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

            // 4) 将焦点高稀有度弹珠放大 1.24× 置顶重绘，立于金光最前景
            if (ballStillVisible) {
                ctx.save();
                ctx.shadowColor = '#fde047';
                ctx.shadowBlur = 18;
                drawCompositeAmmo(ctx, spotBall.recipe, {
                    x: sx,
                    y: sy,
                    radius: spotBall.r * (1 + 0.24 * spotEnv),
                    angle: Math.atan2(spotBall.vy || 1, spotBall.vx || 0),
                    time: ts / 1000,
                    animated: true,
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
