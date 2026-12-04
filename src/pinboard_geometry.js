/** Attribute placement survives a change of module footprint or viewport. */
const clone = value => JSON.parse(JSON.stringify(value));
const bounded = value => Math.max(0, Math.min(1, Number(value) || 0));
const hasAttribute = state => state && state.type && state.type !== 'normal';

export function remapSavedPegStates(instance, pegs, rect) {
    const key = `${instance.id}:${rect.w}:${rect.h}:${pegs.length}`;
    const previous = instance.pegStates || {};
    const positions = pegs.map(peg => ({
        x: bounded((peg.pos.x - rect.x) / Math.max(1, rect.w)),
        y: bounded((peg.pos.y - rect.y) / Math.max(1, rect.h)),
    }));
    if (instance.pegStateGeometryKey && instance.pegStateGeometryKey !== key) {
        const entries = Object.entries(previous).map(([index, state]) => ({
            ...clone(state),
            nx: Number.isFinite(state.nx) ? state.nx : (Number(index) + 0.5) / Math.max(1, Object.keys(previous).length),
            ny: Number.isFinite(state.ny) ? state.ny : 0.5,
        })).concat(clone(instance.pegStateOverflow || []));
        // Attributes claim their nearest normalized site before ordinary blanks.
        entries.sort((a, b) => Number(hasAttribute(b)) - Number(hasAttribute(a))
            || a.ny - b.ny || a.nx - b.nx || String(a.type).localeCompare(String(b.type)));
        const available = new Set(positions.map((_, index) => index));
        const next = {};
        const overflow = [];
        for (const state of entries) {
            let best = -1;
            let distance = Infinity;
            for (const index of available) {
                const point = positions[index];
                const d = (point.x - state.nx) ** 2 + (point.y - state.ny) ** 2;
                if (d < distance) { best = index; distance = d; }
            }
            if (best < 0) {
                if (hasAttribute(state)) overflow.push(state);
                continue;
            }
            available.delete(best);
            next[String(best)] = { ...state, nx: positions[best].x, ny: positions[best].y };
        }
        // A shape is geometry, not another purchase. Unclaimed new sites must
        // be white, otherwise cycling shapes repeatedly mints built-in pinks.
        for (const index of available) next[String(index)] = {
            type: 'normal', level: 1, source: 'remapped-white',
            nx: positions[index].x, ny: positions[index].y,
        };
        instance.pegStates = next;
        instance.pegStateOverflow = overflow;
    }
    instance.pegStateGeometryKey = key;
    pegs.forEach((peg, index) => { peg.moduleNormalizedPosition = positions[index]; });
}

export function changeSavedModuleShape(instance, moduleId) {
    // Legacy saves lack normalized coordinates. Preserve every recorded attribute
    // using a deterministic index-derived coordinate until their next real build.
    if (!instance.pegStateGeometryKey) instance.pegStateGeometryKey = `${instance.id}:legacy`;
    instance.id = moduleId;
    return instance;
}
