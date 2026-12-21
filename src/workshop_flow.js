/**
 * Workshop flow primitives.
 *
 * This module owns the stable data shapes for "package -> grind -> emplace".
 * It deliberately has no DOM or Game singleton access so the save boundary and
 * idempotence rules can be tested without a browser.
 */
import { CONFIG } from './config.js';
import { RUNE_DB } from './rune_config.js';
import { MARBLE_SHOP_PRICE, isMarbleShopDraw } from './marble_shop_data.js';
import { getAmmoReadabilityProfile } from './utils/ammo_readability.js';
import { readQueuedShot } from './combat/emplacement_load.js';
import { STACKABLE_ATTR_KEYS, MAX_BULLET_ATTR_LAYERS, SINGLE_LAYER_SPECIAL_ATTRS } from './combat/attribute_scaling.js';
import { ONBOARDING_STAGE_RULES } from './data/progression_manifest.js';

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * [Ver 17.1] 八大超凡形态 · 唯一出货途径数据契约
 *
 * 超凡弹珠（transcendent marble）在全游戏只有两条产出途径，且都落在本契约上：
 *   ① 分馏仪（src/ui/gacha_ceremony.js）40 球摇球釜的「奇迹金珠 / 超凡珠」
 *      命中出货口 → `type = 'transcendent:<formKey>'`, transcendentOrigin: 'distillation'
 *   ② 弹珠包（src/data/stage_shop_catalog.js）按三方向把 1 枚非纯净珠升级为
 *      同方向超凡珠 → 同款 `type`, transcendentOrigin: 'marble_pack'
 *
 * formKey 与 src/combat/ammo_refinement.js 的八大精炼形态严格同名
 * （wind / sword / cluster / solar / permafrost / tesla / plague / prism），
 * 因此编译出的 `_refine.forms[formKey].rank` 能被战斗与精炼系统直接识别，
 * 无需第二套映射表。
 * ═══════════════════════════════════════════════════════════════════════════
 */
export const TRANSCENDENT_MARBLE_PREFIX = 'transcendent:';

export const TRANSCENDENT_MARBLE_FORMS = Object.freeze({
    wind: Object.freeze({
        key: 'wind',
        name: '超凡·疾风珠',
        shortName: '疾风',
        bulletName: '超凡疾风弹',
        icon: '🌪️',
        color: '#5eead4',
        sourceAttr: 'bounce',
        baseDamage: 6,
        attrs: Object.freeze({ bounce: 4 }),
    }),
    sword: Object.freeze({
        key: 'sword',
        name: '超凡·飞剑珠',
        shortName: '飞剑',
        bulletName: '超凡飞剑弹',
        icon: '⚔️',
        color: '#7dd3fc',
        sourceAttr: 'pierce',
        baseDamage: 8,
        attrs: Object.freeze({ pierce: 3 }),
    }),
    cluster: Object.freeze({
        key: 'cluster',
        name: '超凡·星雨珠',
        shortName: '星雨',
        bulletName: '超凡星雨弹',
        icon: '☄️',
        color: '#fbbf24',
        sourceAttr: 'scatter',
        baseDamage: 7,
        attrs: Object.freeze({ scatter: 3 }),
    }),
    solar: Object.freeze({
        key: 'solar',
        name: '超凡·熔核珠',
        shortName: '熔核',
        bulletName: '超凡熔核弹',
        icon: '🌋',
        color: '#fdba74',
        sourceAttr: 'pyro',
        baseDamage: 6,
        attrs: Object.freeze({ pyro: 4 }),
    }),
    permafrost: Object.freeze({
        key: 'permafrost',
        name: '超凡·冰棺珠',
        shortName: '冰棺',
        bulletName: '超凡冰棺弹',
        icon: '🧊',
        color: '#67e8f9',
        sourceAttr: 'cryo',
        baseDamage: 6,
        attrs: Object.freeze({ cryo: 4 }),
    }),
    tesla: Object.freeze({
        key: 'tesla',
        name: '超凡·磁暴珠',
        shortName: '磁暴',
        bulletName: '超凡磁暴弹',
        icon: '🌩️',
        color: '#facc15',
        sourceAttr: 'lightning',
        baseDamage: 6,
        attrs: Object.freeze({ lightning: 4 }),
    }),
    plague: Object.freeze({
        key: 'plague',
        name: '超凡·瘟疫珠',
        shortName: '瘟疫',
        bulletName: '超凡瘟疫弹',
        icon: '☣️',
        color: '#4ade80',
        sourceAttr: 'venom',
        baseDamage: 6,
        attrs: Object.freeze({ venom: 4 }),
    }),
    prism: Object.freeze({
        key: 'prism',
        name: '超凡·棱镜珠',
        shortName: '棱镜',
        bulletName: '超凡棱镜弹',
        icon: '🌈',
        color: '#f0abfc',
        sourceAttr: 'elements',
        baseDamage: 6,
        attrs: Object.freeze({ lightning: 2, venom: 2 }),
    }),
});

export const TRANSCENDENT_FORM_KEYS = Object.freeze(Object.keys(TRANSCENDENT_MARBLE_FORMS));

/** 弹珠包三方向 → 超凡形态池（唯一映射，分馏仪与商店都读这一份） */
export const TRANSCENDENT_DIRECTION_POOLS = Object.freeze({
    firepower: Object.freeze(['solar', 'cluster']),
    ballistics: Object.freeze(['wind', 'sword']),
    elements: Object.freeze(['permafrost', 'tesla', 'plague', 'prism']),
});

/** 弹珠包稀有度 → 超凡出货概率（大首领传说包 100% 保底 1 枚） */
export const TRANSCENDENT_PACK_CHANCE = Object.freeze({
    epic: 0.20,
    legendary: 0.50,
    legendaryBigBoss: 1.00,
});

