import { CONFIG } from './config.js';
import { eventBus } from './event_bus.js';
import { RUNE_DB, getPegInfusionBlockReason, isPegInfusableElement, NON_INFUSABLE_PEG_ELEMENTS } from './rune_config.js';
export { getPegInfusionBlockReason, isPegInfusableElement, NON_INFUSABLE_PEG_ELEMENTS };
import { getRuneId } from './rune_system.js';
import {
    MODULE_DEFS,
    buildModuleEntities,
    calcModuleSlotRect,
    createModuleInstance,
    createModuleRef,
    getActiveModuleSlotSet,
    getCoveredSlots,
    getModuleIdFromEntry,
    getModuleInstance,
    getModuleSpan,
    isModuleRef,
    remapModulePegStates,
    restorePegType,
    setModulePegState,
} from './pinboard_modules.js';

const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const PINBOARD_INFUSION_LEVELS = Object.freeze([
    Object.freeze({ radius: 60, guaranteedCount: 1, extraProbability: 0.04 }),
    Object.freeze({ radius: 80, guaranteedCount: 1, extraProbability: 0.06 }),
    Object.freeze({ radius: 100, guaranteedCount: 2, extraProbability: 0.08 }),
    Object.freeze({ radius: 120, guaranteedCount: 2, extraProbability: 0.10 }),
]);
const BOARD_FIELDS = [
    'pegs', 'specialSlots', 'bottomRewardZones', 'boardBottomY', 'ghostPegs',
    'triangleSideWheels', 'currentLayout', '_dropDistribution', '_heatmapData',
    'pinboardStarterSeeded', 'pendingFusions',
];
const NORMAL_PEG = {
    type: 'normal', level: 1, infusedRuneId: null, fusionSourceLevel: null,
};
const activeTransactions = new WeakSet();
const infusionPreviews = new WeakMap();
let packSequence = 0;
let previewSequence = 0;

const failure = reason => ({ ok: false, reason });

function safeToEdit(game) {
    return !!game && !game._runStateRestoreActive && !activeTransactions.has(game)
        && game.sys_getRunSavePoint?.() === 'gathering_idle';
}

function snapshotFields(object, keys) {
    return keys.map(key => ({ key, present: Object.hasOwn(object, key), value: object[key] }));
}

function restoreFields(object, snapshot) {
    for (const { key, present, value } of snapshot) {
        if (present) object[key] = value;
        else delete object[key];
    }
}

function commit(game, changes, { rebuild = false, pegChanges = [] } = {}) {
    if (pegChanges.some(({ state }) => state.type === 'lightning')) return false;
    const fields = rebuild ? [...Object.keys(changes), ...BOARD_FIELDS] : Object.keys(changes);
    const before = snapshotFields(game, fields);
    const beforePegs = pegChanges.map(({ peg, state }) => snapshotFields(peg, Object.keys(state)));
    let saved = false;
    activeTransactions.add(game);
    try {
        Object.assign(game, changes);
        for (const { peg, state } of pegChanges) Object.assign(peg, state);
        if (rebuild) game.phase_gathering_initPachinko?.(false);
        saved = game.sys_saveRunState?.() === true;
    } catch (error) {
        console.error('[PinboardCollection] 局内变更保存失败', error);
    } finally {
        activeTransactions.delete(game);
    }
    if (!saved) {
        restoreFields(game, before);
        pegChanges.forEach(({ peg }, index) => restoreFields(peg, beforePegs[index]));
    }
    if (rebuild || pegChanges.length) game.workshop_syncPegSummary?.();
    return saved;
}

function createPack(rarity) {
    packSequence += 1;
    return { uid: `pinboard-pack_${Date.now().toString(36)}_${packSequence.toString(36)}`, rarity };
}

function moduleRarity(module) {
    return module?.rarity || MODULE_DEFS[getModuleIdFromEntry(module)]?.rarity;
}

function activeSlots(game, layout) {
    const cfg = CONFIG.gameplay;
    return getActiveModuleSlotSet(game.unlockedModuleSlots ?? cfg.moduleDefaultSlots, layout.length, cfg);
}

function isKnownModule(entry) {
    return Object.hasOwn(MODULE_DEFS, getModuleIdFromEntry(entry));
}

export function getPinboardCollection(game) {
    for (const peg of game?.pegs || []) restorePegType(peg);
    return {
        layout: Array.isArray(game?.currentModuleLayout) ? game.currentModuleLayout : [],
        inventory: Array.isArray(game?.ownedModuleComponents) ? game.ownedModuleComponents : [],
        packs: Array.isArray(game?.pinboardPacks) ? game.pinboardPacks : [],
    };
}

