import { RUNEWORD_DB } from '../rune_config.js';
import { getRuneId, parseRuneGrid } from '../rune_system.js';

const GRID_SIZE = 9;
const CENTER_CELL = 4;
const AXIS_ENDS = [[3, 5], [1, 7], [0, 8], [2, 6]];

function getEndpointPairs() {
    const byCore = new Map();
    for (const { pattern, spellFormula = {} } of RUNEWORD_DB) {
        if (pattern?.length !== 3 || spellFormula.shape === 'loose_line') continue;
        const centerSlot = spellFormula.centerSlot ?? 1;
        const core = pattern[centerSlot];
        const [first, second] = pattern.filter((_, index) => index !== centerSlot);
        if (!byCore.has(core)) byCore.set(core, []);
        const pairs = byCore.get(core);
        pairs.push([first, second]);
        if (first !== second && spellFormula.endpointOrder !== 'fixed') pairs.push([second, first]);
    }
    return byCore;
}

const ENDPOINT_PAIRS = getEndpointPairs();

function completeGrid(requiredIds, remaining, originalSlots, byId, fillOrder) {
    const slots = Array(GRID_SIZE).fill(null);
    const used = new Set();
    let retained = 0;
    const place = (cell, material) => {
        slots[cell] = material;
        used.add(material);
    };

    // Keep original instances where a required position already has the right rune.
    originalSlots.forEach((material, cell) => {
        if (material && requiredIds[cell] === material.id) {
            place(cell, material);
            retained++;
        }
    });

    // Keep unconstrained original cells only when their rune is surplus to the formula.
    const reserved = new Map();
    originalSlots.forEach((material, cell) => {
        if (!material || requiredIds[cell]) return;
        const count = reserved.get(material.id) || 0;
        if (count >= remaining.get(material.id)) return;
        place(cell, material);
        reserved.set(material.id, count + 1);
        retained++;
    });

    for (let cell = 0; cell < GRID_SIZE; cell++) {
        const id = requiredIds[cell];
        if (id && !slots[cell]) place(cell, byId.get(id).find(material => !used.has(material)));
    }

    const fillers = fillOrder.filter(material => !used.has(material));
    let fillerIndex = 0;
    for (let cell = 0; cell < GRID_SIZE && fillerIndex < fillers.length; cell++) {
        if (!slots[cell]) place(cell, fillers[fillerIndex++]);
    }
    return { slots, retained, used };
}

export function arrangeRunes(previousGrid, inventory) {
    // A record represents one owned rune, even for duplicate legacy strings.
    const record = entry => ({ entry, id: getRuneId(entry) });
    const originalSlots = Array.from({ length: GRID_SIZE }, (_, cell) =>
        previousGrid[cell] ? record(previousGrid[cell]) : null);
    const stored = inventory.map(record);
    const displacedOrder = originalSlots.filter(Boolean);
    const materials = stored.concat(displacedOrder);
    const byId = new Map();
    for (const material of materials) {
        if (!byId.has(material.id)) byId.set(material.id, []);
        const bucket = byId.get(material.id);
        if (bucket.length < GRID_SIZE) bucket.push(material);
    }
    const remaining = new Map(Array.from(byId, ([id, bucket]) => [id, bucket.length]));
    const fillOrder = materials.slice(0, GRID_SIZE);
    const requiredIds = Array(GRID_SIZE).fill(null);
    let best;

    const consider = () => {
        const { slots, retained, used } = completeGrid(requiredIds, remaining, originalSlots, byId, fillOrder);
        const grid = slots.map(material => material?.entry ?? null);
        const count = parseRuneGrid(grid, RUNEWORD_DB).activatedRunewords.length;
        if (!best || count > best.count || (count === best.count && retained > best.retained)) {
            best = { grid, count, retained, used };
        }
    };

    const searchAxes = (axis, pairs) => {
        if (axis === AXIS_ENDS.length) {
            consider();
            return;
        }
        const [left, right] = AXIS_ENDS[axis];
        for (const [first, second] of pairs) {
            const firstCount = remaining.get(first) || 0;
            const secondCount = remaining.get(second) || 0;
            if (!firstCount || secondCount < (first === second ? 2 : 1)) continue;
            remaining.set(first, firstCount - 1);
            remaining.set(second, remaining.get(second) - 1);
            requiredIds[left] = first;
            requiredIds[right] = second;
            searchAxes(axis + 1, pairs);
            requiredIds[left] = requiredIds[right] = null;
            remaining.set(first, firstCount);
            remaining.set(second, secondCount);
        }
        searchAxes(axis + 1, pairs);
    };

    // Every active formula has a witness on one of these four disjoint endpoint pairs.
    // Unrestricted cells keep the player's runes first, then use the existing inventory order.
    consider();
    for (const [core, pairs] of ENDPOINT_PAIRS) {
        const count = remaining.get(core) || 0;
        if (!count) continue;
        requiredIds[CENTER_CELL] = core;
        remaining.set(core, count - 1);
        searchAxes(0, pairs);
        remaining.set(core, count);
    }

    return {
        grid: best.grid,
        inventory: materials.filter(material => !best.used.has(material)).map(material => material.entry),
        count: best.count,
    };
}
