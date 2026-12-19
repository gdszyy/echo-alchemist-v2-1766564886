/**
 * workshop_editor.js - Pinboard editor transaction helpers.
 *
 * The live board is only mutated by the UI layer after the player presses the
 * single apply button. Everything in this module is snapshot based so preview
 * and cancel paths cannot consume components or runes.
 */

import { CONFIG } from '../config.js';
import {
    MODULE_DEFS,
    buildModuleEntities,
    calcModuleSlotRect,
    getActiveModuleSlotSet,
    getActiveModuleSlots,
    getCoveredSlots,
    getModuleIdFromEntry,
    getModuleInstance,
    getModuleSpan,
    isModuleRef,
    setModulePegState,
} from '../pinboard_modules.js';

function cloneEditorEntry(entry) {
    if (!entry) return null;
    if (isModuleRef(entry)) return { ref: entry.ref };
    if (typeof entry === 'string') return { id: entry };
    if (typeof entry !== 'object' || !entry.id) return null;
    const clone = structuredClone(entry);
    clone.pegStates ||= {};
    clone.pluginStates ||= {};
    return clone;
}

function getGridConfig(cfg = CONFIG.gameplay || {}) {
    const cols = cfg.moduleCols || 4;
    const rows = cfg.moduleRows || 3;
    return {
        cfg,
        cols,
        rows,
        totalSlots: cols * rows,
        activeSet: getActiveModuleSlotSet(
            cfg.moduleDefaultSlots || 3,
            cols * rows,
            cfg
        ),
    };
}

function resolveAnchor(layout, slotIdx) {
    const entry = Array.isArray(layout) && Number.isInteger(slotIdx) ? layout[slotIdx] : null;
    return isModuleRef(entry) ? entry.ref : slotIdx;
}

function getCurrentCovered(layout, anchorIdx, cfg) {
    const entry = layout && layout[anchorIdx];
    const moduleId = getModuleIdFromEntry(entry);
    if (!moduleId) return [anchorIdx];
    return getCoveredSlots(anchorIdx, getModuleSpan(moduleId), cfg.moduleCols || 4, cfg.moduleRows || 3)
        || [anchorIdx];
}

/**
 * Pure placement check for a layout snapshot.
 */
export function getPlacementStatusForLayout(
    layout,
    activeSet,
    cfg,
    slotIdx,
    moduleId
) {
    const cols = cfg.moduleCols || 4;
    const rows = cfg.moduleRows || 3;
    if (!MODULE_DEFS[moduleId]) {
        return { ok: false, reason: '组件不存在', covered: [], span: { cols: 1, rows: 1 } };
    }

    const span = getModuleSpan(moduleId);
    const covered = getCoveredSlots(slotIdx, span, cols, rows);
    if (!covered) {
        return { ok: false, reason: `${span.cols}x${span.rows} 超出钉盘边界`, covered: [], span };
    }
    if (covered.some(ci => !activeSet.has(ci))) {
        return { ok: false, reason: `需要 ${span.cols}x${span.rows} 空间，超出已解锁区域`, covered, span };
    }

    const replaceable = new Set(getCurrentCovered(layout, slotIdx, cfg));
    for (const ci of covered) {
        if (replaceable.has(ci)) continue;
        const occupied = layout && layout[ci];
        const occupiedId = getModuleIdFromEntry(occupied);
        if (occupiedId) {
            const name = MODULE_DEFS[occupiedId]?.name || '相邻组件';
            return { ok: false, reason: `与 ${name} 重叠`, covered, span };
        }
        if (isModuleRef(occupied) && occupied.ref !== slotIdx) {
            const anchorId = getModuleIdFromEntry(layout[occupied.ref]);
            const name = MODULE_DEFS[anchorId]?.name || '相邻组件';
            return { ok: false, reason: `与 ${name} 重叠`, covered, span };
        }
    }

    return { ok: true, reason: '', covered, span };
}

// Keep the original snapshot for undo. Count changed anchors, not clicks
// or covered cells of a multi-slot component.
class WorkshopEditorDraft {
    constructor(snapshot) {
        Object.assign(this, snapshot);
    }

    withOperation({ layout, inventory }) {
        return new WorkshopEditorDraft({ ...this, layout, inventory });
    }

    changesSince(original) {
        const changes = [];
        for (const slotIdx of this.activeSlots) {
            const before = getModuleInstance(original.layout[slotIdx]);
            const after = getModuleInstance(this.layout[slotIdx]);
            if (before?.id === after?.id && before?.uid === after?.uid) continue;
            changes.push({
                slotIdx, kind: after ? 'equip' : 'remove',
                previousModuleId: before?.id, nextModuleId: after?.id,
                componentUid: after?.uid,
            });
        }
        return changes;
    }

