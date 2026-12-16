/**
 * src/render/marble_craft_renderer.js — [Ver 15.1] 全站唯一统一单引擎核心：「亮金锻造环 + 高饱和自发光琉璃多元素核心 + 单珠精炼微特效」
 *
 * 彻底根治旧版两套割裂视觉痛点（金属单珠过暗缺特效 vs 复合子弹平淡缺质感）：
 *  1. 提亮全 5 档金属锻造环并收束环厚至 `r * 0.14~0.19`（为内部高饱和自发光核留出 `81%~86%` 视觉直径）：
 *      1) common       (普通 · 1层 · 0.140r)：亮银锻铁环 + 柔和单高光
 *      2) rare         (稀有 · 2层 · 0.150r)：亮蓝秘银斜切环 + 锐利亮边
 *      3) epic         (史诗 · 3层 · 0.165r)：亮紫鎏金嵌丝环 + 双点镜面反光 + 紫金辉晕
 *      4) legendary    (传说 · 4层 · 0.180r)：耀金皇室赤金浮雕环 + 十字星芒高光 + 暖金光环
 *      5) transcendent (超凡 · 5层 · 0.190r)：星辉虹金冠铆环 + 旋转棱镜内刻面 + 双层星辉边光
 *  2. 全元素高饱和自发光琉璃色阶（所有非白胚元素 `mid` 均满足 HSV Saturation >= 0.65, Value >= 0.80），
 *     具备中心炽亮白核 `core` + 饱和纯色中域 `mid` + 透亮暗彩底 `deep` + 强烈内发光辉 `emissive`；
 *  3. 原生支持单元素精美刻纹与多元素融合涡流核心（`recipe` / `buffs` / `elements: [{key, weight}]`）；
 *  4. 世界坐标系光照绝对锁定：左上主高光、菲涅耳反光月牙、右下浅体积影与接触投影 100% 不随球自转，
 *     仅内部琉璃涡流、元素刻纹与超凡棱镜刻面随旋转角物理滚转；
 *  5. 单弹珠默认自带精炼微特效（`r >= 6 && opts.vfx !== false`），使分馏仪/钉盘/接球轨/熔炉单珠
 *     一眼辨识属性且与战斗复合子弹 100% 同源。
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
        bezelRatio: 0.14,
        ringStops: Object.freeze(['#f8fafc', '#cbd5e1', '#7d8ea3', '#475569']),
        ringRim: '#f8fafc',
        bevelHi: 'rgba(255, 255, 255, 0.72)',
        outerInk: '#1e293b',
        glowColor: 'rgba(203, 213, 225, 0.30)',
        badgeColor: '#cbd5e1',
    }),
    rare: Object.freeze({
        id: 'rare',
        rank: 1,
        label: '稀有',
        defaultStacks: 2,
        bezelRatio: 0.15,
        ringStops: Object.freeze(['#ffffff', '#bae6fd', '#60a5fa', '#2563eb']),
        ringRim: '#f0f9ff',
        bevelHi: 'rgba(240, 249, 255, 0.94)',
        outerInk: '#172554',
        glowColor: 'rgba(96, 165, 250, 0.56)',
        badgeColor: '#60a5fa',
    }),
    epic: Object.freeze({
        id: 'epic',
        rank: 2,
        label: '史诗',
        defaultStacks: 3,
        bezelRatio: 0.165,
        ringStops: Object.freeze(['#fff5ff', '#f0abfc', '#b45dff', '#6d28d9']),
        ringRim: '#fae8ff',
        accentGold: '#fde047',
        bevelHi: 'rgba(254, 240, 138, 0.94)',
        outerInk: '#3b0764',
        glowColor: 'rgba(216, 180, 254, 0.68)',
        badgeColor: '#d8b4fe',
    }),
    legendary: Object.freeze({
        id: 'legendary',
        rank: 3,
        label: '传说',
        defaultStacks: 4,
        bezelRatio: 0.18,
        ringStops: Object.freeze(['#ffffff', '#fef08a', '#fbbf24', '#d97706']),
        ringRim: '#fffbeb',
        accentCrimson: '#f43f5e',
        bevelHi: 'rgba(255, 255, 255, 0.98)',
        outerInk: '#78350f',
        glowColor: 'rgba(253, 224, 71, 0.82)',
        badgeColor: '#fde047',
    }),
    transcendent: Object.freeze({
        id: 'transcendent',
        rank: 4,
        label: '超凡',
        defaultStacks: 5,
        bezelRatio: 0.19,
        ringStops: Object.freeze(['#ffffff', '#fef08a', '#f472b6', '#67e8f9', '#a855f7']),
        ringRim: '#ffffff',
        accentCyan: '#67e8f9',
        accentGold: '#fef08a',
        bevelHi: 'rgba(255, 255, 255, 1.0)',
        outerInk: '#581c87',
        glowColor: 'rgba(254, 240, 138, 0.94)',
        badgeColor: '#fef08a',
    }),
});

/**
 * 全站零撞色高饱和自发光宝石核色盘（Ver 15.1 量化达标：所有非 white/normal 元素 mid 满足 S >= 0.65, V >= 0.80）
 * 严格保持既有语义色相：damage=赤红, pierce=穿甲紫, cryo=寒冰青, bounce=弹力粉, lightning=雷霆黄(唯一纯黄)
 */
export const MARBLE_VISUAL_PALETTE = Object.freeze({
    white:       Object.freeze({ core: '#ffffff', lit: '#ffffff', mid: '#dbeafe', deep: '#64748b', rim: '#f8fafc', accent: '#e2e8f0', emissive: 'rgba(226, 232, 240, 0.60)' }),
    normal:      Object.freeze({ core: '#ffffff', lit: '#ffffff', mid: '#dbeafe', deep: '#64748b', rim: '#f8fafc', accent: '#e2e8f0', emissive: 'rgba(226, 232, 240, 0.60)' }),
    damage:      Object.freeze({ core: '#fff5f5', lit: '#ff9e9e', mid: '#ff3333', deep: '#991111', rim: '#ff7878', accent: '#ff4747', emissive: 'rgba(255, 51, 51, 0.80)' }),
    bounce:      Object.freeze({ core: '#fff2f8', lit: '#ffb8df', mid: '#ff3fa4', deep: '#9e135e', rim: '#ff85c8', accent: '#ff5eb5', emissive: 'rgba(255, 63, 164, 0.78)' }),
    pierce:      Object.freeze({ core: '#faf5ff', lit: '#dfb8ff', mid: '#a842ff', deep: '#58149c', rim: '#d094ff', accent: '#b964ff', emissive: 'rgba(168, 66, 255, 0.80)' }),
    pyro:        Object.freeze({ core: '#fffbd6', lit: '#ffd085', mid: '#ff6a14', deep: '#a82905', rim: '#ffa047', accent: '#ff8524', emissive: 'rgba(255, 106, 20, 0.86)' }),
    cryo:        Object.freeze({ core: '#f0ffff', lit: '#b3f9ff', mid: '#14e0ff', deep: '#076896', rim: '#82f2ff', accent: '#3be8ff', emissive: 'rgba(20, 224, 255, 0.84)' }),
    lightning:   Object.freeze({ core: '#ffffff', lit: '#fff6a6', mid: '#ffda1a', deep: '#9e6b04', rim: '#ffeb66', accent: '#ffe133', emissive: 'rgba(255, 218, 26, 0.88)' }),
    venom:       Object.freeze({ core: '#ebfff1', lit: '#9effb8', mid: '#1ee85b', deep: '#0c6b2a', rim: '#6bff96', accent: '#39f272', emissive: 'rgba(30, 232, 91, 0.82)' }),
    scatter:     Object.freeze({ core: '#fffbeb', lit: '#ffe08a', mid: '#ffa214', deep: '#9c4b05', rim: '#ffc554', accent: '#ffb32e', emissive: 'rgba(255, 162, 20, 0.82)' }),
    laser:       Object.freeze({ core: '#ffffff', lit: '#b8e8ff', mid: '#1eb2ff', deep: '#085199', rim: '#7dd8ff', accent: '#42c4ff', emissive: 'rgba(30, 178, 255, 0.86)' }),
    explosive:   Object.freeze({ core: '#fff8b3', lit: '#ffad66', mid: '#ff4814', deep: '#871808', rim: '#ff7a42', accent: '#ff5c26', emissive: 'rgba(255, 72, 20, 0.86)' }),
    echo:        Object.freeze({ core: '#ffffff', lit: '#c7dcff', mid: '#4d82ff', deep: '#1e3a8a', rim: '#94bdff', accent: '#6b9aff', emissive: 'rgba(77, 130, 255, 0.80)' }),
    resonance:   Object.freeze({ core: '#fffdf0', lit: '#ffea99', mid: '#ffba1a', deep: '#8f5205', rim: '#ffd966', accent: '#ffc83b', emissive: 'rgba(255, 186, 26, 0.84)' }),
    overcharge:  Object.freeze({ core: '#ffffff', lit: '#b3d9ff', mid: '#2e86ff', deep: '#123d99', rim: '#7dbbff', accent: '#4da0ff', emissive: 'rgba(46, 134, 255, 0.84)' }),
    wind:        Object.freeze({ core: '#f0fffc', lit: '#9effef', mid: '#14e8c4', deep: '#086e5d', rim: '#6ef7e0', accent: '#30f2d2', emissive: 'rgba(20, 232, 196, 0.82)' }),
    flying_sword:Object.freeze({ core: '#ffffff', lit: '#c2f2ff', mid: '#24c8ff', deep: '#0a588a', rim: '#8ce6ff', accent: '#54d7ff', emissive: 'rgba(36, 200, 255, 0.84)' }),
    rainbow:     Object.freeze({ core: '#ffffff', lit: '#ffeb99', mid: '#cf4aff', deep: '#4c1d95', rim: '#ffe073', accent: '#ff66c4', emissive: 'rgba(207, 74, 255, 0.84)' }),
    matryoshka:  Object.freeze({ core: '#fff2ff', lit: '#f7b3ff', mid: '#e633ff', deep: '#781087', rim: '#f285ff', accent: '#ed59ff', emissive: 'rgba(230, 51, 255, 0.82)' }),
    miracle:     Object.freeze({ core: '#ffffff', lit: '#fff5b8', mid: '#ffc414', deep: '#8f5404', rim: '#ffea75', accent: '#ffd847', emissive: 'rgba(255, 210, 48, 0.92)' }),
});

