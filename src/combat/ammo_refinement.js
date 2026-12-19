/**
 * src/combat/ammo_refinement.js — [Ver 13.1] 概率淬火与八大独立超凡精炼核心引擎
 *
 * 统一 `_refine` 数据契约（单一事实源）：
 *  - 绝不覆写原生 `recipe.wind` / `recipe.type = 'flying_sword'` / `recipe._replaceWithSonSword`，
 *    彻底规避 `isSingleShotLockedRecipe()` 清零连射的 -83% 伤害暴跌。
 *  - 所有精炼态统一存在 `recipe._refine`:
 *      { forms: { [formKey]: { rank: 1|2|3 } }, pity: { [formKey]: number }, lastRefinedRound: number|null }
 * [Ver 17.1] 精炼台/熔炉已改为「浓缩转化（Attribute Condensation）」：
 *  - 确定性 100% 消耗溢层换取永久乘区，落盘 `recipe._condensed[attrKey] = { rank, mult, totalCondensed, lastRound }`；
 *  - 精炼台**不再产出** 8 大超凡形态（超凡子弹唯一出货途径：分馏仪 + 子弹包）；
 *  - 下方 8 大形态的元数据/读接口（REFINEMENT_RECIPES、getRefineRank、getAllRefinedForms…）完整保留仅供图鉴与战斗钩子读取。
 *
 * 八大独立超凡形态 `formKey`（只读元数据）：
 *      1. wind       (🌪️ 疾风 · bounce)     Ⅰ 3→12(+10%/层) / Ⅱ 6→15 / Ⅲ 9→18，消耗 2/4/6，保底 2
 *      2. sword      (⚔️ 飞剑 · pierce)     Ⅰ 2→8(+15%/层)  / Ⅱ 4→10 / Ⅲ 6→12，消耗 1/2/4，保底 1
 *      3. cluster    (☄️ 集束星雨 · scatter) Ⅰ 2→8(+15%/层)  / Ⅱ 4→10 / Ⅲ 6→12，消耗 1/2/4，保底 1
 *      4. solar      (🌋 熔核 · pyro)       Ⅰ 3→12(+10%/层) / Ⅱ 6→15 / Ⅲ 9→18，消耗 2/4/6，保底 1
 *      5. permafrost (🧊 冰棺 · cryo)       Ⅰ 3→12(+10%/层) / Ⅱ 6→15 / Ⅲ 9→18，消耗 2/4/6，保底 1
 *      6. tesla      (🌩️ 磁暴 · lightning)  Ⅰ 3→12(+10%/层) / Ⅱ 6→15 / Ⅲ 9→18，消耗 2/4/6，保底 1
 *      7. plague     (☣️ 瘟疫 · venom)      Ⅰ 3→12(+10%/层) / Ⅱ 6→15 / Ⅲ 9→18，消耗 2/4/6，保底 1
 *      8. prism      (🌈 棱镜反应核 · ≥2元素，绝不碰 scatter)
 *                    Ⅰ 4→12(+10%/层) / Ⅱ 7→15 / Ⅲ 10→18，消耗 2/4/6，各在场元素保底 1
 */
import { workshopCloneRecipes } from '../workshop_flow.js';
import {
    consumeWorkshopMasteryCatalyst,
    hasWorkshopMasteryCatalyst,
    syncWorkshopMasteryCatalyst,
} from '../world_march/facility_workshop_bridge.js';
import {
    CONDENSATION_TIERS as CONDENSATION_TIER_TABLE,
    MAX_BULLET_ATTR_LAYERS,
    STACKABLE_ATTR_KEYS,
    clampSingleLayerSpecials,
    getCondensedEntries,
    getCondensedMultiplier,
    getCondensedState,
    getCondensedTotalRank,
    getInjectionStatus,
    readAttrLayers,
    readAttrOverflow,
    recordAttrPeakLayers,
    resolveBulletAttrPerks,
} from './attribute_scaling.js';

export const ELEMENTAL_REFINE_KEYS = Object.freeze(['pyro', 'cryo', 'lightning', 'venom']);
export const MAX_REFINE_PER_RUN = 6;

export function getRunRefineCap(game) {
    const mode = game?.campaignMode || 'standard_20f';
    if (mode !== 'campaign_100f' && mode !== 'endless_101+') {
        return MAX_REFINE_PER_RUN;
    }
    const round = Math.max(1, Math.floor(Number(game?.round) || 1));
    const actBonusSteps = Math.floor((round - 1) / 20);
    return MAX_REFINE_PER_RUN + actBonusSteps * 4;
}
export const MAX_REFINE_RANK = 3;
export const REFINE_BASE_CHANCE = 0.05;
export const REFINE_MAX_CHANCE = 0.45;
export const REFINE_FAILURE_PITY_STEP = 0;
export const REFINE_FAILURE_FRAGMENT_REFUND = 3;
export const ROMAN_RANKS = Object.freeze(['', 'Ⅰ', 'Ⅱ', 'Ⅲ']);
export const DISCOVERED_REFINE_STORAGE_KEY = 'echo_alchemist_v133_discovered_refine_forms';

function safeRefineStorage() {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
}