    // Restore by instance, never by type. Do not duplicate a component
    // moved elsewhere or silently revert a dependent edit.
    undoSlot(original, slotIdx) {
        const before = getModuleInstance(original.layout[slotIdx]);
        if (!before) return previewSlotOperation(this, { slotIdx, kind: 'remove' });
        const owner = this.layout.findIndex(entry => entry?.id && entry.uid === before.uid);
        if (owner !== -1) {
            return { ok: false, reason: `原组件已装入槽位 ${owner + 1}，请先取下该组件或撤回全部。` };
        }
        return previewSlotOperation(this, { slotIdx, kind: 'equip', componentUid: before.uid });
    }

    // Circle engraving and cleaning persist immediately. Carry their updated
    // peg states along with the affected instances, even those now in storage.
    refreshInstances(snapshot) {
        const instances = new Map();
        for (const part of [...snapshot.layout, ...snapshot.inventory]) {
            if (part?.uid) instances.set(part.uid, part);
        }
        const refresh = part => instances.get(part?.uid) || part;
        return new WorkshopEditorDraft({
            ...snapshot,
            layout: this.layout.map(refresh),
            inventory: this.inventory.map(refresh),
        });
    }

    // For auto-fusion only, simulate changed modules on detached instances.
    // Their builders write peg metadata, so never pass the formal layout.
    fusionPegs(game, changes) {
        if (!changes.length) return game.pegs || [];
        const changed = new Set(changes.map(change => change.slotIdx));
        const pegs = (game.pegs || []).filter(peg => !changed.has(peg.moduleSlotIdx));
        for (const slotIdx of changed) {
            const part = this.layout[slotIdx];
            if (!part?.id) continue;
            const rect = calcModuleSlotRect(slotIdx, game.width || 400, game.height || 600, this.cfg, getModuleSpan(part.id));
            const built = buildModuleEntities(cloneEditorEntry(part), rect.x, rect.y, rect.w, rect.h, game, slotIdx);
            for (const peg of built.pegs) {
                peg.moduleSlotIdx = slotIdx;
                pegs.push(peg);
            }
        }
        return pegs;
    }
}

/**
 * Create a snapshot for one editor session. The formal arrays are never edited.
 */
export function createWorkshopEditorDraft(game, cfg = CONFIG.gameplay || {}) {
    const totalSlots = (cfg.moduleCols || 4) * (cfg.moduleRows || 3);
    const layout = Array.isArray(game?.currentModuleLayout)
        ? game.currentModuleLayout.map(cloneEditorEntry)
        : [];
    while (layout.length < totalSlots) layout.push(null);
    // Runtime upgrades belong to the instance being put into storage. Capture
    // them in the draft only, keeping preview/cancel free of formal mutations.
    const counts = new Map();
    for (const peg of game?.pegs || []) {
        const slot = peg?.moduleSlotIdx;
        const instance = layout[slot];
        if (!instance?.id) continue;
        const index = counts.get(slot) || 0;
        counts.set(slot, index + 1);
        if (peg.type === 'mech') continue;
        setModulePegState(instance, { ...peg, modulePegIdx: peg.modulePegIdx ?? index }, {
            type: peg.type, level: peg.level || 1,
            infusedRuneId: peg.infusedRuneId || null,
            fusionSourceLevel: peg.fusionSourceLevel || null,
        });
    }

    const inventory = Array.isArray(game?.ownedModuleComponents)
        ? game.ownedModuleComponents.map(cloneEditorEntry).filter(Boolean)
        : [];
    const runes = Array.isArray(game?.runeInventory)
        ? game.runeInventory.map((rune, index) => (
            typeof rune === 'string'
                ? { id: rune, level: 1, __editorIndex: index }
                : { ...rune, __editorIndex: index }
        ))
        : [];

    return new WorkshopEditorDraft({
        layout,
        inventory,
        runes,
        cfg,
        activeSlots: new Set(
            getActiveModuleSlots(
                game?.unlockedModuleSlots || cfg.moduleDefaultSlots || 3,
                totalSlots,
                cfg
            )
        ),
    });
}

/**
 * Return active slot anchors for accessible slot navigation.
 */
export function getEditorSlotModels(draft) {
    const cfg = draft?.cfg || CONFIG.gameplay || {};
    const layout = draft?.layout || [];
    const cols = cfg.moduleCols || 4;
    const rows = cfg.moduleRows || 3;
    const activeSet = draft?.activeSlots || getGridConfig(cfg).activeSet;
    return Array.from(activeSet)
        .sort((a, b) => a - b)
        .filter(slotIdx => !isModuleRef(layout[slotIdx]))
        .map(slotIdx => {
            const moduleId = getModuleIdFromEntry(layout[slotIdx]);
            const def = moduleId ? MODULE_DEFS[moduleId] : null;
            return {
                slotIdx,
                row: Math.floor(slotIdx / cols),
                col: slotIdx % cols,
                moduleId,
                name: def?.name || (moduleId || ''),
                icon: def?.icon || '▦',
                empty: !moduleId,
            };
        })
        .filter(model => model.row >= 0 && model.row < rows);
}

/**
 * Preview a replacement/removal against immutable base arrays.
 */