/**
 * 全弹珠默认品阶与自带初始层数表（1–5 档标准映射）
 * [Ver 17.1] 单层特殊属性：`laser / overcharge / echo` 的自带层数严格锁 1（永远单层，
 * 绝不因为弹珠品阶变成 3–4 层；浓缩阶只写 recipe._condensed，不写回层数）。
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
    echo:         Object.freeze({ rarity: 'epic',         innateStacks: 1 }),
    resonance:    Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    overcharge:   Object.freeze({ rarity: 'epic',         innateStacks: 1 }),
    wind:         Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    flying_sword: Object.freeze({ rarity: 'epic',         innateStacks: 3 }),
    pierce:       Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    scatter:      Object.freeze({ rarity: 'legendary',    innateStacks: 4 }),
    laser:        Object.freeze({ rarity: 'legendary',    innateStacks: 1 }),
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

/**
 * [Ver 17.1] 超凡珠类型 `transcendent:<formKey>` → 专属元素底色
 * 分馏仪 / 弹珠包开出的 8 大超凡珠据此直接拿到元素瑶璃核 + 固定超凡档（星辉虹金冠钒环），
 * 不再回退成白色普通珠外观。
 */
export const TRANSCENDENT_MARBLE_FORM_TYPE = Object.freeze({
    wind: 'wind',
    sword: 'flying_sword',
    cluster: 'scatter',
    solar: 'pyro',
    permafrost: 'cryo',
    tesla: 'lightning',
    plague: 'venom',
    prism: 'rainbow',
});

/**
 * 解析 `transcendent:<formKey>`（容错大小写/空白）；非超凡珠返回 null。
 * @param {string} type
 * @returns {{formKey:string, baseType:string}|null}
 */
export function parseTranscendentMarbleType(type) {
    const raw = typeof type === 'string' ? type.trim() : '';
    if (!raw || raw.slice(0, 13).toLowerCase() !== 'transcendent:') return null;
    const formKey = raw.slice(13).trim().toLowerCase();
    return { formKey, baseType: TRANSCENDENT_MARBLE_FORM_TYPE[formKey] || 'rainbow' };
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
        // [Ver 17.1] 超凡珠：无论 formKey 是否齐全，一律固定第 5 档
        if (parseTranscendentMarbleType(marbleOrRecipe)) return 'transcendent';
        const direct = normalizeMarbleTier(marbleOrRecipe);
        if (direct) return direct;
        return MARBLE_DEFAULT_PROFILE_BY_TYPE[marbleOrRecipe]?.rarity || 'common';
    }
    if (typeof marbleOrRecipe !== 'object') return 'common';

    const base = marbleOrRecipe.def && typeof marbleOrRecipe.def === 'object'
        ? marbleOrRecipe.def
        : marbleOrRecipe;

    // [Ver 17.1] 超凡珠类型 `transcendent:<formKey>` 固定第 5 档（星辉虹金冠钒环）
    if (
        parseTranscendentMarbleType(marbleOrRecipe.type)
        || parseTranscendentMarbleType(base.type)
        || parseTranscendentMarbleType(marbleOrRecipe._marbleType)
    ) {
        return 'transcendent';
    }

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

    const innate = Number(marbleOrRecipe.innateStacks ?? marbleOrRecipe._innateStacks ?? base.innateStacks ?? base._innateStacks);
    if (Number.isFinite(innate) && innate >= 5) return 'transcendent';
    if (Number.isFinite(innate) && innate >= 4) return 'legendary';
    if (Number.isFinite(innate) && innate >= 3) return 'epic';
    if (Number.isFinite(innate) && innate >= 2) return 'rare';

    const rawType = marbleOrRecipe._marbleType || base.type || marbleOrRecipe.type;
    if (rawType && rawType !== 'normal' && MARBLE_DEFAULT_PROFILE_BY_TYPE[rawType]) {
        return MARBLE_DEFAULT_PROFILE_BY_TYPE[rawType].rarity;
    }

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
    // [Ver 17.1] 单层特殊属性：任何稀有度都只自带 1 层（与 getMarbleInnateCollected 同口径）
    const typeKey = typeof marbleOrType === 'string'
        ? marbleOrType
        : String((marbleOrType && (marbleOrType.type || marbleOrType.key)) || '');
    if (SINGLE_LAYER_MARBLE_TYPES.has(typeKey)) return 1;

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
 * [Ver 17.1] 单层特殊属性：弹珠永不自带多层（导出供预览/编译共用）
 */
export const SINGLE_LAYER_MARBLE_TYPES = Object.freeze(new Set(['laser', 'overcharge', 'echo']));

/**
 * 根据弹珠类型与自带层数（1..5），生成真实计入 calc_compileCollectionToRecipe 的初始 collected 列表。
 */
export function getMarbleInnateCollected(type, stacks = 1) {
    const t = String(type || 'white');
    if (t === 'white' || t === 'normal') return [];
    // [Ver 17.1] 超凡珠按其签名元素底色落层（prism → 多元素瑶璃核）
    const tx = parseTranscendentMarbleType(t);
    if (tx) return getMarbleInnateCollected(tx.baseType, stacks);
    const n = Math.max(1, Math.min(5, Math.floor(Number(stacks) || 1)));

    // [Ver 17.1] 单层特殊属性（激光/超载/回响）：弹珠永不自带多层，无论 n 为几都只落 1 层
    if (SINGLE_LAYER_MARBLE_TYPES.has(t)) return [t];

    if (t === 'rainbow') {
        const prismOrder = ['pyro', 'cryo', 'lightning', 'bounce', 'pierce'];
        return prismOrder.slice(0, n);
    }
    if (t === 'matryoshka') {
        const nestOrder = ['bounce', 'damage', 'bounce', 'damage', 'echo'];
        return nestOrder.slice(0, n);
    }
    if (t === 'explosive') {
        const out = ['explosive'];
        for (let i = 1; i < n; i++) out.push('damage');
        return out;
    }
    if (t === 'resonance') {
        const resOrder = ['echo', 'damage', 'echo', 'damage', 'echo'];
        return resOrder.slice(0, n);
    }
    if (t === 'flying_sword') {
        const out = [{ type: 'flying_sword', level: Math.min(3, n) }];
        for (let i = 1; i < n; i++) out.push('pierce');
        return out;
    }

    const directTypes = new Set([
        'damage', 'bounce', 'pierce', 'scatter',
        'pyro', 'cryo', 'lightning', 'venom',
        'wind',
    ]);
    if (directTypes.has(t)) {
        return Array.from({ length: n }, () => t);
    }
    return Array.from({ length: n }, () => 'damage');
}

