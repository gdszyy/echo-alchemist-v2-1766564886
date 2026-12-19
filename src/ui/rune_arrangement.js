import { RUNEWORD_DB } from '../rune_config.js';
import { findFormableRunewords, getRuneId, parseRuneGrid } from '../rune_system.js';

const GRID_SIZE = 9;
const CENTER_CELL = 4;
const AXIS_ENDS = [[3, 5], [1, 7], [0, 8], [2, 6]];
const PLACEMENT_ORDER = [CENTER_CELL, ...AXIS_ENDS.flat()];

function getEndpointPairs() {
    const byCore = new Map();
    for (const { id, pattern, spellFormula = {} } of RUNEWORD_DB) {
        if (pattern?.length !== 3 || spellFormula.shape === 'loose_line') continue;
        const centerSlot = spellFormula.centerSlot ?? 1;
        const core = pattern[centerSlot];
        const [first, second] = pattern.filter((_, index) => index !== centerSlot);
        if (!byCore.has(core)) byCore.set(core, []);
        const pairs = byCore.get(core);
        pairs.push({ id, first, second });
        if (first !== second && spellFormula.endpointOrder !== 'fixed') {
            pairs.push({ id, first: second, second: first });
        }
    }
    return byCore;
}

const ENDPOINT_PAIRS = getEndpointPairs();

// For fixed formula cells and retained instances, take the highest levels of each
// required ID first. The remaining cells can then use the best of any ID.
function completeGrid(requiredIds, pinned, byId, fillOrder) {
    const slots = Array(GRID_SIZE).fill(null);
    const used = new Set();
    let totalLevel = 0;
    const place = (cell, material) => {
        slots[cell] = material;
        used.add(material);
        totalLevel += material.level;
    };

    for (const material of pinned) place(material.cell, material);
    for (const cell of PLACEMENT_ORDER) {
        const id = requiredIds[cell];
        if (!id || slots[cell]) continue;
        const match = byId.get(id).find(material => !used.has(material));
        if (!match) return null; // A pinned free cell took a mandatory material.
        place(cell, match);
    }

    const fillers = fillOrder.filter(material => !used.has(material));
    let fillerIndex = 0;
    for (let cell = 0; cell < GRID_SIZE && fillerIndex < fillers.length; cell++) {
        if (!slots[cell]) place(cell, fillers[fillerIndex++]);
    }
    const retained = slots.filter((material, cell) => material?.cell === cell).length;
    return { slots, retained, totalLevel, used };
}

function arrange(previousGrid, inventory, target = null) {
    // A record represents one owned rune, even for duplicate legacy strings.
    const record = (entry, cell = null) => ({
        entry, cell, id: getRuneId(entry), level: entry?.level > 0 ? entry.level : 1,
    });
    const originals = previousGrid.slice(0, GRID_SIZE).map(record).filter(material => material.id);
    const materials = inventory.map(entry => record(entry)).concat(originals);
    const ranked = materials.filter(material => material.id).sort((a, b) => b.level - a.level);
    const byId = new Map();
    for (const material of ranked) {
        if (!byId.has(material.id)) byId.set(material.id, []);
        const bucket = byId.get(material.id);
        if (bucket.length < GRID_SIZE) bucket.push(material);
    }
    const remaining = new Map(Array.from(byId, ([id, bucket]) => [id, bucket.length]));
    const fillOrder = ranked.slice(0, GRID_SIZE);
    const requiredIds = Array(GRID_SIZE).fill(null);
    const levels = new Map();
    const pinned = [];
    let best;

    const consider = filledAxes => {
        const count = levels.size;
        // Targeted layouts fill compatible axes before spending slots on unrelated fillers.
        const axes = target ? filledAxes : 0;
        if (best && (axes < best.axes || (axes === best.axes && count < best.count))) return;
        const eligible = originals.filter(({ cell, id }) => !requiredIds[cell] || requiredIds[cell] === id);

        // At most nine original cells can be pinned. Pinning cannot improve the
        // level sum, so abandon a branch as soon as it loses a level or a formula.
        function keepOriginals(start) {
            const candidate = completeGrid(requiredIds, pinned, byId, fillOrder);
            if (!candidate) return;
            const sameRank = best && axes === best.axes && count === best.count;
            if (sameRank && candidate.totalLevel < best.totalLevel) return;
            if (!sameRank || candidate.totalLevel > best.totalLevel || candidate.retained > best.retained) {
                best = { ...candidate, count, axes };
            }
            for (let i = start; i < eligible.length; i++) {
                if (pinned.length + eligible.length - i <= best.retained) break;
                pinned.push(eligible[i]);
                keepOriginals(i + 1);
                pinned.pop();
            }
        }
        keepOriginals(0);
    };

    const searchAxes = (axis, pairs, filledAxes) => {
        if (axis === AXIS_ENDS.length) {
            consider(filledAxes);
            return;
        }
        const [left, right] = AXIS_ENDS[axis];
        // Leave an existing target on its axis when possible, but never spend
        // the last axes needed to reach its maximum on other words or fillers.
        const forceTarget = target && target.maxLevel - (levels.get(target.id) || 0) === AXIS_ENDS.length - axis;
        for (const { id, first, second } of pairs) {
            if (forceTarget && id !== target.id) continue;
            const firstCount = remaining.get(first) || 0;
            const secondCount = remaining.get(second) || 0;
            if (!firstCount || secondCount < (first === second ? 2 : 1)) continue;
            remaining.set(first, firstCount - 1);
            remaining.set(second, remaining.get(second) - 1);
            requiredIds[left] = first;
            requiredIds[right] = second;
            const previousLevel = levels.get(id) || 0;
            levels.set(id, previousLevel + 1);
            searchAxes(axis + 1, pairs, filledAxes + 1);
            if (previousLevel) levels.set(id, previousLevel);
            else levels.delete(id);
            requiredIds[left] = requiredIds[right] = null;
            remaining.set(first, firstCount);
            remaining.set(second, secondCount);
        }
        if (!forceTarget) searchAxes(axis + 1, pairs, filledAxes);
    };

    // Every active formula has a witness on one of these four disjoint endpoint pairs.
    if (!target) consider(0);
    for (const [core, pairs] of ENDPOINT_PAIRS) {
        if (target && core !== target.coreRuneId) continue;
        const count = remaining.get(core) || 0;
        if (!count) continue;
        requiredIds[CENTER_CELL] = core;
        remaining.set(core, count - 1);
        searchAxes(0, pairs, 0);
        remaining.set(core, count);
    }

    const grid = best.slots.map(material => material?.entry ?? null);
    return {
        grid,
        inventory: materials.filter(material => !best.used.has(material)).map(material => material.entry),
        count: parseRuneGrid(grid, RUNEWORD_DB).activatedRunewords.length,
    };
}

export function arrangeRunes(previousGrid = [], inventory = []) {
    return arrange(previousGrid, inventory);
}

export function arrangeForRuneword(previousGrid = [], inventory = [], targetRunewordId) {
    const target = findFormableRunewords(previousGrid, inventory, RUNEWORD_DB)
        .find(word => word.id === targetRunewordId && word.coreRuneId);
    if (!target) {
        return {
            grid: [...previousGrid], inventory: [...inventory],
            count: parseRuneGrid(previousGrid, RUNEWORD_DB).activatedRunewords.length,
            targetLevel: 0, applied: false,
        };
    }
    const next = arrange(previousGrid, inventory, target);
    return { ...next, targetLevel: target.maxLevel, applied: true };
}
