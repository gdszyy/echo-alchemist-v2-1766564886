import { SpecialSlot } from './entities.js';

// A plain staggered board can contain a built-in volley gate. Derive its
// socket from the individual board's UID so moving or reloading it cannot reroll it.
function boardDraw(uid) {
    let seed = 2166136261;
    for (const char of uid) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
    return seed >>> 0;
}

export function installWorkshopVolleyGate(game) {
    if (game.specialSlots.some(slot => slot.type === 'multicast')) return;
    for (const [moduleSlotIdx, board] of (game.currentModuleLayout || []).entries()) {
        if (board?.id !== 'dense_stagger' || !board.uid) continue;
        const draw = boardDraw(board.uid);
        if (draw % 4 !== 0) continue;
        const pegs = game.pegs.filter(peg => peg.moduleSlotIdx === moduleSlotIdx && peg.shape !== 'barrier');
        const pairs = [];
        for (const left of pegs) {
            const right = pegs.filter(peg => peg.pos.x > left.pos.x && Math.abs(peg.pos.y - left.pos.y) < 1)
                .sort((a, b) => a.pos.x - b.pos.x)[0];
            if (right) pairs.push([left, right]);
        }
        if (!pairs.length) continue;
        const [left, right] = pairs[(draw >>> 2) % pairs.length];
        const gate = new SpecialSlot(left.pos.x, left.pos.y, right.pos.x, right.pos.y, 'multicast');
        gate.moduleSlotIdx = moduleSlotIdx;
        gate.layoutRole = 'workshop_volley_gate';
        game.specialSlots.push(gate);
        return;
    }
}
