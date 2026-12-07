/**
 * src/render/marble_craft_renderer.js — [Ver 14.1] 全站唯一共享「5 档金属立体弹珠渲染器 + 品阶/自带层数事实源」
 *
 * 严格遵循统一暗黑炼金金属质感规范：
 *  - 世界坐标系光照绝对锁定：左上主高光、菲涅耳反光、右下暗部明暗交界与接触投影 100% 不随球自转；
 *  - 仅内部属性纹理、元素核芯、超凡棱镜刻面随 `rot` 物理滚转；
 *  - 5 档辨识度极强的金属外环与高光工艺：
 *      1) common       (普通 · 1层) ：磨砂锻铁 / 铅锡暗银金属环 + 柔和单高光
 *      2) rare         (稀有 · 2层) ：冷光抛光秘银 / 精钢斜切环 + 锐利亮边
 *      3) epic         (史诗 · 3层) ：淬火鎏紫秘金环 + 双点镜面反光 + 紫金微光晕
 *      4) legendary    (传说 · 4层) ：锻造皇室赤金 / 古铜雕花环 + 十字星芒高光 + 暖金光环
 *      5) transcendent (超凡 · 5层) ：星界暗金虹彩核 + 旋转棱镜内刻面 + 双层星辉边光
 */

export const MARBLE_TIER_ORDER = Object.freeze([
    'common',
    'rare',
    'epic',
    'legendary',
    'transcendent',
]);

export const MARBLE_TIER_SPEC = Object.freeze({
    common: Object.freeze({
        id: 'common',
        rank: 0,
        label: '普通',
        defaultStacks: 1,
        ringStops: Object.freeze(['#9aa6b5', '#556070', '#252c38', '#0e131b']),
        ringRim: '#cbd5e1',
        bevelHi: 'rgba(226, 232, 240, 0.44)',
        outerInk: '#090c14',
        glowColor: null,
        badgeColor: '#94a3b8',
    }),
    rare: Object.freeze({
        id: 'rare',
        rank: 1,
        label: '稀有',
        defaultStacks: 2,
        ringStops: Object.freeze(['#f0f9ff', '#93c5fd', '#3b82f6', '#1e3a8a']),
        ringRim: '#e0f2fe',
        bevelHi: 'rgba(224, 242, 254, 0.85)',
        outerInk: '#071124',
        glowColor: 'rgba(96, 165, 250, 0.42)',
        badgeColor: '#60a5fa',
    }),
    epic: Object.freeze({
        id: 'epic',
        rank: 2,
        label: '史诗',
        defaultStacks: 3,
        ringStops: Object.freeze(['#fae8ff', '#c084fc', '#7e22ce', '#3b0764']),
        ringRim: '#f5d0fe',
        accentGold: '#f5d06e',
        bevelHi: 'rgba(245, 208, 110, 0.86)',
        outerInk: '#170728',
        glowColor: 'rgba(192, 132, 252, 0.56)',
        badgeColor: '#c084fc',
    }),
    legendary: Object.freeze({
        id: 'legendary',
        rank: 3,
        label: '传说',
        defaultStacks: 4,
        ringStops: Object.freeze(['#fffbeb', '#fcd34d', '#d97706', '#78350f']),
        ringRim: '#fef08a',
        accentCrimson: '#dc2626',
        bevelHi: 'rgba(255, 251, 235, 0.94)',
        outerInk: '#210e04',
        glowColor: 'rgba(251, 191, 36, 0.70)',
        badgeColor: '#fbbf24',
    }),
    transcendent: Object.freeze({
        id: 'transcendent',
        rank: 4,
        label: '超凡',
        defaultStacks: 5,
        ringStops: Object.freeze(['#fffbeb', '#fde047', '#f472b6', '#38bdf8', '#2e1065']),
        ringRim: '#ffffff',
        accentCyan: '#67e8f9',
        accentGold: '#fde047',
        bevelHi: 'rgba(255, 255, 255, 0.98)',
        outerInk: '#16092b',
        glowColor: 'rgba(253, 224, 71, 0.85)',
        badgeColor: '#fde047',
    }),
});

/**
 * 全站零撞色弹珠色盘（严格对齐 damage=赤红, pierce=穿甲紫, cryo=寒冰青, bounce=弹力粉, lightning=雷霆黄）
 */