function readPersistedDiscoveredForms() {
    const store = safeRefineStorage();
    if (!store) return [];
    try {
        const raw = store.getItem(DISCOVERED_REFINE_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.map(normalizeRefineFormKey).filter(Boolean);
    } catch {
        return [];
    }
}

function writePersistedDiscoveredForms(formKeys) {
    const store = safeRefineStorage();
    if (!store) return false;
    try {
        const clean = Array.from(new Set((formKeys || []).map(normalizeRefineFormKey).filter(Boolean)));
        store.setItem(DISCOVERED_REFINE_STORAGE_KEY, JSON.stringify(clean));
        return true;
    } catch {
        return false;
    }
}

/**
 * [Ver 13.3] 获取当前已觉醒/已发现的超凡形态集合（局内 + 弹药现有形态 + 本地持久图鉴）
 * 注：测试或新档隔离可通过 `game._ignorePersistedRefinementDiscovery = true` 跳过 localStorage。
 */
export function getDiscoveredRefinementForms(game = null) {
    const set = new Set();
    if (game && !game._ignorePersistedRefinementDiscovery) {
        for (const k of readPersistedDiscoveredForms()) set.add(k);
    }
    if (Array.isArray(game?.discoveredRefinementForms)) {
        for (const raw of game.discoveredRefinementForms) {
            const k = normalizeRefineFormKey(raw);
            if (k) set.add(k);
        }
    } else if (game?.discoveredRefinementForms instanceof Set) {
        for (const raw of game.discoveredRefinementForms) {
            const k = normalizeRefineFormKey(raw);
            if (k) set.add(k);
        }
    }
    // 若玩家当前持有任意已觉醒该形态的子弹，视为已发现
    const pools = [
        ...(Array.isArray(game?.ammoQueue) ? game.ammoQueue : []),
        ...(Array.isArray(game?.ammoVault) ? game.ammoVault : []),
        ...(Array.isArray(game?.workshopRun?.baseMagazine) ? game.workshopRun.baseMagazine : []),
    ];
    for (const r of pools) {
        for (const f of getAllRefinedForms(r)) {
            set.add(f.formKey);
        }
    }
    return set;
}

/**
 * [Ver 13.3] 判断指定超凡形态是否已觉醒发现（未发现前仅展示为「？？？ 形态 + 概率」）
 */
export function isRefinementFormDiscovered(game, formKey, recipe = null) {
    const key = normalizeRefineFormKey(formKey);
    if (!key) return false;
    if (recipe && getRefineRank(recipe, key) > 0) return true;
    return getDiscoveredRefinementForms(game).has(key);
}

/**
 * [Ver 13.3] 记录超凡形态首次觉醒发现（同步写入 game 与 localStorage）
 */
export function markRefinementFormDiscovered(game, formKey) {
    const key = normalizeRefineFormKey(formKey);
    if (!key) return false;
    const prev = getDiscoveredRefinementForms(game);
    const newlyDiscovered = !prev.has(key);
    prev.add(key);
    if (game && typeof game === 'object') {
        game.discoveredRefinementForms = Array.from(prev);
    }
    if (!game?._ignorePersistedRefinementDiscovery) {
        writePersistedDiscoveredForms(Array.from(prev));
    }
    return newlyDiscovered;
}

/**
 * [Ver 13.3] 超凡淬火功能区按需解锁判据：
 * 仅当玩家当前弹匣/库存中至少 1 枚子弹满足任意超凡形态门槛，或已持有任意超凡形态时，才解锁展示淬火功能区与入口。
 */
export function isRefinementFeatureUnlocked(game, context = null) {
    if (!game) return false;
    const targets = collectRefinementTargets(game, context);
    return targets.some(t => t.hasEligible
        || (Array.isArray(t.refinedForms) && t.refinedForms.length > 0)
        || (Array.isArray(t.condensed) && t.condensed.length > 0));
}

const FORM_KEY_ALIASES = Object.freeze({
    wind_refine: 'wind',
    sword_refine: 'sword',
    cluster_refine: 'cluster',
    solar_refine: 'solar',
    permafrost_refine: 'permafrost',
    tesla_refine: 'tesla',
    plague_refine: 'plague',
    prism_refine: 'prism',
});

function round4(n) {
    return Math.round(n * 10000) / 10000;
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function freezeTiers(t1, t2, t3) {
    return Object.freeze({
        1: Object.freeze({ rank: 1, roman: 'Ⅰ', ...t1 }),
        2: Object.freeze({ rank: 2, roman: 'Ⅱ', ...t2 }),
        3: Object.freeze({ rank: 3, roman: 'Ⅲ', ...t3 }),
    });
}

const _RECIPE_MAP = {
    wind: Object.freeze({
        id: 'wind',
        formKey: 'wind',
        name: '疾风',
        fullName: '疾风精炼',
        shortName: '疾风',
        icon: '🌪️',
        sourceAttr: 'bounce',
        sourceLabel: '弹射',
        color: '#5eead4',
        bg: 'rgba(94, 234, 212, 0.18)',
        border: 'rgba(94, 234, 212, 0.72)',
        floor: 4,
        step: 0.015,
        requireSummary: '弹射 28/46/70 起炼（≥3★，无保底）',
        costSummary: '成功耗 8/14/20 弹射（留 4）',
        gainSummary: '4锚风阵(蝶/道/核/飓) → 聚怪减速 → 6锚终阵',
        desc: '淬炼弹射余威铸就超凡疾风态：保留 ≥4 层弹射与全部连射，每跳落风锚按真实几何构型自动织出蝴蝶双三角/风道/风暴核/大飓风，高阶叠加网格安全聚怪与 6 锚风暴。',
        tiers: freezeTiers(
            { minReq: 28, fullReq: 64,  step: 0.015, cost: 8,  floor: 4, effect: '每跳落风锚（≤4/发），4锚按几何构型织出蝴蝶双三角/风道/风暴核/大飓风' },
            { minReq: 46, fullReq: 92,  step: 0.015, cost: 14, floor: 4, effect: '每跳落风锚（≤5/发），4锚风阵叠加网格安全聚怪 + 减速30%' },
            { minReq: 70, fullReq: 130, step: 0.015, cost: 20, floor: 4, effect: '每跳落风锚（≤6/发·上限6），织就六锚超级飓风终阵与收口爆发' },
        ),
    }),
    sword: Object.freeze({
        id: 'sword',
        formKey: 'sword',
        name: '飞剑',
        fullName: '飞剑精炼',
        shortName: '飞剑',
        icon: '⚔️',
        sourceAttr: 'pierce',
        sourceLabel: '穿透',
        color: '#7dd3fc',
        bg: 'rgba(125, 211, 252, 0.18)',
        border: 'rgba(125, 211, 252, 0.72)',
        floor: 2,
        step: 0.02,
        requireSummary: '穿透 14/24/36 起炼（≥3★，无保底）',
        costSummary: '成功耗 4/7/10 穿透（留 2）',
        gainSummary: '每穿生子剑+剑气斩 → 1.2s 剑墙 → 万剑归宗',
        desc: '淬炼穿透锐意凝出超凡飞剑剑意：绝不锁连射，母剑每穿敌召唤联结子剑、挥范围剑气斩并令群剑集火标记目标，高阶叠加驻场剑墙与 3 剑痕万剑归宗齐射。',
        tiers: freezeTiers(
            { minReq: 14, fullReq: 34, step: 0.02, cost: 4,  floor: 2, effect: '每穿透生联结子剑 + 范围剑气斩 + 群剑集火索敌，叠剑痕斩（0.6×伤）' },
            { minReq: 24, fullReq: 50, step: 0.02, cost: 7,  floor: 2, effect: '穿透轨线额外驻留 1.2s 青白剑气光墙持续切割，母剑终结重置子剑' },
            { minReq: 36, fullReq: 72, step: 0.02, cost: 10, floor: 2, effect: '叠加 3 层剑痕清零引爆「万剑归宗」齐射，子剑无限追猎余敌' },
        ),
    }),
    cluster: Object.freeze({
        id: 'cluster',
        formKey: 'cluster',
        name: '集束星雨',
        fullName: '集束星雨精炼',
        shortName: '星雨',
        icon: '☄️',
        sourceAttr: 'scatter',
        sourceLabel: '散射',
        color: '#fbbf24',
        bg: 'rgba(251, 191, 36, 0.18)',
        border: 'rgba(251, 191, 36, 0.72)',
        floor: 2,
        step: 0.025,
        requireSummary: '散射 11/19/29 起炼（≥3★，无保底）',
        costSummary: '成功耗 3/5/8 散射（留 2）',
        gainSummary: '二段裂变 → 磁吸弹幕 → 陨星砸列',
        desc: '淬炼散射齐射火力凝出集束星雨：首命中扇形二段裂变、飞行磁吸微转向、最高阶对最密列降下 3 道陨星雨。',
        tiers: freezeTiers(
            { minReq: 11, fullReq: 26, step: 0.025, cost: 3, floor: 2, effect: '首命中向后排扇形迸裂 2 枚高能子破片（不递归）' },
            { minReq: 19, fullReq: 38, step: 0.025, cost: 5, floor: 2, effect: '散射与破片弹体自动温和磁吸索敌（偏角 ≤ ±12°）' },
            { minReq: 29, fullReq: 56, step: 0.025, cost: 8, floor: 2, effect: '发射 0.35s 后向最密敌列降下 3 道垂直陨星雨' },
        ),
    }),
    solar: Object.freeze({
        id: 'solar',
        formKey: 'solar',
        name: '熔核',
        fullName: '熔核精炼',
        shortName: '熔核',
        icon: '🌋',
        sourceAttr: 'pyro',
        sourceLabel: '火焰',
        color: '#fdba74',
        bg: 'rgba(251, 146, 60, 0.18)',
        border: 'rgba(251, 146, 60, 0.72)',
        floor: 3,
        step: 0.015,
        requireSummary: '火焰 24/40/62 起炼（≥3★，无保底）',
        costSummary: '成功耗 6/10/16 火焰（留 3）',
        gainSummary: '焦土格 → 过热十字爆 → 破盾热浪',
        desc: '四象升华·火：命中灼刻 2 回合焦土格，Ⅱ 阶击杀过热目标十字引爆，Ⅲ 阶火伤剥盾并掀起全场热浪。',
        tiers: freezeTiers(
            { minReq: 24, fullReq: 56,  step: 0.015, cost: 6,  floor: 3, effect: '命中在敌格留 2 回合焦土格，持续灼伤停留/踩入敌军' },
            { minReq: 40, fullReq: 82,  step: 0.015, cost: 10, floor: 3, effect: '击杀过热（温度 ≥50）目标引爆十字邻格火环' },
            { minReq: 62, fullReq: 116, step: 0.015, cost: 16, floor: 3, effect: '火伤剥离 1 层护盾并释放全场热浪波' },
        ),
    }),
    permafrost: Object.freeze({
        id: 'permafrost',
        formKey: 'permafrost',
        name: '冰棺',
        fullName: '冰棺精炼',
        shortName: '冰棺',
        icon: '🧊',
        sourceAttr: 'cryo',
        sourceLabel: '冰霜',
        color: '#67e8f9',
        bg: 'rgba(103, 232, 249, 0.18)',
        border: 'rgba(103, 232, 249, 0.72)',
        floor: 3,
        step: 0.015,
        requireSummary: '冰霜 24/40/62 起炼（≥3★，无保底）',
        costSummary: '成功耗 6/10/16 冰霜（留 3）',
        gainSummary: '霜寒溅射 → 冰柱路障 → 极寒斩杀',
        desc: '四象升华·冰：命中冻结目标溅射邻格，Ⅱ 阶击杀冻结目标立起 1 回合冰棱柱阻挡后排下移，Ⅲ 阶极寒斩杀。',
        tiers: freezeTiers(
            { minReq: 24, fullReq: 56,  step: 0.015, cost: 6,  floor: 3, effect: '命中冰冷/冻结目标向邻格溅射低温霜寒' },
            { minReq: 40, fullReq: 82,  step: 0.015, cost: 10, floor: 3, effect: '击杀冻结目标生成 1 回合冰棱柱路障阻挡同列后排下移' },
            { minReq: 62, fullReq: 116, step: 0.015, cost: 16, floor: 3, effect: '极寒斩杀血量 <15% 的冻结非 Boss（对 Boss 额外 5% 碎冰伤）' },
        ),
    }),
    tesla: Object.freeze({
        id: 'tesla',
        formKey: 'tesla',
        name: '磁暴',
        fullName: '磁暴精炼',
        shortName: '磁暴',
        icon: '🌩️',
        sourceAttr: 'lightning',
        sourceLabel: '闪电',
        color: '#facc15',
        bg: 'rgba(250, 204, 21, 0.18)',
        border: 'rgba(250, 204, 21, 0.72)',
        floor: 3,
        step: 0.015,
        requireSummary: '闪电 24/40/62 起炼（≥3★，无保底）',
        costSummary: '成功耗 6/10/16 闪电（留 3）',
        gainSummary: '引雷针导弧 → 高压电网 → 电弧破盾',
        desc: '四象升华·雷：为高血目标挂 2 回合引雷针导引全队电弧，Ⅱ 阶双针结成高压电网，Ⅲ 阶电弧直接剥盾。',
        tiers: freezeTiers(
            { minReq: 24, fullReq: 56,  step: 0.015, cost: 6,  floor: 3, effect: '为最高血目标挂 2 回合引雷针，他击导引电弧（每发限3次）' },
            { minReq: 40, fullReq: 82,  step: 0.015, cost: 10, floor: 3, effect: '双引雷针敌军之间结成高压电网线电击穿线敌军' },
            { minReq: 62, fullReq: 116, step: 0.015, cost: 16, floor: 3, effect: '磁暴电弧击中直接剥离 1 层护盾' },
        ),
    }),
    plague: Object.freeze({
        id: 'plague',
        formKey: 'plague',
        name: '瘟疫',
        fullName: '瘟疫精炼',
        shortName: '瘟疫',
        icon: '☣️',
        sourceAttr: 'venom',
        sourceLabel: '剧毒',
        color: '#4ade80',
        bg: 'rgba(74, 222, 128, 0.18)',
        border: 'rgba(74, 222, 128, 0.72)',
        floor: 3,
        step: 0.015,
        requireSummary: '剧毒 24/40/62 起炼（≥3★，无保底）',
        costSummary: '成功耗 6/10/16 剧毒（留 3）',
        gainSummary: '十字传染 → 行动跳毒蚀盾 → 全场引爆',
        desc: '四象升华·毒：击杀中毒目标 100% 毒层传染十字邻格，Ⅱ 阶行动提前跳毒蚀盾，Ⅲ 阶引爆全场毒囊。',
        tiers: freezeTiers(
            { minReq: 24, fullReq: 56,  step: 0.015, cost: 6,  floor: 3, effect: '击杀中毒目标将 100% 剩余毒层传染给十字邻格敌军' },
            { minReq: 40, fullReq: 82,  step: 0.015, cost: 10, floor: 3, effect: '敌军回合行动时提前结算一次毒伤并蚀穿 1 层护盾/护甲' },
            { minReq: 62, fullReq: 116, step: 0.015, cost: 16, floor: 3, effect: '引爆全场毒囊按软上限结算爆发毒伤' },
        ),
    }),
    prism: Object.freeze({
        id: 'prism',
        formKey: 'prism',
        name: '棱镜反应核',
        fullName: '棱镜反应核精炼',
        shortName: '棱镜',
        icon: '🌈',
        sourceAttr: 'elements',
        sourceLabel: '多元素',
        color: '#f0abfc',
        bg: 'rgba(240, 171, 252, 0.18)',
        border: 'rgba(240, 171, 252, 0.72)',
        floor: 2,
        step: 0.015,
        minDistinctElements: 2,
        requireSummary: '≥2种元素总层 21/36/56 起炼（≥3★，无保底）',
        costSummary: '按比例耗 6/10/16 元素（各留 ≥1）',
        gainSummary: '强制反应 → Boss破绽补齐 → 全谱折射',
        desc: '混修多元素专属反应核（绝不吃散射）：同帧强触元素反应，Ⅱ 阶自动补齐 Boss 破绽，Ⅲ 阶全光谱双折射扩散。',
        tiers: freezeTiers(
            { minReq: 21, fullReq: 50,  step: 0.015, cost: 6,  floor: 2, effect: '同帧强制触发弹内 ≥2 种元素反应加成（热震/超导/燃爆/电蚀）' },
            { minReq: 36, fullReq: 74,  step: 0.015, cost: 10, floor: 2, effect: '命中 Boss 自动按破绽谱补齐 +1 层破绽属性' },
            { minReq: 56, fullReq: 106, step: 0.015, cost: 16, floor: 2, effect: '向至多 2 名邻近敌军折射全光谱光束扩散元素状态' },
        ),
    }),
};

// 保留非枚举旧别名（wind_refine / sword_refine / prism_refine 等）以兼容历史调用，且确保 Object.keys(REFINEMENT_RECIPES).length === 8
for (const [alias, targetKey] of Object.entries(FORM_KEY_ALIASES)) {
    Object.defineProperty(_RECIPE_MAP, alias, {
        value: _RECIPE_MAP[targetKey],
        enumerable: false,
        configurable: false,
        writable: false,
    });
}

export const REFINEMENT_RECIPES = Object.freeze(_RECIPE_MAP);

export const REFINEMENT_RECIPE_LIST = Object.freeze([
    REFINEMENT_RECIPES.wind,
    REFINEMENT_RECIPES.sword,
    REFINEMENT_RECIPES.cluster,
    REFINEMENT_RECIPES.solar,
    REFINEMENT_RECIPES.permafrost,
    REFINEMENT_RECIPES.tesla,
    REFINEMENT_RECIPES.plague,
    REFINEMENT_RECIPES.prism,
]);

// ============================================================================
// [Ver 15.1] 100 关精炼数值收敛成长曲线与八大超凡战斗收益规格表（单一事实源）
// - 收益曲线：value = min(hardCap, base * (1 + 0.06 * effTier))
//   其中 effTier = min(12, 12 * ln(1 + 3 * u) / ln(4)), u = clamp((depth - 1) / 99, 0, 1)
// - 凹形对数收敛：第 1 关严格 1.00×；第 50 关 1.473×；第 100 关 1.720× 封顶（>100 关不线性爆炸）
// - 精炼基准伤害软顶 baseDamageCap：第 1 关 12 → 第 50 关 45 → 第 100 关 62（严格对齐 V12 calcEffectiveBaseDamage）
// - 严守四大 P0 约束：不锁连射、换弹传承、慢动作 bypass、R3 首炼券
// ============================================================================

export const REFINEMENT_SCALING_CURVE = Object.freeze({
    minDepth: 1,
    referenceMaxDepth: 100,
    chapterDepthStep: 5,
    maxTier: 12,
    logCurvature: 3.0,
    potencyPerTier: 0.06,
    maxPotencyMult: 1.72,
    baseDamageCapStart: 12,
    baseDamageCapPerTier: 0.35,
    maxBaseDamageCap: 62,
    reqPerTier: 0.14,
    costPerTier: 0.10,
});

export const REFINEMENT_EFFECT_SPECS = Object.freeze({
    wind: Object.freeze({
        formKey: 'wind',
        name: '疾风',
        primaryMetricLabel: '风阵爆发倍率',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 1.35, anchorPopMult: 1.00, slowPct: 0.00, anchorCap: 4 }),
            2: Object.freeze({ primaryMult: 1.70, anchorPopMult: 1.15, slowPct: 0.30, anchorCap: 5 }),
            3: Object.freeze({ primaryMult: 2.15, anchorPopMult: 1.30, slowPct: 0.36, anchorCap: 6 }),
        }),
        caps: Object.freeze({ primaryMult: 3.70, anchorPopMult: 2.25, slowPct: 0.42, anchorCap: 6 }),
    }),
    sword: Object.freeze({
        formKey: 'sword',
        name: '飞剑',
        primaryMetricLabel: '剑痕/万剑齐射倍率',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.60, scarSlashMult: 0.60, swordWallMult: 0.00, burstMult: 0.00, sonSwordMult: 0.75 }),
            2: Object.freeze({ primaryMult: 0.72, scarSlashMult: 0.72, swordWallMult: 0.45, burstMult: 0.00, sonSwordMult: 0.82 }),
            3: Object.freeze({ primaryMult: 1.80, scarSlashMult: 0.85, swordWallMult: 0.58, burstMult: 1.80, sonSwordMult: 0.90 }),
        }),
        caps: Object.freeze({ primaryMult: 3.10, scarSlashMult: 1.48, swordWallMult: 1.00, burstMult: 3.10, sonSwordMult: 1.55 }),
    }),
    cluster: Object.freeze({
        formKey: 'cluster',
        name: '集束星雨',
        primaryMetricLabel: '裂变/陨星雨倍率',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.55, shardDamageRatio: 0.55, homingMaxDeg: 0,  meteorStrikeMult: 0.00, scatterBonusCap: 0.45, shardCount: 2 }),
            2: Object.freeze({ primaryMult: 0.62, shardDamageRatio: 0.62, homingMaxDeg: 12, meteorStrikeMult: 0.00, scatterBonusCap: 0.50, shardCount: 2 }),
            3: Object.freeze({ primaryMult: 0.65, shardDamageRatio: 0.70, homingMaxDeg: 12, meteorStrikeMult: 0.65, scatterBonusCap: 0.55, shardCount: 2 }),
        }),
        caps: Object.freeze({ primaryMult: 1.20, shardDamageRatio: 1.20, homingMaxDeg: 12, meteorStrikeMult: 1.12, scatterBonusCap: 0.75, shardCount: 2 }),
    }),
    solar: Object.freeze({
        formKey: 'solar',
        name: '熔核',
        primaryMetricLabel: '焦土/过热火环倍率',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.55, scorchDotMult: 0.55, crossBlastMult: 0.00, heatwaveMult: 0.00, shieldStrip: 0 }),
            2: Object.freeze({ primaryMult: 1.10, scorchDotMult: 0.68, crossBlastMult: 1.10, heatwaveMult: 0.00, shieldStrip: 0 }),
            3: Object.freeze({ primaryMult: 1.30, scorchDotMult: 0.82, crossBlastMult: 1.30, heatwaveMult: 0.45, shieldStrip: 1 }),
        }),
        caps: Object.freeze({ primaryMult: 2.25, scorchDotMult: 1.42, crossBlastMult: 2.25, heatwaveMult: 0.78, shieldStrip: 1 }),
    }),
    permafrost: Object.freeze({
        formKey: 'permafrost',
        name: '冰棺',
        primaryMetricLabel: '霜寒溅射/极寒碎冰',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.35, chillSplashMult: 0.35, executeHpPct: 0.00, bossShatterMaxHpPct: 0.00, icePillarTurns: 0 }),
            2: Object.freeze({ primaryMult: 0.45, chillSplashMult: 0.45, executeHpPct: 0.00, bossShatterMaxHpPct: 0.00, icePillarTurns: 1 }),
            3: Object.freeze({ primaryMult: 0.55, chillSplashMult: 0.55, executeHpPct: 0.15, bossShatterMaxHpPct: 0.05, icePillarTurns: 1 }),
        }),
        caps: Object.freeze({ primaryMult: 0.95, chillSplashMult: 0.95, executeHpPct: 0.15, bossShatterMaxHpPct: 0.065, icePillarTurns: 1 }),
    }),
    tesla: Object.freeze({
        formKey: 'tesla',
        name: '磁暴',
        primaryMetricLabel: '导弧/高压电网倍率',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.65, rodArcMult: 0.65, fenceTickMult: 0.00, maxRods: 1, maxArcsPerShot: 3, shieldStrip: 0 }),
            2: Object.freeze({ primaryMult: 0.78, rodArcMult: 0.78, fenceTickMult: 0.60, maxRods: 2, maxArcsPerShot: 3, shieldStrip: 0 }),
            3: Object.freeze({ primaryMult: 0.92, rodArcMult: 0.92, fenceTickMult: 0.75, maxRods: 3, maxArcsPerShot: 3, shieldStrip: 1 }),
        }),
        caps: Object.freeze({ primaryMult: 1.60, rodArcMult: 1.60, fenceTickMult: 1.30, maxRods: 3, maxArcsPerShot: 3, shieldStrip: 1 }),
    }),
    plague: Object.freeze({
        formKey: 'plague',
        name: '瘟疫',
        primaryMetricLabel: '行动毒跳/毒囊引爆',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.50, contagionRatio: 1.00, actionTickMult: 0.00, cystBurstPerStack: 0.00, shieldStrip: 0 }),
            2: Object.freeze({ primaryMult: 1.00, contagionRatio: 1.00, actionTickMult: 1.00, cystBurstPerStack: 0.00, shieldStrip: 1 }),
            3: Object.freeze({ primaryMult: 1.45, contagionRatio: 1.00, actionTickMult: 1.18, cystBurstPerStack: 1.45, shieldStrip: 1 }),
        }),
        caps: Object.freeze({ primaryMult: 2.50, contagionRatio: 1.00, actionTickMult: 2.05, cystBurstPerStack: 2.50, shieldStrip: 1 }),
    }),
    prism: Object.freeze({
        formKey: 'prism',
        name: '棱镜反应核',
        primaryMetricLabel: '强制反应/全谱折射',
        ranks: Object.freeze({
            1: Object.freeze({ primaryMult: 0.75, reactionMult: 0.75, reactionCapMult: 1.80, refractMult: 0.00, maxRefractTargets: 0, bossVulnBonus: 0 }),
            2: Object.freeze({ primaryMult: 0.90, reactionMult: 0.90, reactionCapMult: 2.00, refractMult: 0.00, maxRefractTargets: 0, bossVulnBonus: 1 }),
            3: Object.freeze({ primaryMult: 1.05, reactionMult: 1.05, reactionCapMult: 2.20, refractMult: 0.65, maxRefractTargets: 2, bossVulnBonus: 1 }),
        }),
        caps: Object.freeze({ primaryMult: 1.82, reactionMult: 1.82, reactionCapMult: 3.80, refractMult: 1.12, maxRefractTargets: 2, bossVulnBonus: 1 }),
    }),
});

