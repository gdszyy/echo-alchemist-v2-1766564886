// #game-container is a 9:16 stage capped at 480 CSS pixels in index.html.
const MAX_STAGE_WIDTH = 480;

export function combatSideInset(width, cfg) {
    const available = Math.max(0, Math.floor((width - cfg.enemyCols * 28) / 2));
    return Math.round(Math.min(available, Math.max(cfg.combatSideInsetMin ?? 0,
        Math.min(cfg.combatSideInsetMax ?? width / 4, width * (cfg.combatSideInsetRatio ?? 0)))));
}

export function captureRunViewport(game) {
    return { width: game.width, height: game.height, gridTop: game.combatGridTopY, defeatLine: game.defeatLineY };
}

function validViewport(v) {
    return v && Number.isInteger(v.width) && v.width > 0 && v.width <= MAX_STAGE_WIDTH
        && Number.isInteger(v.height) && v.height > 0 && v.height <= Math.ceil(MAX_STAGE_WIDTH * 16 / 9) + 1
        && Number.isFinite(v.gridTop) && v.gridTop > 0 && v.gridTop < v.height
        && Number.isFinite(v.defeatLine) && v.defeatLine > 0 && v.defeatLine < v.height;
}

// Old checkpoints contain world coordinates but no generating viewport.
// Recover the original width only when one legal board fits at least two
// occupied columns and every ordinary single-cell enemy agrees with its grid.
function inferOldWidth(enemies, cfg) {
    const sample = enemies.filter(e => !e.baseArchetype && !e.isClone && e.type === 'normal'
        && (e.gridCols || 1) === 1 && (e.gridRows || 1) === 1 && e.width === e.height);
    if (new Set(sample.map(e => e.x)).size < 2) return null;
    const matches = [];
    for (let w = Math.max(1, Math.floor(sample[0].width * cfg.enemyCols)); w <= MAX_STAGE_WIDTH; w++) {
        const left = combatSideInset(w, cfg);
        const cell = (w - 2 * left) / cfg.enemyCols;
        if (sample.every(e => {
            const lane = (e.x - left) / cell - 0.5;
            return Math.abs(e.width - cell) < 0.01 && Math.abs(lane - Math.round(lane)) < 0.001
                && Math.round(lane) >= 0 && Math.round(lane) < cfg.enemyCols;
        })) matches.push(w);
    }
    return matches.length === 1 ? matches[0] : null;
}

export function restoreRunViewport(state, current, cfg) {
    if (validViewport(state.worldViewport)) return { ...state.worldViewport };
    const enemies = state.enemies || [];
    const inferred = inferOldWidth(enemies, cfg);
    // If the grid is ambiguous and the old field does not fit, retain all
    // coordinates on the largest standard stage. No actor is moved or resized.
    const beyond = (x, y) => x > current.width + 1 || y > current.height + 1;
    const outside = enemies.some(e => beyond(e.x + e.width / 2, e.y))
        || (state.pegs || []).some(p => beyond(p.x, p.y))
        || (state.specialSlots || []).some(s => beyond(s.x, s.y) || beyond(s.x2, s.y2))
        || (state.bottomRewardZones || []).some(z => beyond(z.x + z.w, z.y))
        || (state.windAnchors || []).some(a => beyond(a.x, a.y))
        || (state.stormCores || []).some(c => c.pos && beyond(c.pos.x, c.pos.y));
    const width = inferred || (outside ? MAX_STAGE_WIDTH : current.width);
    if (width === current.width) return current;
    const height = Math.round(width * 16 / 9);
    const cell = (width - 2 * combatSideInset(width, cfg)) / cfg.enemyCols;
    const currentCell = (current.width - 2 * combatSideInset(current.width, cfg)) / cfg.enemyCols;
    return { width, height, gridTop: current.gridTop + (cell - currentCell) / 2,
        defeatLine: height - (current.height - current.defeatLine) };
}