export function fusePinboardModules(game, uids) {
    if (!safeToEdit(game)) return failure('只能在研磨台待投时合成钉盘');
    if (!Array.isArray(uids) || uids.length !== 3 || new Set(uids).size !== 3
        || uids.some(uid => typeof uid !== 'string' || !uid)) return failure('请选择三块不同的钉盘');

    const { layout, inventory, packs } = getPinboardCollection(game);
    const consumed = new Set(uids);
    const selected = [...layout, ...inventory].filter(entry => consumed.has(entry?.uid) && isKnownModule(entry));
    if (selected.length !== 3 || new Set(selected.map(entry => entry.uid)).size !== 3) {
        return failure('所选钉盘已不在收藏中');
    }
    const rarity = moduleRarity(selected[0]);
    const rarityIndex = RARITIES.indexOf(rarity);
    if (rarityIndex < 0 || selected.some(entry => moduleRarity(entry) !== rarity)) {
        return failure('三块钉盘必须是同一稀有度');
    }
    if (rarityIndex === RARITIES.length - 1) return failure('传说钉盘已达最高稀有度');

    const removedSlots = new Set(layout.flatMap((entry, i) => consumed.has(entry?.uid) ? [i] : []));
    const rebuild = removedSlots.size > 0;
    if (rebuild && ![...activeSlots(game, layout)].some(i => !removedSlots.has(i) && isKnownModule(layout[i]))) {
        return failure('至少保留一块在场钉盘');
    }

    const pack = createPack(RARITIES[rarityIndex + 1]);
    const changes = {
        ownedModuleComponents: inventory.filter(entry => !consumed.has(entry?.uid)),
        pinboardPacks: [...packs, pack],
    };
    if (rebuild) {
        changes.currentModuleLayout = snapshotLiveLayout(game, layout).map((entry, i) => (
            removedSlots.has(i) || (isModuleRef(entry) && removedSlots.has(entry.ref)) ? null : entry
        ));
    }
    return commit(game, changes, { rebuild }) ? { ok: true, pack } : failure('合成未保存，请重试');
}

export function openPinboardPack(game, packUid) {
    if (!safeToEdit(game)) return failure('只能在研磨台待投时开启钉盘包');
    const { inventory, packs } = getPinboardCollection(game);
    const packIndex = packs.findIndex(pack => pack?.uid === packUid);
    if (packIndex < 0 || typeof packUid !== 'string' || !packUid) return failure('钉盘包已不在收藏中');
    const { rarity } = packs[packIndex];
    const pool = Object.values(MODULE_DEFS).filter(def => def.rarity === rarity);
    if (!RARITIES.includes(rarity) || !pool.length) return failure('此稀有度没有可抽取的钉盘');

    const moduleId = pool[Math.floor(Math.random() * pool.length)].id;
    const module = createModuleInstance(moduleId, { rarity });
    const changes = {
        pinboardPacks: packs.filter((_, i) => i !== packIndex),
        ownedModuleComponents: [...inventory, module],
    };
    return commit(game, changes) ? { ok: true, module } : failure('开启结果未保存，请重试');
}

export function grantPinboardPack(game, rarity, { deferSave = false } = {}) {
    if (!RARITIES.includes(rarity)) return failure('钉盘包稀有度无效');
    if (!game || game._runStateRestoreActive || activeTransactions.has(game)
        || (!deferSave && !safeToEdit(game))) return failure('当前无法领取钉盘包');
    const pack = createPack(rarity);
    const pinboardPacks = [...getPinboardCollection(game).packs, pack];
    if (deferSave) {
        game.pinboardPacks = pinboardPacks;
        return { ok: true, pack };
    }
    return commit(game, { pinboardPacks }) ? { ok: true, pack } : failure('领取未保存，请重试');
}

function findCollectionModule(game, uid) {
    const { layout, inventory } = getPinboardCollection(game);
    const slotIdx = layout.findIndex(entry => entry?.uid === uid);
    const inventoryIndex = inventory.findIndex(entry => entry?.uid === uid);
    const module = slotIdx >= 0 ? layout[slotIdx] : inventory[inventoryIndex];
    return { module, layout, inventory, slotIdx, inventoryIndex };
}

function getShapePlacement(game, layout, slotIdx, moduleId) {
    const cfg = CONFIG.gameplay;
    const span = getModuleSpan(moduleId);
    const covered = getCoveredSlots(slotIdx, span, cfg.moduleCols, cfg.moduleRows);
    const active = activeSlots(game, layout);
    if (!covered || covered.some(i => !active.has(i)
        || (i !== slotIdx && layout[i] && (!isModuleRef(layout[i]) || layout[i].ref !== slotIdx)))) return null;
    return covered;
}