/**
 * [Ver 15.1] 统一解析精炼关卡深度（支持直接传数值或 { depth, round, chapter, game }，默认 1）
 */
export function normalizeRefinementDepth(depthOrOpts = 1) {
    if (typeof depthOrOpts === 'number') {
        return Number.isFinite(depthOrOpts) && depthOrOpts > 1 ? Math.floor(depthOrOpts) : 1;
    }
    if (depthOrOpts && typeof depthOrOpts === 'object') {
        if (depthOrOpts.depth !== undefined && depthOrOpts.depth !== null) {
            const d = Number(depthOrOpts.depth);
            if (Number.isFinite(d)) return d > 1 ? Math.floor(d) : 1;
        }
        if (depthOrOpts.round !== undefined && depthOrOpts.round !== null) {
            const r = Number(depthOrOpts.round);
            if (Number.isFinite(r)) return r > 1 ? Math.floor(r) : 1;
        }
        if (depthOrOpts.chapter !== undefined && depthOrOpts.chapter !== null) {
            const ch = Number(depthOrOpts.chapter);
            if (Number.isFinite(ch)) {
                return 1 + Math.max(0, Math.floor(ch) - 1) * REFINEMENT_SCALING_CURVE.chapterDepthStep;
            }
        }
        if (depthOrOpts.game && Number.isFinite(Number(depthOrOpts.game.round))) {
            const gr = Number(depthOrOpts.game.round);
            return gr > 1 ? Math.floor(gr) : 1;
        }
    }
    return 1;
}

/**
 * [Ver 15.1] 计算关卡深度对应的精炼收敛档位 effTier ∈ [0, 12]（严格凹形递增，100 关起收敛封顶）
 */
export function getRefinementEffectiveTier(depthOrOpts = 1) {
    const cfg = REFINEMENT_SCALING_CURVE;
    if (depthOrOpts && typeof depthOrOpts === 'object' && depthOrOpts.tier !== undefined && depthOrOpts.tier !== null) {
        const rawTier = Number(depthOrOpts.tier);
        return Number.isFinite(rawTier) ? round4(clamp(rawTier, 0, cfg.maxTier)) : 0;
    }
    const d = normalizeRefinementDepth(depthOrOpts);
    if (d <= 1) return 0;
    if (d >= cfg.referenceMaxDepth) return cfg.maxTier;
    const u = clamp((d - 1) / (cfg.referenceMaxDepth - 1), 0, 1);
    const k = cfg.logCurvature;
    return round4(clamp(cfg.maxTier * (Math.log1p(k * u) / Math.log1p(k)), 0, cfg.maxTier));
}

/**
 * [Ver 15.1] 获取指定关卡深度下的精炼全局收敛缩放参数（纯函数）
 */
export function getRefinementDepthScaling(depthOrOpts = 1) {
    const cfg = REFINEMENT_SCALING_CURVE;
    const depth = normalizeRefinementDepth(depthOrOpts);
    const effectiveTier = getRefinementEffectiveTier(depthOrOpts);
    const potencyMult = round4(Math.min(cfg.maxPotencyMult, 1 + cfg.potencyPerTier * effectiveTier));
    const baseDamageCap = Math.min(
        cfg.maxBaseDamageCap,
        Math.round(cfg.baseDamageCapStart * (1 + cfg.baseDamageCapPerTier * effectiveTier))
    );
    const reqMult = round4(1 + cfg.reqPerTier * effectiveTier);
    const costMult = round4(1 + cfg.costPerTier * effectiveTier);
    return {
        depth,
        effectiveTier,
        maxTier: cfg.maxTier,
        potencyMult,
        baseDamageCap,
        reqMult,
        costMult,
    };
}

/**
 * [Ver 15.1] 计算指定超凡形态与阶位在关卡深度 depth 下的动态淬火门槛与扣层（纯函数）
 * - depth = 1 时 100% 等价于 Ver 13.1 静态表；depth > 1 随收敛档位温和上浮且严守 floor 保底。
 */
export function getRefinementScaledTier(formKey, rank = 1, depthOrOpts = 1) {
    const key = normalizeRefineFormKey(formKey);
    const def = REFINEMENT_RECIPES[key];
    const r = clamp(Math.floor(Number(rank) || 1), 1, MAX_REFINE_RANK);
    const baseTier = def?.tiers?.[r];
    if (!baseTier) return null;

    const scaling = getRefinementDepthScaling(depthOrOpts);
    if (scaling.effectiveTier <= 0) {
        return {
            ...baseTier,
            depth: 1,
            effectiveTier: 0,
            reqMult: 1,
            costMult: 1,
        };
    }

    const minReq = Math.max(baseTier.minReq, Math.round(baseTier.minReq * scaling.reqMult));
    const fullReq = Math.max(minReq + 2, Math.round(baseTier.fullReq * scaling.reqMult));
    const maxSafeCost = Math.max(1, minReq - baseTier.floor);
    const cost = clamp(Math.round(baseTier.cost * scaling.costMult), baseTier.cost, maxSafeCost);
    const step = round4((1.0 - REFINE_BASE_CHANCE) / Math.max(1, fullReq - minReq));
    return {
        ...baseTier,
        minReq,
        fullReq,
        cost,
        step,
        depth: scaling.depth,
        effectiveTier: scaling.effectiveTier,
        reqMult: scaling.reqMult,
        costMult: scaling.costMult,
    };
}

/**
 * [Ver 15.1] 计算单个超凡形态在指定阶位（Ⅰ/Ⅱ/Ⅲ）与关卡深度（1..100+）下的收敛战斗收益档案（纯函数）
 * 严格避免线性爆炸：所有倍率与功能上限均受硬顶保护，并保留 P0 四大不变量。
 */
export function getRefinementEffectProfile(formKey, rank = 1, depthOrOpts = 1) {
    const key = normalizeRefineFormKey(formKey);
    const spec = REFINEMENT_EFFECT_SPECS[key];
    if (!spec) return null;

    const r = clamp(Math.floor(Number(rank) || 1), 1, MAX_REFINE_RANK);
    const base = spec.ranks[r];
    const caps = spec.caps;
    const scaling = getRefinementDepthScaling(depthOrOpts);
    const { depth, effectiveTier, potencyMult, baseDamageCap } = scaling;

    const scaleMult = (val, cap) => (val > 0 ? round4(Math.min(cap, val * potencyMult)) : 0);
    const metrics = {};

    for (const [mKey, mVal] of Object.entries(base)) {
        const cap = caps[mKey] ?? mVal;
        if (mKey === 'slowPct') {
            metrics[mKey] = mVal > 0 ? round4(Math.min(cap, mVal + 0.005 * effectiveTier)) : 0;
        } else if (mKey === 'bossShatterMaxHpPct') {
            metrics[mKey] = mVal > 0 ? round4(Math.min(cap, mVal + 0.00125 * effectiveTier)) : 0;
        } else if (mKey === 'scatterBonusCap') {
            metrics[mKey] = mVal > 0 ? round4(Math.min(cap, mVal + 0.016 * effectiveTier)) : 0;
        } else if (
            mKey === 'anchorCap'
            || mKey === 'homingMaxDeg'
            || mKey === 'shardCount'
            || mKey === 'shieldStrip'
            || mKey === 'executeHpPct'
            || mKey === 'icePillarTurns'
            || mKey === 'maxRods'
            || mKey === 'maxArcsPerShot'
            || mKey === 'contagionRatio'
            || mKey === 'maxRefractTargets'
            || mKey === 'bossVulnBonus'
        ) {
            metrics[mKey] = Math.min(cap, mVal);
        } else {
            metrics[mKey] = scaleMult(mVal, cap);
        }
    }

    const primaryMult = metrics.primaryMult;
    const maxPrimaryMultCap = caps.primaryMult;
    const scaledProcDamageCap = Math.round(baseDamageCap * primaryMult * 10) / 10;
    const maxProcDamageCeiling = Math.round(REFINEMENT_SCALING_CURVE.maxBaseDamageCap * maxPrimaryMultCap * 10) / 10;

    return {
        formKey: key,
        name: spec.name,
        primaryMetricLabel: spec.primaryMetricLabel,
        rank: r,
        roman: ROMAN_RANKS[r] || 'Ⅰ',
        depth,
        effectiveTier,
        potencyMult,
        baseDamageCap,
        primaryMult,
        maxPrimaryMultCap,
        scaledProcDamageCap,
        maxProcDamageCeiling,
        metrics,
        invariants: Object.freeze({
            locksMulticast: false,
            replaceInheritRule: 'Ⅲ→Ⅱ / Ⅱ→Ⅱ / Ⅰ→Ⅰ (pity ×0.5)',
            slowMotionBypass: true,
            r3FirstRefineTicketFreeRank1: true,
        }),
    };
}

/**
 * [Ver 15.1] 批量导出全部 8 大超凡形态在指定阶位与关卡深度下的收敛收益表
 */
export function getAllRefinementEffectProfiles(rank = 1, depthOrOpts = 1) {
    return REFINEMENT_RECIPE_LIST.map(def => getRefinementEffectProfile(def.formKey, rank, depthOrOpts));
}

export function normalizeRefineFormKey(formKey) {
    if (typeof formKey !== 'string') return '';
    const trimmed = formKey.trim();
    if (FORM_KEY_ALIASES[trimmed]) return FORM_KEY_ALIASES[trimmed];
    return Object.prototype.hasOwnProperty.call(REFINEMENT_RECIPES, trimmed) ? trimmed : '';
}

function ensureVaultArray(game) {
    if (!game) return [];
    if (!Array.isArray(game.ammoVault)) game.ammoVault = [];
    return game.ammoVault;
}