/**
 * 单层特殊属性白名单：laser / overcharge / echo 在任何收集、编译、结算路径上
 * 严格 ≤ 1 层，重复拾取友好转化为 `+1 damage` 保底收益（绝不白捡）。
 */
export const SINGLE_LAYER_SPECIALS = Object.freeze(['laser', 'overcharge', 'echo']);

function normalizeTranscendentKey(raw) {
    if (typeof raw !== 'string') return null;
    let key = raw.trim().toLowerCase();
    if (!key) return null;
    if (key.startsWith(TRANSCENDENT_MARBLE_PREFIX)) {
        key = key.slice(TRANSCENDENT_MARBLE_PREFIX.length);
    }
    key = key.replace(/_refine$/, '');
    return TRANSCENDENT_MARBLE_FORMS[key] ? key : null;
}

/** `'transcendent:wind'` / `'wind'` / `wind_refine` → 'wind'；非法返回 null */
export function parseTranscendentFormKey(raw) {
    return normalizeTranscendentKey(raw);
}

export function isTranscendentMarbleType(type) {
    return typeof type === 'string'
        && type.trim().toLowerCase().startsWith(TRANSCENDENT_MARBLE_PREFIX)
        && !!normalizeTranscendentKey(type);
}

/** formKey → `'transcendent:<formKey>'`；非法返回 null */
export function makeTranscendentMarbleType(formKey) {
    const key = normalizeTranscendentKey(formKey);
    return key ? `${TRANSCENDENT_MARBLE_PREFIX}${key}` : null;
}

/** formKey / `transcendent:<formKey>` / 弹珠对象 → 形态展示元数据；非法返回 null */
export function resolveTranscendentForm(formOrType) {
    if (!formOrType) return null;
    const raw = typeof formOrType === 'string'
        ? formOrType
        : (formOrType.formKey || formOrType.transcendentForm || formOrType.type);
    const key = normalizeTranscendentKey(raw);
    return key ? TRANSCENDENT_MARBLE_FORMS[key] : null;
}

/** 解析某个方向可出的超凡形态池；方向非法时回落到全部 8 形态 */
export function resolveTranscendentPoolForDirection(directionKey) {
    const pool = TRANSCENDENT_DIRECTION_POOLS[String(directionKey || '').toLowerCase()];
    return Array.isArray(pool) && pool.length > 0 ? pool.slice() : TRANSCENDENT_FORM_KEYS.slice();
}

/** 从指定形态池（默认 8 大池）里摇 1 个 formKey */
export function pickTranscendentForm(rng = Math.random, pool = null) {
    const source = Array.isArray(pool) && pool.length > 0 ? pool : TRANSCENDENT_FORM_KEYS;
    const raw = Number(typeof rng === 'function' ? rng() : rng);
    const roll = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
    return source[Math.floor(roll * source.length)] || source[0];
}

/** 按弹珠包方向摇 1 个同方向 formKey */
export function pickTranscendentFormForDirection(directionKey, rng = Math.random) {
    return pickTranscendentForm(rng, resolveTranscendentPoolForDirection(directionKey));
}

/** 超凡珠的标准精炼态：rank 1、无 pity、无上次精炼回合 */
export function createTranscendentRefineState(formKey) {
    const key = normalizeTranscendentKey(formKey);
    if (!key) return null;
    return { forms: { [key]: { rank: 1 } }, pity: {}, lastRefinedRound: null };
}

/**
 * 弹珠 → 子弹配方编译的超凡补写层：把 `transcendent:<formKey>` 编译成
 * 带 `_refine.forms[formKey].rank = 1`、`_transcendentForm`、签名基础属性、
 * `rarity: 'transcendent'` 的真正超凡子弹。
 * 幂等：签名属性只抬高不压低，已有更高阶精炼态不会被降级覆盖。
 */
export function applyTranscendentMarbleCompile(recipe, marbleOrType, options = {}) {
    if (!recipe || typeof recipe !== 'object') return recipe;
    const meta = resolveTranscendentForm(
        marbleOrType && typeof marbleOrType === 'object'
            ? (marbleOrType.type || marbleOrType.transcendentForm || marbleOrType._marbleType || marbleOrType)
            : marbleOrType
    );
    if (!meta) return recipe;

    for (const [attr, value] of Object.entries(meta.attrs)) {
        const next = Math.max(0, Math.floor(Number(value) || 0));
        recipe[attr] = Math.max(Number(recipe[attr]) || 0, next);
    }
    const baseDamage = Math.max(
        1,
        Math.floor(Number(options.baseDamage ?? meta.baseDamage) || 1)
    );
    recipe.damage = Math.max(Number(recipe.damage) || 0, baseDamage);

    const prevRank = Math.max(0, Math.floor(Number(recipe._refine?.forms?.[meta.key]?.rank) || 0));
    if (prevRank < 1) {
        const prevForms = (recipe._refine && typeof recipe._refine === 'object' && recipe._refine.forms)
            ? { ...recipe._refine.forms }
            : {};
        recipe._refine = {
            forms: { ...prevForms, [meta.key]: { rank: 1 } },
            pity: (recipe._refine && typeof recipe._refine.pity === 'object') ? { ...recipe._refine.pity } : {},
            lastRefinedRound: Number.isInteger(recipe._refine?.lastRefinedRound)
                ? recipe._refine.lastRefinedRound
                : null,
        };
    }

    const origin = options.origin
        || (marbleOrType && typeof marbleOrType === 'object' ? marbleOrType._transcendentOrigin : null)
        || (marbleOrType && typeof marbleOrType === 'object' ? marbleOrType.transcendentOrigin : null)
        || 'distillation';
    recipe._transcendentForm = meta.key;
    recipe._transcendentFormName = meta.name;
    recipe._transcendentOrigin = origin;
    recipe._transcendentBaseAttrs = { ...meta.attrs };
    recipe.rarity = 'transcendent';
    recipe.isTranscendent = true;
    return enforceThermalExclusion(recipe, { prefer: meta.sourceAttr });
}