export function getPinboardShapeOptions(game, uid) {
    if (typeof uid !== 'string' || !uid) return [];
    const { module, layout, slotIdx } = findCollectionModule(game, uid);
    if (!isKnownModule(module)) return [];
    return Object.values(MODULE_DEFS)
        .filter(def => def.id !== module.id && canUseShape(module, def)
            && (slotIdx < 0 || getShapePlacement(game, layout, slotIdx, def.id)))
        .map(({ id, name }) => ({ id, name }));
}

function canUseShape(module, definition) {
    const instanceTier = RARITIES.indexOf(moduleRarity(module));
    const shapeTier = RARITIES.indexOf(definition?.rarity);
    return instanceTier >= 0 && shapeTier >= 0 && shapeTier <= instanceTier;
}

export function changePinboardShape(game, uid, moduleId) {
    if (!safeToEdit(game)) return failure('只能在研磨台待投时更改钉盘形制');
    if (!isKnownModule(moduleId)) return failure('钉盘形制无效');
    if (typeof uid !== 'string' || !uid) return failure('钉盘已不在收藏中');
    const { module: source, layout, inventory, slotIdx, inventoryIndex } = findCollectionModule(game, uid);
    if (!isKnownModule(source)) return failure('钉盘已不在收藏中');
    if (!canUseShape(source, MODULE_DEFS[moduleId])) return failure('该形制高于当前钉盘的稀有度');
    if (moduleId === source.id) return failure('钉盘已是此形制');

    if (slotIdx < 0) {
        const sourceCopy = structuredClone(source);
        sourceCopy.rarity = moduleRarity(source);
        buildModuleForCollection(game, sourceCopy);
        const module = remapModulePegStates(sourceCopy, moduleId);
        buildModuleForCollection(game, module);
        const ownedModuleComponents = inventory.slice();
        ownedModuleComponents[inventoryIndex] = module;
        return commit(game, { ownedModuleComponents })
            ? { ok: true, module } : failure('形制变更未保存，请重试');
    }

    const covered = getShapePlacement(game, layout, slotIdx, moduleId);
    if (!covered) return failure('在场空间不足，请先腾出位置');
    const currentModuleLayout = snapshotLiveLayout(game, layout).map(entry => (
        isModuleRef(entry) && entry.ref === slotIdx ? null : entry
    ));
    currentModuleLayout[slotIdx].rarity = moduleRarity(source);
    const module = remapModulePegStates(currentModuleLayout[slotIdx], moduleId);
    currentModuleLayout[slotIdx] = module;
    for (const i of covered) {
        if (i !== slotIdx) currentModuleLayout[i] = createModuleRef(slotIdx);
    }
    return commit(game, { currentModuleLayout }, { rebuild: true })
        ? { ok: true, module } : failure('形制变更未保存，请重试');
}

function buildModuleForCollection(game, module) {
    const rect = calcModuleSlotRect(0, game.width || 400, game.height || 600, CONFIG.gameplay, getModuleSpan(module.id));
    buildModuleEntities(module, rect.x, rect.y, rect.w, rect.h, game, 0);
}

function readRune(entry) {
    const id = getRuneId(entry);
    const level = entry?.level ?? 1;
    const def = RUNE_DB.find(rune => rune.id === id);
    if (!def || !Number.isInteger(level) || !PINBOARD_INFUSION_LEVELS[level - 1]) return null;
    return { id, level, uid: entry?.uid, element: def.element || def.baseStat };
}

// Legacy gathering checkpoints left out per-module peg indices but kept board order.
function modulePegs(game) {
    const { layout } = getPinboardCollection(game);
    const active = activeSlots(game, layout);
    const counts = new Map();
    const result = [];
    for (const peg of game.pegs || []) {
        const moduleSlotIdx = peg?.moduleSlotIdx;
        if (!active.has(moduleSlotIdx)) continue;
        const module = getModuleInstance(layout[moduleSlotIdx]);
        if (!module || !isKnownModule(module)) continue;
        const count = counts.get(moduleSlotIdx) || 0;
        counts.set(moduleSlotIdx, count + 1);
        result.push({
            peg, module, moduleSlotIdx,
            modulePegIdx: Number.isInteger(peg.modulePegIdx) ? peg.modulePegIdx : count,
        });
    }
    return result;
}