function safeLayer(recipe, key) {
    const v = Number(recipe?.[key]);
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function isRefinableBulletObject(recipe) {
    if (!recipe || typeof recipe !== 'object') return false;
    if (recipe._workshopCarry || recipe._workshopTemporary) return false;
    return true;
}

function ensureRefineStruct(recipe) {
    if (!recipe || typeof recipe !== 'object') return { forms: {}, pity: {}, lastRefinedRound: null };
    const existing = recipe._refine && typeof recipe._refine === 'object' ? recipe._refine : {};
    const forms = {};
    if (existing.forms && typeof existing.forms === 'object') {
        for (const [rawKey, entry] of Object.entries(existing.forms)) {
            const key = normalizeRefineFormKey(rawKey);
            const rank = clamp(Math.floor(Number(entry?.rank ?? entry) || 0), 0, MAX_REFINE_RANK);
            if (key && rank > 0) forms[key] = { rank };
        }
    }
    const pity = {};
    if (existing.pity && typeof existing.pity === 'object') {
        for (const [rawKey, val] of Object.entries(existing.pity)) {
            const key = normalizeRefineFormKey(rawKey);
            const num = Number(val);
            if (key && Number.isFinite(num) && num > 0) pity[key] = round4(num);
        }
    }
    const lastRefinedRound = Number.isInteger(existing.lastRefinedRound) ? existing.lastRefinedRound : null;
    recipe._refine = { forms, pity, lastRefinedRound };
    return recipe._refine;
}

// ============================================================================
// 统一只读查询接口 & 换弹传承
// ============================================================================

export function getRefineRank(recipe, formKey) {
    const key = normalizeRefineFormKey(formKey);
    if (!key || !recipe || typeof recipe !== 'object') return 0;
    const raw = recipe._refine?.forms?.[key];
    const rank = Math.floor(Number(raw?.rank ?? raw) || 0);
    return clamp(rank, 0, MAX_REFINE_RANK);
}

/**
 * 统一读取配方有效疾风等级（整合原生 `recipe.wind` 与超凡 `_refine.forms.wind`，绝不污染原生字段锁死连射）。
 */
export function getEffectiveWindRank(recipe) {
    if (!recipe || typeof recipe !== 'object') return 0;
    const refined = getRefineRank(recipe, 'wind');
    const nativeWind = recipe.wind === true ? 1 : safeLayer(recipe, 'wind');
    return Math.max(refined, nativeWind);
}

/**
 * 统一读取配方有效飞剑等级（整合原生 `recipe.flying_sword` / `type='flying_sword'` 与超凡 `_refine.forms.sword`）。
 */
export function getEffectiveSwordRank(recipe) {
    if (!recipe || typeof recipe !== 'object') return 0;
    const refined = getRefineRank(recipe, 'sword');
    const nativeSword = Math.max(safeLayer(recipe, 'flying_sword'), recipe.type === 'flying_sword' ? 1 : 0);
    return Math.max(refined, nativeSword);
}

export function getRefinePity(recipe, formKey) {
    const key = normalizeRefineFormKey(formKey);
    if (!key || !recipe || typeof recipe !== 'object') return 0;
    const num = Number(recipe._refine?.pity?.[key]);
    return Number.isFinite(num) && num > 0 ? round4(num) : 0;
}

export function getAllRefinedForms(recipe) {
    if (!recipe || typeof recipe !== 'object' || !recipe._refine?.forms) return [];
    const list = [];
    for (const def of REFINEMENT_RECIPE_LIST) {
        const rank = getRefineRank(recipe, def.formKey);
        if (rank > 0) {
            list.push({
                formKey: def.formKey,
                id: def.formKey,
                rank,
                roman: ROMAN_RANKS[rank] || 'Ⅰ',
                name: def.name,
                shortName: def.shortName,
                icon: def.icon,
                color: def.color,
                def,
            });
        }
    }
    return list;
}

export function getMaxRefineRank(recipe) {
    const forms = getAllRefinedForms(recipe);
    let maxRank = 0;
    for (const f of forms) {
        if (f.rank > maxRank) maxRank = f.rank;
    }
    return maxRank;
}

export function hasAnyRefinement(recipe) {
    return getMaxRefineRank(recipe) > 0;
}

export function hasAnyRefinePity(recipe) {
    const pity = recipe?._refine?.pity;
    if (!pity || typeof pity !== 'object') return false;
    return Object.values(pity).some(v => Number.isFinite(Number(v)) && Number(v) > 0);
}

export function isRefinedThisRound(recipe, round) {
    if (!recipe || typeof recipe !== 'object') return false;
    const last = recipe._refine?.lastRefinedRound;
    const cur = Number(round);
    return Number.isInteger(last) && Number.isFinite(cur) && last === Math.floor(cur);
}

/**
 * 换弹传承（P0-2 拆雷）：
 *  - 最多掉 1 阶：Ⅲ→Ⅱ、Ⅱ→Ⅱ、Ⅰ→Ⅰ；
 *  - 保留垫刀稳定度 pity 减半（×0.5）；
 *  - 深写到 newRecipe._refine（绝不与 oldRecipe 共享对象引用）。
 */
export function inheritRefinementOnReplace(oldRecipe, newRecipe) {
    if (!newRecipe || typeof newRecipe !== 'object') return newRecipe || null;
    if (!oldRecipe || typeof oldRecipe !== 'object' || !oldRecipe._refine) return newRecipe;

    const oldForms = getAllRefinedForms(oldRecipe);
    const oldPity = oldRecipe._refine.pity && typeof oldRecipe._refine.pity === 'object'
        ? oldRecipe._refine.pity
        : {};
    const hasPity = Object.values(oldPity).some(v => Number.isFinite(Number(v)) && Number(v) > 0);
    if (oldForms.length === 0 && !hasPity) return newRecipe;

    const targetRefine = ensureRefineStruct(newRecipe);
    for (const item of oldForms) {
        const inheritedRank = item.rank >= 3 ? 2 : item.rank;
        const curRank = getRefineRank(newRecipe, item.formKey);
        const finalRank = clamp(Math.max(curRank, inheritedRank), 1, MAX_REFINE_RANK);
        targetRefine.forms[item.formKey] = { rank: finalRank };
        if (item.formKey === 'sword') {
            newRecipe.level = Math.max(Number(newRecipe.level) || 1, finalRank);
        }
    }
    if (REFINE_FAILURE_PITY_STEP > 0) {
        for (const [rawKey, rawVal] of Object.entries(oldPity)) {
            const key = normalizeRefineFormKey(rawKey);
            const val = Number(rawVal);
            if (!key || !Number.isFinite(val) || val <= 0) continue;
            if (getRefineRank(newRecipe, key) >= MAX_REFINE_RANK) continue;
            const halved = round4(val * 0.5);
            if (halved > 0) {
                const cur = getRefinePity(newRecipe, key);
                targetRefine.pity[key] = round4(Math.max(cur, halved));
            }
        }
    }
    return newRecipe;
}

// ============================================================================
// 层数统计 & 棱镜多元素按比例扣层（严格不含 scatter）
// ============================================================================

function inspectSourceLayers(recipe, def) {
    if (def.formKey === 'prism') {
        let total = 0;
        let distinct = 0;
        const present = [];
        for (const key of ELEMENTAL_REFINE_KEYS) {
            const val = safeLayer(recipe, key);
            if (val > 0) {
                total += val;
                distinct += 1;
                present.push({ key, val, keepFloor: 1, reducible: Math.max(0, val - 1) });
            }
        }
        return { layers: total, distinctElements: distinct, present };
    }
    const val = safeLayer(recipe, def.sourceAttr);
    return {
        layers: val,
        distinctElements: val > 0 ? 1 : 0,
        present: val > 0 ? [{ key: def.sourceAttr, val, keepFloor: def.floor, reducible: Math.max(0, val - def.floor) }] : [],
    };
}

function computePrismSuccessDeduction(recipe, targetSpend) {
    const present = [];
    for (const key of ELEMENTAL_REFINE_KEYS) {
        const val = safeLayer(recipe, key);
        if (val > 0) {
            const keepFloor = Math.min(val, 1);
            const reducible = Math.max(0, val - keepFloor);
            present.push({ key, val, keepFloor, reducible });
        }
    }
    const totalReducible = present.reduce((sum, item) => sum + item.reducible, 0);
    const spend = Math.min(Math.max(0, Math.floor(targetSpend)), totalReducible);
    if (spend <= 0 || present.length === 0) return {};

    const allocations = present.map((item, order) => {
        const exact = totalReducible > 0 ? (item.reducible / totalReducible) * spend : 0;
        const base = Math.min(item.reducible, Math.floor(exact));
        return { ...item, order, exact, take: base, frac: exact - base };
    });

    let remaining = spend - allocations.reduce((sum, a) => sum + a.take, 0);
    if (remaining > 0) {
        const candidates = allocations
            .filter(a => a.take < a.reducible)
            .sort((a, b) => (b.frac - a.frac) || (b.reducible - a.reducible) || (a.order - b.order));
        let idx = 0;
        while (remaining > 0 && candidates.length > 0) {
            const picked = candidates[idx % candidates.length];
            if (picked.take < picked.reducible) {
                picked.take += 1;
                remaining -= 1;
            }
            idx += 1;
            if (idx > candidates.length * spend + 16) break;
        }
    }

    const consumed = {};
    for (const a of allocations) {
        if (a.take > 0) consumed[a.key] = a.take;
    }
    return consumed;
}

function computeFailureDeduction(recipe, def) {
    if (def.formKey === 'prism') {
        let best = null;
        for (const key of ELEMENTAL_REFINE_KEYS) {
            const val = safeLayer(recipe, key);
            if (val > 1 && (!best || val > best.val)) {
                best = { key, val };
            }
        }
        if (!best) return { lostLayers: 0, consumed: {} };
        return { lostLayers: 1, consumed: { [best.key]: 1 } };
    }
    const cur = safeLayer(recipe, def.sourceAttr);
    const lost = Math.min(1, Math.max(0, cur - def.floor));
    if (lost <= 0) return { lostLayers: 0, consumed: {} };
    return { lostLayers: lost, consumed: { [def.sourceAttr]: lost } };
}

function resolveTicketFlag(opts = {}, nextRank = 1) {
    if (nextRank !== 1) return false;
    if (!opts || typeof opts !== 'object') return false;
    if (opts.useTicket === false || opts.firstRefineTicket === false) return false;
    if (opts.useTicket === true || opts.firstRefineTicket === true) return true;
    return !!opts.game?.firstRefineTicket;
}

function resolveTierForOpts(def, nextRank, opts = {}) {
    if (!def?.tiers?.[nextRank]) return null;
    if (opts && (opts.depth !== undefined || opts.scaleByDepth === true)) {
        return getRefinementScaledTier(def.formKey, nextRank, opts);
    }
    return def.tiers[nextRank];
}

// ============================================================================
// 概率计算 / 状态评估 / 实时预览
// ============================================================================

/**
 * 权威概率淬火公式：
 *   chance = clamp(0.10 + (layers - minReq) * step + pityBonus + ticketBonus, 0.10, 1.00)
 *   （当 layers >= fullReq 时保底 1.00；R3 首炼券在 Ⅰ 阶直接置 1.00 且 0 消耗；不满足门槛返回 0）
 *   [Ver 15.1] 显式传 `opts.depth` 或 `opts.scaleByDepth: true` 时启用深度收敛门槛；省略时 100% 保持基线行为。
 */
export function calcRefinementChance(recipe, formKey, opts = {}) {
    const key = normalizeRefineFormKey(formKey);
    const def = REFINEMENT_RECIPES[key];
    if (!def || !isRefinableBulletObject(recipe)) return 0;

    const currentRank = getRefineRank(recipe, key);
    if (currentRank >= MAX_REFINE_RANK) return 0;
    const nextRank = currentRank + 1;
    const tier = resolveTierForOpts(def, nextRank, opts);
    if (!tier) return 0;

    const { layers, distinctElements } = inspectSourceLayers(recipe, def);
    if (def.formKey === 'prism' && distinctElements < (def.minDistinctElements || 2)) return 0;
    if (layers < tier.minReq) return 0;

    const base = layers >= tier.fullReq
        ? REFINE_MAX_CHANCE
        : REFINE_BASE_CHANCE + (layers - tier.minReq) * tier.step;
    return round4(clamp(base, REFINE_BASE_CHANCE, REFINE_MAX_CHANCE));
}

/**
 * 评估单枚子弹对指定超凡配方的完整状态（供 UI 进度条、概率面板与硬防套利拦截使用）
 */
export function evaluateRefinementStatus(recipe, formKey, opts = {}) {
    const key = normalizeRefineFormKey(formKey);
    const def = REFINEMENT_RECIPES[key];
    if (!def) {
        return {
            eligible: false,
            formKey: key,
            recipeId: key,
            reason: '未知精炼配方',
            chance: 0,
            baseChance: 0,
            pityBonus: 0,
            ticketApplied: false,
            currentRank: 0,
            nextRank: 1,
            layers: 0,
            minReq: 0,
            fullReq: 0,
            cost: 0,
            floor: 0,
            progressRatio: 0,
            progressText: '',
        };
    }

    const currentRank = getRefineRank(recipe, key);
    const pityBonus = getRefinePity(recipe, key);
    const maxed = currentRank >= MAX_REFINE_RANK;
    const nextRank = maxed ? MAX_REFINE_RANK : currentRank + 1;
    const tier = resolveTierForOpts(def, nextRank, opts);
    const effectDepth = normalizeRefinementDepth(opts);
    const effectProfile = getRefinementEffectProfile(key, nextRank, effectDepth);
    const { layers, distinctElements } = inspectSourceLayers(recipe, def);

    if (!isRefinableBulletObject(recipe)) {
        return {
            eligible: false,
            formKey: key,
            recipeId: key,
            def,
            tier,
            currentRank,
            nextRank,
            maxed,
            layers,
            distinctElements,
            minReq: tier.minReq,
            fullReq: tier.fullReq,
            step: tier.step,
            cost: tier.cost,
            floor: tier.floor,
            chance: 0,
            baseChance: 0,
            pityBonus,
            ticketApplied: false,
            depth: effectDepth,
            effectProfile,
            progressRatio: 0,
            progressText: '临时弹不可精炼',
            reason: '临时或无效弹药不可精炼',
        };
    }

    const game = opts?.game || null;
    const runRefineCount = Number(game?.runRefineCount) || 0;
    const round = game ? (Number(game.round) || 1) : null;
    const refinedThisRound = round !== null && isRefinedThisRound(recipe, round);

    if (maxed) {
        return {
            eligible: false,
            formKey: key,
            recipeId: key,
            def,
            tier,
            currentRank,
            nextRank: MAX_REFINE_RANK,
            maxed: true,
            layers,
            distinctElements,
            minReq: tier.minReq,
            fullReq: tier.fullReq,
            step: tier.step,
            cost: 0,
            floor: tier.floor,
            chance: 0,
            baseChance: 0,
            pityBonus: 0,
            ticketApplied: false,
            depth: effectDepth,
            effectProfile,
            progressRatio: 1,
            progressText: `${def.shortName}Ⅲ 满阶`,
            reason: `${def.name}已达最高 Ⅲ 阶超凡形态`,
        };
    }

    const ticketApplied = false;
    const prismDistinctOk = def.formKey !== 'prism' || distinctElements >= (def.minDistinctElements || 2);
    const layerOk = layers >= tier.minReq;

    const refineCap = getRunRefineCap(game);
    let reason = '';
    if (game && runRefineCount >= refineCap) {
        reason = `本局精炼已达上限（${refineCap}/${refineCap}）`;
    } else if (refinedThisRound) {
        reason = '该弹本回合已精炼，下回合可继续升阶';
    } else if (!prismDistinctOk) {
        reason = `需至少 ${def.minDistinctElements} 种元素（当前 ${distinctElements} 种，不含散射）`;
    } else if (!layerOk) {
        reason = `需${def.sourceLabel} ≥ ${tier.minReq}（当前 ${layers}，需达 3★）`;
    }

    const eligible = !reason;
    const rawBase = (prismDistinctOk && layerOk)
        ? (layers >= tier.fullReq ? REFINE_MAX_CHANCE : round4(clamp(REFINE_BASE_CHANCE + (layers - tier.minReq) * tier.step, REFINE_BASE_CHANCE, REFINE_MAX_CHANCE)))
        : 0;
    const chance = eligible ? rawBase : 0;

    const progressRatio = eligible
        ? chance
        : (def.formKey === 'prism'
            ? Math.min(1, layers / tier.minReq, distinctElements / (def.minDistinctElements || 2))
            : Math.min(1, layers / tier.minReq));

    const progressText = def.formKey === 'prism'
        ? `元素 ${layers}/${tier.minReq} · ${distinctElements}/2种`
        : `${def.sourceLabel} ${layers}/${tier.minReq}`;

    return {
        eligible,
        formKey: key,
        recipeId: key,
        def,
        tier,
        currentRank,
        nextRank,
        maxed: false,
        layers,
        distinctElements,
        minReq: tier.minReq,
        fullReq: tier.fullReq,
        step: tier.step,
        cost: ticketApplied ? 0 : tier.cost,
        baseCost: tier.cost,
        floor: tier.floor,
        chance,
        baseChance: rawBase,
        pityBonus,
        ticketApplied,
        refinedThisRound,
        runRefineCount,
        depth: effectDepth,
        effectProfile,
        progressRatio,
        progressText,
        reason,
    };
}

/**
 * 预览单枚子弹执行指定超凡精炼的成功/失败方案与精确前后对照（纯函数，不修改原配方）
 */
export function previewRefinement(recipe, formKey, opts = {}) {
    const key = normalizeRefineFormKey(formKey);
    const def = REFINEMENT_RECIPES[key];
    if (!def || !isRefinableBulletObject(recipe)) return null;

    const status = evaluateRefinementStatus(recipe, key, opts);
    if (!status.eligible) return null;

    const [before] = workshopCloneRecipes([recipe]);
    const [after] = workshopCloneRecipes([recipe]);
    const tier = status.tier;
    const consumed = {};
    const deltas = {};

    if (status.cost > 0) {
        if (def.formKey === 'prism') {
            const prismConsumed = computePrismSuccessDeduction(before, status.cost);
            for (const [elKey, take] of Object.entries(prismConsumed)) {
                const cur = safeLayer(before, elKey);
                after[elKey] = Math.max(1, cur - take);
                consumed[elKey] = take;
                deltas[elKey] = -take;
            }
        } else {
            const cur = safeLayer(before, def.sourceAttr);
            const spent = Math.min(status.cost, Math.max(0, cur - tier.floor));
            if (spent > 0) {
                after[def.sourceAttr] = cur - spent;
                consumed[def.sourceAttr] = spent;
                deltas[def.sourceAttr] = -spent;
            }
        }
    }

    const refine = ensureRefineStruct(after);
    refine.forms[key] = { rank: status.nextRank };
    delete refine.pity[key];
    if (key === 'sword') {
        after.level = Math.max(Number(after.level) || 1, status.nextRank);
    }
    if (opts?.game && Number.isFinite(Number(opts.game.round))) {
        refine.lastRefinedRound = Math.floor(Number(opts.game.round));
    }
    delete after._marbleIndex;

    const failPlan = computeFailureDeduction(before, def);
    const nextPityOnFail = round4(status.pityBonus + REFINE_FAILURE_PITY_STEP);

    return {
        ok: true,
        eligible: true,
        formKey: key,
        recipeId: key,
        def,
        tier,
        status,
        currentRank: status.currentRank,
        nextRank: status.nextRank,
        chance: status.chance,
        baseChance: status.baseChance,
        pityBonus: status.pityBonus,
        ticketApplied: status.ticketApplied,
        cost: status.cost,
        floor: tier.floor,
        depth: status.depth,
        effectProfile: status.effectProfile,
        before,
        after,
        product: after,
        consumed,
        granted: { [key]: status.nextRank },
        deltas,
        failLoss: failPlan.lostLayers,
        failConsumed: failPlan.consumed,
        failRefundFragments: REFINE_FAILURE_FRAGMENT_REFUND,
        nextPityOnFail,
        warnings: [],
    };
}
// ============================================================================
// [Ver 17.2] 精炼专精 · 溢层化词条（Refinement Mastery Affixes）
//
//  多余层数（优先消耗 `_attrOverflow`，不足再从当前层数扣除并严守保留底线）
//  转化为该属性的精炼等级 `level: 1..4`，每级解锁/强化一条特殊效果词条（Affix）：
//
//   Lv.1 门槛 layers+overflow ≥10  耗 4  留 ≥4
//   Lv.2 门槛 layers+overflow ≥20  耗 8  留 ≥8
//   Lv.3 门槛 layers+overflow ≥35  耗 14 留 ≥14
//   Lv.4 门槛 layers+overflow ≥50  耗 20 留 ≥20
//
//  落盘：recipe._refinementMastery[attrKey] = { level, affixId, affixName, desc, params, totalSpent, lastRound }
//        recipe._condensed[attrKey]         = { rank: level, mult: 1, affixId, affixName, totalCondensed, lastRound }
//  注意：专精**不写** `_refine.lastRefinedRound`，因此不会误锁倍率熔炉的「本回合已精炼」判定；
//        精炼台绝不产出 8 大超凡形态（超凡子弹唯一出货途径：分馏仪 + 子弹包）。
// ============================================================================

export const CONDENSATION_RANKS = CONDENSATION_TIER_TABLE;
export const MAX_CONDENSATION_RANK = 4;

const CONDENSATION_ATTR_DEFS = Object.freeze({
    damage: Object.freeze({
        id: 'damage', formKey: 'damage', attrKey: 'damage', sourceAttr: 'damage',
        name: '伤害', fullName: '伤害专精', shortName: '伤害', sourceLabel: '伤害',
        icon: '💥', color: '#f87171', bg: 'rgba(248, 113, 113, 0.18)', border: 'rgba(248, 113, 113, 0.72)',
        desc: '把溢出的伤害层炼成【重锤压制】词条，暴击、重击与破盾层层递进。',
    }),
    bounce: Object.freeze({
        id: 'bounce', formKey: 'bounce', attrKey: 'bounce', sourceAttr: 'bounce',
        name: '弹射', fullName: '弹射专精', shortName: '弹射', sourceLabel: '弹射',
        icon: '🎾', color: '#f9a8d4', bg: 'rgba(249, 168, 212, 0.18)', border: 'rgba(249, 168, 212, 0.72)',
        desc: '把溢出的弹射层炼成【谐振跃迁】词条，弹伤递增、衰减归零并触发共振冲击波。',
    }),
    pierce: Object.freeze({
        id: 'pierce', formKey: 'pierce', attrKey: 'pierce', sourceAttr: 'pierce',
        name: '穿透', fullName: '穿透专精', shortName: '穿透', sourceLabel: '穿透',
        icon: '🗡️', color: '#93c5fd', bg: 'rgba(147, 197, 253, 0.18)', border: 'rgba(147, 197, 253, 0.72)',
        desc: '把溢出的穿透层炼成【裂甲穿心】词条，破甲、削减与穿透递增一并生效。',
    }),
    scatter: Object.freeze({
        id: 'scatter', formKey: 'scatter', attrKey: 'scatter', sourceAttr: 'scatter',
        name: '散射', fullName: '散射专精', shortName: '散射', sourceLabel: '散射',
        icon: '✳️', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.18)', border: 'rgba(251, 191, 36, 0.72)',
        desc: '把溢出的散射层炼成【星簇合击】词条，集火标记、磁吸与微破片层层强化。',
    }),
    multicast: Object.freeze({
        id: 'multicast', formKey: 'multicast', attrKey: 'multicast', sourceAttr: 'multicast',
        name: '连射', fullName: '连射专精', shortName: '连射', sourceLabel: '连射',
        icon: '🎯', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.18)', border: 'rgba(56, 189, 248, 0.72)',
        desc: '把溢出的连射层炼成【连携压制】词条，缩短间隔、抬高齐射伤害并追加终结射击。',
    }),
    pyro: Object.freeze({
        id: 'pyro', formKey: 'pyro', attrKey: 'pyro', sourceAttr: 'pyro',
        name: '火焰', fullName: '火焰专精', shortName: '火焰', sourceLabel: '火焰',
        icon: '🔥', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.18)', border: 'rgba(251, 146, 60, 0.72)',
        desc: '把溢出的火焰层炼成【余烬熔痕】词条，燃温门槛下压、余烬叠加与爆燃溅射同步增强。',
    }),
    cryo: Object.freeze({
        id: 'cryo', formKey: 'cryo', attrKey: 'cryo', sourceAttr: 'cryo',
        name: '冰霜', fullName: '冰霜专精', shortName: '冰霜', sourceLabel: '冰霜',
        icon: '❄️', color: '#7dd3fc', bg: 'rgba(125, 211, 252, 0.18)', border: 'rgba(125, 211, 252, 0.72)',
        desc: '把溢出的冰霜层炼成【脆冰裂斩】词条，冻结门槛下压、碎冰追加与冻结增伤逐级解锁。',
    }),
    lightning: Object.freeze({
        id: 'lightning', formKey: 'lightning', attrKey: 'lightning', sourceAttr: 'lightning',
        name: '闪电', fullName: '闪电专精', shortName: '闪电', sourceLabel: '闪电',
        icon: '⚡', color: '#c4b5fd', bg: 'rgba(196, 181, 253, 0.18)', border: 'rgba(196, 181, 253, 0.72)',
        desc: '把溢出的闪电层炼成【过压导弧】词条，连锁几率、跳跃目标与衰减减免层层抬升。',
    }),
    venom: Object.freeze({
        id: 'venom', formKey: 'venom', attrKey: 'venom', sourceAttr: 'venom',
        name: '毒素', fullName: '毒素专精', shortName: '毒素', sourceLabel: '毒素',
        icon: '☣️', color: '#86efac', bg: 'rgba(134, 239, 172, 0.18)', border: 'rgba(134, 239, 172, 0.72)',
        desc: '把溢出的毒素层炼成【蚀脉瘟种】词条，毒伤倍率、穿盾与衰减减免层层递进。',
    }),
});

