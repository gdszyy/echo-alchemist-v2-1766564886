import { CONFIG, META_SHOP_CONFIG } from './config.js';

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