/** 单条收集物的属性类型（字符串或 { type, level } 对象） */
export function getCollectedEntryType(entry) {
    return typeof entry === 'string' ? entry : (entry && typeof entry === 'object' ? entry.type : null);
}

/**
 * 收集列表级单层钳制：laser / overcharge / echo 各严格保留 1 层，
 * 第 2 层起友好转化为 `+1 damage` 保底收益（不白捡、不叠层）。
 *
 * ⚠️ 命名区分：本函数吃的是「收集物数组」（string | { type, level }）；
 * 配方对象级的 0|1 规范化 SSOT 是 `src/combat/attribute_scaling.js` 的
 * `clampSingleLayerSpecials(recipe)`（原地规范化 + 同步 isLaser），二者不互换。
 * @param {Array} collected
 * @returns {Array} 钳制后的新数组（不修改入参）
 */
export function clampSingleLayerCollectedSpecials(collected) {
    const source = Array.isArray(collected) ? collected : [];
    const seen = new Set();
    const out = [];
    for (const entry of source) {
        const type = getCollectedEntryType(entry);
        if (SINGLE_LAYER_SPECIALS.includes(type)) {
            if (seen.has(type)) {
                out.push('damage');
                continue;
            }
            seen.add(type);
            out.push(typeof entry === 'string' ? type : { ...entry, type, level: 1 });
            continue;
        }
        out.push(entry);
    }
    return out;
}

/**
 * 往收集列表里追加一条属性，并对单层特殊属性即时钳制。
 * @returns {*} 实际入列的那一条（可能是被转换成 'damage' 的版本），供飘字/特效使用
 */
export function pushCollectedWithSingleLayerClamp(collected, material) {
    if (!Array.isArray(collected)) return material;
    const type = getCollectedEntryType(material);
    if (!SINGLE_LAYER_SPECIALS.includes(type)) {
        collected.push(material);
        return material;
    }
    const duplicated = collected.some(entry => getCollectedEntryType(entry) === type);
    const effective = duplicated ? 'damage' : material;
    collected.push(effective);
    return effective;
}

/** 编译层兜底钳制：把配方上的 laser / overcharge / echo 压到 ≤1，溢出转伤害 */
export function clampSingleLayerSpecialRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return recipe;
    for (const key of SINGLE_LAYER_SPECIALS) {
        const value = Math.max(0, Math.floor(Number(recipe[key]) || 0));
        if (value > 1) {
            recipe[key] = 1;
            recipe.damage = (Number(recipe.damage) || 0) + (value - 1);
        }
        if (key === 'laser' && (Number(recipe.laser) || 0) > 0) recipe.isLaser = true;
    }
    return recipe;
}

/** 弹珠自带层数钳制：单层特殊属性弹珠的自带层数严格为 1 */
export function clampSingleLayerStackCount(type, stacks) {
    const raw = Math.max(1, Math.min(5, Math.floor(Number(stacks) || 1)));
    return SINGLE_LAYER_SPECIALS.includes(type) ? 1 : raw;
}

export const WORKSHOP_STATE_VERSION = 1;
export const WORKSHOP_MARBLE_COUNT = Math.max(1, CONFIG.gameplay?.selectionReq || 3);
export const WORKSHOP_PURCHASE_JOURNAL_KEY = 'echo_alchemist_workshop_purchase_journal';
export const WORKSHOP_PURCHASE_JOURNAL_VERSION = 1;

const VALID_STATUSES = new Set(['choice', 'ready', 'launched', 'settled']);
const DEFAULT_STATUS = 'ready';

function cloneJson(value) {
    if (value == null) return value;
    return JSON.parse(JSON.stringify(value));
}

function finitePositiveInt(value, fallback) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : fallback;
}

function cloneRefineState(refine) {
    if (!refine || typeof refine !== 'object') return undefined;
    const forms = {};
    if (refine.forms && typeof refine.forms === 'object') {
        for (const [k, v] of Object.entries(refine.forms)) {
            const rank = Math.max(0, Math.min(3, Math.floor(Number(v?.rank ?? v) || 0)));
            if (rank > 0) forms[k] = { rank };
        }
    }
    const pity = {};
    if (refine.pity && typeof refine.pity === 'object') {
        for (const [k, v] of Object.entries(refine.pity)) {
            const p = Number(v);
            if (Number.isFinite(p) && p > 0) pity[k] = Math.round(p * 10000) / 10000;
        }
    }
    const lastRefinedRound = Number.isInteger(refine.lastRefinedRound) ? refine.lastRefinedRound : null;
    if (Object.keys(forms).length === 0 && Object.keys(pity).length === 0 && lastRefinedRound === null) {
        return undefined;
    }
    return { forms, pity, lastRefinedRound };
}

function cloneRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') return null;
    const cloned = JSON.parse(JSON.stringify(recipe));
    if (recipe._refine && typeof recipe._refine === 'object') {
        const clonedRefine = cloneRefineState(recipe._refine);
        if (clonedRefine) cloned._refine = clonedRefine;
        else delete cloned._refine;
    }
    return enforceThermalExclusion(cloned);
}

// The roll belongs to the settled recipe, never to a render or a slot preview.
export function classifyGrindOutcome(collectedStats = {}, opts = {}) {
    if (opts.reforgeTicket || opts.bossReward || opts.isBossReward || opts.source === 'boss_pack_choice') {
        return 'base_marble';
    }
    const rarity = opts.seedRarity ?? collectedStats.rarity;
    const qualifies = ['epic', 'legendary'].includes(rarity)
        || collectedStats.multicast >= 2 || collectedStats.combo >= 10;
    const roll = opts.roll ?? opts.rng?.() ?? 1;
    return qualifies && roll >= 0 && roll < 0.2 ? 'base_marble' : 'material_essence';
}