export const CONDENSATION_ATTR_LIST = Object.freeze(STACKABLE_ATTR_KEYS.map(key => CONDENSATION_ATTR_DEFS[key]));
export const CONDENSATION_ATTR_MAP = CONDENSATION_ATTR_DEFS;

/** 旧 8 大形态键 → 对应可专精属性（精炼台不再产出形态，点击旧卡改为专精） */
const FORM_KEY_TO_CONDENSATION = Object.freeze({
    wind: 'bounce',
    sword: 'pierce',
    cluster: 'scatter',
    solar: 'pyro',
    permafrost: 'cryo',
    tesla: 'lightning',
    plague: 'venom',
    prism: '',
});

/** [Ver 17.2] 精炼专精档位（与 `attribute_scaling.CONDENSATION_TIERS` 同源，level 即词条等级） */
export const REFINEMENT_MASTERY_TIERS = Object.freeze([
    Object.freeze({ level: 0, roman: '', threshold: 0, spend: 0, keepFloor: 0, mult: 1 }),
    Object.freeze({ level: 1, roman: 'Ⅰ', threshold: 10, spend: 4, keepFloor: 4, mult: 1 }),
    Object.freeze({ level: 2, roman: 'Ⅱ', threshold: 20, spend: 8, keepFloor: 8, mult: 1 }),
    Object.freeze({ level: 3, roman: 'Ⅲ', threshold: 35, spend: 14, keepFloor: 14, mult: 1 }),
    Object.freeze({ level: 4, roman: 'Ⅳ', threshold: 50, spend: 20, keepFloor: 20, mult: 1 }),
]);

/**
 * [Ver 17.2 契约 C] 9 属性 × 4 级精炼专精词条。
 * `params` 直接供战斗层消费：`resolveBulletRefinementAffixes(recipe).<attr>.params`。
 */