function infusionTargets(game, center, radius) {
    return modulePegs(game)
        .map((target, stableIndex) => ({
            ...target,
            stableIndex,
            distance: Math.hypot(target.peg.pos?.x - center.x, target.peg.pos?.y - center.y),
        }))
        .filter(target => target.peg.type === 'normal' && (target.peg.shape ?? 'circle') === 'circle'
            && target.distance <= radius)
        .sort((a, b) => a.distance - b.distance || a.stableIndex - b.stableIndex);
}

export function previewPinboardInfusion(game, runeIndex, point) {
    if (game) game.pinboardInfusionPreview = null;
    if (!safeToEdit(game)) return failure('只能在研磨台待投时赋能钉盘');
    const entry = Number.isInteger(runeIndex) && game.runeInventory?.[runeIndex];
    const rune = readRune(entry);
    if (!rune) return failure('所选符文已不在背包中');
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return failure('请在钉板上选择赋能中心');

    const { level, element } = rune;
    const blockReason = getPegInfusionBlockReason(element);
    if (blockReason) return failure(blockReason);
    const { radius, guaranteedCount: levelGuarantee, extraProbability } = PINBOARD_INFUSION_LEVELS[level - 1];
    const center = Object.freeze({ x: point.x, y: point.y });
    const selected = infusionTargets(game, center, radius);
    if (!selected.length) return failure('范围内没有可以赋能的白钉');
    const guaranteedCount = Math.min(levelGuarantee, selected.length);
    const targets = selected.map(({ peg, moduleSlotIdx, modulePegIdx }) => Object.freeze({
        x: peg.pos.x, y: peg.pos.y, moduleSlotIdx, modulePegIdx,
    }));
    const preview = Object.freeze({
        ok: true, token: ++previewSequence, center, radius,
        guaranteedCount, extraProbability, extraCandidateCount: selected.length - guaranteedCount,
        eligibleCount: selected.length, targets: Object.freeze(targets), element, level, cost: 1,
    });
    infusionPreviews.set(game, {
        preview, selected, runeIndex, entry, rune,
        inventory: game.runeInventory,
        inventoryLength: game.runeInventory.length,
        runId: game._runId,
        round: game.round,
    });
    game.pinboardInfusionPreview = preview;
    return preview;
}

function sameTarget(current, previous, point) {
    return current.peg === previous.peg && current.module === previous.module
        && current.moduleSlotIdx === point.moduleSlotIdx && current.modulePegIdx === point.modulePegIdx
        && current.peg.pos.x === point.x && current.peg.pos.y === point.y;
}

function updateModuleState(game, layout, target, state) {
    const { peg, module, moduleSlotIdx, modulePegIdx } = target;
    let moduleNormalizedPosition = peg.moduleNormalizedPosition;
    if (!moduleNormalizedPosition) {
        const span = getModuleSpan(module.id);
        const rect = calcModuleSlotRect(
            moduleSlotIdx, game.width || 400, game.height || 600, CONFIG.gameplay, span,
        );
        moduleNormalizedPosition = { x: (peg.pos.x - rect.x) / rect.w, y: (peg.pos.y - rect.y) / rect.h };
    }
    setModulePegState(layout[moduleSlotIdx], { modulePegIdx, moduleNormalizedPosition }, state);
}

function snapshotLiveLayout(game, layout) {
    const snapshot = structuredClone(layout);
    // A rebuild also reconstructs untouched neighbours. Their real upgrades
    // must be copied before rebuilding, even when only another board changes.
    for (const target of modulePegs(game)) {
        const { type, level, infusedRuneId, fusionSourceLevel } = target.peg;
        updateModuleState(game, snapshot, target, { type, level, infusedRuneId, fusionSourceLevel });
    }
    return snapshot;
}