function layers(value) {
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

// Merge into the preferred or stronger channel (fire wins ties). Overflow becomes flat damage.
export function enforceThermalExclusion(recipe, { prefer } = {}) {
    if (!(recipe?.pyro > 0 && recipe.cryo > 0)) return recipe;
    const pyro = Number(recipe.pyro);
    const cryo = Number(recipe.cryo);
    const keepFire = prefer === 'pyro' || (prefer !== 'cryo' && pyro >= cryo);
    const total = pyro + cryo;
    const kept = Math.min(MAX_BULLET_ATTR_LAYERS, total);
    recipe.pyro = keepFire ? kept : 0;
    recipe.cryo = keepFire ? 0 : kept;
    if (total > kept) recipe.damage = (Number(recipe.damage) || 0) + total - kept;
    return recipe;
}

export function applyMaterialEssenceToBullet(recipe, essenceGains = {}) {
    const result = cloneRecipe(recipe) || {};
    for (const key of STACKABLE_ATTR_KEYS) {
        const gain = layers(essenceGains[key]);
        if (gain) result[key] = Math.min(MAX_BULLET_ATTR_LAYERS, layers(result[key]) + gain);
    }
    for (const key of SINGLE_LAYER_SPECIAL_ATTRS) {
        if (!(essenceGains[key] > 0)) continue;
        result[key] = key === 'explosive' ? true : 1;
        if (key === 'laser') result.isLaser = true;
    }
    return enforceThermalExclusion(result);
}

function scaleAttributes(recipe, ratio) {
    const scaled = {};
    for (const key of STACKABLE_ATTR_KEYS) {
        const value = Math.floor(layers(recipe?.[key]) * ratio);
        if (value) scaled[key] = Math.min(MAX_BULLET_ATTR_LAYERS, value);
    }
    return scaled;
}

export function reforgeMainBulletSlot(oldRecipe, newBaseRecipe, inheritRatio = 0.55) {
    const ratio = Number.isFinite(inheritRatio) ? Math.max(0, Math.min(1, inheritRatio)) : 0.55;
    return applyMaterialEssenceToBullet(newBaseRecipe, scaleAttributes(oldRecipe, ratio));
}

// Damage is the common base, not the identity of a starter (e.g. heavy has 12 damage but 6 bounce).
export function getOnboardingCuratedEssence(bullet1) {
    let primary = null;
    for (const key of STACKABLE_ATTR_KEYS) {
        if (key === 'damage' || !layers(bullet1?.[key])) continue;
        if (!primary || bullet1[key] > bullet1[primary]) primary = key;
    }
    return { [primary || 'damage']: 1 };
}

// The HUD classifies all recipes synchronously before its settled event. Prepare the
// first result before that draw so it spends neither a reforge ticket nor a random roll.
export function prepareOnboardingGrind(game) {
    const state = game.workshopState;
    const magazine = game.workshopRun?.baseMagazine;
    if (!ONBOARDING_STAGE_RULES.first_post_r1_workshop.when(game)
        || !state?.active || state.status === 'settled' || state.growthOutcomes
        || state.regrind || state.ammoFusionSealed || game._isTutorialRun
        || magazine?.length !== 3 || !game.ammoQueue?.[0]) return false;

    const gains = getOnboardingCuratedEssence(magazine[0]);
    const first = game.ammoQueue[0];
    const rng = typeof game.runRng === 'function' ? game.runRng : Math.random;
    state.growthOutcomes = game.ammoQueue.map((recipe, index) => {
        if (index === 0) return 'material_essence';
        const seed = recipe._marbleIndex ?? index;
        return classifyGrindOutcome(recipe, {
            source: state.source, seedRarity: state.marbleRarities?.[seed] ?? game.marbleQueue?.[seed]?.rarity, rng,
        });
    });
    // The settled checkpoint requires ammoQueue and workshopState.recipes to match.
    game.ammoQueue[0] = {
        _marbleIndex: first._marbleIndex ?? 0, _marbleType: Object.keys(gains)[0],
        ...(first._workshopOrigin ? { _workshopOrigin: first._workshopOrigin } : {}), ...gains,
    };
    game.onboardingRun.r1WorkshopEssenceUsed = true;
    return true;
}

export function grindEssenceGains(recipe) {
    const gains = scaleAttributes(recipe, 1);
    for (const key of SINGLE_LAYER_SPECIAL_ATTRS) {
        if (recipe?.[key] > 0 || (key === 'laser' && recipe?.isLaser)) gains[key] = 1;
    }
    return gains;
}

export function smeltBaseMarbleToEssence(baseRecipe) {
    const gains = {};
    for (const key of STACKABLE_ATTR_KEYS) {
        const value = layers(baseRecipe?.[key]);
        if (value > 0) gains[key] = Math.max(1, Math.floor(value * 0.6));
    }
    return gains;
}

export function workshopCloneRecipes(recipes) {
    return Array.isArray(recipes) ? recipes.map(cloneRecipe).filter(Boolean) : [];
}

export function workshopNormalizeMarbleTypes(types, maxCount = WORKSHOP_MARBLE_COUNT, preserveLength = false) {
    const clean = Array.isArray(types)
        ? types
            .filter(type => typeof type === 'string' && type.trim())
            .map(type => type.trim())
        : [];
    const targetLen = preserveLength && clean.length > 0 ? clean.length : Math.max(1, maxCount);
    const result = clean.slice(0, targetLen);
    while (result.length < WORKSHOP_MARBLE_COUNT) result.push('white');
    return result;
}

export function workshopSourceLabel(source) {
    switch (source) {
        case 'run_start':
            return '开局遗物附赠';
        case 'run_shop_purchase':
            return '局内商店购入';
        case 'grind_material_pack':
            return '商店研磨料包';
        case 'marble_shop_purchase':
            return '弹珠商店购入';
        case 'enemy_reward':
        case 'round_reward':
            return '战斗战利品';
        case 'skip_relic':
            return '放弃遗物补给';
        case 'legacy_save':
            return '旧存档待加工包';
        default:
            return source ? '局内获得' : '待加工包';
    }
}

export function workshopMarbleDisplay(type) {
    const key = typeof type === 'string' && type ? type : 'white';
    // [Ver 17.1] 超凡珠（transcendent:<formKey>）走专属展示元数据，绝不落到「异质弹」
    const transcendent = resolveTranscendentForm(key);
    if (transcendent) {
        return {
            key,
            name: transcendent.name,
            attributeName: transcendent.shortName,
            icon: transcendent.icon,
            color: transcendent.color,
            isTranscendent: true,
            formKey: transcendent.key,
            rarity: 'transcendent',
        };
    }
    const display = CONFIG.ui?.attributeDisplay?.[key] || {};
    const fallbackNames = {
        white: '纯净弹',
        bounce: '弹射弹',
        pierce: '穿透弹',
        scatter: '散射弹',
        damage: '增幅弹',
        explosive: '爆破弹',
        rainbow: '七彩弹',
        resonance: '共鸣弹',
        matryoshka: '套娃弹',
        laser: '光束弹',
        cryo: '冰霜弹',
        pyro: '火焰弹',
        lightning: '闪电弹',
        wind: '风息弹',
        venom: '剧毒弹',
        echo: '回响弹',
        overcharge: '超载弹',
        flying_sword: '飞剑弹',
    };
    return {
        key,
        name: display.name ? `${display.name}弹` : (fallbackNames[key] || '异质弹'),
        attributeName: display.name || (fallbackNames[key] || '异质').replace(/弹$/, ''),
        icon: display.icon || '◈',
        color: display.color || '#cbd5e1',
    };
}

export function workshopDescribeRecipe(recipe, index = 0, game = {}) {
    const state = game.workshopState;
    const carry = game._carryOverAmmo || [];
    const queue = [...carry, ...(state?.recipes || [recipe])].slice(0, WORKSHOP_MARBLE_COUNT);
    const slot = carry.length + (state ? index : 0);
    let shot = null;
    let action = '待选装';
    let detail = '';
    // The comparison step can change selection and order. Do not claim an opening bonus
    // or assign a payload to a group until there is an actual prospective magazine.
    if (!state?.chargedRecipes?.length) {
        action = '超出弹仓容量';
        for (let start = 0, group = 1; start < queue.length; group++) {
            const outer = readQueuedShot(game, queue, start, start === 0);
            if (!outer) break;
            if (slot === start) {
                shot = outer;
                action = shot.burst;
                if (shot.swordAttacks) detail = `子剑各最多 ${shot.swordAttacks} 击`;
                else if (shot.payloads.length) detail = `携带 ${shot.payloads.length} 层内芯`;
                break;
            }
            if (slot < outer.end) {
                action = `第 ${group} 发内芯`;
                detail = '随外壳释放';
                break;
            }
            start = outer.end;
        }
    } else if (recipe?.isMatryoshka) {
        detail = '内芯随装填确定';
    }
    const profile = getAmmoReadabilityProfile(shot?.fired || recipe || {});
    const sourceType = recipe?._marbleType || state?.marbleTypes?.[recipe?._marbleIndex ?? index]
        || (recipe?.type === 'normal' ? 'white' : recipe?.type) || 'white';
    const marble = workshopMarbleDisplay(sourceType);
    const attributes = profile.entries.map(entry => `${entry.name}+${entry.value}`).join(' · ') || '无附加属性';
    const damage = recipe?.damage || 0;
    const power = shot?.power ?? null;
    const shape = recipe?.isMatryoshka ? '套娃' : shot?.special || (recipe?.type === 'flying_sword' ? '飞剑'
        : recipe?.wind ? '风弹' : profile.shapeLabel);
    const title = `第 ${index + 1} 枚 · ${marble.name}`;
    return {
        index, title, shape, attributes, damage, power, action, detail,
        multicast: shot?.count ?? null,
        color: marble.color,
        summary: [title, shape, attributes, `基础伤害 ${damage}`, power !== null && `预计出膛伤害 ${power}`, action, detail].filter(Boolean).join('，'),
    };
}

export function workshopNormalizePack(pack = {}, options = {}) {
    const rollTypes = typeof options.rollTypes === 'function' ? options.rollTypes : null;
    const source = pack.source || 'unknown';
    const hasFixedTypes = Array.isArray(pack.marbleTypes) && pack.marbleTypes.length > 0;
    const rolled = !hasFixedTypes && rollTypes ? rollTypes(options.packId || pack.packId || 'mixed') : null;
    const preservePackSize = pack.preservePackSize === true || source === 'grind_material_pack' || source === 'boss_pack_choice';
    const marbleTypes = Array.isArray(pack.marbleTypes) && pack.marbleTypes.length > 0
        ? workshopNormalizeMarbleTypes(pack.marbleTypes, WORKSHOP_MARBLE_COUNT, preservePackSize)
        : workshopNormalizeMarbleTypes(rolled);
    const stableId = String(
        pack.id
        || pack.rewardId
        || pack.purchasedItemId
        || options.fallbackId
        || `workshop-pack-${Date.now()}`
    );
    const explicitRarities = isMarbleShopDraw(pack)
        ? pack.marbleRarities.slice()
        : (['rare', 'epic', 'legendary'].includes(pack.rarity)
            ? marbleTypes.map((mt) => {
                if (mt === 'white' || mt === 'normal') return 'common';
                // [Ver 17.1] 超凡珠在弹珠包内始终保持 transcendent 品阶
                if (isTranscendentMarbleType(mt)) return 'transcendent';
                if (pack.rarity === 'legendary') return mt === pack.biasMarble ? 'legendary' : 'epic';
                if (pack.rarity === 'epic') return mt === pack.biasMarble ? 'epic' : 'rare';
                return 'rare';
            })
            : null);

    return {
        version: WORKSHOP_STATE_VERSION,
        id: stableId,
        packId: String(pack.packId || 'mixed'),
        source,
        sourceLabel: pack.sourceLabel || workshopSourceLabel(source),
        round: finitePositiveInt(pack.round, finitePositiveInt(options.round, 1)),
        marbleTypes,
        ...(explicitRarities ? { marbleRarities: explicitRarities } : {}),
        purchasedItemId: pack.purchasedItemId || null,
        rewardId: pack.rewardId || pack.id || null,
        createdAt: Number.isFinite(pack.createdAt) ? pack.createdAt : Date.now(),
        deferredCount: Math.max(0, Math.floor(Number(pack.deferredCount) || 0)),
    };
}

export function workshopNormalizePersistedState(raw, options = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const persistedStatus = VALID_STATUSES.has(raw.status) ? raw.status : DEFAULT_STATUS;
    // A live throw cannot be a checkpoint. If an interrupted/manual save says
    // "launched", restore the pre-throw station instead of locking forever.
    const hasRegrind = raw.source === 'regrind' && raw.regrind && typeof raw.regrind === 'object';
    const status = persistedStatus === 'launched' && !raw.physics ? 'ready' : persistedStatus;
    const preservePackSize = raw.preservePackSize === true || raw.source === 'grind_material_pack' || raw.source === 'boss_pack_choice';
    const marbleTypes = hasRegrind
        ? (raw.marbleTypes || []).slice(0, 1)
        : workshopNormalizeMarbleTypes(raw.marbleTypes, WORKSHOP_MARBLE_COUNT, preservePackSize);
    const recipes = workshopCloneRecipes(raw.recipes);
    const chargedRecipes = workshopCloneRecipes(raw.chargedRecipes);
    const width = Number.isFinite(options.width) && options.width > 0 ? options.width : 400;
    const launchX = Number.isFinite(raw.launchX)
        ? Math.max(12, Math.min(width - 12, raw.launchX))
        : width / 2;
    return {
        version: WORKSHOP_STATE_VERSION,
        active: true,
        status,
        packageId: String(raw.packageId || raw.id || `workshop-active-${Date.now()}`),
        packId: String(raw.packId || 'mixed'),
        source: raw.source || 'unknown',
        sourceLabel: raw.sourceLabel || workshopSourceLabel(raw.source),
        round: finitePositiveInt(raw.round, finitePositiveInt(options.round, 1)),
        purchasedItemId: raw.purchasedItemId || null,
        rewardId: raw.rewardId || null,
        createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
        marbleTypes,
        ...(isMarbleShopDraw(raw) ? { marbleRarities: raw.marbleRarities.slice() } : {}),
        launchX,
        recipes,
        chargedRecipes,
        ...(Array.isArray(raw.growthOutcomes) && raw.growthOutcomes.length === recipes.length
            ? { growthOutcomes: raw.growthOutcomes.map(value => value === 'base_marble' ? value : 'material_essence') } : {}),
        ...(raw.ammoFusionSealed === true ? { ammoFusionSealed: true } : {}),
        deferredCount: Math.max(0, Math.floor(Number(raw.deferredCount) || 0)),
        boundaryChoice: raw.boundaryChoice === true,
        deferAllowed: raw.deferAllowed === true,
        ...(hasRegrind ? { regrind: cloneJson(raw.regrind) } : {}),
        ...(raw.physics ? { physics: cloneJson(raw.physics) } : {}),
        ...(Array.isArray(raw.contacts) ? { contacts: cloneJson(raw.contacts.slice(0, 160)) } : {}),
        ...(Array.isArray(raw.trajectory) ? { trajectory: cloneJson(raw.trajectory.slice(0, 3600)) } : {}),
        ...(raw.presentation ? { presentation: {
            reveal: Math.max(0, Math.min(recipes.length, Math.floor(Number(raw.presentation.reveal) || 0))),
            gains: Array.isArray(raw.presentation.gains) ? raw.presentation.gains.slice(0, recipes.length).map(gain => gain && ({
                attributes: Object.fromEntries(Object.entries(gain.attributes || {}).filter(([type, amount]) =>
                    type.length < 40 && Number.isFinite(amount) && amount > 0 && amount < 100000)),
                multicast: Math.max(0, Math.min(10000, Math.floor(Number(gain.multicast) || 0))),
            })) : [],
        } } : {}),
        aimGuide: ['heavy', 'volley'].includes(raw.aimGuide) ? raw.aimGuide : null,
    };
}

export function workshopBuildActiveState(pack, options = {}) {
    const width = Number.isFinite(options.width) && options.width > 0 ? options.width : 400;
    const requestedStatus = VALID_STATUSES.has(options.status) ? options.status : DEFAULT_STATUS;
    return {
        version: WORKSHOP_STATE_VERSION,
        active: true,
        status: requestedStatus,
        packageId: pack.id,
        packId: pack.packId || 'mixed',
        source: pack.source,
        sourceLabel: pack.sourceLabel || workshopSourceLabel(pack.source),
        round: finitePositiveInt(pack.round, 1),
        purchasedItemId: pack.purchasedItemId || null,
        rewardId: pack.rewardId || null,
        createdAt: Number.isFinite(pack.createdAt) ? pack.createdAt : Date.now(),
        marbleTypes: workshopNormalizeMarbleTypes(pack.marbleTypes),
        ...(isMarbleShopDraw(pack) ? { marbleRarities: pack.marbleRarities.slice() } : {}),
        launchX: width / 2,
        recipes: [],
        chargedRecipes: workshopCloneRecipes(options.chargedRecipes),
        deferredCount: Math.max(0, Math.floor(Number(pack.deferredCount) || 0)),
        boundaryChoice: options.boundaryChoice === true,
        deferAllowed: options.deferAllowed === true,
    };
}

export function workshopGetUsableOldAmmo(game) {
    if (!game || typeof game !== 'object') return [];
    const sources = [
        game.workshopRun?.baseMagazine,
        game._chargedAmmoQueue,
        game._carryOverAmmo,
        game._lastFiredAmmoSnapshot,
    ];
    for (const source of sources) {
        const recipes = workshopCloneRecipes(source);
        if (recipes.length > 0) return recipes;
    }
    return [];
}

export function workshopCanDeferBoundary(game) {
    return workshopGetUsableOldAmmo(game).length > 0;
}

export function workshopIsAwaitingThrow(state) {
    return !!state?.active && state.status === 'ready';
}

export function workshopIsSettled(state) {
    return !!state?.active && state.status === 'settled' && Array.isArray(state.recipes)
        && state.recipes.length > 0;
}

export function workshopGetCheckpointBinding(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    return {
        savedAt: Number(state.savedAt) || 0,
        round: finitePositiveInt(state.round, 0),
        phase: typeof state.phase === 'string' ? state.phase : null,
        resumePoint: typeof state.resumePoint === 'string' ? state.resumePoint : null,
        score: Number(state.score) || 0,
        enemyCount: Array.isArray(state.enemies) ? state.enemies.length : -1,
        pegCount: Array.isArray(state.pegs) ? state.pegs.length : -1,
        relicKey: Array.isArray(state.ownedRelics)
            ? state.ownedRelics.filter(id => typeof id === 'string').slice().sort().join(',')
            : '',
    };
}

export function workshopCheckpointBindingsMatch(left, right) {
    const a = left && typeof left === 'object' ? left : null;
    const b = right && typeof right === 'object' ? right : null;
    return !!a && !!b
        && a.savedAt === b.savedAt
        && a.round === b.round
        && a.phase === b.phase
        && a.resumePoint === b.resumePoint
        && a.score === b.score
        && a.enemyCount === b.enemyCount
        && a.pegCount === b.pegCount
        && a.relicKey === b.relicKey;
}

function normalizeRunShopResourcePurchase(raw) {
    const { type, id, itemId, price, itemSequence, visit, inventoryAfter } = raw;
    if (typeof id !== 'string' || !id || typeof itemId !== 'string' || !itemId
        || !Number.isInteger(price) || price < 0 || !Array.isArray(inventoryAfter)
        || !Number.isInteger(itemSequence) || itemSequence < 0 || !Number.isInteger(visit) || visit < 0) return null;
    const operation = { type, id, itemId, price, itemSequence, visit, inventoryAfter: cloneJson(inventoryAfter) };
    if (type === 'run_shop_starter_boost') {
        const { shield, damage, damageRounds, fragments } = raw;
        if (price !== 0 || ![shield, damage, damageRounds, fragments].every(value => Number.isInteger(value) && value > 0)) {
            return null;
        }
        return { ...operation, shield, damage, damageRounds, fragments };
    }
    if (!RUNE_DB.some(rune => rune.id === raw.runeId)) return null;
    return { ...operation, runeId: raw.runeId };
}

export function applyRunShopResourcePurchase(state, operation) {
    state.runFragments = (state.runFragments || 0) - operation.price;
    if (operation.type === 'run_shop_starter_boost') {
        state.playerShield = (state.playerShield || 0) + operation.shield;
        state.flatDamageBonus = (state.flatDamageBonus || 0) + operation.damage;
        state.runShopStarterBoostDamageAmount = operation.damage;
        state.runShopStarterBoostDamageRounds = operation.damageRounds;
        state.runFragments += operation.fragments;
        state.runShopStarterBoostClaimed = true;
    } else {
        // [v9 里程碑2] 商店购得符文优先自动填入 3×3 炼金盘首个空位立即生效，满格后再入背包
        if (!Array.isArray(state.runeGrid) || state.runeGrid.length < 9) {
            state.runeGrid = Array.from({ length: 9 }, (_, idx) => state.runeGrid?.[idx] || null);
        }
        const entry = { id: operation.runeId, level: 1, uid: operation.id };
        const emptyIdx = state.runeGrid.findIndex(cell => !cell);
        if (emptyIdx >= 0) {
            state.runeGrid[emptyIdx] = entry;
        } else {
            state.runeInventory ||= [];
            state.runeInventory.push(entry);
        }
    }
    state.runShopInventory = cloneJson(operation.inventoryAfter);
    state._runShopInventoryGeneratedForRound = operation.visit;
    state._runShopItemSequence = Math.max(state._runShopItemSequence || 0, operation.itemSequence);
}

function workshopNormalizePurchaseOperation(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.type === 'run_shop_starter_boost' || raw.type === 'run_shop_rune_purchase') {
        return normalizeRunShopResourcePurchase(raw);
    }
    if (raw.type === 'marble_shop_pack_purchase') {
        if (typeof raw.id !== 'string' || !raw.id || raw.pack?.id !== raw.id
            || raw.price !== MARBLE_SHOP_PRICE || !isMarbleShopDraw(raw.pack)
            || !Number.isInteger(raw.pack.round) || raw.pack.round < 1) return null;
        return { type: raw.type, id: raw.id, price: raw.price, pack: workshopNormalizePack(raw.pack) };
    }
    if (raw.type !== 'workshop_marble_pack_purchase') return null;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const itemId = typeof raw.itemId === 'string' ? raw.itemId.trim() : '';
    const price = Number(raw.price);
    const fragmentsBefore = Number(raw.fragmentsBefore);
    if (!id || !itemId || !Number.isInteger(price) || price < 0
        || !Number.isInteger(fragmentsBefore) || fragmentsBefore < price) return null;
    const pack = raw.pack;
    if (!pack || typeof pack !== 'object' || Array.isArray(pack)
        || typeof pack.id !== 'string' || !pack.id
        || !Array.isArray(pack.marbleTypes)
        || pack.marbleTypes.length !== WORKSHOP_MARBLE_COUNT
        || pack.marbleTypes.some(type => typeof type !== 'string' || !type)
        || !Array.isArray(raw.inventoryAfter)) return null;
    const replacementRewardId = raw.replacementRewardId == null
        ? null
        : String(raw.replacementRewardId);
    return {
        id,
        type: 'workshop_marble_pack_purchase',
        itemId,
        price,
        fragmentsBefore,
        pack: workshopNormalizePack(pack, { packId: pack.packId || 'mixed' }),
        inventoryAfter: cloneJson(raw.inventoryAfter),
        replacementRewardId: replacementRewardId || null,
        createdAt: Number(raw.createdAt) || Date.now(),
    };
}