export const MARBLE_VISUAL_PALETTE = Object.freeze({
    white:       { lit: '#f8fafc', mid: '#94a3b8', deep: '#334155', rim: '#e2e8f0', core: '#ffffff', accent: '#cbd5e1' },
    normal:      { lit: '#f8fafc', mid: '#94a3b8', deep: '#334155', rim: '#e2e8f0', core: '#ffffff', accent: '#cbd5e1' },
    damage:      { lit: '#fca5a5', mid: '#dc2626', deep: '#5c0b0b', rim: '#f87171', core: '#fef2f2', accent: '#ef4444' },
    bounce:      { lit: '#fbcfe8', mid: '#ec4899', deep: '#701a4a', rim: '#f9a8d4', core: '#fff1f2', accent: '#f472b6' },
    pierce:      { lit: '#e9d5ff', mid: '#9333ea', deep: '#3b0764', rim: '#c084fc', core: '#faf5ff', accent: '#a855f7' },
    pyro:        { lit: '#fed7aa', mid: '#ea580c', deep: '#6c1a09', rim: '#fb923c', core: '#fef08a', accent: '#fb923c' },
    cryo:        { lit: '#cffafe', mid: '#06b6d4', deep: '#0c4a6e', rim: '#67e8f9', core: '#ecfeff', accent: '#67e8f9' },
    lightning:   { lit: '#fef9c3', mid: '#eab308', deep: '#713f12', rim: '#fde047', core: '#ffffff', accent: '#facc15' },
    venom:       { lit: '#bbf7d0', mid: '#16a34a', deep: '#052e16', rim: '#4ade80', core: '#dcfce7', accent: '#4ade80' },
    scatter:     { lit: '#fde68a', mid: '#d97706', deep: '#612c06', rim: '#fbbf24', core: '#fffbeb', accent: '#f59e0b' },
    laser:       { lit: '#e0f2fe', mid: '#0284c7', deep: '#0c2d52', rim: '#7dd3fc', core: '#ffffff', accent: '#38bdf8' },
    explosive:   { lit: '#fdba74', mid: '#9a3412', deep: '#240b06', rim: '#fb923c', core: '#fef08a', accent: '#f97316' },
    echo:        { lit: '#f1f5f9', mid: '#64748b', deep: '#1e293b', rim: '#cbd5e1', core: '#ffffff', accent: '#94a3b8' },
    resonance:   { lit: '#fef3c7', mid: '#d97706', deep: '#451a03', rim: '#fde68a', core: '#fffbeb', accent: '#fbbf24' },
    overcharge:  { lit: '#e0f2fe', mid: '#3b82f6', deep: '#172554', rim: '#7dd3fc', core: '#f0f9ff', accent: '#60a5fa' },
    wind:        { lit: '#ccfbf1', mid: '#14b8a6', deep: '#064e3b', rim: '#5eead4', core: '#f0fdfa', accent: '#2dd4bf' },
    flying_sword:{ lit: '#e0f2fe', mid: '#0ea5e9', deep: '#0c2d48', rim: '#bae6fd', core: '#ffffff', accent: '#7dd3fc' },
    rainbow:     { lit: '#fef3c7', mid: '#c084fc', deep: '#312e81', rim: '#fde68a', core: '#ffffff', accent: '#f472b6' },
    matryoshka:  { lit: '#f5d0fe', mid: '#a21caf', deep: '#4a044e', rim: '#f0abfc', core: '#fdf4ff', accent: '#d946ef' },
    miracle:     { lit: '#fffbeb', mid: '#f59e0b', deep: '#451a03', rim: '#fde047', core: '#ffffff', accent: '#fde047' },
});

/**
 * 全弹珠默认品阶与自带初始层数表（1–5 档标准映射）
 * - common       (1 层): white(纯白胚不加元素), damage, bounce
 * - rare         (2 层): pyro, cryo, lightning, venom
 * - epic         (3 层): explosive, echo, resonance, overcharge, wind, flying_sword
 * - legendary    (4 层): laser, rainbow, matryoshka, pierce, scatter
 * - transcendent (5 层): miracle 或显式超凡精炼/升阶弹珠
 */
export const MARBLE_DEFAULT_PROFILE_BY_TYPE = Object.freeze({
    white:        Object.freeze({ rarity: 'common',       innateStacks: 1 }),
    normal:       Object.freeze({ rarity: 'common',       innateStacks: 1 }),
    damage:       Object.freeze({ rarity: 'common',       innateStacks: 1 }),
    bounce:       Object.freeze({ rarity: 'common',       innateStacks: 1 }),
    pyro:         Object.freeze({ rarity: 'rare',         innateStacks: 2 }),
    cryo:         Object.freeze({ rarity: 'rare',         innateStacks: 2 }),
    lightning:    Object.freeze({ rarity: 'rare',         innateStacks: 2 }),
    venom:        Object.freeze({ rarity: 'rare',         innateStacks: 2 }),
    explosive:    Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    echo:         Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    resonance:    Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    overcharge:   Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    wind:         Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    flying_sword: Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    pierce:       Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    scatter:      Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    laser:        Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    rainbow:      Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    matryoshka:   Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    miracle:      Object.freeze({ rarity: 'transcendent', innateStacks: 5 }),
});

const TIER_ALIAS_MAP = Object.freeze({
    common: 'common',
    normal: 'common',
    rare: 'rare',
    epic: 'epic',
    ultra: 'legendary',
    legendary: 'legendary',
    miracle: 'transcendent',
    mythic: 'transcendent',
    transcendent: 'transcendent',
});

export function normalizeMarbleTier(raw) {
    if (typeof raw !== 'string') return null;
    const key = raw.trim().toLowerCase();
    return TIER_ALIAS_MAP[key] || null;
}

function _hasActiveRefinedForm(obj) {
    const forms = obj?._refine?.forms;
    if (!forms || typeof forms !== 'object') return false;
    for (const v of Object.values(forms)) {
        const rank = typeof v === 'number' ? v : Number(v?.rank);
        if (Number.isFinite(rank) && rank > 0) return true;
    }
    return false;
}

/**
 * 统一解析任意弹珠定义、下落弹珠、抽奖球或编译子弹配方对应的 5 档金属品阶
 * @param {object|string|null} marbleOrRecipe
 * @returns {'common' | 'rare' | 'epic' | 'legendary' | 'transcendent'}
 */