function _safeEllipse(ctx, x, y, rx, ry, angle = 0) {
    if (typeof ctx.ellipse === 'function') {
        ctx.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), angle, 0, Math.PI * 2);
    } else {
        ctx.arc(x, y, Math.max(0.2, (rx + ry) * 0.5), 0, Math.PI * 2);
    }
}

function _isCompiledNumericRecipe(r) {
    if (!r || typeof r !== 'object' || r._isMarblePreview === true) return false;
    return (
        r.damage !== undefined
        || r.bounce !== undefined
        || r.pierce !== undefined
        || r.scatter !== undefined
        || r.pyro !== undefined
        || r.cryo !== undefined
        || r.lightning !== undefined
        || r.venom !== undefined
        || r.echo !== undefined
        || r.laser !== undefined
    );
}

/**
 * 从 opts / elements / recipe / buffs 解析最多 3 种带权重融合属性列表
 * @param {object} opts
 * @returns {Array<{ key: string, weight: number }>}
 */
export function extractOrbElements(opts = {}) {
    const map = new Map();
    const add = (key, w) => {
        if (!key || key === 'white' || key === 'normal') return;
        if (!MARBLE_VISUAL_PALETTE[key]) return;
        const val = Number(w) || 0;
        if (val <= 0) return;
        map.set(key, (map.get(key) || 0) + val);
    };

    if (Array.isArray(opts.elements) && opts.elements.length > 0) {
        for (const item of opts.elements) {
            if (!item) continue;
            if (typeof item === 'string') add(item, 1);
            else add(item.key || item.type, item.weight ?? item.val ?? item.value ?? 1);
        }
    } else {
        const recipe = opts.recipe && typeof opts.recipe === 'object' ? opts.recipe : null;
        const buffs = opts.buffs && typeof opts.buffs === 'object' ? opts.buffs : null;
        const src = recipe || buffs;
        if (src) {
            const isCompiled = recipe ? _isCompiledNumericRecipe(recipe) : false;
            add('pyro', (Number(src.pyro) || 0) * 1.35);
            add('cryo', (Number(src.cryo) || 0) * 1.35);
            add('lightning', (Number(src.lightning) || 0) * 1.35);
            add('venom', (Number(src.venom) || 0) * 1.35);
            add('laser', (src.isLaser || (Number(src.laser) || 0) > 0) ? Math.max(1.5, Number(src.laser) || 1.5) * 1.3 : 0);
            add('wind', (src.wind === true ? 1 : (Number(src.wind) || 0)) * 1.3);
            add('flying_sword', (Number(src.flying_sword ?? src.flyingSword) || (src._replaceWithSonSword ? 1 : 0)) * 1.3);
            add('explosive', (src.explosive === true ? 1.5 : (Number(src.explosive) || 0)) * 1.25);
            add('overcharge', (Number(src.overcharge) || 0) * 1.2);
            add('pierce', (Number(src.pierce) || 0) * 1.05);
            add('bounce', (Number(src.bounce) || 0) * 1.0);
            add('scatter', (Number(src.scatter) || 0) * 0.95);
            add('echo', (Number(src.echo) || 0) * 0.9);
            if (src.isMatryoshka) add('matryoshka', 2.1);
            if (src.rainbow || src._prismRefined) add('rainbow', 2.1);
            const dmgVal = recipe
                ? Math.max(0, (Number(src.damage) || 1) - 1)
                : Math.max(0, Number(src.damage) || 0);
            add('damage', dmgVal * 0.75);

            // 若是未编译实时弹珠（buffs 或 rawPreview），同时保留弹珠固有主属性
            if (!isCompiled) {
                const rawType = opts.type || opts.marble?.type || opts.marble?.def?.type || src._marbleType || src.type;
                if (rawType && rawType !== 'white' && rawType !== 'normal' && MARBLE_VISUAL_PALETTE[rawType] && !map.has(rawType)) {
                    add(rawType, 1.15);
                }
            }
        }
    }

    if (map.size === 0) {
        const single = _resolveVisualType(opts);
        if (single && single !== 'white' && single !== 'normal') {
            add(single, 1);
        }
    }

    return Array.from(map.entries())
        .map(([key, weight]) => ({ key, weight }))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 3);
}

function _resolveVisualType(opts) {
    if (opts.miracle || opts.marble?.miracle || opts.recipe?._isMiracle) {
        const inner = opts.type || opts.marble?.type || opts.recipe?._marbleType;
        if (inner && inner !== 'white' && inner !== 'normal' && MARBLE_VISUAL_PALETTE[inner]) return inner;
        return 'miracle';
    }
    const r = opts.recipe || opts.buffs;
    const isCompiled = opts.recipe ? _isCompiledNumericRecipe(opts.recipe) : false;

    if (!isCompiled) {
        const raw = opts.type
            || opts.marble?.type
            || opts.marble?.def?.type
            || opts.recipe?._marbleType
            || opts.recipe?.type;
        const tx = parseTranscendentMarbleType(raw);
        if (tx) return tx.baseType;
        if (raw && raw !== 'normal' && MARBLE_VISUAL_PALETTE[raw]) return raw;
    }

    if (r && typeof r === 'object') {
        if (r.isLaser || (Number(r.laser) || 0) > 0) return 'laser';
        if (r.rainbow || r._prismRefined) return 'rainbow';
        if (r.isMatryoshka) return 'matryoshka';
        if ((Number(r.flying_sword ?? r.flyingSword) || 0) > 0 || r._replaceWithSonSword) return 'flying_sword';
        if (r.wind) return 'wind';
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

/**
 * 多元素融合琉璃涡流核心（≥2 种属性：按权重绘制高饱和双色/三色琉璃涡流扇区 + 发光脉络分界线）
 */
function _drawMultiElementCore(ctx, elements, innerR, tier) {
    const r = innerR;
    const totalW = elements.reduce((sum, e) => sum + Math.max(0.1, e.weight), 0) || 1;
    let startA = -Math.PI * 0.5;
    const boundaries = [];

    for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        const pal = MARBLE_VISUAL_PALETTE[el.key] || MARBLE_VISUAL_PALETTE.white;
        const frac = Math.max(0.18, Math.min(0.68, el.weight / totalW));
        const span = i === elements.length - 1
            ? (Math.PI * 2 - (startA + Math.PI * 0.5))
            : frac * Math.PI * 2;
        const endA = startA + Math.max(0.45, span);
        const midA = (startA + endA) * 0.5;
        boundaries.push(startA);

        const gx = Math.cos(midA) * r * 0.36;
        const gy = Math.sin(midA) * r * 0.36;
        const secGrad = ctx.createRadialGradient(gx * 0.45, gy * 0.45, r * 0.05, gx, gy, r * 1.06);
        secGrad.addColorStop(0, pal.lit);
        secGrad.addColorStop(0.48, pal.mid);
        secGrad.addColorStop(1, pal.deep);

        // 涡流弧形扇区（中心旋涡曲线向边缘旋出，形成通透琉璃融色感）
        const ctrlA1 = startA + 0.34;
        const ctrlA2 = endA + 0.34;
        ctx.fillStyle = secGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
            Math.cos(ctrlA1) * r * 0.52,
            Math.sin(ctrlA1) * r * 0.52,
            Math.cos(startA) * r * 1.05,
            Math.sin(startA) * r * 1.05
        );
        ctx.arc(0, 0, r * 1.05, startA, endA);
        ctx.quadraticCurveTo(
            Math.cos(ctrlA2) * r * 0.52,
            Math.sin(ctrlA2) * r * 0.52,
            0, 0
        );
        ctx.closePath();
        ctx.fill();

        startA = endA;
    }

    // 发光琉璃脉络分界线（清晰区分各融合元素边界并提亮内核）
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < boundaries.length; i++) {
        const a = boundaries[i];
        const ctrlA = a + 0.34;
        const ex = Math.cos(a) * r * 0.96;
        const ey = Math.sin(a) * r * 0.96;
        const cx = Math.cos(ctrlA) * r * 0.52;
        const cy = Math.sin(ctrlA) * r * 0.52;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = Math.max(1.4, r * 0.20);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(cx, cy, ex, ey);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = Math.max(0.75, r * 0.085);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(cx, cy, ex, ey);
        ctx.stroke();
    }

    // 中心融合炽亮琉璃核
    const heart = ctx.createRadialGradient(0, 0, r * 0.02, 0, 0, r * 0.38);
    heart.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    heart.addColorStop(0.55, (MARBLE_VISUAL_PALETTE[elements[0].key] || MARBLE_VISUAL_PALETTE.white).lit);
    heart.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = heart;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (tier === 'transcendent') {
        _drawTranscendentPrismFacets(ctx, r);
    }
}