export function workshopNormalizePurchaseJournal(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.version !== WORKSHOP_PURCHASE_JOURNAL_VERSION) return null;
    const base = raw.base && typeof raw.base === 'object' ? raw.base : null;
    if (!base || !Array.isArray(raw.operations)) return null;
    const seen = new Set();
    const operations = [];
    for (const entry of raw.operations) {
        const operation = workshopNormalizePurchaseOperation(entry);
        if (!operation || seen.has(operation.id)) return null;
        seen.add(operation.id);
        operations.push(operation);
    }
    if (operations.length === 0) return null;
    return {
        version: WORKSHOP_PURCHASE_JOURNAL_VERSION,
        base: cloneJson(base),
        operations,
    };
}

export function workshopCreatePurchaseJournal(baseState, existingJournal, operation) {
    const base = workshopGetCheckpointBinding(baseState);
    const normalizedOperation = workshopNormalizePurchaseOperation(operation);
    if (!base || !normalizedOperation) return null;
    const existing = workshopNormalizePurchaseJournal(existingJournal);
    if (existing && !workshopCheckpointBindingsMatch(existing.base, base)) return null;
    const operations = existing
        ? existing.operations.map(entry => cloneJson(entry))
        : [];
    if (!operations.some(entry => entry.id === normalizedOperation.id)) {
        operations.push(normalizedOperation);
    }
    return {
        version: WORKSHOP_PURCHASE_JOURNAL_VERSION,
        base,
        operations,
    };
}