export function confirmPinboardInfusion(game, previewToken) {
    const pending = game && infusionPreviews.get(game);
    if (!pending || game.pinboardInfusionPreview !== pending.preview || previewToken !== pending.preview.token) {
        return failure('赋能预览已失效，请重新选择');
    }
    game.pinboardInfusionPreview = null;
    infusionPreviews.delete(game);
    if (!safeToEdit(game)) return failure('只能在研磨台待投时赋能钉盘');

    const { preview, selected, runeIndex, entry, rune, inventory, inventoryLength, runId, round } = pending;
    const currentEntry = game.runeInventory?.[runeIndex];
    const currentRune = readRune(currentEntry);
    if (game._runId !== runId || game.round !== round || game.runeInventory !== inventory
        || inventory.length !== inventoryLength || currentEntry !== entry || !currentRune
        || currentRune.id !== rune.id || currentRune.level !== rune.level || currentRune.uid !== rune.uid) {
        return failure('符文背包已变化，请重新预览');
    }
    const { center, radius, guaranteedCount, extraProbability, element, level } = preview;
    const blockReason = getPegInfusionBlockReason(element);
    if (blockReason) return failure(blockReason);
    const targets = infusionTargets(game, center, radius);
    if (targets.length !== selected.length || targets.some((target, i) => !sameTarget(target, selected[i], preview.targets[i]))) {
        return failure('钉板已变化，请重新预览');
    }

    const guaranteedTargets = targets.slice(0, guaranteedCount);
    const extraHitTargets = targets.slice(guaranteedCount)
        .filter(() => Math.random() < extraProbability);
    const hitTargets = [...guaranteedTargets, ...extraHitTargets];
    const { layout } = getPinboardCollection(game);
    const changes = { runeInventory: inventory.filter((_, i) => i !== runeIndex) };
    const state = { type: element, level, infusedRuneId: rune.id, fusionSourceLevel: level };
    if (hitTargets.length) {
        changes.currentModuleLayout = structuredClone(layout);
        for (const target of hitTargets) {
            updateModuleState(game, changes.currentModuleLayout, target, { ...state, source: 'fusion' });
        }
    }
    const pegChanges = hitTargets.map(({ peg }) => ({ peg, state }));
    if (!commit(game, changes, { pegChanges })) return failure('赋能结果未保存，请重试');

    const affected = hitTargets.length;
    const extraAffected = extraHitTargets.length;
    const affectedPegs = hitTargets.map(({ peg, moduleSlotIdx, modulePegIdx }) => ({
        moduleSlotIdx, modulePegIdx, x: peg.pos.x, y: peg.pos.y, type: peg.type, level: peg.level,
    }));
    const id = `${runId}:pinboard-infusion:${preview.token}`;
    eventBus.emit('pinboard:infused', {
        id, center, radius, element, level, guaranteedCount, extraProbability,
        affected, extraAffected, affectedPegs,
    });
    return {
        ok: true, id, center, radius, element, level, guaranteedCount, extraProbability,
        affected, extraAffected, affectedPegs, cost: 1,
    };
}

function hasAttribute(peg) {
    return Boolean(peg && ((peg.type && peg.type !== 'normal')
        || peg.level > 1 || peg.infusedRuneId || peg.fusionSourceLevel));
}

export function countCleanablePinboardPegs(game) {
    if (!game) return 0;
    const { layout } = getPinboardCollection(game);
    const cleanable = new Set();
    let overflowCount = 0;
    for (const slotIdx of activeSlots(game, layout)) {
        const module = getModuleInstance(layout[slotIdx]);
        if (!module) continue;
        for (const [key, state] of Object.entries(module.pegStates || {})) {
            if (hasAttribute(state)) cleanable.add(`${slotIdx}:${key}`);
        }
        overflowCount += (module.pegStateOverflow || []).filter(entry => hasAttribute(entry.state || entry)).length;
    }
    for (const { peg, moduleSlotIdx, modulePegIdx } of modulePegs(game)) {
        if (hasAttribute(peg)) cleanable.add(`${moduleSlotIdx}:${modulePegIdx}`);
    }
    return cleanable.size + overflowCount;
}

export function cleanPinboard(game) {
    if (!safeToEdit(game)) return failure('只能在研磨台待投时清洗钉盘');
    const stock = game.pinboardCleaners;
    if (!Number.isInteger(stock) || stock < 1) return failure('没有可用的钉盘清洗剂');
    const cleared = countCleanablePinboardPegs(game);
    if (!cleared) return failure('在场钉盘已经没有属性');

    const { layout } = getPinboardCollection(game);
    const currentModuleLayout = structuredClone(layout);
    const override = { ...NORMAL_PEG, source: 'cleaned' };
    for (const slotIdx of activeSlots(game, layout)) {
        const module = getModuleInstance(currentModuleLayout[slotIdx]);
        if (!module) continue;
        for (const state of Object.values(module.pegStates || {})) Object.assign(state, override);
        module.pegStateOverflow = [];
    }
    const pegChanges = [];
    for (const target of modulePegs(game)) {
        updateModuleState(game, currentModuleLayout, target, override);
        pegChanges.push({ peg: target.peg, state: NORMAL_PEG });
    }
    return commit(game, { currentModuleLayout, pinboardCleaners: stock - 1 }, { pegChanges })
        ? { ok: true, cleared } : failure('清洗结果未保存，请重试');
}