export function resolveMarbleTier(marbleOrRecipe) {
    if (!marbleOrRecipe) return 'common';
    if (typeof marbleOrRecipe === 'string') {
        const direct = normalizeMarbleTier(marbleOrRecipe);
        if (direct) return direct;
        return MARBLE_DEFAULT_PROFILE_BY_TYPE[marbleOrRecipe]?.rarity || 'common';
    }
    if (typeof marbleOrRecipe !== 'object') return 'common';

    // 若传入 DropBall，则先读取其 def 与会话信息
    const base = marbleOrRecipe.def && typeof marbleOrRecipe.def === 'object'
        ? marbleOrRecipe.def
        : marbleOrRecipe;

    // 1. 显式奇迹 / 超凡精炼 / 显式品阶优先
    if (
        marbleOrRecipe.miracle
        || base.miracle
        || marbleOrRecipe._isMiracle
        || base._isMiracle
        || marbleOrRecipe.isTranscendent
        || base.isTranscendent
        || _hasActiveRefinedForm(marbleOrRecipe)
        || _hasActiveRefinedForm(base)
    ) {
        return 'transcendent';
    }

    const explicit = normalizeMarbleTier(
        marbleOrRecipe.tier
        || marbleOrRecipe.rarity
        || marbleOrRecipe._marbleRarity
        || base.tier
        || base.rarity
        || base._marbleRarity
    );
    if (explicit) return explicit;

    // 2. 依据自带层数推断
    const innate = Number(marbleOrRecipe.innateStacks ?? marbleOrRecipe._innateStacks ?? base.innateStacks ?? base._innateStacks);
    if (Number.isFinite(innate) && innate >= 5) return 'transcendent';
    if (Number.isFinite(innate) && innate >= 4) return 'legendary';
    if (Number.isFinite(innate) && innate >= 3) return 'epic';
    if (Number.isFinite(innate) && innate >= 2) return 'rare';

    // 3. 依据弹珠类型默认映射
    const rawType = marbleOrRecipe._marbleType || base.type || marbleOrRecipe.type;
    if (rawType && rawType !== 'normal' && MARBLE_DEFAULT_PROFILE_BY_TYPE[rawType]) {
        return MARBLE_DEFAULT_PROFILE_BY_TYPE[rawType].rarity;
    }

    // 4. 纯编译子弹配方（无 _marbleRarity / _marbleType）按属性总强度与特质分级
    const r = marbleOrRecipe;
    const isLaser = !!(r.isLaser || (Number(r.laser) || 0) > 0);
    const multicast = Math.max(0, Math.floor(typeof r.multicast === 'boolean' ? 0 : (Number(r.multicast) || 0)));
    const damageBonus = Math.max(0, (Number(r.damage) || 1) - 1);
    const powerScore = damageBonus
        + (Number(r.pyro) || 0)
        + (Number(r.cryo) || 0)
        + (Number(r.lightning) || 0)
        + (Number(r.venom) || 0)
        + (Number(r.bounce) || 0) * 1.1
        + (Number(r.pierce) || 0) * 1.8
        + (Number(r.scatter) || 0) * 2.0
        + (Number(r.laser) || 0) * 2.2
        + (Number(r.echo) || 0) * 1.5
        + (Number(r.overcharge) || 0) * 1.5
        + (Number(r.wind) || 0) * 1.8
        + (r.explosive ? 3 : 0)
        + (r.isMatryoshka ? 4 : 0)
        + multicast * 3;

    if (powerScore >= 16 || multicast >= 3) return 'transcendent';
    if (isLaser || r.isMatryoshka || r.rainbow || (Number(r.pierce) || 0) >= 3 || (Number(r.scatter) || 0) >= 3 || powerScore >= 9) {
        return 'legendary';
    }
    if (
        r.explosive
        || (Number(r.echo) || 0) > 0
        || (Number(r.overcharge) || 0) > 0
        || (Number(r.wind) || 0) > 0
        || (Number(r.flying_sword) || 0) > 0
        || (Number(r.pierce) || 0) > 0
        || (Number(r.scatter) || 0) > 0
        || powerScore >= 5
    ) {
        return 'epic';
    }
    if (
        (Number(r.pyro) || 0) > 0
        || (Number(r.cryo) || 0) > 0
        || (Number(r.lightning) || 0) > 0
        || (Number(r.venom) || 0) > 0
        || multicast >= 1
        || powerScore >= 2.5
    ) {
        return 'rare';
    }
    return 'common';
}

/**
 * 解析弹珠自带初始属性层数（严格整数 1..5）
 */
export function resolveMarbleInnateStacks(marbleOrType, explicitOpts = null) {
    const optStacks = typeof explicitOpts === 'number'
        ? explicitOpts
        : (explicitOpts && typeof explicitOpts === 'object' ? explicitOpts.innateStacks : undefined);
    if (Number.isFinite(Number(optStacks)) && Number(optStacks) >= 1) {
        return Math.max(1, Math.min(5, Math.floor(Number(optStacks))));
    }
    if (marbleOrType && typeof marbleOrType === 'object' && Number.isFinite(Number(marbleOrType.innateStacks))) {
        return Math.max(1, Math.min(5, Math.floor(Number(marbleOrType.innateStacks))));
    }

    const tierInput = (explicitOpts && typeof explicitOpts === 'object')
        ? {
            ...(typeof marbleOrType === 'object' ? marbleOrType : { type: marbleOrType }),
            ...explicitOpts,
        }
        : marbleOrType;
    const tier = resolveMarbleTier(tierInput);
    const spec = MARBLE_TIER_SPEC[tier] || MARBLE_TIER_SPEC.common;
    return spec.defaultStacks;
}

/**
 * 根据弹珠类型与自带层数（1..5），生成真实计入 calc_compileCollectionToRecipe 的初始 collected 列表。
 * 约束：
 *  - 纯净白胚珠 white/normal 返回 []（仅保持基础伤害，绝不乱加元素）
 *  - laser 在 calc_utils.js 中已自带基础 1 层 laser，故写入 stacks - 1 层 'laser'，最终精确等于 stacks (1..5)
 *  - bounce / pierce / scatter 在 calc_utils.js 中按条目计数 += 1，故逐条写入确保 N 层 100% 实计入配方
 *  - rainbow / matryoshka / explosive / resonance / flying_sword 均严格映射为可编译生效的真实属性层数
 */