export function workshopApplyPurchaseJournal(baseState, rawJournal) {
    const journal = workshopNormalizePurchaseJournal(rawJournal);
    if (!journal) return { ok: false, reason: 'journal_invalid', state: null, appliedIds: [] };
    const base = workshopGetCheckpointBinding(baseState);
    if (!base || !workshopCheckpointBindingsMatch(journal.base, base)) {
        return { ok: false, reason: 'checkpoint_mismatch', state: null, appliedIds: [] };
    }

    const next = cloneJson(baseState);
    if (!Array.isArray(next.runShopInventory)) next.runShopInventory = [];
    if (!Array.isArray(next.pendingWorkshopPacks)) next.pendingWorkshopPacks = [];
    if (!Array.isArray(next.pendingRoundStartRewards)) next.pendingRoundStartRewards = [];
    const applied = new Set(Array.isArray(next.appliedWorkshopPurchaseIds)
        ? next.appliedWorkshopPurchaseIds
        : []);
    const appliedIds = [];

    for (const operation of journal.operations) {
        if (applied.has(operation.id)) continue;
        const currentFragments = Number(next.runFragments) || 0;
        if (operation.type === 'marble_shop_pack_purchase') {
            if (operation.pack.round !== next.round) {
                return { ok: false, reason: 'checkpoint_mismatch', state: null, appliedIds };
            }
            if (next.workshopState?.packageId === operation.pack.id
                || next.pendingWorkshopPacks.some(pack => pack?.id === operation.pack.id)) continue;
            if (currentFragments < operation.price) {
                return { ok: false, reason: 'checkpoint_funds', state: null, appliedIds };
            }
            next.pendingWorkshopPacks.push(cloneJson(operation.pack));
            next.runFragments = currentFragments - operation.price;
            applied.add(operation.id);
            appliedIds.push(operation.id);
            continue;
        }
        if (operation.type !== 'workshop_marble_pack_purchase') {
            if (operation.type === 'run_shop_starter_boost' && next.runShopStarterBoostClaimed) continue;
            if (currentFragments < operation.price) {
                return { ok: false, reason: 'checkpoint_funds', state: null, appliedIds };
            }
            applyRunShopResourcePurchase(next, operation);
            applied.add(operation.id);
            appliedIds.push(operation.id);
            continue;
        }
        if (currentFragments !== operation.fragmentsBefore) {
            return {
                ok: false,
                reason: 'fragments_mismatch',
                state: null,
                appliedIds,
            };
        }

        if (operation.replacementRewardId) {
            const rewardIndex = next.pendingRoundStartRewards.findIndex(
                reward => reward?.id === operation.replacementRewardId
            );
            if (rewardIndex < 0) {
                return {
                    ok: false,
                    reason: 'reward_missing',
                    state: null,
                    appliedIds,
                };
            }
            const queuedReward = next.pendingRoundStartRewards[rewardIndex];
            next.pendingRoundStartRewards[rewardIndex] = {
                ...queuedReward,
                type: 'marble_pack',
                packId: operation.pack.packId,
                source: operation.pack.source,
                purchasedItemId: operation.pack.purchasedItemId || operation.itemId,
                marbleTypes: operation.pack.marbleTypes.slice(),
                workshopPackId: operation.pack.id,
            };
            next.pendingWorkshopPacks = next.pendingWorkshopPacks
                .filter(pack => pack?.id !== operation.pack.id);
        } else if (!next.pendingWorkshopPacks.some(pack => pack?.id === operation.pack.id)) {
            next.pendingWorkshopPacks.push(cloneJson(operation.pack));
        }

        next.runShopInventory = cloneJson(operation.inventoryAfter);
        next.runFragments = currentFragments - operation.price;
        applied.add(operation.id);
        appliedIds.push(operation.id);
    }

    next.appliedWorkshopPurchaseIds = Array.from(applied);
    return { ok: true, reason: null, state: next, appliedIds, journal };
}