function _drawTranscendentPrismFacets(ctx, r) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
    ctx.lineWidth = Math.max(0.75, r * 0.095);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * r * 0.76;
        const py = Math.sin(a) * r * 0.76;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    const facetCols = ['rgba(254, 240, 138, 0.28)', 'rgba(103, 232, 249, 0.26)', 'rgba(244, 114, 182, 0.24)'];
    for (let f = 0; f < 3; f++) {
        const a1 = (f * Math.PI * 2) / 3;
        const a2 = a1 + Math.PI / 3;
        ctx.fillStyle = facetCols[f];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a1) * r * 0.76, Math.sin(a1) * r * 0.76);
        ctx.lineTo(Math.cos(a2) * r * 0.76, Math.sin(a2) * r * 0.76);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();
}

function _drawInteriorEmblem(ctx, type, innerR, pal, tier) {
    const r = innerR;
    if (type === 'white' || type === 'normal') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
        ctx.lineWidth = Math.max(0.95, r * 0.20);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(r * 0.10, 0, r * 0.56, -Math.PI * 0.44, Math.PI * 0.44);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
        ctx.lineWidth = Math.max(0.75, r * 0.13);
        ctx.beginPath();
        ctx.arc(-r * 0.12, 0, r * 0.50, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(r * 0.24, -r * 0.18, Math.max(0.8, r * 0.16), 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'damage') {
        ctx.strokeStyle = '#fff1f2';
        ctx.lineWidth = Math.max(0.95, r * 0.18);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3 + 0.2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a + 0.30) * r * 0.48, Math.sin(a + 0.30) * r * 0.48);
            ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'bounce') {
        ctx.strokeStyle = 'rgba(255, 245, 250, 0.94)';
        ctx.lineWidth = Math.max(1.0, r * 0.20);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, -0.82, 0.82);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, Math.PI - 0.82, Math.PI + 0.82);
        ctx.stroke();
        ctx.fillStyle = '#fff1f2';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.19, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'pierce') {
        ctx.fillStyle = '#faf5ff';
        ctx.beginPath();
        ctx.moveTo(r * 0.78, 0);
        ctx.lineTo(-r * 0.14, -r * 0.44);
        ctx.lineTo(-r * 0.54, 0);
        ctx.lineTo(-r * 0.14, r * 0.44);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#d8b4fe';
        ctx.lineWidth = Math.max(0.75, r * 0.10);
        ctx.stroke();
    } else if (type === 'pyro') {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(1.0, r * 0.22);
        ctx.lineCap = 'round';
        for (let k = 0; k < 2; k++) {
            const a0 = k * Math.PI;
            ctx.beginPath();
            ctx.arc(Math.cos(a0) * r * 0.15, Math.sin(a0) * r * 0.15, r * 0.50, a0, a0 + Math.PI * 0.76);
            ctx.stroke();
        }
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'cryo') {
        ctx.strokeStyle = 'rgba(240, 255, 255, 0.96)';
        ctx.lineWidth = Math.max(0.85, r * 0.15);
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.80, Math.sin(a) * r * 0.80);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.20, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'lightning') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.05, r * 0.21);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, -r * 0.18);
        ctx.lineTo(-r * 0.12, -r * 0.38);
        ctx.lineTo(r * 0.10, r * 0.32);
        ctx.lineTo(r * 0.70, -r * 0.10);
        ctx.stroke();
    } else if (type === 'venom') {
        ctx.fillStyle = 'rgba(235, 255, 241, 0.92)';
        const pts = [[0.34, -0.22, 0.24], [-0.30, 0.24, 0.20], [0.06, 0.38, 0.16]];
        for (const [bx, by, br] of pts) {
            ctx.beginPath();
            ctx.arc(bx * r, by * r, Math.max(0.8, br * r), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (type === 'scatter') {
        ctx.fillStyle = '#fffbeb';
        for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * r * 0.40, Math.sin(a) * r * 0.40, Math.max(1.0, r * 0.23), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (type === 'laser') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.fillRect(-r * 0.80, -r * 0.15, r * 1.60, r * 0.30);
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.33, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'explosive') {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(1.0, r * 0.19);
        ctx.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2 + 0.35;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'wind') {
        ctx.strokeStyle = '#f0fffc';
        ctx.lineWidth = Math.max(1.0, r * 0.19);
        ctx.lineCap = 'round';
        for (let k = 0; k < 2; k++) {
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.54, k * Math.PI, k * Math.PI + Math.PI * 0.82);
            ctx.stroke();
        }
    } else if (type === 'flying_sword') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(r * 0.78, 0);
        ctx.lineTo(r * 0.10, -r * 0.22);
        ctx.lineTo(-r * 0.14, -r * 0.54);
        ctx.lineTo(-r * 0.30, -r * 0.16);
        ctx.lineTo(-r * 0.72, 0);
        ctx.lineTo(-r * 0.30, r * 0.16);
        ctx.lineTo(-r * 0.14, r * 0.54);
        ctx.lineTo(r * 0.10, r * 0.22);
        ctx.closePath();
        ctx.fill();
    } else if (type === 'overcharge') {
        _drawFourPointStar(ctx, 0, 0, r * 0.78, r * 0.20, '#ffffff', 0.96);
    } else if (type === 'echo') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
        ctx.lineWidth = Math.max(0.9, r * 0.14);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, -Math.PI * 0.75, Math.PI * 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.stroke();
    } else if (type === 'matryoshka') {
        ctx.strokeStyle = '#fff2ff';
        ctx.lineWidth = Math.max(0.95, r * 0.16);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f5d0fe';
        ctx.beginPath();
        ctx.arc(r * 0.10, 0, r * 0.29, 0, Math.PI * 2);
        ctx.fill();
    } else if (type === 'rainbow') {
        const bands = ['#ff4d4d', '#ffda1a', '#1ee85b', '#14e0ff', '#cf4aff'];
        for (let i = 0; i < bands.length; i++) {
            ctx.strokeStyle = bands[i];
            ctx.lineWidth = Math.max(0.95, r * 0.17);
            ctx.beginPath();
            ctx.arc(0, 0, r * (0.26 + i * 0.13), i * 0.55, i * 0.55 + Math.PI * 1.18);
            ctx.stroke();
        }
    } else if (type === 'miracle') {
        _drawFourPointStar(ctx, 0, 0, r * 0.84, r * 0.25, '#ffffff', 0.98);
    } else {
        ctx.strokeStyle = pal.core;
        ctx.lineWidth = Math.max(0.95, r * 0.18);
        ctx.beginPath();
        ctx.arc(r * 0.10, 0, r * 0.54, 0, Math.PI * 1.48);
        ctx.stroke();
        ctx.fillStyle = pal.lit;
        ctx.beginPath();
        ctx.arc(-r * 0.22, r * 0.18, r * 0.20, 0, Math.PI * 2);
        ctx.fill();
    }

    if (tier === 'transcendent') {
        _drawTranscendentPrismFacets(ctx, r);
    }
}

/**
 * 单弹珠自带精炼微特效（r >= 4.5 && opts.vfx !== false）：
 * 根治「单珠缺特效辨识度低」，与复合弹体特效 100% 视觉同源，零重度 shadowBlur，60fps 友好。
 * [P1 #13] 4.5 <= r < 6（钉盘小半径弹珠）自动切 compact：每种元素只保留 1 条最强识别线 +
 * 外扩半径收到 r*1.1 附近，避免多层外绕在 1–2px 尺度糊成一团噪点；r >= 6 完整表现不变。
 */