export const REFINEMENT_MASTERY_AFFIXES = Object.freeze({
    pyro: Object.freeze([
        Object.freeze({ level: 1, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', desc: '燃烧温度门槛 -6，命中额外附加 1 层余烬', params: Object.freeze({ burnTempBonus: -6, burnTicks: 1 }) }),
        Object.freeze({ level: 2, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', desc: '燃烧温度门槛 -10，余烬 +2 层，爆燃伤害 +15%', params: Object.freeze({ burnTempBonus: -10, burnTicks: 2, explodeBonus: 0.15 }) }),
        Object.freeze({ level: 3, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', desc: '燃烧温度门槛 -14，余烬 +3 层，爆燃 +30% 且 15% 溅射', params: Object.freeze({ burnTempBonus: -14, burnTicks: 3, explodeBonus: 0.3, splashRatio: 0.15 }) }),
        Object.freeze({ level: 4, affixId: 'pyro_ember_scar', affixName: '余烬熔痕', desc: '燃烧温度门槛 -20，余烬 +4 层，爆燃 +50%、30% 溅射并附加 5% 真伤', params: Object.freeze({ burnTempBonus: -20, burnTicks: 4, explodeBonus: 0.5, splashRatio: 0.3, trueDamageRatio: 0.05 }) }),
    ]),
    cryo: Object.freeze([
        Object.freeze({ level: 1, affixId: 'cryo_brittle_cleave', affixName: '脆冰裂斩', desc: '冻结温度门槛 -10', params: Object.freeze({ freezeBonus: -10 }) }),
        Object.freeze({ level: 2, affixId: 'cryo_brittle_cleave', affixName: '脆冰裂斩', desc: '冻结门槛 -15，碎冰追加 10% 伤害', params: Object.freeze({ freezeBonus: -15, shatterRatio: 0.1 }) }),
        Object.freeze({ level: 3, affixId: 'cryo_brittle_cleave', affixName: '脆冰裂斩', desc: '冻结门槛 -20，碎冰追加 20%，冻结目标受伤 +10%', params: Object.freeze({ freezeBonus: -20, shatterRatio: 0.2, frozenDmgAmp: 0.1 }) }),
        Object.freeze({ level: 4, affixId: 'cryo_brittle_cleave', affixName: '脆冰裂斩', desc: '冻结门槛 -30，碎冰追加 35%，冻结增伤 +20% 并可传染冻结', params: Object.freeze({ freezeBonus: -30, shatterRatio: 0.35, frozenDmgAmp: 0.2, freezeSpread: 1 }) }),
    ]),
    lightning: Object.freeze([
        Object.freeze({ level: 1, affixId: 'lightning_overvolt_arc', affixName: '过压导弧', desc: '连锁几率 +10%', params: Object.freeze({ chainChanceBonus: 0.1 }) }),
        Object.freeze({ level: 2, affixId: 'lightning_overvolt_arc', affixName: '过压导弧', desc: '连锁几率 +15%，额外跳跃 1 个目标', params: Object.freeze({ chainChanceBonus: 0.15, chainTargets: 1 }) }),
        Object.freeze({ level: 3, affixId: 'lightning_overvolt_arc', affixName: '过压导弧', desc: '连锁几率 +25%，额外跳跃 2 个目标，链伤衰减 -15%', params: Object.freeze({ chainChanceBonus: 0.25, chainTargets: 2, chainDecayReduction: 0.15 }) }),
        Object.freeze({ level: 4, affixId: 'lightning_overvolt_arc', affixName: '过压导弧', desc: '连锁几率 +40%，跳跃 3 个目标，衰减 -30%，超载时追加 1 道电弧', params: Object.freeze({ chainChanceBonus: 0.4, chainTargets: 3, chainDecayReduction: 0.3, overchargeArc: true }) }),
    ]),
    venom: Object.freeze([
        Object.freeze({ level: 1, affixId: 'venom_vein_blight', affixName: '蚀脉瘟种', desc: '剧毒持续伤害 ×1.10', params: Object.freeze({ dotMultiplier: 1.1 }) }),
        Object.freeze({ level: 2, affixId: 'venom_vein_blight', affixName: '蚀脉瘟种', desc: '剧毒 ×1.20，25% 毒伤无视护盾', params: Object.freeze({ dotMultiplier: 1.2, ignoreShieldRatio: 0.25 }) }),
        Object.freeze({ level: 3, affixId: 'venom_vein_blight', affixName: '蚀脉瘟种', desc: '剧毒 ×1.35，50% 穿盾，毒伤衰减 -25%', params: Object.freeze({ dotMultiplier: 1.35, ignoreShieldRatio: 0.5, decayReduction: 0.25 }) }),
        Object.freeze({ level: 4, affixId: 'venom_vein_blight', affixName: '蚀脉瘟种', desc: '剧毒 ×1.50，完全穿盾，衰减 -50%，死亡时 35% 毒伤传染', params: Object.freeze({ dotMultiplier: 1.5, ignoreShieldRatio: 1, decayReduction: 0.5, contagionRatio: 0.35 }) }),
    ]),
    bounce: Object.freeze([
        Object.freeze({ level: 1, affixId: 'bounce_resonant_leap', affixName: '谐振跃迁', desc: '弹射伤害 +10%', params: Object.freeze({ bounceDmgBonus: 0.1 }) }),
        Object.freeze({ level: 2, affixId: 'bounce_resonant_leap', affixName: '谐振跃迁', desc: '弹射伤害 +15%，弹射衰减 -25%', params: Object.freeze({ bounceDmgBonus: 0.15, bounceDecayReduction: 0.25 }) }),
        Object.freeze({ level: 3, affixId: 'bounce_resonant_leap', affixName: '谐振跃迁', desc: '弹射伤害 +25%，衰减 -50%，弹道留下共振弧', params: Object.freeze({ bounceDmgBonus: 0.25, bounceDecayReduction: 0.5, resonanceArc: 1 }) }),
        Object.freeze({ level: 4, affixId: 'bounce_resonant_leap', affixName: '谐振跃迁', desc: '弹射伤害 +40%，完全不衰减，每 3 次弹射释放冲击波', params: Object.freeze({ bounceDmgBonus: 0.4, bounceDecayReduction: 1, shockwaveEvery3: true }) }),
    ]),
    pierce: Object.freeze([
        Object.freeze({ level: 1, affixId: 'pierce_armor_sunder', affixName: '裂甲穿心', desc: '穿透伤害 +10%', params: Object.freeze({ pierceDmgBonus: 0.1 }) }),
        Object.freeze({ level: 2, affixId: 'pierce_armor_sunder', affixName: '裂甲穿心', desc: '穿透伤害 +15%，削减目标 10% 护甲', params: Object.freeze({ pierceDmgBonus: 0.15, armorShredRatio: 0.1 }) }),
        Object.freeze({ level: 3, affixId: 'pierce_armor_sunder', affixName: '裂甲穿心', desc: '穿透伤害 +25%，破甲 20%，穿透衰减 -20%', params: Object.freeze({ pierceDmgBonus: 0.25, armorShredRatio: 0.2, pierceDecayReduction: 0.2 }) }),
        Object.freeze({ level: 4, affixId: 'pierce_armor_sunder', affixName: '裂甲穿心', desc: '穿透伤害 +40%，破甲 35%，衰减 -35%，每次穿透额外 +10% 伤害', params: Object.freeze({ pierceDmgBonus: 0.4, armorShredRatio: 0.35, pierceDecayReduction: 0.35, escalationPerHit: 0.1 }) }),
    ]),
    scatter: Object.freeze([
        Object.freeze({ level: 1, affixId: 'scatter_starcluster', affixName: '星簇合击', desc: '副弹集火标记：命中同一目标时伤害 +10%', params: Object.freeze({ focusMark: 1, focusDmgBonus: 0.1 }) }),
        Object.freeze({ level: 2, affixId: 'scatter_starcluster', affixName: '星簇合击', desc: '集火标记 +10%，副弹 ±10° 磁吸', params: Object.freeze({ focusMark: 1, focusDmgBonus: 0.1, magnetAngleDeg: 10 }) }),
        Object.freeze({ level: 3, affixId: 'scatter_starcluster', affixName: '星簇合击', desc: '集火 +10%，磁吸 ±10°，35% 概率产生微破片', params: Object.freeze({ focusMark: 1, focusDmgBonus: 0.1, magnetAngleDeg: 10, microFragmentRatio: 0.35 }) }),
        Object.freeze({ level: 4, affixId: 'scatter_starcluster', affixName: '星簇合击', desc: '集火 +10%，磁吸 ±15°，35% 微破片，副弹共享暴击', params: Object.freeze({ focusMark: 1, focusDmgBonus: 0.1, magnetAngleDeg: 15, microFragmentRatio: 0.35, critShare: true }) }),
    ]),
    multicast: Object.freeze([
        Object.freeze({ level: 1, affixId: 'multicast_chain_suppress', affixName: '连携压制', desc: '连射间隔 ×0.95', params: Object.freeze({ intervalScale: 0.95 }) }),
        Object.freeze({ level: 2, affixId: 'multicast_chain_suppress', affixName: '连携压制', desc: '连射间隔 ×0.90，齐射伤害 +8%', params: Object.freeze({ intervalScale: 0.9, burstDamageBonus: 0.08 }) }),
        Object.freeze({ level: 3, affixId: 'multicast_chain_suppress', affixName: '连携压制', desc: '连射间隔 ×0.85，齐射 +12%，命中压制目标 10%', params: Object.freeze({ intervalScale: 0.85, burstDamageBonus: 0.12, suppressRatio: 0.1 }) }),
        Object.freeze({ level: 4, affixId: 'multicast_chain_suppress', affixName: '连携压制', desc: '连射间隔 ×0.78，齐射 +20%，压制 20%，追加终结射击', params: Object.freeze({ intervalScale: 0.78, burstDamageBonus: 0.2, suppressRatio: 0.2, finisherShot: true }) }),
    ]),
    damage: Object.freeze([
        Object.freeze({ level: 1, affixId: 'damage_hammer_suppress', affixName: '重锤压制', desc: '暴击率 +10%', params: Object.freeze({ critChanceBonus: 0.1 }) }),
        Object.freeze({ level: 2, affixId: 'damage_hammer_suppress', affixName: '重锤压制', desc: '暴击率 +15%，暴击伤害 +15%', params: Object.freeze({ critChanceBonus: 0.15, critDmgBonus: 0.15 }) }),
        Object.freeze({ level: 3, affixId: 'damage_hammer_suppress', affixName: '重锤压制', desc: '暴击率 +20%，暴伤 +25%，重击附加 8% 真伤', params: Object.freeze({ critChanceBonus: 0.2, critDmgBonus: 0.25, heavyHitRatio: 0.08 }) }),
        Object.freeze({ level: 4, affixId: 'damage_hammer_suppress', affixName: '重锤压制', desc: '暴击率 +30%，暴伤 +40%，重击真伤 15%，无视 15% 护盾', params: Object.freeze({ critChanceBonus: 0.3, critDmgBonus: 0.4, heavyHitRatio: 0.15, shieldIgnoreRatio: 0.15 }) }),
    ]),
});

export function isCondensableAttrKey(attrKey) {
    return typeof attrKey === 'string' && Object.prototype.hasOwnProperty.call(CONDENSATION_ATTR_DEFS, attrKey);
}

/** 读取某属性的指定等级词条（无效等级返回 null） */
export function getMasteryAffix(attrKey, level) {
    const table = REFINEMENT_MASTERY_AFFIXES[attrKey];
    if (!Array.isArray(table)) return null;
    const lv = Math.floor(Number(level) || 0);
    if (lv <= 0) return null;
    return table.find(entry => entry.level === lv) || null;
}

/** 解析任意「属性键 / 专精 token（damage:2 / condense:damage:2）/ 旧形态键」为可专精属性键 */
export function normalizeCondensationAttrKey(token, recipe = null) {
    if (typeof token !== 'string') return '';
    let raw = token.trim();
    if (!raw) return '';
    if (raw.startsWith('condense:')) raw = raw.split(':')[1] || '';
    else if (raw.includes(':') && !raw.startsWith('transcendent:')) raw = raw.split(':')[0];
    if (isCondensableAttrKey(raw)) return raw;
    const mapped = FORM_KEY_TO_CONDENSATION[raw];
    if (mapped) return mapped;
    if (raw === 'prism') {
        // 棱镜反应核：取当前元素层数最高者专精
        let best = '';
        let bestLayers = 0;
        for (const key of ELEMENTAL_REFINE_KEYS) {
            const layers = readAttrLayers(recipe, key);
            if (layers > bestLayers) {
                bestLayers = layers;
                best = key;
            }
        }
        return best;
    }
    return '';
}

/** 解析专精 token：`damage` / `damage:3` / `condense:damage:3` / 旧形态键 → `{ attrKey, rank }` */
export function parseCondensationToken(token, recipe = null) {
    let rank = 0;
    if (typeof token === 'string') {
        const raw = token.trim();
        if (raw.startsWith('condense:')) {
            const parts = raw.split(':');
            rank = Math.floor(Number(parts[2]) || 0);
        } else if (raw.includes(':') && !raw.startsWith('transcendent:')) {
            const parts = raw.split(':');
            rank = Math.floor(Number(parts[1]) || 0);
        }
    }
    const attrKey = normalizeCondensationAttrKey(token, recipe);
    return { attrKey, rank: rank > 0 ? Math.min(MAX_CONDENSATION_RANK, rank) : 0 };
}

/** 读取某属性的精炼专精态（与 `attribute_scaling.getCondensedState` 同一事实源，rank 即词条等级） */
export function getCondensationState(recipe, attrKey) {
    const state = getCondensedState(recipe, attrKey);
    const mastery = recipe && typeof recipe === 'object' && recipe._refinementMastery
        ? recipe._refinementMastery[attrKey]
        : null;
    return {
        ...state,
        level: state.rank,
        params: mastery && mastery.params ? mastery.params : {},
    };
}

/**
 * 消耗计划：优先扣 `_attrOverflow`，不足再扣当前层数，并严守保留底线。
 * @returns {{ fromOverflow:number, fromLayers:number, keepAfter:number, overflowAfter:number }}
 */
function planMasteryConsumption(layers, overflow, spend, keepFloor) {
    const safeLayers = Math.max(0, Math.floor(Number(layers) || 0));
    const safeOverflow = Math.max(0, Math.floor(Number(overflow) || 0));
    const cost = Math.max(0, Math.floor(Number(spend) || 0));
    const floor = Math.max(0, Math.floor(Number(keepFloor) || 0));
    const fromOverflow = Math.min(safeOverflow, cost);
    const remainingCost = cost - fromOverflow;
    const maxFromLayers = Math.max(0, safeLayers - floor);
    const fromLayers = Math.min(maxFromLayers, remainingCost);
    return {
        fromOverflow,
        fromLayers,
        keepAfter: safeLayers - fromLayers,
        overflowAfter: safeOverflow - fromOverflow,
        unconsumed: remainingCost - fromLayers,
    };
}

/** 读取某属性距离下一级专精的完整进度（供 UI 进度条 / 门槛提示） */
export function getCondensationProgress(recipe, attrKey, opts = {}) {
    const key = isCondensableAttrKey(attrKey) ? attrKey : '';
    if (!key) return null;
    const def = CONDENSATION_ATTR_DEFS[key];
    const state = getCondensationState(recipe, key);
    const layers = readAttrLayers(recipe, key);
    const overflow = readAttrOverflow(recipe, key);
    const available = layers + overflow;
    const maxed = state.rank >= MAX_CONDENSATION_RANK;
    const nextRank = maxed ? state.rank : state.rank + 1;
    const tier = CONDENSATION_RANKS[nextRank] || CONDENSATION_RANKS[0];
    const ticketApplied = nextRank === 1 && available >= tier.threshold && hasWorkshopMasteryCatalyst(opts.game ?? opts);
    const spend = ticketApplied ? 0 : tier.spend;
    const plan = maxed
        ? { fromOverflow: 0, fromLayers: 0, keepAfter: layers, overflowAfter: overflow }
        : planMasteryConsumption(layers, overflow, spend, tier.keepFloor);
    const affordable = !maxed
        && available >= tier.threshold
        && plan.keepAfter >= tier.keepFloor
        && plan.unconsumed <= 0;
    const progressRatio = maxed
        ? 1
        : Math.min(1, available / Math.max(1, tier.threshold));
    const nextAffix = maxed ? null : getMasteryAffix(key, nextRank);
    const currentAffix = state.rank > 0 ? getMasteryAffix(key, state.rank) : null;
    return {
        attrKey: key,
        def,
        layers,
        overflow,
        available,
        remaining: Math.max(0, MAX_BULLET_ATTR_LAYERS - layers),
        rank: state.rank,
        level: state.rank,
        rankRoman: CONDENSATION_RANKS[state.rank]?.roman || '',
        mult: 1,
        totalCondensed: state.totalCondensed,
        affix: currentAffix,
        affixName: currentAffix?.affixName || '',
        maxed,
        nextRank,
        nextRoman: maxed ? '' : tier.roman,
        nextMult: 1,
        nextAffix,
        nextAffixName: nextAffix?.affixName || '',
        threshold: tier.threshold,
        spend: maxed ? 0 : spend,
        ...(ticketApplied && { ticketApplied }),
        keepFloor: maxed ? 0 : tier.keepFloor,
        keepAfter: maxed ? layers : plan.keepAfter,
        overflowUsed: maxed ? 0 : plan.fromOverflow,
        layersUsed: maxed ? 0 : plan.fromLayers,
        missingLayers: maxed ? 0 : Math.max(0, tier.threshold - available),
        canCondense: affordable,
        progressRatio: Math.round(progressRatio * 10000) / 10000,
        progressText: maxed
            ? `${def.name} 已觉醒 Ⅳ 级【${currentAffix?.affixName || '专精'}】`
            : `${def.name} ${layers}层${overflow > 0 ? `(+${overflow}溢层)` : ''}/${tier.threshold} · 专精${tier.roman}耗 ${spend}${ticketApplied ? '（冷压稳定剂）' : '（溢层优先）'}留 ≥${tier.keepFloor}`,
    };
}

/** 列出当前子弹所有「可立即执行」的专精选项（按目标等级从高到低、可用层数从多到少） */
export function getCondensationOptions(recipe, opts = {}) {
    if (!isRefinableBulletObject(recipe)) return [];
    const list = [];
    for (const def of CONDENSATION_ATTR_LIST) {
        const state = getCondensationState(recipe, def.attrKey);
        if (state.rank >= MAX_CONDENSATION_RANK) continue;
        const layers = readAttrLayers(recipe, def.attrKey);
        const overflow = readAttrOverflow(recipe, def.attrKey);
        const available = layers + overflow;
        // 允许直接跳到更高等级（只要总层数与保留层都满足），给玩家真实的取舍空间
        for (let rank = state.rank + 1; rank <= MAX_CONDENSATION_RANK; rank++) {
            const tier = CONDENSATION_RANKS[rank];
            if (!tier) continue;
            if (available < tier.threshold) continue;
            const ticketApplied = rank === 1 && hasWorkshopMasteryCatalyst(opts.game ?? opts);
            const spend = ticketApplied ? 0 : tier.spend;
            const plan = planMasteryConsumption(layers, overflow, spend, tier.keepFloor);
            if (plan.keepAfter < tier.keepFloor || plan.unconsumed > 0) continue;
            const affix = getMasteryAffix(def.attrKey, rank);
            const entry = {
                ...def,
                kind: 'condensation',
                attrKey: def.attrKey,
                formKey: def.attrKey,
                rank,
                level: rank,
                roman: tier.roman,
                mult: 1,
                affix,
                affixId: affix?.affixId || '',
                affixName: affix?.affixName || '',
                affixDesc: affix?.desc || '',
                params: affix?.params || {},
                threshold: tier.threshold,
                spend,
                keepFloor: tier.keepFloor,
                keepAfter: plan.keepAfter,
                overflowUsed: plan.fromOverflow,
                layersUsed: plan.fromLayers,
                layers,
                overflow,
                available,
                eligible: true,
                chance: 1,
                deterministic: true,
                ticketApplied,
                pityBonus: 0,
                currentRank: state.rank,
                nextRank: rank,
                consumed: { [def.attrKey]: spend },
                granted: { [def.attrKey]: affix?.affixName || rank },
                deltas: { [def.attrKey]: -plan.fromLayers },
                progressText: `${def.name} ${available}（层${layers}+溢${overflow}）· 专精${tier.roman}耗 ${spend} 留 ${plan.keepAfter}`,
            };
            entry.preview = {
                kind: 'condensation',
                attrKey: def.attrKey,
                chance: 1,
                currentRank: state.rank,
                nextRank: rank,
                ticketApplied,
                pityBonus: 0,
                consumed: entry.consumed,
                deltas: entry.deltas,
                layers,
                overflow,
                keepAfter: plan.keepAfter,
                overflowUsed: plan.fromOverflow,
                layersUsed: plan.fromLayers,
                affixName: entry.affixName,
            };
            list.push(entry);
        }
    }
    list.sort((a, b) => (b.rank - a.rank) || (b.available - a.available) || a.attrKey.localeCompare(b.attrKey));
    return list;
}

/** 供 UI 渲染的专精目录（9 属性 + 4 级词条参数） */
export function getCondensationCatalog() {
    return {
        attrs: CONDENSATION_ATTR_LIST,
        ranks: CONDENSATION_RANKS,
        masteryTiers: REFINEMENT_MASTERY_TIERS,
        affixes: REFINEMENT_MASTERY_AFFIXES,
        maxRank: MAX_CONDENSATION_RANK,
    };
}

/** [Ver 17.2 契约 C] 解析一枚子弹已觉醒的全部精炼专精词条（供战斗层直接消费） */
export function resolveBulletRefinementAffixes(recipe) {
    const r = recipe && typeof recipe === 'object' ? recipe : {};
    const out = {};
    const list = [];
    for (const key of STACKABLE_ATTR_KEYS) {
        const state = getCondensationState(r, key);
        const level = state.rank;
        const affix = level > 0 ? getMasteryAffix(key, level) : null;
        const entry = {
            attrKey: key,
            level,
            affixId: affix?.affixId || '',
            affixName: affix?.affixName || '',
            desc: affix?.desc || '',
            params: affix?.params || {},
            totalSpent: state.totalCondensed,
        };
        out[key] = entry;
        if (level > 0 && affix) list.push(entry);
    }
    out.list = list;
    return out;
}

function writeCondensationMastery(product, key, nextRank, affix, spend, round) {
    const prevBag = product._condensed && typeof product._condensed === 'object' ? product._condensed : {};
    const prevTotal = Math.floor(Number(prevBag[key]?.totalCondensed) || 0);
    const totalSpent = prevTotal + spend;
    const nextEntry = {
        rank: nextRank,
        level: nextRank,
        mult: 1,
        affixId: affix.affixId,
        affixName: affix.affixName,
        totalCondensed: totalSpent,
        lastRound: round,
    };
    product._condensed = { ...prevBag, [key]: nextEntry };

    const prevMasteryBag = product._refinementMastery && typeof product._refinementMastery === 'object'
        ? product._refinementMastery
        : {};
    const masteryEntry = {
        level: nextRank,
        affixId: affix.affixId,
        affixName: affix.affixName,
        desc: affix.desc,
        params: { ...affix.params },
        totalSpent,
        lastRound: round,
    };
    product._refinementMastery = { ...prevMasteryBag, [key]: masteryEntry };
    return { nextEntry, masteryEntry };
}

const FRAGMENT_CATALYST_COSTS = Object.freeze([0, 35, 60, 95, 135]);

export function getRefinementCatalystOffer(recipe, attrKey, game) {
    if (!isRefinableBulletObject(recipe) || recipe._isMirrorPhantom || !STACKABLE_ATTR_KEYS.includes(attrKey)) {
        return { eligible: false, canBuy: false, affordable: false, cost: 0, rank: 0, reason: '无效弹药或属性' };
    }
    const progress = getCondensationProgress(recipe, attrKey);
    const { rank, nextRank, maxed, available, threshold, nextAffixName } = progress;
    const cost = maxed ? 0 : FRAGMENT_CATALYST_COSTS[nextRank];
    const minLayers = rank > 0 ? 0 : Math.ceil(threshold / 2);
    const eligible = !maxed && available >= minLayers && !!nextAffixName;
    const affordable = Number.isFinite(game?.runFragments) && game.runFragments >= cost;
    const reason = maxed ? '专精已满级' : !eligible ? `至少需要 ${minLayers} 层` : !affordable ? '碎片不足' : '';
    return {
        attrKey, currentRank: rank, nextRank, rank: nextRank, affixName: nextAffixName,
        available, minLayers, threshold, cost, eligible, affordable, canBuy: eligible && affordable, reason,
    };
}

export function catalyzeCondensationWithFragments(game, recipe, attrKey) {
    const offer = getRefinementCatalystOffer(recipe, attrKey, game);
    const { cost, rank, affixName, reason } = offer;
    if (!offer.canBuy) {
        return { ok: false, cost, remainingFragments: game?.runFragments ?? 0, rank: offer.currentRank ?? 0, affixName, reason };
    }
    // 碎片代替层数消耗。仅写入专精双账本，不进入超凡炼化或消耗稳定剂。
    const round = Math.max(1, Math.floor(Number(game.round) || 1));
    writeCondensationMastery(recipe, attrKey, rank, getMasteryAffix(attrKey, rank), 0, round);
    game.runFragments -= cost;
    game.runRefineCount = (Number(game.runRefineCount) || 0) + 1;
    game.runCondenseCount = (Number(game.runCondenseCount) || 0) + 1;
    return { ok: true, cost, remainingFragments: game.runFragments, rank, affixName, reason: '' };
}

/** 纯函数预览：不修改原配方，返回专精后的产物与前后对照 */
export function previewCondensation(recipe, attrKey, opts = {}) {
    if (!isRefinableBulletObject(recipe)) return null;
    const key = normalizeCondensationAttrKey(attrKey, recipe);
    if (!key) return null;
    const state = getCondensationState(recipe, key);
    if (state.rank >= MAX_CONDENSATION_RANK) return null;
    const wanted = Number(opts?.rank);
    const nextRank = Number.isFinite(wanted) && wanted > 0 ? Math.floor(wanted) : state.rank + 1;
    if (nextRank <= state.rank || nextRank > MAX_CONDENSATION_RANK) return null;
    const tier = CONDENSATION_RANKS[nextRank];
    if (!tier) return null;
    const layers = readAttrLayers(recipe, key);
    const overflow = readAttrOverflow(recipe, key);
    const available = layers + overflow;
    if (available < tier.threshold) return null;
    const game = opts.game ?? opts;
    const ticketApplied = nextRank === 1 && hasWorkshopMasteryCatalyst(game);
    const spend = ticketApplied ? 0 : tier.spend;
    const plan = planMasteryConsumption(layers, overflow, spend, tier.keepFloor);
    if (plan.keepAfter < tier.keepFloor || plan.unconsumed > 0) return null;
    const affix = getMasteryAffix(key, nextRank);
    if (!affix) return null;

    const [product] = workshopCloneRecipes([recipe]);
    if (!product) return null;
    product[key] = plan.keepAfter;
    recordAttrPeakLayers(product, game, recipe);
    const overflowBag = product._attrOverflow && typeof product._attrOverflow === 'object' ? product._attrOverflow : {};
    product._attrOverflow = { ...overflowBag, [key]: plan.overflowAfter };

    const round = Math.max(1, Math.floor(Number(opts?.round ?? opts?.game?.round) || 1));
    const { nextEntry, masteryEntry } = writeCondensationMastery(product, key, nextRank, affix, spend, round);

    clampSingleLayerSpecials(product);

    return {
        kind: 'condensation',
        attrKey: key,
        def: CONDENSATION_ATTR_DEFS[key],
        chance: 1,
        roll: 0,
        ticketApplied,
        pityBonus: 0,
        currentRank: state.rank,
        nextRank,
        roman: tier.roman,
        mult: 1,
        affix,
        affixId: affix.affixId,
        affixName: affix.affixName,
        affixDesc: affix.desc,
        params: affix.params,
        mastery: masteryEntry,
        threshold: tier.threshold,
        spend,
        keepFloor: tier.keepFloor,
        layers,
        overflow,
        overflowUsed: plan.fromOverflow,
        layersUsed: plan.fromLayers,
        keepAfter: plan.keepAfter,
        consumed: { [key]: spend },
        deltas: { [key]: -plan.fromLayers },
        before: { layers, overflow, rank: state.rank, mult: 1 },
        after: product,
        product,
        condensed: nextEntry,
    };
}

function normalizeCondensationTargetRef(targetRef) {
    if (typeof targetRef === 'object' && targetRef !== null) {
        return {
            source: targetRef.source === 'vault' ? 'vault' : 'mag',
            index: Number(targetRef.index),
            context: targetRef.context || null,
            standalone: !!targetRef.standalone,
        };
    }
    return { source: 'mag', index: Number(targetRef), context: null, standalone: false };
}

/**
 * [Ver 17.2] 精炼专精执行入口（100% 确定性，绝不产出 8 大超凡形态）
 * @param {object} game
 * @param {number|{source:'mag'|'vault', index:number, context?:object, standalone?:boolean}} targetRef
 * @param {string} attrKeyOrToken 可堆叠属性键（damage/bounce/…）或旧形态键（wind/sword/…）；
 *        也接受 `damage:2` / `condense:damage:2` 指定目标等级。
 * @param {{ rank?: number, round?: number }} [opts]
 */
export function applyCondensationToBullet(game, targetRef, attrKeyOrToken, opts = {}) {
    if (!game) return { ok: false, kind: 'condensation', reason: '缺少游戏上下文' };
    const ref = normalizeCondensationTargetRef(targetRef);
    if (!Number.isInteger(ref.index) || ref.index < 0) {
        return { ok: false, kind: 'condensation', reason: '目标子弹槽位无效' };
    }
    const slot = resolveTargetSlot(game, ref);
    if (slot.error) return { ok: false, kind: 'condensation', reason: slot.error };
    const currentRecipe = slot.recipe;
    if (!isRefinableBulletObject(currentRecipe)) {
        return { ok: false, kind: 'condensation', reason: '临时或无效弹药不可专精' };
    }
    const parsed = parseCondensationToken(attrKeyOrToken, currentRecipe);
    const attrKey = parsed.attrKey;
    if (!attrKey) {
        return { ok: false, kind: 'condensation', reason: '未知的可专精属性' };
    }
    const state = getCondensationState(currentRecipe, attrKey);
    const layers = readAttrLayers(currentRecipe, attrKey);
    const overflow = readAttrOverflow(currentRecipe, attrKey);
    const available = layers + overflow;
    const optRank = Math.floor(Number(opts?.rank) || 0);
    const targetRank = optRank > 0
        ? optRank
        : (parsed.rank > 0 ? parsed.rank : Math.min(MAX_CONDENSATION_RANK, state.rank + 1));
    const tier = CONDENSATION_RANKS[targetRank];
    if (!tier) {
        return { ok: false, kind: 'condensation', attrKey, reason: '专精等级无效' };
    }
    if (targetRank <= state.rank) {
        return { ok: false, kind: 'condensation', attrKey, reason: `该弹药已觉醒 ${CONDENSATION_RANKS[state.rank]?.roman || ''} 级词条（仅可向更高等级专精）` };
    }
    if (available < tier.threshold) {
        return { ok: false, kind: 'condensation', attrKey, reason: `需${CONDENSATION_ATTR_DEFS[attrKey].name} 层数+溢层 ≥ ${tier.threshold}（当前 ${available}）` };
    }
    syncWorkshopMasteryCatalyst(game);
    const round = Math.max(1, Math.floor(Number(opts?.round ?? game.round) || 1));
    const preview = previewCondensation(currentRecipe, attrKey, { rank: targetRank, round, game });
    if (!preview) {
        return { ok: false, kind: 'condensation', attrKey, reason: `专精${tier.roman}后需保留 ≥ ${tier.keepFloor} 层（当前仅 ${layers} 层 + ${overflow} 溢层）` };
    }

    const [clonedProduct] = workshopCloneRecipes([preview.product]);
    if (preview.ticketApplied && !consumeWorkshopMasteryCatalyst(game)) {
        return { ok: false, kind: 'condensation', attrKey, reason: '冷压稳定剂已使用' };
    }
    slot.commit(clonedProduct);

    game.runRefineCount = (Number(game.runRefineCount) || 0) + 1;
    game.runCondenseCount = (Number(game.runCondenseCount) || 0) + 1;

    return {
        ok: true,
        kind: 'condensation',
        succeeded: true,
        source: ref.source,
        index: ref.index,
        targetRef: { source: ref.source, index: ref.index },
        attrKey,
        formKey: attrKey,
        recipeId: attrKey,
        legacyFormKey: typeof attrKeyOrToken === 'string' && FORM_KEY_TO_CONDENSATION[attrKeyOrToken.trim()] !== undefined
            ? attrKeyOrToken.trim()
            : '',
        def: preview.def,
        chance: 1,
        roll: 0,
        ticketUsed: preview.ticketApplied,
        ...(preview.ticketApplied && { ticketApplied: true, spend: preview.spend }),
        prevRank: preview.currentRank,
        rank: preview.nextRank,
        level: preview.nextRank,
        roman: preview.roman,
        mult: 1,
        affixId: preview.affixId,
        affixName: preview.affixName,
        affixDesc: preview.affixDesc,
        params: preview.params,
        mastery: preview.mastery,
        before: preview.before,
        after: clonedProduct,
        recipe: clonedProduct,
        product: clonedProduct,
        consumed: preview.consumed,
        granted: { [attrKey]: preview.affixName },
        deltas: preview.deltas,
        lostLayers: preview.layersUsed,
        overflowUsed: preview.overflowUsed,
        layersKept: preview.keepAfter,
        condensed: getCondensationState(clonedProduct, attrKey),
        condensedTotalRank: getCondensedTotalRank(clonedProduct),
        newPity: 0,
        refundedFragments: 0,
        runRefineCount: game.runRefineCount,
        runCondenseCount: game.runCondenseCount,
    };
}

// ============================================================================
// 可专精目标列表（精炼台唯一入口，已全部代理到精炼专精）
// ============================================================================

export function getEligibleRefinements(recipe, opts = {}) {
    // [Ver 17.2] 精炼台可选项 = 专精词条选项（100% 确定性）；旧 8 大形态不再产出
    return getCondensationOptions(recipe, opts);
}

function getStandaloneMagazine(game) {
    if (Array.isArray(game?.workshopRun?.baseMagazine) && game.workshopRun.baseMagazine.length > 0) {
        return game.workshopRun.baseMagazine;
    }
    if (Array.isArray(game?.ammoQueue)) {
        return game.ammoQueue.filter(r => r && !r._workshopCarry);
    }
    return [];
}

/**
 * 列出当前可检查专精的全部子弹（现役弹匣 + 弹药库存），供 UI 徽标与选择器复用
 */
export function collectRefinementTargets(game, context = null) {
    const targets = [];
    if (!game) return targets;
    syncWorkshopMasteryCatalyst(game);
    const evalOpts = { game };

    const pushTarget = (ref, label, recipe) => {
        if (!recipe) return;
        const eligible = getCondensationOptions(recipe, evalOpts);
        const condensed = getCondensedEntries(recipe);
        targets.push({
            ref,
            label,
            recipe,
            eligible,
            condenseOptions: eligible,
            hasEligible: eligible.length > 0,
            bestChance: eligible.length > 0 ? 1 : 0,
            bestRank: eligible[0]?.rank || 0,
            refinedForms: getAllRefinedForms(recipe),
            refinedThisRound: isRefinedThisRound(recipe, game.round || 1),
            condensed,
            hasCondensation: condensed.length > 0,
            condensedTotalRank: getCondensedTotalRank(recipe),
            affixes: resolveBulletRefinementAffixes(recipe),
            perks: resolveBulletAttrPerks(recipe),
        });
    };

    if (context && Array.isArray(context.slots) && context.slots.length > 0) {
        context.slots.forEach((slot, index) => {
            pushTarget({ source: 'mag', index }, `出战 #${index + 1}`, slot?.recipe);
        });
    } else if (game.phase === 'selection' && game.replaceAmmoContext?.active && Array.isArray(game.replaceAmmoContext.selectedIndices)) {
        const ctx = game.replaceAmmoContext;
        const all = [...(ctx.newRecipes || []), ...(ctx.chargedRecipes || [])];
        ctx.selectedIndices.forEach((allIdx, slotIdx) => {
            pushTarget({ source: 'mag', index: slotIdx }, `出战 #${slotIdx + 1}`, all[allIdx]);
        });
    } else if (game.phase === 'gathering' && game.workshopState?.active && game.workshopState.status === 'settled' && Array.isArray(game.workshopState.recipes)) {
        game.workshopState.recipes.forEach((recipe, index) => {
            pushTarget({ source: 'mag', index }, `新弹 #${index + 1}`, recipe);
        });
    } else {
        const mag = getStandaloneMagazine(game);
        mag.forEach((recipe, index) => {
            pushTarget({ source: 'mag', index }, `出战 #${index + 1}`, recipe);
        });
    }

    const vault = ensureVaultArray(game);
    vault.forEach((recipe, index) => {
        pushTarget({ source: 'vault', index }, `库存 #${index + 1}`, recipe);
    });

    return targets;
}

// ============================================================================
// 概率淬火执行入口（支持 mag / vault / selection / workshop 四路径）
// ============================================================================

function resolveTargetSlot(game, ref) {
    if (ref.source === 'vault') {
        const vault = ensureVaultArray(game);
        if (ref.index >= vault.length) return { error: '库存槽位越界' };
        return {
            recipe: vault[ref.index],
            commit(nextRecipe) {
                vault[ref.index] = nextRecipe;
                if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
                if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
                try { game.sys_saveRunState?.(); } catch { /* ignore */ }
            },
        };
    }

    const useSelectionCtx = !ref.standalone
        && game.phase === 'selection'
        && game.replaceAmmoContext?.active
        && Array.isArray(game.replaceAmmoContext.selectedIndices);
    const useWorkshopCtx = !ref.standalone
        && game.phase === 'gathering'
        && game.workshopState?.active
        && game.workshopState.status === 'settled'
        && Array.isArray(game.workshopState.recipes);

    if (useSelectionCtx) {
        const ctx = game.replaceAmmoContext;
        const newLen = Array.isArray(ctx.newRecipes) ? ctx.newRecipes.length : 0;
        const allIdx = ctx.selectedIndices[ref.index];
        const all = [...(ctx.newRecipes || []), ...(ctx.chargedRecipes || [])];
        if (!Number.isInteger(allIdx) || allIdx < 0 || allIdx >= all.length) {
            return { error: '选弹槽位越界' };
        }
        return {
            recipe: all[allIdx],
            commit(nextRecipe) {
                if (allIdx < newLen) ctx.newRecipes[allIdx] = nextRecipe;
                else ctx.chargedRecipes[allIdx - newLen] = nextRecipe;
                if (ref.context?.slots?.[ref.index]) ref.context.slots[ref.index].recipe = nextRecipe;
                game.ammoQueue = workshopCloneRecipes(ctx.newRecipes || []);
                game._chargedAmmoQueue = (ctx.chargedRecipes || []).length ? workshopCloneRecipes(ctx.chargedRecipes) : null;
                if (typeof game.ui_renderReplaceAmmoUI === 'function') game.ui_renderReplaceAmmoUI();
                if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
                try { game.sys_saveRunState?.(); } catch { /* ignore */ }
            },
        };
    }

    if (useWorkshopCtx) {
        const recipes = game.workshopState.recipes;
        if (ref.index >= recipes.length) return { error: '工坊槽位越界' };
        return {
            recipe: recipes[ref.index],
            commit(nextRecipe) {
                recipes[ref.index] = nextRecipe;
                if (ref.context?.slots?.[ref.index]) ref.context.slots[ref.index].recipe = nextRecipe;
                game.ammoQueue = workshopCloneRecipes(recipes);
                if (typeof game.workshop_renderHud === 'function') game.workshop_renderHud();
                if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
                try { game.sys_saveRunState?.(); } catch { /* ignore */ }
            },
        };
    }

    const mag = getStandaloneMagazine(game);
    if (ref.index >= mag.length) return { error: '弹匣槽位越界' };
    return {
        recipe: mag[ref.index],
        commit(nextRecipe) {
            const nextMag = workshopCloneRecipes(mag);
            nextMag[ref.index] = nextRecipe;
            if (ref.context?.slots?.[ref.index]) ref.context.slots[ref.index].recipe = nextRecipe;
            const carry = Array.isArray(game.ammoQueue)
                ? workshopCloneRecipes(game.ammoQueue.filter(r => r && r._workshopCarry))
                : [];
            if (game.workshopRun) {
                game.workshopRun.baseMagazine = workshopCloneRecipes(nextMag);
            }
            game.ammoQueue = [...carry, ...workshopCloneRecipes(nextMag)];
            game._chargedAmmoQueue = null;
            if (typeof game.ui_updateAmmoUI === 'function') game.ui_updateAmmoUI();
            if (typeof game.ui_renderRecipeHUD === 'function') game.ui_renderRecipeHUD();
            try { game.sys_saveRunState?.(); } catch { /* ignore */ }
        },
    };
}

/**
 * [Ver 17.2] 精炼台执行入口 —— 已全量代理到「精炼专精 · 溢层化词条」。
 *
 *  - 传入可堆叠属性键（damage/bounce/pierce/scatter/multicast/pyro/cryo/lightning/venom）→ 觉醒该属性词条；
 *  - 传入旧 8 大形态键（wind/sword/cluster/solar/permafrost/tesla/plague/prism）→ 映射到对应属性词条，
 *    **绝不再产出超凡形态**（超凡子弹唯一出货途径：分馏仪 + 子弹包）；
 *  - 也接受 `damage:2` / `condense:damage:2` 指定目标等级。
 */
export function applyRefinementToBullet(game, targetRef, formKey, opts = {}) {
    return applyCondensationToBullet(game, targetRef, formKey, opts);
}

/**
 * [Ver 17.2] 读取全部精炼专精徽章（`🔥 余烬熔痕 Lv.2`），供子弹卡与工作台直接渲染。
 */
export function getCondensationBadgeList(recipe) {
    return getCondensedEntries(recipe).map(entry => {
        const def = CONDENSATION_ATTR_DEFS[entry.attrKey];
        const tier = CONDENSATION_RANKS[entry.rank];
        const affix = getMasteryAffix(entry.attrKey, entry.rank);
        return {
            ...entry,
            attrKey: entry.attrKey,
            level: entry.rank,
            label: def?.name || entry.attrKey,
            icon: def?.icon || '⚗️',
            color: def?.color || '#fde9a6',
            roman: tier?.roman || '',
            affixId: affix?.affixId || entry.affixId || '',
            affixName: affix?.affixName || entry.affixName || '',
            affixDesc: affix?.desc || '',
            params: affix?.params || {},
            text: affix ? `${def?.icon || ''} ${affix.affixName} Lv.${entry.rank}` : `专精${tier?.roman || ''}`,
        };
    });
}

/** 全部属性的专精倍率表（[Ver 17.2] 恒为 1，保留接口供旧调用） */
export function getCondensedMultiplierTable(recipe) {
    const table = {};
    for (const key of STACKABLE_ATTR_KEYS) table[key] = getCondensedMultiplier(recipe, key);
    return table;
}

function renderPerkBadgesHtml(perks, attrKey) {
    if (!perks || !Array.isArray(perks.unlockedList)) return '';
    const hit = perks.unlockedList.filter(entry => entry.attrKey === attrKey);
    if (!hit.length) return '';
    return hit.map(entry => `<span class="rc-perk" title="${entry.desc}">✨ ${entry.name} · ${entry.tier}阶</span>`).join('');
}

/**
 * [Ver 17.2] 精炼专精工作台渲染（纯字符串，无 DOM 依赖，可直接嵌进 ammo_vault / plinko_fusion_ui 容器）。
 * 展示：层数/50 + 阶梯注入进度 + 已觉醒词条 + 已解锁分阶专属强化。
 * @param {object} game
 * @param {{ targetIdx?: number, lastOutcome?: object }} state
 * @param {{ context?: object }} options
 */
export function renderCondensationPanelHtml(game, state = {}, options = {}) {
    const targets = collectRefinementTargets(game, options.context || null);
    if (!targets.length) {
        return `<div class="rc-empty">当前没有可检视的弹药</div>`;
    }
    let targetIdx = Number.isInteger(state.targetIdx) ? state.targetIdx : -1;
    if (targetIdx < 0 || targetIdx >= targets.length) {
        const firstReady = targets.findIndex(t => t.hasEligible);
        const firstCondensed = targets.findIndex(t => t.hasCondensation);
        targetIdx = firstReady >= 0 ? firstReady : (firstCondensed >= 0 ? firstCondensed : 0);
    }
    const target = targets[targetIdx];
    const totalRank = target.condensedTotalRank || 0;
    const perks = target.perks || resolveBulletAttrPerks(target.recipe);
    const rows = CONDENSATION_ATTR_LIST.map(def => {
        const progress = getCondensationProgress(target.recipe, def.attrKey, { game });
        if (!progress) return '';
        if (progress.layers <= 0 && progress.rank <= 0 && progress.overflow <= 0) return '';
        const pct = Math.round(Math.min(1, progress.progressRatio) * 100);
        const badge = progress.rank > 0
            ? `<span class="rc-badge" style="color:${def.color};border-color:${def.border};background:${def.bg};">${def.icon} ${progress.affixName || '专精'} Lv.${progress.rank}</span>`
            : '';
        const action = progress.maxed
            ? `<span class="rc-max">Ⅳ 级词条封顶</span>`
            : `<span class="rc-cost">${progress.ticketApplied && progress.canCondense ? '冷压稳定剂 · 耗 0' : `耗 ${progress.spend} 留 ≥${progress.keepFloor}`}</span>`;
        const label = progress.maxed
            ? `${def.icon} ${def.name}`
            : `${def.icon} ${def.name} → ${progress.nextAffixName || '专精'} Lv.${progress.nextRank}`;
        const inject = getInjectionStatus(target.recipe, def.attrKey);
        const nextCost = Number.isFinite(inject.costForNext) ? `${inject.costForNext} 点/层` : '已满 50 层';
        return `
            <button type="button" class="rc-row" data-condense-attr="${def.attrKey}"
                ${progress.canCondense ? '' : 'disabled'} title="${progress.progressText}">
                <span class="rc-row-main">${label} ${badge}</span>
                <span class="rc-row-sub">
                    <span class="rc-bar"><i style="width:${pct}%;background:${def.color};"></i></span>
                    <span class="rc-count">${progress.layers}/50${progress.overflow > 0 ? ` +${progress.overflow}溢` : ''}</span>
                    <span class="rc-inject">下一层 ${nextCost}</span>
                    ${action}
                </span>
                <span class="rc-perks">${renderPerkBadgesHtml(perks, def.attrKey)}</span>
            </button>
        `;
    }).join('');

    const unlocked = (perks.unlockedList || []).map(entry =>
        `<span class="rc-perk-chip">✨ ${CONDENSATION_ATTR_DEFS[entry.attrKey]?.name || entry.attrKey} · ${entry.name}（${entry.tier}阶）</span>`
    ).join('');

    const outcome = state.lastOutcome && state.lastOutcome.ok
        ? `<div class="rc-outcome">${state.lastOutcome.succeeded ? '✅' : '⚠️'} ${state.lastOutcome.attrKey || ''} ${
            state.lastOutcome.succeeded
                ? `${state.lastOutcome.affixName || ''} Lv.${state.lastOutcome.level || state.lastOutcome.rank || 1} 觉醒`
                : (state.lastOutcome.reason || '未执行')
        }</div>`
        : '';

    return `
        <div class="rc-panel" data-condense-panel data-refine-mode="condensation" data-target-index="${targetIdx}">
            <div class="rc-head">
                <span class="rc-title">⚗️ 精炼专精 · 溢层化词条</span>
                <span class="rc-sub">${target.label} · 词条等级 ${totalRank}/36 · ${target.hasEligible ? '可立即觉醒' : '继续叠层'}</span>
            </div>
            ${outcome}
            ${unlocked ? `<div class="rc-unlocked">${unlocked}</div>` : ''}
            <div class="rc-rows">${rows || '<div class="rc-empty">该弹药暂无可专精属性</div>'}</div>
        </div>
    `;
}

/**
 * [Ver 17.2] 绑定精炼专精面板事件（代理 `bindRefinementWorkspaceEvents` 的专精版）。
 * 返回解绑函数；容器非 DOM 时安全返回空函数。
 * @param {HTMLElement} container
 * @param {object} game
 * @param {{ targetIdx?: number }} state
 * @param {{ context?: object, onRefresh?: Function, onCondensed?: Function }} options
 */
export function bindCondensationWorkspaceEvents(container, game, state = {}, options = {}) {
    if (!container || typeof container.addEventListener !== 'function') return () => {};
    const onClick = (ev) => {
        const node = ev.target;
        if (!node || typeof node.closest !== 'function') return;
        const btn = node.closest('[data-condense-attr]');
        if (!btn || !container.contains(btn) || btn.disabled) return;
        const attrKey = btn.getAttribute('data-condense-attr');
        const panel = btn.closest('[data-condense-panel]');
        const targetIdx = Number(panel?.getAttribute('data-target-index'));
        const targets = collectRefinementTargets(game, options.context || null);
        const target = targets[targetIdx];
        if (!target) return;
        const result = applyCondensationToBullet(game, { ...target.ref, context: options.context || null }, attrKey);
        if (typeof options.onCondensed === 'function') options.onCondensed(result);
        if (typeof options.onRefresh === 'function') options.onRefresh(result);
    };
    container.addEventListener('click', onClick);
    return () => {
        if (typeof container.removeEventListener === 'function') container.removeEventListener('click', onClick);
    };
}