export function previewSlotOperation(draft, operation, cfg = draft?.cfg || CONFIG.gameplay || {}) {
    const baseLayout = draft?.layout || [];
    const baseInventory = draft?.inventory || [];
    const requestedSlot = Number(operation?.slotIdx);
    if (!Number.isInteger(requestedSlot)) {
        return { ok: false, reason: '请先选择一个钉盘槽位' };
    }

    const anchorIdx = resolveAnchor(baseLayout, requestedSlot);
    const { activeSet, cols, rows } = getGridConfig(cfg);
    const sessionActiveSet = draft?.activeSlots || activeSet;
    if (!sessionActiveSet.has(anchorIdx)) {
        return { ok: false, reason: '该槽位尚未解锁' };
    }

    const layout = baseLayout.map(cloneEditorEntry);
    const inventory = baseInventory.map(cloneEditorEntry).filter(Boolean);
    const current = getModuleInstance(layout[anchorIdx]);
    const currentId = getModuleIdFromEntry(current);
    const currentCovered = getCurrentCovered(layout, anchorIdx, cfg);

    if (operation.kind === 'remove') {
        if (!current) {
            return { ok: false, reason: '该槽位已经是空的' };
        }
        const remaining = Array.from(sessionActiveSet).some(index => {
            const entry = layout[index];
            return index !== anchorIdx && MODULE_DEFS[getModuleIdFromEntry(entry)];
        });
        if (!remaining) {
            return { ok: false, reason: '至少需要保留一块在场钉盘' };
        }
        for (const ci of currentCovered) layout[ci] = null;
        inventory.push(current);
        return {
            ok: true,
            kind: 'remove',
            slotIdx: anchorIdx,
            previousModuleId: currentId,
            nextModuleId: null,
            covered: currentCovered,
            layout,
            inventory,
            reason: '',
        };
    }

    if (operation.kind !== 'equip') {
        return { ok: false, reason: '未知的钉盘操作' };
    }

    const candidateIdx = inventory.findIndex(item => item && item.uid === operation.componentUid);
    if (candidateIdx < 0) {
        return { ok: false, reason: '该组件已不在库存中' };
    }
    const candidate = inventory[candidateIdx];
    const moduleId = getModuleIdFromEntry(candidate);
    const placement = getPlacementStatusForLayout(layout, sessionActiveSet, cfg, anchorIdx, moduleId);
    if (!placement.ok) return placement;

    for (const ci of currentCovered) layout[ci] = null;
    if (current) inventory.push(current);
    const nextInventory = inventory.filter((item, idx) => idx !== candidateIdx || item !== candidate);
    layout[anchorIdx] = candidate;
    for (const ci of placement.covered) {
        if (ci !== anchorIdx) layout[ci] = { ref: anchorIdx };
    }

    return {
        ok: true,
        kind: 'equip',
        slotIdx: anchorIdx,
        previousModuleId: currentId,
        nextModuleId: moduleId,
        covered: placement.covered,
        layout,
        inventory: nextInventory,
        reason: '',
        cols,
        rows,
    };
}

/**
 * Components that can legally be shown for the selected slot.
 */
export function getAvailableComponentChoices(draft, slotIdx) {
    const cfg = draft?.cfg || CONFIG.gameplay || {};
    const { activeSet: defaultActiveSet } = getGridConfig(cfg);
    const activeSet = draft?.activeSlots || defaultActiveSet;
    const layout = draft?.layout || [];
    const anchorIdx = resolveAnchor(layout, slotIdx);
    if (!Number.isInteger(anchorIdx) || !activeSet.has(anchorIdx)) return [];

    return (draft?.inventory || [])
        .map(component => {
            const moduleId = getModuleIdFromEntry(component);
            const def = moduleId ? MODULE_DEFS[moduleId] : null;
            if (!def) return null;
            const placement = getPlacementStatusForLayout(layout, activeSet, cfg, anchorIdx, moduleId);
            if (!placement.ok) return null;
            return { component, moduleId, def, placement };
        })
        .filter(Boolean);
}

/**
 * The editor is legal only at the settled "waiting to launch" checkpoint.
 * This mirrors the run-save safe point, so applying a legal empty slot can be
 * persisted immediately without allowing entry during flight or settlement.
 */
export function getWorkshopEditorEntryBlockReason(game) {
    if (!game) return '尚未进入游戏';
    if (game.phase !== 'gathering') return '只有研磨台待投时可以调整钉盘';
    if (game._runStateRestoreActive) return '正在恢复局内进度';

    if (typeof game.sys_getRunSavePoint === 'function') {
        if (game.sys_getRunSavePoint() !== 'gathering_idle') {
            return '弹珠飞行或结算中不能调整钉盘';
        }
        return '';
    }

    if ((game.gatheringSessions || []).some(session => session && !session.isFinished)
        || (game.dropBalls || []).length > 0
        || (game.ammoQueue || []).length > 0) {
        return '弹珠飞行或结算中不能调整钉盘';
    }
    return '';
}

export { cloneEditorEntry };