function _drawSingleElementMicroVfx(ctx, elemKey, r, t, secondary = false) {
    const pal = MARBLE_VISUAL_PALETTE[elemKey] || MARBLE_VISUAL_PALETTE.white;
    const compact = r < 6;
    const scale = (secondary ? 0.84 : 1.0) * (compact ? 0.94 : 1.0);

    ctx.save();
    if (secondary) ctx.globalAlpha *= 0.82;
    if (compact) {
        // 简化档：线宽 1–2px 起步，杜绝 0.5px 亚像素虚线在钉盘上抖成噪点
        ctx.lineJoin = 'round';
    }

    if (elemKey === 'pyro') {
        // 火焰：暖橙光晕 + 3 颗跃动火星与微焰（简化档只留 1 颗 1–2px 火星，不加深色外晕）
        if (!compact) {
            const gR = r * 1.38;
            const g = ctx.createRadialGradient(0, 0, r * 0.85, 0, 0, gR);
            g.addColorStop(0, 'rgba(255, 128, 32, 0.36)');
            g.addColorStop(1, 'rgba(255, 106, 20, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, gR, 0, Math.PI * 2);
            ctx.fill();
        }

        const count = compact ? 1 : (secondary ? 2 : 3);
        for (let i = 0; i < count; i++) {
            const ph = (t * 1.55 + i * 0.37) % 1;
            const a = -Math.PI * 0.5 + (i - (count - 1) / 2) * 0.82 + Math.sin(t * 7 + i * 2.1) * 0.22;
            const dist = r * (compact ? 1.02 + ph * 0.16 : 1.06 + ph * 0.34) * scale;
            const px = Math.cos(a) * dist;
            const py = Math.sin(a) * dist;
            const sr = Math.max(compact ? 1.15 : 1.0, r * (0.14 - ph * 0.05));
            ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#ff6a14';
            ctx.beginPath();
            ctx.arc(px, py, sr, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (elemKey === 'cryo') {
        // 冰霜：外绕 6 点晶芒角（缓慢旋动）
        const spin = t * 0.7;
        const spikes = compact ? 3 : (secondary ? 4 : 6);
        ctx.strokeStyle = 'rgba(186, 250, 255, 0.90)';
        ctx.lineWidth = Math.max(1.0, r * (compact ? 0.13 : 0.09));
        ctx.lineCap = 'round';
        for (let i = 0; i < spikes; i++) {
            const a = spin + (i * Math.PI * 2) / spikes;
            const r0 = r * 0.98;
            const r1 = r * (compact ? 1.14 : (i % 2 === 0 ? 1.28 : 1.18)) * scale;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
            ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
            ctx.stroke();
        }
    } else if (elemKey === 'lightning') {
        // 雷电：2 道细锐黄白跳动电弧
        const arcs = (secondary || compact) ? 1 : 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let b = 0; b < arcs; b++) {
            const a0 = b * Math.PI + Math.floor(t * 10) * 0.85;
            const arcR = r * (compact ? 1.08 : 1.16) * scale;
            ctx.beginPath();
            for (let s = 0; s <= 4; s++) {
                const a = a0 + (1.05 * s) / 4;
                const jag = (s === 0 || s === 4) ? 0 : (((s + b + Math.floor(t * 14)) % 2 === 0 ? 1 : -1) * r * 0.16);
                const px = Math.cos(a) * (arcR + jag);
                const py = Math.sin(a) * (arcR + jag);
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.strokeStyle = '#ffda1a';
            ctx.lineWidth = Math.max(1.1, r * 0.12);
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = Math.max(compact ? 0.9 : 0.55, r * 0.055);
            ctx.stroke();
        }
    } else if (elemKey === 'venom') {
        // 剧毒：荧光绿外边晕 + 上浮毒液气泡（简化档只留 1px 亮环）
        ctx.strokeStyle = 'rgba(30, 232, 91, 0.72)';
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        ctx.beginPath();
        ctx.arc(0, 0, r * (compact ? 1.04 : 1.07), 0, Math.PI * 2);
        ctx.stroke();

        const bubbles = compact ? 0 : (secondary ? 2 : 3);
        for (let i = 0; i < bubbles; i++) {
            const ph = (t * 0.95 + i * 0.34) % 1;
            const a = -Math.PI * 0.5 + (i - (bubbles - 1) / 2) * 0.95 + Math.sin(t * 3 + i) * 0.14;
            const dist = r * (1.10 + ph * 0.26) * scale;
            const bx = Math.cos(a) * dist;
            const by = Math.sin(a) * dist;
            const br = Math.max(1.0, r * 0.125);
            ctx.fillStyle = '#1ee85b';
            ctx.beginPath();
            ctx.arc(bx, by, br, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ebfff1';
            ctx.beginPath();
            ctx.arc(bx - br * 0.25, by - br * 0.25, br * 0.40, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (elemKey === 'wind') {
        // 疾风：青翠双旋流弧
        const spin = t * 3.1;
        ctx.lineCap = 'round';
        for (let k = 0; k < (compact ? 1 : 2); k++) {
            const a0 = spin + k * Math.PI;
            ctx.strokeStyle = k === 0 ? '#14e8c4' : '#9effef';
            ctx.lineWidth = Math.max(1.0, r * 0.11);
            ctx.beginPath();
            ctx.arc(0, 0, r * (compact ? 1.10 : (1.17 + k * 0.06)) * scale, a0, a0 + Math.PI * (compact ? 0.68 : 0.58));
            ctx.stroke();
        }
    } else if (elemKey === 'flying_sword') {
        // 飞剑：微缩悬剑尖绕核
        const count = compact ? 1 : (secondary ? 1 : 2);
        const orbitR = r * (compact ? 1.14 : 1.24) * scale;
        for (let i = 0; i < count; i++) {
            const a = t * 2.4 + (i * Math.PI * 2) / count;
            const sx = Math.cos(a) * orbitR;
            const sy = Math.sin(a) * orbitR;
            const len = Math.max(compact ? 2.2 : 2.6, r * 0.36);
            const w = Math.max(compact ? 1.0 : 0.85, r * 0.10);
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(a + Math.PI / 2);
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#24c8ff';
            ctx.lineWidth = Math.max(0.55, r * 0.05);
            ctx.beginPath();
            ctx.moveTo(len, 0);
            ctx.lineTo(-len * 0.2, -w);
            ctx.lineTo(-len * 0.65, 0);
            ctx.lineTo(-len * 0.2, w);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    } else if (elemKey === 'damage') {
        // 伤害：赤红 4 向棱芒
        const rays = compact ? 2 : (secondary ? 2 : 4);
        ctx.fillStyle = '#ff4747';
        for (let i = 0; i < rays; i++) {
            const a = (i * Math.PI * 2) / rays + Math.PI * 0.25;
            const r0 = r * 0.99;
            const r1 = r * (compact ? 1.16 : 1.24) * scale;
            const spread = 0.14;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
            ctx.lineTo(Math.cos(a - spread) * r0, Math.sin(a - spread) * r0);
            ctx.lineTo(Math.cos(a + spread) * r0, Math.sin(a + spread) * r0);
            ctx.closePath();
            ctx.fill();
        }
    } else if (elemKey === 'pierce') {
        // 穿透：紫晶破甲环 + 双尖晶簇
        const ringR = r * (compact ? 1.08 : 1.16) * scale;
        ctx.strokeStyle = 'rgba(208, 148, 255, 0.82)';
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();
        const tips = 2;
        ctx.fillStyle = '#faf5ff';
        for (let i = 0; i < tips; i++) {
            const a = -Math.PI * 0.5 + i * Math.PI + t * 0.9;
            ctx.save();
            ctx.rotate(a);
            ctx.beginPath();
            ctx.moveTo(ringR + r * (compact ? 0.11 : 0.18), 0);
            ctx.lineTo(ringR - r * 0.06, -r * 0.10);
            ctx.lineTo(ringR - r * 0.06, r * 0.10);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
    } else if (elemKey === 'bounce') {
        // 弹射：粉金双弹性波环
        const spin = t * 2.0;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#ff5eb5';
        ctx.lineWidth = Math.max(1.0, r * 0.11);
        for (let k = 0; k < (compact ? 1 : 2); k++) {
            const a0 = spin + k * Math.PI;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.16 * scale, a0, a0 + Math.PI * 0.52);
            ctx.stroke();
        }
        if (!compact) {
            ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
            ctx.lineWidth = Math.max(0.65, r * 0.065);
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.24 * scale, spin + 0.4, spin + 0.4 + Math.PI * 0.35);
            ctx.stroke();
        }
    } else if (elemKey === 'laser') {
        // 激光：青蓝聚能镜晕 + 4 向微准星
        const lensR = r * (compact ? 1.10 : 1.20) * scale;
        ctx.strokeStyle = 'rgba(125, 216, 255, 0.85)';
        ctx.lineWidth = Math.max(1.0, r * 0.095);
        ctx.beginPath();
        ctx.arc(0, 0, lensR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(0.8, r * 0.08);
        const ticks = compact ? 2 : 4;
        for (let i = 0; i < ticks; i++) {
            const a = (i * Math.PI * 2) / ticks;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * (lensR - r * 0.08), Math.sin(a) * (lensR - r * 0.08));
            ctx.lineTo(Math.cos(a) * (lensR + r * 0.15), Math.sin(a) * (lensR + r * 0.15));
            ctx.stroke();
        }
    } else if (elemKey === 'scatter') {
        // 散射：3 颗金琥珀绕核微珠
        const orbitR = r * (compact ? 1.10 : 1.20) * scale;
        const beads = compact ? 2 : 3;
        for (let i = 0; i < beads; i++) {
            const a = t * 1.8 + (i * Math.PI * 2) / beads;
            ctx.fillStyle = '#ffa214';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * orbitR, Math.sin(a) * orbitR, Math.max(compact ? 1.2 : 1.0, r * 0.12), 0, Math.PI * 2);
            ctx.fill();
            if (compact) continue;
            ctx.fillStyle = '#fffbeb';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * orbitR, Math.sin(a) * orbitR, Math.max(0.5, r * 0.055), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (elemKey === 'explosive') {
        // 爆破：赤金脉冲警示虚环
        const ringR = r * (compact ? 1.10 + 0.03 * Math.sin(t * 9) : 1.18 + 0.04 * Math.sin(t * 9)) * scale;
        ctx.strokeStyle = '#ff6a14';
        ctx.lineWidth = Math.max(1.1, r * 0.11);
        ctx.setLineDash(compact
            ? [Math.max(2, r * 0.34), Math.max(1.8, r * 0.26)]
            : [Math.max(2, r * 0.28), Math.max(1.8, r * 0.22)]);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, t * 1.2, t * 1.2 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    } else if (elemKey === 'overcharge') {
        // 过载：电浆蓝紫双环 + 3 个高压节点
        const ringR = r * (compact ? 1.10 : 1.18) * scale;
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();
        const nodes = compact ? 2 : 3;
        for (let i = 0; i < nodes; i++) {
            const a = -t * 2.8 + (i * Math.PI * 2) / nodes;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * ringR, Math.sin(a) * ringR, Math.max(1.0, r * 0.11), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (elemKey === 'echo') {
        // 回响：靛蓝声波扩散弧
        const ph = (t * 1.4) % 1;
        ctx.strokeStyle = `rgba(148, 189, 255, ${(0.78 * (1 - ph * 0.65)).toFixed(2)})`;
        ctx.lineWidth = Math.max(0.85, r * 0.09);
        ctx.beginPath();
        ctx.arc(0, 0, r * (compact ? 1.06 : 1.12 + ph * 0.24) * scale, -Math.PI * 0.72, Math.PI * 0.72);
        ctx.stroke();
    } else if (elemKey === 'rainbow') {
        // 彩虹棱镜：六色微环
        const hues = compact
            ? ['#ff4d4d', '#ffda1a', '#14e0ff']
            : ['#ff4d4d', '#ffa214', '#ffda1a', '#1ee85b', '#14e0ff', '#cf4aff'];
        const ringR = r * (compact ? 1.10 : 1.18) * scale;
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        for (let i = 0; i < hues.length; i++) {
            const a0 = t * 1.2 + (i * Math.PI * 2) / hues.length;
            ctx.strokeStyle = hues[i];
            ctx.beginPath();
            ctx.arc(0, 0, ringR, a0, a0 + (Math.PI * 2) / hues.length + 0.06);
            ctx.stroke();
        }
    } else if (elemKey === 'matryoshka') {
        // 套娃：洋红双环+外绕微珠
        const ringR = r * (compact ? 1.08 : 1.17) * scale;
        ctx.strokeStyle = 'rgba(242, 133, 255, 0.80)';
        ctx.lineWidth = Math.max(0.85, r * 0.09);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < (compact ? 0 : 2); i++) {
            const a = t * 1.9 + i * Math.PI;
            ctx.fillStyle = '#fff2ff';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * ringR, Math.sin(a) * ringR, Math.max(1.1, r * 0.12), 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (elemKey === 'miracle' || elemKey === 'resonance') {
        // 奇迹/共鸣：星辉彩芒四星闪耀
        const orbitR = r * (compact ? 1.12 : 1.22) * scale;
        for (let i = 0; i < (compact ? 1 : 2); i++) {
            const a = t * 1.5 + i * Math.PI + 0.4;
            _drawFourPointStar(
                ctx,
                Math.cos(a) * orbitR,
                Math.sin(a) * orbitR,
                Math.max(compact ? 2.0 : 2.2, r * 0.26),
                Math.max(compact ? 0.9 : 0.55, r * 0.065),
                i === 0 ? '#fef08a' : pal.rim,
                0.92
            );
        }
    }
    ctx.restore();
}

/**
 * 全站唯一统一单引擎弹珠核心渲染器（Ver 15.1）：
 *  - 亮金/秘银/鎏紫/耀金/星辉 5 档提亮锻造外环（环厚 r*0.14~0.19，核占比 81%~86%）
 *  - 高饱和自发光琉璃核心（单元素刻纹 / 多元素融合涡流）
 *  - 世界坐标系固定光照与高光（绝不随自转旋转）
 *  - 单珠自带精炼微特效（r >= 6 && opts.vfx !== false）
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} opts
 */
export function drawUnifiedOrb(ctx, opts = {}) {
    if (!ctx) return;
    const marble = opts.marble || null;
    const recipe = opts.recipe || null;
    const x = opts.x ?? marble?.pos?.x ?? marble?.x ?? 0;
    const y = opts.y ?? marble?.pos?.y ?? marble?.y ?? 0;
    const r = Math.max(2.6, Number(opts.radius ?? marble?.radius ?? marble?.r ?? 8) || 8);
    const rot = Number.isFinite(opts.rot)
        ? opts.rot
        : (Number.isFinite(marble?.rollAngle) ? marble.rollAngle : (Number.isFinite(marble?.rot) ? marble.rot : 0));
    const ts = Number.isFinite(opts.ts)
        ? opts.ts
        : (Number.isFinite(opts.time) ? opts.time * 1000 : (typeof performance !== 'undefined' ? performance.now() : 0));
    const tSec = ts / 1000;
    const dimmed = !!opts.dimmed;
    const compact = opts.compact === true;
    const isMiracle = !!(opts.miracle || marble?.miracle || marble?.def?.miracle || recipe?._isMiracle);

    const tier = normalizeMarbleTier(opts.tier || opts.rarity)
        || resolveMarbleTier(isMiracle ? { miracle: true } : (marble || recipe || opts.type || 'white'));
    const coolTier = tier === 'rare' || tier === 'epic';
    const expressRail = !coolTier && !!(opts.expressRail || marble?.expressRail);
    const tierSpec = MARBLE_TIER_SPEC[tier] || MARBLE_TIER_SPEC.common;

    const elements = extractOrbElements({ ...opts, marble, recipe, miracle: isMiracle });
    const type = elements.length > 0
        ? elements[0].key
        : _resolveVisualType({ ...opts, marble, recipe, miracle: isMiracle });
    const pal = MARBLE_VISUAL_PALETTE[type] || MARBLE_VISUAL_PALETTE.white;

    // 外环厚度严格收束至 r * 0.14~0.19（为内部高饱和自发光琉璃核留出 81%~86% 视觉面积/直径）
    const bezelRatio = tierSpec.bezelRatio || (tier === 'transcendent' ? 0.19
        : (tier === 'legendary' ? 0.18
            : (tier === 'epic' ? 0.165
                : (tier === 'rare' ? 0.15 : 0.14))));
    const bezelW = Math.max(0.95, r * bezelRatio);
    const innerR = Math.max(2.0, r - bezelW);
    const pulse = 0.55 + 0.45 * Math.sin(ts * (tier === 'transcendent' ? 0.011 : 0.0075) + (marble?.id || 0));

    ctx.save();
    ctx.translate(x, y);
    if (dimmed) ctx.globalAlpha *= 0.56;

    // ── Layer 1: 世界坐标系固定右下接触投影（绝不自转） ──
    if (opts.shadow !== false) {
        const shGrad = ctx.createRadialGradient(r * 0.20, r * 0.26, r * 0.08, r * 0.20, r * 0.26, r * 1.14);
        shGrad.addColorStop(0, 'rgba(2, 6, 18, 0.52)');
        shGrad.addColorStop(0.62, 'rgba(2, 6, 18, 0.20)');
        shGrad.addColorStop(1, 'rgba(2, 6, 18, 0)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.arc(r * 0.20, r * 0.26, r * 1.14, 0, Math.PI * 2);
        ctx.fill();
    }

    // ── Layer 2: 世界坐标系品阶外光晕 + 元素自发光透射晕（绝不自转） ──
    // @perf-impact: 稀有与史诗外晕始终按品阶着色，密道和雷电等暖色核心不能覆盖。
    if (!dimmed && opts.showRarityRing !== false) {
        // 球体本身的高饱和元素内光外溢（彻底消除发暗死板感）
        if (type !== 'white' && type !== 'normal') {
            const elemHaloR = r * 1.18;
            const ehg = ctx.createRadialGradient(0, 0, r * 0.72, 0, 0, elemHaloR);
            ehg.addColorStop(0, coolTier ? tierSpec.glowColor : pal.emissive);
            ehg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.save();
            ctx.globalAlpha *= tier === 'common' ? 0.18 : 0.30;
            ctx.fillStyle = ehg;
            ctx.beginPath();
            ctx.arc(0, 0, elemHaloR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        if (tier === 'transcendent' || expressRail) {
            ctx.save();
            const haloR = r * 1.32;
            const hg = ctx.createRadialGradient(0, 0, r * 0.76, 0, 0, haloR);
            hg.addColorStop(0, expressRail ? 'rgba(254, 240, 138, 0.62)' : 'rgba(254, 240, 138, 0.50)');
            hg.addColorStop(0.55, 'rgba(103, 232, 249, 0.28)');
            hg.addColorStop(1, 'rgba(168, 85, 247, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(254, 240, 138, ${(0.38 + 0.16 * pulse).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.15, r * 0.13);
            ctx.beginPath();
            ctx.arc(0, 0, r + Math.max(1.5, r * 0.15), 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(103, 232, 249, ${(0.30 + 0.14 * (1 - pulse)).toFixed(2)})`;
            ctx.lineWidth = Math.max(0.95, r * 0.095);
            const drift = ts * 0.0013;
            for (let s = 0; s < 3; s++) {
                const a0 = drift + (s * Math.PI * 2) / 3;
                ctx.beginPath();
                ctx.arc(0, 0, r * 1.24, a0, a0 + 0.98);
                ctx.stroke();
            }
            ctx.restore();
        } else if (tier === 'legendary') {
            ctx.save();
            const haloR = r * 1.30;
            const hg = ctx.createRadialGradient(0, 0, r * 0.80, 0, 0, haloR);
            hg.addColorStop(0, `rgba(253, 224, 71, ${(0.42 + 0.18 * pulse).toFixed(2)})`);
            hg.addColorStop(1, 'rgba(245, 158, 11, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(254, 240, 138, ${(0.60 + 0.30 * pulse).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.05, r * 0.11);
            ctx.beginPath();
            ctx.arc(0, 0, r + Math.max(1.4, r * 0.14), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        } else if (tier === 'epic') {
            ctx.save();
            const haloR = r * 1.26;
            const hg = ctx.createRadialGradient(0, 0, r * 0.80, 0, 0, haloR);
            hg.addColorStop(0, `rgba(216, 180, 254, ${(0.36 + 0.16 * pulse).toFixed(2)})`);
            hg.addColorStop(0.58, `rgba(168, 85, 247, ${(0.18 + 0.10 * pulse).toFixed(2)})`);
            hg.addColorStop(1, 'rgba(168, 85, 247, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(0, 0, haloR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (tier === 'rare') {
            ctx.save();
            ctx.strokeStyle = 'rgba(186, 230, 253, 0.56)';
            ctx.lineWidth = Math.max(0.85, r * 0.09);
            ctx.beginPath();
            ctx.arc(0, 0, r + 0.9, -Math.PI * 0.94, -Math.PI * 0.18);
            ctx.stroke();
            ctx.restore();
        }
    }

    // ── Layer 3: 世界坐标系 5 档提亮锻造金属外环（环厚收束 r*0.14~0.19，高光通透不压黑） ──
    ctx.save();
    const ringGrad = ctx.createLinearGradient(-r * 0.86, -r * 0.86, r * 0.86, r * 0.86);
    const stops = tierSpec.ringStops;
    for (let i = 0; i < stops.length; i++) {
        ringGrad.addColorStop(i / Math.max(1, stops.length - 1), stops[i]);
    }
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // 金属环左上锐利斜切亮边（5 档皆具明亮金属反光）
    ctx.strokeStyle = tierSpec.bevelHi;
    ctx.lineWidth = Math.max(0.85, r * (tier === 'common' ? 0.095 : (tier === 'rare' ? 0.12 : 0.11)));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r - bezelW * 0.26, -Math.PI * 0.92, -Math.PI * 0.26);
    ctx.stroke();

    // 金属环右下细微暖/冷反光边，保持整圈金属立体通透不发死黑
    ctx.strokeStyle = tierSpec.ringRim;
    ctx.globalAlpha *= 0.36;
    ctx.lineWidth = Math.max(0.65, r * 0.065);
    ctx.beginPath();
    ctx.arc(0, 0, r - bezelW * 0.28, Math.PI * 0.14, Math.PI * 0.54);
    ctx.stroke();
    ctx.globalAlpha = dimmed ? 0.56 : 1;

    // 史诗：淬火鎏紫秘金内嵌耀金细丝环
    if (!compact && tier === 'epic') {
        ctx.strokeStyle = 'rgba(243, 232, 255, 0.85)';
        ctx.lineWidth = Math.max(0.75, r * 0.07);
        ctx.beginPath();
        ctx.arc(0, 0, innerR + bezelW * 0.34, 0, Math.PI * 2);
        ctx.stroke();
    }

    // 传说：皇室耀金 4 向浮雕铆钉 + 赤金嵌丝
    if (!compact && tier === 'legendary') {
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
        ctx.lineWidth = Math.max(0.75, r * 0.07);
        ctx.beginPath();
        ctx.arc(0, 0, innerR + bezelW * 0.22, 0, Math.PI * 2);
        ctx.stroke();
        if (r >= 6.5) {
            const studR = innerR + bezelW * 0.54;
            const pipR = Math.max(0.8, r * 0.085);
            for (let k = 0; k < 4; k++) {
                const a = (k * Math.PI) / 2;
                const sx = Math.cos(a) * studR;
                const sy = Math.sin(a) * studR;
                ctx.fillStyle = '#92400e';
                ctx.beginPath();
                ctx.arc(sx + 0.3, sy + 0.3, pipR + 0.2, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(sx, sy, pipR, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    // 超凡：6 点星辉微冠铆钉
    if (!compact && tier === 'transcendent' && r >= 6) {
        const studR = innerR + bezelW * 0.52;
        const pipR = Math.max(0.75, r * 0.08);
        for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 - Math.PI / 6;
            const sx = Math.cos(a) * studR;
            const sy = Math.sin(a) * studR;
            ctx.fillStyle = k % 2 === 0 ? '#ffffff' : '#67e8f9';
            ctx.beginPath();
            ctx.arc(sx, sy, pipR, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // 轻量内倒角托槽（收细收淡，绝不把球芯压黑）
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.lineWidth = Math.max(0.65, r * 0.065);
    ctx.beginPath();
    ctx.arc(0, 0, innerR + 0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // ── Layer 4 & 5 & 6: 高饱和自发光琉璃核心 + 旋转元素纹/融色涡流 + 世界锁定通透立体光影 ──
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.clip();

    // 4. 世界坐标系高饱和自发光宝石核体积渐变（中心炽亮白核 -> 高饱和纯色中域 -> 透亮彩底，杜绝黑泥！）
    const baseGrad = ctx.createRadialGradient(-innerR * 0.26, -innerR * 0.28, innerR * 0.04, 0, 0, innerR * 1.06);
    if (!compact && tier === 'transcendent' && (type === 'miracle' || type === 'rainbow')) {
        baseGrad.addColorStop(0, '#ffffff');
        baseGrad.addColorStop(0.28, '#ffda1a');
        baseGrad.addColorStop(0.64, '#cf4aff');
        baseGrad.addColorStop(1, '#312e81');
    } else {
        baseGrad.addColorStop(0, pal.core);
        baseGrad.addColorStop(0.26, pal.lit);
        baseGrad.addColorStop(0.66, pal.mid);
        baseGrad.addColorStop(1, pal.deep);
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);

    // 内部强烈自发光中心辉光（使球芯仿佛内置炼金发光晶核）
    if (type !== 'white' && type !== 'normal') {
        const innerGlow = ctx.createRadialGradient(0, 0, innerR * 0.04, 0, 0, innerR * 0.92);
        innerGlow.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
        innerGlow.addColorStop(0.45, pal.emissive);
        innerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = innerGlow;
        ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);
    }

    // 超凡档叠加星辉虹彩核底光
    if (!compact && tier === 'transcendent') {
        const iriGrad = ctx.createLinearGradient(-innerR, -innerR, innerR, innerR);
        iriGrad.addColorStop(0, 'rgba(254, 240, 138, 0.26)');
        iriGrad.addColorStop(0.5, 'rgba(103, 232, 249, 0.18)');
        iriGrad.addColorStop(1, 'rgba(244, 114, 182, 0.24)');
        ctx.fillStyle = iriGrad;
        ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);
    }

    // 5. 仅内部多元素涡流 / 元素刻纹 / 超凡棱镜刻面随物理角度自转（世界光影绝不随其旋转！）
    ctx.save();
    ctx.rotate(rot);
    // @perf-impact: 实弹只保留一层元素徽纹，不叠加超凡棱镜刻面与闪星。
    const emblemTier = compact ? 'common' : tier;
    if (elements.length >= 2) {
        _drawMultiElementCore(ctx, elements, innerR, emblemTier);
    } else {
        _drawInteriorEmblem(ctx, type, innerR, pal, emblemTier);
    }
    ctx.restore();

    // 6a. 世界坐标系锁定：轻透球面边缘体积影（严控最大不透明度 <=0.34，绝不压暗高饱和发光核心）
    const shadeGrad = ctx.createRadialGradient(-innerR * 0.36, -innerR * 0.38, innerR * 0.44, innerR * 0.22, innerR * 0.24, innerR * 1.15);
    shadeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shadeGrad.addColorStop(0.68, 'rgba(8, 12, 28, 0.04)');
    shadeGrad.addColorStop(0.88, 'rgba(6, 10, 24, 0.20)');
    shadeGrad.addColorStop(1, 'rgba(4, 8, 20, 0.34)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);

    // 6b. 世界坐标系锁定：通透琉璃内发光环 + 右下反光月牙
    ctx.save();
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha *= tier === 'common' ? 0.56 : 0.78;
    ctx.lineWidth = Math.max(0.9, innerR * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, innerR * 0.84, Math.PI * 0.08, Math.PI * 0.58);
    ctx.stroke();

    // 右下亮白微月牙反光
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = Math.max(0.6, innerR * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, innerR * 0.76, Math.PI * 0.18, Math.PI * 0.46);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // 结束球芯裁剪

    // ── Layer 7: 世界坐标系锁定：按 5 档工艺分化的左上主高光系统（绝对不旋转！） ──
    ctx.save();
    if (compact || tier === 'common') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.lineWidth = Math.max(0.85, innerR * 0.12);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.74, -Math.PI * 0.86, -Math.PI * 0.48);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.34, -innerR * 0.36, Math.max(0.95, innerR * 0.25), Math.max(0.7, innerR * 0.15), -Math.PI * 0.25);
        ctx.fill();
    } else if (tier === 'rare') {
        ctx.strokeStyle = 'rgba(240, 249, 255, 0.86)';
        ctx.lineWidth = Math.max(0.95, innerR * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.74, -Math.PI * 0.88, -Math.PI * 0.42);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.35, -innerR * 0.37, Math.max(1.0, innerR * 0.24), Math.max(0.72, innerR * 0.14), -Math.PI * 0.25);
        ctx.fill();
    } else if (tier === 'epic') {
        ctx.strokeStyle = 'rgba(250, 232, 255, 0.84)';
        ctx.lineWidth = Math.max(0.95, innerR * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.74, -Math.PI * 0.87, -Math.PI * 0.42);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.35, -innerR * 0.36, Math.max(1.05, innerR * 0.25), Math.max(0.75, innerR * 0.14), -Math.PI * 0.25);
        ctx.fill();

        ctx.fillStyle = 'rgba(243, 232, 255, 0.92)';
        ctx.beginPath();
        ctx.arc(-innerR * 0.08, -innerR * 0.56, Math.max(0.75, innerR * 0.12), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(245, 208, 254, 0.72)';
        ctx.beginPath();
        ctx.arc(innerR * 0.38, innerR * 0.36, Math.max(0.65, innerR * 0.10), 0, Math.PI * 2);
        ctx.fill();
    } else if (tier === 'legendary') {
        ctx.strokeStyle = 'rgba(255, 251, 235, 0.90)';
        ctx.lineWidth = Math.max(1.0, innerR * 0.15);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.74, -Math.PI * 0.88, -Math.PI * 0.40);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.34, -innerR * 0.36, Math.max(1.05, innerR * 0.23), Math.max(0.75, innerR * 0.14), -Math.PI * 0.25);
        ctx.fill();

        const starSize = Math.max(2.6, r * (0.44 + 0.08 * pulse));
        _drawFourPointStar(ctx, -r * 0.34, -r * 0.36, starSize, Math.max(0.65, starSize * 0.18), '#ffffff', 0.96);
    } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.lineWidth = Math.max(1.05, innerR * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.75, -Math.PI * 0.90, -Math.PI * 0.38);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        _safeEllipse(ctx, -innerR * 0.34, -innerR * 0.36, Math.max(1.1, innerR * 0.24), Math.max(0.78, innerR * 0.15), -Math.PI * 0.25);
        ctx.fill();

        const starSize = Math.max(3.2, r * (0.52 + 0.10 * pulse));
        _drawFourPointStar(ctx, -r * 0.35, -r * 0.37, starSize, Math.max(0.7, starSize * 0.17), '#ffffff', 0.98);
        _drawFourPointStar(ctx, r * 0.36, r * 0.32, starSize * 0.58, Math.max(0.5, starSize * 0.11), '#67e8f9', 0.88);
    }

    // ── Layer 8: 世界坐标系精致外轮廓线（提亮金属收边，绝不用粗黑框包暗） ──
    ctx.strokeStyle = tier === 'transcendent'
        ? 'rgba(254, 240, 138, 0.96)'
        : tierSpec.outerInk;
    ctx.lineWidth = Math.max(0.85, r * 0.095);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // ── Layer 9: 单弹珠自带精炼微特效（r >= 4.5 && opts.vfx !== false） ──
    // [P1 #13] 钉盘弹珠半径 = round(5.8 * p.s)：p.s < 1.03 时 r 落在 4.5–5.x，旧门槛 r >= 6
    // 会让 19 种元素微特效全部静默跳过。门槛放宽到 4.5，4.5 <= r < 6 走 1–2px 简化档（见函数内 compact）。
    // @perf-impact: 蓝、紫品阶只在镶边内补一笔同色反光，不派发暖色元素火花。
    if (!dimmed && opts.vfx !== false && r >= 4.5) {
        if (coolTier) {
            ctx.strokeStyle = tierSpec.ringStops[1];
            ctx.lineWidth = Math.max(0.6, r * 0.06);
            ctx.beginPath();
            ctx.arc(0, 0, r - bezelW * 0.5, 0.18, 0.52 + 0.22 * pulse);
            ctx.stroke();
            if (r >= 6) {
                ctx.strokeStyle = tierSpec.ringRim;
                ctx.beginPath();
                ctx.arc(0, 0, r - bezelW * 0.5, 0.18, 0.30);
                ctx.stroke();
            }
        } else if (elements.length > 0) {
            _drawSingleElementMicroVfx(ctx, elements[0].key, r, tSec, false);
            if (elements.length >= 2) {
                _drawSingleElementMicroVfx(ctx, elements[1].key, r, tSec, true);
            }
        } else if (tier === 'transcendent' || isMiracle) {
            _drawSingleElementMicroVfx(ctx, 'miracle', r, tSec, false);
        }
    }

    ctx.restore();
}

/**
 * 兼容既有导出签名：`drawMetallicMarble` 与 `drawUnifiedOrb` 100% 同源单引擎执行
 */
export function drawMetallicMarble(ctx, opts = {}) {
    return drawUnifiedOrb(ctx, opts);
}

const _metallicCanvasCache = new Map();

/**
 * 渲染缓存的 5 档统一金属琉璃弹珠离屏画布（供 DOM 托盘、飞行落珠、顶栏配比条等复用）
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

    const pad = Math.max(8, Math.round(reqDia * 0.30));
    const size = reqDia + pad * 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        drawUnifiedOrb(ctx, {
            x: size * 0.5,
            y: size * 0.5,
            radius: reqDia * 0.46,
            type,
            tier,
            recipe: isObj ? marbleOrOpts.recipe : null,
            elements: isObj ? marbleOrOpts.elements : null,
            miracle: tier === 'transcendent' && (isObj ? !!marbleOrOpts.miracle : type === 'miracle'),
            expressRail: !!express,
            rot: 0.35,
            ts: 0,
            shadow: true,
            showRarityRing: true,
            vfx: true,
        });
    }
    if (_metallicCanvasCache.size > 160) {
        _metallicCanvasCache.delete(_metallicCanvasCache.keys().next().value);
    }
    _metallicCanvasCache.set(key, canvas);
    return canvas;
}