export function getMarbleInnateCollected(type, stacks = 1) {
    const t = String(type || 'white');
    if (t === 'white' || t === 'normal') return [];
    const n = Math.max(1, Math.min(5, Math.floor(Number(stacks) || 1)));

    if (t === 'laser') {
        // calc_compileCollectionToRecipe 为 laser 弹珠预置 laser=1，此处补足 n - 1 层使其精确等于 n 层
        return Array.from({ length: Math.max(0, n - 1) }, () => 'laser');
    }
    if (t === 'rainbow') {
        // 棱镜七彩：自带多元棱镜属性（1..5 层依次覆盖 火/冰/雷/弹/穿）
        const prismOrder = ['pyro', 'cryo', 'lightning', 'bounce', 'pierce'];
        return prismOrder.slice(0, n);
    }
    if (t === 'matryoshka') {
        // 嵌套魔偶：除 isMatryoshka 嵌套特质外，自带弹性+增幅+回响层数（1..5 层）
        const nestOrder = ['bounce', 'damage', 'bounce', 'damage', 'echo'];
        return nestOrder.slice(0, n);
    }
    if (t === 'explosive') {
        // 高爆火药：保留 explosive=true 标记，并附带 n - 1 层爆破增伤（总强度 n 层）
        const out = ['explosive'];
        for (let i = 1; i < n; i++) out.push('damage');
        return out;
    }
    if (t === 'resonance') {
        // 共鸣星尘：自带回响 + 增幅组合层数（总计 n 层，全部可被 calc_compileCollectionToRecipe 真实编译）
        const resOrder = ['echo', 'damage', 'echo', 'damage', 'echo'];
        return resOrder.slice(0, n);
    }
    if (t === 'flying_sword') {
        const out = [{ type: 'flying_sword', level: Math.min(3, n) }];
        for (let i = 1; i < n; i++) out.push('pierce');
        return out;
    }

    // 所有直接数值叠加属性：damage / bounce / pierce / scatter / pyro / cryo / lightning / venom / echo / overcharge / wind
    const directTypes = new Set([
        'damage', 'bounce', 'pierce', 'scatter',
        'pyro', 'cryo', 'lightning', 'venom',
        'echo', 'overcharge', 'wind',
    ]);
    if (directTypes.has(t)) {
        return Array.from({ length: n }, () => t);
    }
    return Array.from({ length: n }, () => 'damage');
}

function _safeEllipse(ctx, x, y, rx, ry, rot = 0) {
    if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), rot, 0, Math.PI * 2);
    } else {
        ctx.arc(x, y, Math.max(0.2, (rx + ry) * 0.5), 0, Math.PI * 2);
    }
}

function _resolveVisualType(opts) {
    if (opts.miracle || opts.marble?.miracle || opts.recipe?._isMiracle) {
        const inner = opts.type || opts.marble?.type || opts.recipe?._marbleType;
        if (inner && inner !== 'white' && inner !== 'normal' && MARBLE_VISUAL_PALETTE[inner]) return inner;
        return 'miracle';
    }
    const raw = opts.type
        || opts.marble?.type
        || opts.marble?.def?.type
        || opts.recipe?._marbleType
        || opts.recipe?.type;
    if (raw && raw !== 'normal' && MARBLE_VISUAL_PALETTE[raw]) return raw;

    // 若只有编译配方，按最强主导属性选主色
    const r = opts.recipe || opts.buffs;
    if (r && typeof r === 'object') {
        if (r.isLaser || (Number(r.laser) || 0) > 0) return 'laser';
        if (r.rainbow || r._prismRefined) return 'rainbow';
        if (r.isMatryoshka) return 'matryoshka';
        if (r.flying_sword > 0) return 'flying_sword';
        if (r.wind > 0) return 'wind';
        if (r.explosive) return 'explosive';
        const candidates = [
            ['pyro', Number(r.pyro) || 0],
            ['cryo', Number(r.cryo) || 0],
            ['lightning', Number(r.lightning) || 0],
            ['venom', Number(r.venom) || 0],
            ['pierce', Number(r.pierce) || 0],
            ['scatter', Number(r.scatter) || 0],
            ['bounce', Number(r.bounce) || 0],
            ['overcharge', Number(r.overcharge) || 0],
            ['echo', Number(r.echo) || 0],
            ['damage', Math.max(0, (Number(r.damage) || 1) - 1)],
        ];
        let best = 'white';
        let bestVal = 0;
        for (const [k, v] of candidates) {
            if (v > bestVal) { best = k; bestVal = v; }
        }
        return best;
    }
    return 'white';
}

