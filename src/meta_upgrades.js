import { CONFIG, META_SHOP_CONFIG } from './config.js';
import { RUNE_DB } from './rune_config.js';

const elementResources = Object.values(META_SHOP_CONFIG.resources).filter(resource => resource.element);
const resourceByElement = new Map(elementResources.map(resource => [resource.element, resource.id]));
const elementByRuneId = new Map(RUNE_DB.map(rune => [rune.id, rune.element]));

// Read the shipped defaults at module load, before a game can apply its account.
// Only the numeric leaves owned by shop items are restored on each replay.
const effectTargets = META_SHOP_CONFIG.upgrades.flatMap(upgrade => {
    const effect = upgrade.effect;
    if (!effect?.path) return [];
    const keys = effect.path.split('.');
    const key = keys.pop();
    const parent = keys.reduce((object, name) => object[name], CONFIG);
    const entries = effect.type === 'add_all'
        ? Object.keys(parent[key]).filter(name => typeof parent[key][name] === 'number')
            .map(name => [parent[key], name])
        : [[parent, key]];
    return entries.map(([object, name]) => ({ upgrade, object, name, base: object[name] }));
});

export function metaUpgradeLevel(upgrade, levels) {
    const n = Number(levels?.[upgrade.id]);
    return Number.isFinite(n) ? Math.min(upgrade.maxLevel, Math.max(0, Math.floor(n))) : 0;
}

export function applyMetaUpgradeLevels(permanent, temporary) {
    for (const { upgrade, object, name, base } of effectTargets) {
        const level = metaUpgradeLevel(upgrade, upgrade.temporary ? temporary : permanent);
        if (base === undefined && level === 0) delete object[name];
        else object[name] = (base ?? 0) + level * upgrade.effect.valuePerLevel;
    }
}

export function countPayableElementRunes(inventory, grid = []) {
    const seenUids = new Set();
    const seenObjects = new Set();
    const counts = new Map();
    for (const entry of [...inventory, ...grid]) {
        const id = typeof entry === 'string' ? entry : entry?.id;
        const resourceId = resourceByElement.get(elementByRuneId.get(id));
        if (!resourceId) continue;
        // Moving a valid rune between backpack and grid is exclusive, including
        // old saves. Legacy strings and distinct objects count per occupied slot.
        if (typeof entry === 'object') {
            if (seenObjects.has(entry) || (entry.uid != null && seenUids.has(entry.uid))) continue;
            seenObjects.add(entry);
            if (entry.uid != null) seenUids.add(entry.uid);
        }
        counts.set(resourceId, (counts.get(resourceId) || 0) + 1);
    }
    return elementResources.filter(resource => counts.has(resource.id))
        .map(resource => ({ resourceId: resource.id, count: counts.get(resource.id) }));
}

const RUNE_FRAGMENT_VALUE_BY_RARITY = {
    common: 3,
    rare: 5,
    epic: 8,
    legendary: 12,
};
const runeById = new Map(RUNE_DB.map(rune => [rune.id, rune]));

/**
 * [v9 里程碑2] 将局内带出的全部 17 种符文（含 venom/echo/overcharge，无 0 收益死项）统一折算为通用符文碎片。
 */
export function calculateRuneFragmentConversion(inventory = [], grid = []) {
    const seenUids = new Set();
    const seenObjects = new Set();
    let totalFragments = 0;
    let totalRunes = 0;
    for (const entry of [...(inventory || []), ...(grid || [])]) {
        if (!entry) continue;
        const id = typeof entry === 'string' ? entry : entry?.id;
        const def = runeById.get(id);
        if (!def) continue;
        if (typeof entry === 'object') {
            if (seenObjects.has(entry) || (entry.uid != null && seenUids.has(entry.uid))) continue;
            seenObjects.add(entry);
            if (entry.uid != null) seenUids.add(entry.uid);
        }
        const level = Number.isInteger(entry?.level) && entry.level > 1 ? entry.level : 1;
        const base = RUNE_FRAGMENT_VALUE_BY_RARITY[def.rarity] || 3;
        totalFragments += base * level;
        totalRunes += 1;
    }
    return { totalFragments, totalRunes };
}

/**
 * [v9 里程碑2] 按本局击败的首领数量与通关里程碑发放局外「炼金精华」。
 */
export function calculateBossAlchemyEssence(bossLog = [], standardVictory = false) {
    let total = 0;
    for (const boss of (bossLog || [])) {
        if (!boss) continue;
        total += boss.isBigBoss ? 5 : 2;
    }
    if (standardVictory) total += 5;
    return total;
}

export function applyElementRuneCredits(resources, credits) {
    const result = { ...resources };
    for (const { resourceId, count } of credits) {
        const previous = Number(result[resourceId]);
        result[resourceId] = (Number.isFinite(previous) ? Math.max(0, Math.floor(previous)) : 0) + count;
    }
    return result;
}

export function pendingTemporaryGrant(saveData) {
    const levels = {};
    for (const upgrade of META_SHOP_CONFIG.upgrades) {
        if (!upgrade.temporary) continue;
        const level = metaUpgradeLevel(upgrade, saveData?.temporaryUpgrades);
        if (level) levels[upgrade.id] = level;
    }
    if (!Object.keys(levels).length) return null;
    // Existing v2 accounts have no batch number. Their paid bundle is batch zero.
    return { batch: saveData.temporaryUpgradeBatch || 0, levels };
}

export function consumeTemporaryGrant(saveData, savedGrant) {
    if (!savedGrant || savedGrant.batch !== (saveData?.temporaryUpgradeBatch || 0)) return false;
    const pending = pendingTemporaryGrant(saveData);
    if (!pending || !Object.entries(pending.levels).every(([id, n]) => savedGrant.levels?.[id] === n)) return false;
    saveData.temporaryUpgrades = {};
    return true;
}