function _drawFourPointStar(ctx, cx, cy, armLen, waist, color, alpha = 1) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -armLen);
    ctx.lineTo(waist, -waist);
    ctx.lineTo(armLen, 0);
    ctx.lineTo(waist, waist);
    ctx.lineTo(0, armLen);
    ctx.lineTo(-waist, waist);
    ctx.lineTo(-armLen, 0);
    ctx.lineTo(-waist, -waist);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function _drawInteriorEmblem(ctx, type, innerR, pal, tier) {
    const r = innerR;
    if (type === 'white' || type === 'normal') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
        ctx.lineWidth = Math.max(0.95, r * 0.22);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(r * 0.12, 0, r * 0.56, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.36)';
        ctx.lineWidth = Math.max(0.75, r * 0.14);
        ctx.beginPath();
        ctx.arc(-r * 0.14, 0, r * 0.52, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.66)';
        ctx.beginPath();
        ctx.arc(r * 0.26, -r * 0.18, Math.max(0.75, r * 0.15), 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'damage') {
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = Math.max(0.9, r * 0.18);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3 + 0.2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a + 0.32) * r * 0.46, Math.sin(a + 0.32) * r * 0.46);
            ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
            ctx.stroke();
        }
        ctx.fillStyle = '#fef2f2';
        ctx.beginPath();
        ctx.arc(r * 0.10, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'bounce') {
        ctx.strokeStyle = 'rgba(255, 241, 242, 0.86)';
        ctx.lineWidth = Math.max(0.95, r * 0.20);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, -0.78, 0.78);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, Math.PI - 0.78, Math.PI + 0.78);
        ctx.stroke();
    } else if (type === 'pierce') {
        ctx.fillStyle = '#f3e8ff';
        ctx.beginPath();
        ctx.moveTo(r * 0.76, 0);
        ctx.lineTo(-r * 0.18, -r * 0.44);
        ctx.lineTo(-r * 0.52, 0);
        ctx.lineTo(-r * 0.18, r * 0.44);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = Math.max(0.7, r * 0.1);
        ctx.stroke();
    } else if (type === 'pyro') {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(1.0, r * 0.24);
        ctx.lineCap = 'round';
        for (let k = 0; k < 2; k++) {
            const a0 = k * Math.PI;
            ctx.beginPath();
            ctx.arc(Math.cos(a0) * r * 0.16, Math.sin(a0) * r * 0.16, r * 0.48, a0, a0 + Math.PI * 0.72);
            ctx.stroke();
        }
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'cryo') {
        ctx.strokeStyle = 'rgba(236, 254, 255, 0.90)';
        ctx.lineWidth = Math.max(0.85, r * 0.15);
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'lightning') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.0, r * 0.20);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.70, -r * 0.18);
        ctx.lineTo(-r * 0.12, -r * 0.36);
        ctx.lineTo(r * 0.08, r * 0.30);
        ctx.lineTo(r * 0.68, -r * 0.08);
        ctx.stroke();
    } else if (type === 'venom') {
        ctx.fillStyle = 'rgba(220, 252, 231, 0.88)';
        const pts = [[0.34, -0.22, 0.23], [-0.30, 0.24, 0.19], [0.06, 0.38, 0.15]];
        for (const [bx, by, br] of pts) {
            ctx.beginPath();
            ctx.arc(bx * r, by * r, Math.max(0.75, br * r), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (type === 'scatter') {
        ctx.fillStyle = '#fef3c7';
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * r * 0.39, Math.sin(a) * r * 0.39, Math.max(0.95, r * 0.23), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (type === 'laser') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
        ctx.fillRect(-r * 0.80, -r * 0.16, r * 1.60, r * 0.32);
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'explosive') {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(0.95, r * 0.18);
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2 + 0.35;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.80, Math.sin(a) * r * 0.80);
            ctx.stroke();
        }
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'wind') {
        ctx.strokeStyle = '#ccfbf1';
        ctx.lineWidth = Math.max(0.95, r * 0.18);
        ctx.lineCap = 'round';
        for (let k = 0; k < 2; k++) {
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.52, k * Math.PI, k * Math.PI + Math.PI * 0.8);
            ctx.stroke();
        }
    } else if (type === 'flying_sword') {
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(r * 0.72, -r * 0.22);
        ctx.lineTo(r * 0.12, r * 0.18);
        ctx.lineTo(-r * 0.62, r * 0.56);
        ctx.lineTo(-r * 0.22, -r * 0.08);
        ctx.closePath();
        ctx.fill();
    } else if (type === 'matryoshka') {
        ctx.strokeStyle = '#fdf4ff';
        ctx.lineWidth = Math.max(0.9, r * 0.16);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f0abfc';
        ctx.beginPath();
        ctx.arc(r * 0.12, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'rainbow') {
        const bands = ['#f87171', '#facc15', '#4ade80', '#38bdf8', '#c084fc'];
        for (let i = 0; i < bands.length; i++) {
            ctx.strokeStyle = bands[i];
            ctx.lineWidth = Math.max(0.9, r * 0.18);
            ctx.beginPath();
            ctx.arc(0, 0, r * (0.28 + i * 0.13), i * 0.55, i * 0.55 + Math.PI * 1.15);
            ctx.stroke();
        }
    } else if (type === 'miracle') {
        _drawFourPointStar(ctx, 0, 0, r * 0.82, r * 0.24, '#fffbeb', 0.96);
    } else {
        ctx.strokeStyle = pal.core;
        ctx.lineWidth = Math.max(0.95, r * 0.18);
        ctx.beginPath();
        ctx.arc(r * 0.14, 0, r * 0.52, 0, Math.PI * 1.45);
        ctx.stroke();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(-r * 0.24, r * 0.18, r * 0.19, 0, Math.PI * 2);
        ctx.fill();
    }

    // 超凡档专属：旋转棱镜内刻面（仅随 rot 自转的星界暗金虹彩多面体折射）
    if (tier === 'transcendent') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 251, 235, 0.58)';
        ctx.lineWidth = Math.max(0.7, r * 0.10);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            const px = Math.cos(a) * r * 0.74;
            const py = Math.sin(a) * r * 0.74;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // 棱镜斜切虹彩折射三角面
        const facetCols = ['rgba(253, 224, 71, 0.26)', 'rgba(103, 232, 249, 0.24)', 'rgba(244, 114, 182, 0.22)'];
        for (let f = 0; f < 3; f++) {
            const a1 = (f * Math.PI * 2) / 3;
            const a2 = a1 + Math.PI / 3;
            ctx.fillStyle = facetCols[f];
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a1) * r * 0.74, Math.sin(a1) * r * 0.74);
            ctx.lineTo(Math.cos(a2) * r * 0.74, Math.sin(a2) * r * 0.74);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }
}

/**
 * 全站唯一共享「5 档金属立体弹珠渲染器」
 * - 外部金属环、左上主高光、菲涅耳反光、右下暗部阴影与接触投影 100% 锁定世界坐标系绝对不自转！
 * - 仅内部核心、属性徽记与超凡棱镜刻面随 `rot` 自转！
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} opts
 */
export function drawMetallicMarble(ctx, opts = {}) {
    if (!ctx) return;
    const marble = opts.marble || null;
    const recipe = opts.recipe || null;
    const x = opts.x ?? marble?.pos?.x ?? marble?.x ?? 0;
    const y = opts.y ?? marble?.pos?.y ?? marble?.y ?? 0;
    const r = Math.max(2.6, Number(opts.radius ?? marble?.radius ?? marble?.r ?? 8) || 8);
    const rot = Number.isFinite(opts.rot)
        ? opts.rot
        : (Number.isFinite(marble?.rollAngle) ? marble.rollAngle : (Number.isFinite(marble?.rot) ? marble.rot : 0));
    const ts = Number.isFinite(opts.ts) ? opts.ts : (typeof performance !== 'undefined' ? performance.now() : 0);
    const dimmed = !!opts.dimmed;
    const expressRail = !!(opts.expressRail || marble?.expressRail);
    const isMiracle = !!(opts.miracle || marble?.miracle || marble?.def?.miracle || recipe?._isMiracle);

    const tier = normalizeMarbleTier(opts.tier || opts.rarity)
        || resolveMarbleTier(isMiracle ? { miracle: true } : (marble || recipe || opts.type || 'white'));
    const tierSpec = MARBLE_TIER_SPEC[tier] || MARBLE_TIER_SPEC.common;
    const type = _resolveVisualType({ ...opts, marble, recipe, miracle: isMiracle });
    const pal = MARBLE_VISUAL_PALETTE[type] || MARBLE_VISUAL_PALETTE.white;

    // 金属外环厚度按球半径自适应（保证小至 5px、大至 28px 都能清晰辨认 5 档金属质感）
    const bezelRatio = tier === 'transcendent' ? 0.24
        : (tier === 'legendary' ? 0.23
            : (tier === 'epic' ? 0.21
                : (tier === 'rare' ? 0.19 : 0.17)));
    const bezelW = Math.max(1.2, r * bezelRatio);
    const innerR = Math.max(1.8, r - bezelW);
    const pulse = 0.55 + 0.45 * Math.sin(ts * (tier === 'transcendent' ? 0.011 : 0.0075) + (marble?.id || 0));

    ctx.save();
    ctx.translate(x, y);
    if (dimmed) ctx.globalAlpha *= 0.54;

    // ── Layer 1: 世界坐标系固定右下接触投影（绝不随 rot 自转） ──
    if (opts.shadow !== false) {
        const shGrad = ctx.createRadialGradient(r * 0.24, r * 0.30, r * 0.08, r * 0.24, r * 0.30, r * 1.18);
        shGrad.addColorStop(0, 'rgba(2, 5, 14, 0.64)');
        shGrad.addColorStop(0.65, 'rgba(2, 5, 14, 0.26)');
        shGrad.addColorStop(1, 'rgba(2, 5, 14, 0)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.arc(r * 0.24, r * 0.30, r * 1.18, 0, Math.PI * 2);
        ctx.fill();
    }

    // ── Layer 2: 世界坐标系品阶外光晕 / 星辉边光（绝不随 rot 自转） ──
    if (!dimmed && opts.showRarityRing !== false) {
        if (tier === 'transcendent' || expressRail) {
            // 超凡：双层星辉边光（外星界金虹光晕 + 双反向高光星辉弧）
            ctx.save();
            const haloR = r * 1.52;
            const hg = ctx.createRadialGradient(0, 0, r * 0.78, 0, 0, haloR);
            hg.addColorStop(0, expressRail ? 'rgba(253, 224, 71, 0.56)' : 'rgba(253, 224, 71, 0.44)');
            hg.addColorStop(0.55, 'rgba(103, 232, 249, 0.22)');
            hg.addColorStop(1, 'rgba(168, 85, 247, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();

            // 第一层星辉边光（暖星金）
            ctx.strokeStyle = `rgba(253, 224, 71, ${(0.62 + 0.34 * pulse).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.2, r * 0.14);
            ctx.beginPath();
            ctx.arc(0, 0, r + Math.max(1.6, r * 0.16), 0, Math.PI * 2);
            ctx.stroke();

            // 第二层星辉边光（星界青虹虚弧）
            ctx.strokeStyle = `rgba(103, 232, 249, ${(0.48 + 0.36 * (1 - pulse)).toFixed(2)})`;
            ctx.lineWidth = Math.max(0.95, r * 0.10);
            const drift = ts * 0.0012;
            for (let s = 0; s < 3; s++) {
                const a0 = drift + (s * Math.PI * 2) / 3;
                ctx.beginPath();
                ctx.arc(0, 0, r + Math.max(3.1, r * 0.32), a0, a0 + 0.95);
                ctx.stroke();
            }
            ctx.restore();
        } else if (tier === 'legendary') {
            // 传说：暖金光环
            ctx.save();
            const haloR = r * 1.42;
            const hg = ctx.createRadialGradient(0, 0, r * 0.82, 0, 0, haloR);
            hg.addColorStop(0, `rgba(251, 191, 36, ${(0.34 + 0.16 * pulse).toFixed(2)})`);
            hg.addColorStop(1, 'rgba(217, 119, 6, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(253, 224, 71, ${(0.52 + 0.30 * pulse).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.1, r * 0.12);
            ctx.beginPath();
            ctx.arc(0, 0, r + Math.max(1.5, r * 0.15), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        } else if (tier === 'epic') {
            // 史诗：紫金微光晕
            ctx.save();
            const haloR = r * 1.34;
            const hg = ctx.createRadialGradient(0, 0, r * 0.82, 0, 0, haloR);
            hg.addColorStop(0, `rgba(192, 132, 252, ${(0.28 + 0.14 * pulse).toFixed(2)})`);
            hg.addColorStop(0.6, `rgba(245, 208, 110, ${(0.14 + 0.08 * pulse).toFixed(2)})`);
            hg.addColorStop(1, 'rgba(126, 34, 206, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (tier === 'rare') {
            // 稀有：冷光秘银微光边
            ctx.save();
            ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
            ctx.lineWidth = Math.max(0.85, r * 0.09);
            ctx.beginPath();
            ctx.arc(0, 0, r + 0.9, -Math.PI * 0.92, -Math.PI * 0.22);
            ctx.stroke();
            ctx.restore();
        }
    }

    // ── Layer 3: 世界坐标系 5 档金属立体外环（左上受光、右下压暗的斜切锻造金属壳） ──
    ctx.save();
    const ringGrad = ctx.createLinearGradient(-r * 0.85, -r * 0.85, r * 0.85, r * 0.85);
    const stops = tierSpec.ringStops;
    for (let i = 0; i < stops.length; i++) {
        ringGrad.addColorStop(i / Math.max(1, stops.length - 1), stops[i]);
    }
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // 金属环左上锐利斜切亮边（稀有/史诗/传说/超凡逐级提锐）
    if (tier !== 'common') {
        ctx.strokeStyle = tierSpec.bevelHi;
        ctx.lineWidth = Math.max(0.9, r * (tier === 'rare' ? 0.13 : 0.11));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r - bezelW * 0.22, -Math.PI * 0.92, -Math.PI * 0.28);
        ctx.stroke();
    } else {
        // 普通：磨砂锻铁柔和暗银边缘
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
        ctx.lineWidth = Math.max(0.75, r * 0.09);
        ctx.beginPath();
        ctx.arc(0, 0, r - bezelW * 0.25, -Math.PI * 0.85, -Math.PI * 0.38);
        ctx.stroke();
    }

    // 史诗：淬火鎏紫秘金内嵌金细丝环
    if (tier === 'epic') {
        ctx.strokeStyle = 'rgba(245, 208, 110, 0.85)';
        ctx.lineWidth = Math.max(0.75, r * 0.075);
        ctx.beginPath();
        ctx.arc(0, 0, innerR + bezelW * 0.32, 0, Math.PI * 2);
        ctx.stroke();
    }

    // 传说：皇室赤金 / 古铜雕花 4 向浮雕花铆 + 赤金内缘嵌线
    if (tier === 'legendary') {
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.65)';
        ctx.lineWidth = Math.max(0.8, r * 0.08);
        ctx.beginPath();
        ctx.arc(0, 0, innerR + bezelW * 0.22, 0, Math.PI * 2);
        ctx.stroke();
        if (r >= 6.5) {
            const studR = innerR + bezelW * 0.56;
            const pipR = Math.max(0.85, r * 0.095);
            for (let k = 0; k < 4; k++) {
                const a = (k * Math.PI) / 2;
                const sx = Math.cos(a) * studR;
                const sy = Math.sin(a) * studR;
                ctx.fillStyle = '#451a03';
                ctx.beginPath();
                ctx.arc(sx + 0.35, sy + 0.35, pipR + 0.25, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fffbeb';
                ctx.beginPath();
                ctx.arc(sx, sy, pipR, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    // 超凡：6 点星界微冠铆钉 + 暗金内嵌槽
    if (tier === 'transcendent' && r >= 6) {
        const studR = innerR + bezelW * 0.54;
        const pipR = Math.max(0.75, r * 0.085);
        for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 - Math.PI / 6;
            const sx = Math.cos(a) * studR;
            const sy = Math.sin(a) * studR;
            ctx.fillStyle = k % 2 === 0 ? '#fffbeb' : '#67e8f9';
            ctx.beginPath();
            ctx.arc(sx, sy, pipR, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // 金属环内倒角暗槽（托起内部琉璃球芯的立体深度）
    ctx.strokeStyle = 'rgba(4, 6, 14, 0.78)';
    ctx.lineWidth = Math.max(0.8, r * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, innerR + 0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // ── Layer 4 & 5 & 6: 球芯体积渐变 + 旋转内部核芯 + 世界锁定暗部阴影/菲涅耳 ──
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.clip();

    // 4. 世界坐标系球体主色体积渐变（左上受光、右下暗部）
    const baseGrad = ctx.createRadialGradient(-innerR * 0.34, -innerR * 0.36, innerR * 0.06, 0, 0, innerR * 1.08);
    if (tier === 'transcendent' && (type === 'miracle' || type === 'rainbow')) {
        baseGrad.addColorStop(0, '#fffbeb');
        baseGrad.addColorStop(0.32, '#f59e0b');
        baseGrad.addColorStop(0.65, '#6d28d9');
        baseGrad.addColorStop(1, '#09071a');
    } else {
        baseGrad.addColorStop(0, pal.lit);
        baseGrad.addColorStop(0.42, pal.mid);
        baseGrad.addColorStop(0.84, pal.deep);
        baseGrad.addColorStop(1, '#06080f');
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);

    // 超凡档叠加星界暗金虹彩核底光
    if (tier === 'transcendent') {
        const iriGrad = ctx.createLinearGradient(-innerR, -innerR, innerR, innerR);
        iriGrad.addColorStop(0, 'rgba(253, 224, 71, 0.24)');
        iriGrad.addColorStop(0.5, 'rgba(103, 232, 249, 0.14)');
        iriGrad.addColorStop(1, 'rgba(244, 114, 182, 0.22)');
        ctx.fillStyle = iriGrad;
        ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);
    }

    // 5. 仅内部属性核心 / 纹样 / 棱镜刻面随 rot 物理自转！
    ctx.save();
    ctx.rotate(rot);
    _drawInteriorEmblem(ctx, type, innerR, pal, tier);
    ctx.restore();

    // 6a. 世界坐标系锁定：右下暗部球面阴影（压暗旋入暗面的内部纹理）
    const shadeGrad = ctx.createRadialGradient(-innerR * 0.38, -innerR * 0.40, innerR * 0.34, innerR * 0.24, innerR * 0.26, innerR * 1.18);
    shadeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shadeGrad.addColorStop(0.58, 'rgba(4, 7, 16, 0.10)');
    shadeGrad.addColorStop(0.85, 'rgba(3, 6, 14, 0.46)');
    shadeGrad.addColorStop(1, 'rgba(2, 4, 10, 0.72)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);

    // 6b. 世界坐标系锁定：右下菲涅耳环境反射弧
    ctx.save();
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha *= tier === 'common' ? 0.30 : 0.48;
    ctx.lineWidth = Math.max(0.85, innerR * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, innerR * 0.85, Math.PI * 0.10, Math.PI * 0.56);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // 结束球芯裁剪

    // ── Layer 7: 世界坐标系锁定：按 5 档工艺分化的左上主高光系统（绝对不旋转！） ──
    ctx.save();
    if (tier === 'common') {
        // 普通：柔和单高光点
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.34, -innerR * 0.36, Math.max(0.95, innerR * 0.24), Math.max(0.7, innerR * 0.15), -Math.PI * 0.25);
        ctx.fill();
    } else if (tier === 'rare') {
        // 稀有：锐利亮边弧 + 抛光主高光
        ctx.strokeStyle = 'rgba(240, 249, 255, 0.80)';
        ctx.lineWidth = Math.max(0.95, innerR * 0.15);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.74, -Math.PI * 0.88, -Math.PI * 0.44);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.35, -innerR * 0.37, Math.max(1.0, innerR * 0.23), Math.max(0.72, innerR * 0.14), -Math.PI * 0.25);
        ctx.fill();
    } else if (tier === 'epic') {
        // 史诗：双点镜面反光 + 紫金高光弧
        ctx.strokeStyle = 'rgba(250, 232, 255, 0.76)';
        ctx.lineWidth = Math.max(0.95, innerR * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.73, -Math.PI * 0.87, -Math.PI * 0.44);
        ctx.stroke();

        // 主镜面高光点
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.35, -innerR * 0.36, Math.max(1.05, innerR * 0.24), Math.max(0.75, innerR * 0.14), -Math.PI * 0.25);
        ctx.fill();

        // 次镜面反光点（清晰双点镜面质感）
        ctx.fillStyle = 'rgba(254, 240, 138, 0.86)';
        ctx.beginPath();
        ctx.arc(-innerR * 0.08, -innerR * 0.56, Math.max(0.75, innerR * 0.12), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(233, 213, 255, 0.62)';
        ctx.beginPath();
        ctx.arc(innerR * 0.38, innerR * 0.36, Math.max(0.65, innerR * 0.10), 0, Math.PI * 2);
        ctx.fill();
    } else if (tier === 'legendary') {
        // 传说：皇室暖金弧 + 主高光 + 十字星芒高光
        ctx.strokeStyle = 'rgba(255, 251, 235, 0.84)';
        ctx.lineWidth = Math.max(1.0, innerR * 0.15);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.73, -Math.PI * 0.88, -Math.PI * 0.42);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.34, -innerR * 0.36, Math.max(1.05, innerR * 0.22), Math.max(0.75, innerR * 0.14), -Math.PI * 0.25);
        ctx.fill();

        // 世界锁定左上十字星芒高光（不随球滚动旋转）
        const starSize = Math.max(2.6, r * (0.42 + 0.08 * pulse));
        _drawFourPointStar(ctx, -r * 0.34, -r * 0.36, starSize, Math.max(0.65, starSize * 0.18), '#fffbeb', 0.94);
    } else {
        // 超凡：虹彩镜面弧 + 主高光 + 双十字星辉星芒
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
        ctx.lineWidth = Math.max(1.05, innerR * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.74, -Math.PI * 0.90, -Math.PI * 0.40);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.34, -innerR * 0.36, Math.max(1.1, innerR * 0.24), Math.max(0.78, innerR * 0.15), -Math.PI * 0.25);
        ctx.fill();

        const starSize = Math.max(3.2, r * (0.50 + 0.10 * pulse));
        _drawFourPointStar(ctx, -r * 0.35, -r * 0.37, starSize, Math.max(0.7, starSize * 0.17), '#ffffff', 0.98);
        _drawFourPointStar(ctx, r * 0.36, r * 0.32, starSize * 0.56, Math.max(0.5, starSize * 0.11), '#67e8f9', 0.82);
    }

    // ── Layer 8: 世界坐标系深墨外轮廓线 ──
    ctx.strokeStyle = tier === 'transcendent'
        ? 'rgba(254, 240, 138, 0.94)'
        : tierSpec.outerInk;
    ctx.lineWidth = Math.max(1.0, r * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
}

const _metallicCanvasCache = new Map();

/**
 * 渲染缓存的 5 档金属立体弹珠离屏画布（供 DOM 托盘、飞行落珠、顶栏配比条等复用）
 * @param {object|string} marbleOrOpts
 * @param {number} diameter
 * @returns {HTMLCanvasElement|null}
 */
export function getMetallicMarbleCanvas(marbleOrOpts, diameter = 32) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const reqDia = Math.max(14, Math.min(96, Math.round(Number(diameter) || 32)));
    const isObj = marbleOrOpts && typeof marbleOrOpts === 'object';
    const type = _resolveVisualType(isObj ? { marble: marbleOrOpts, type: marbleOrOpts.type, recipe: marbleOrOpts.recipe, miracle: marbleOrOpts.miracle } : { type: String(marbleOrOpts || 'white') });
    const tier = resolveMarbleTier(marbleOrOpts);
    const express = isObj && !!marbleOrOpts.expressRail ? 1 : 0;
    const key = `${type}|${tier}|${express}|${reqDia}`;
    const existing = _metallicCanvasCache.get(key);
    if (existing) return existing;

    const pad = Math.max(6, Math.round(reqDia * 0.24));
    const size = reqDia + pad * 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        drawMetallicMarble(ctx, {
            x: size * 0.5,
            y: size * 0.5,
            radius: reqDia * 0.46,
            type,
            tier,
            miracle: tier === 'transcendent' && (isObj ? !!marbleOrOpts.miracle : type === 'miracle'),
            expressRail: !!express,
            rot: 0.35,
            ts: 0,
            shadow: true,
            showRarityRing: true,
        });
    }
    if (_metallicCanvasCache.size > 160) {
        _metallicCanvasCache.delete(_metallicCanvasCache.keys().next().value);
    }
    _metallicCanvasCache.set(key, canvas);
    return canvas;
}
