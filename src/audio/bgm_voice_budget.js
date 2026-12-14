// Limits include the real shared graph, Stem exits, and the transition reserve.
export const TEXTURE_LIMITS = {
    high:   { levels: [203,265,288,308,328,344], osc: 60, buffers: 10, noise: 4 },
    medium: { levels: [171,200,214,229,238,247], osc: 39, buffers: 6, noise: 1 },
    low:    { levels: [138,147,153,159,165,174], osc: 24, buffers: 4, noise: 0 },
};
const slots = {
    bass: [4,3,2], kick: [2,1,1], strings: [4,4,3], choir: [1,1,1],
    cello: [2,2,1], pluck: [3,3,2], bell: [2,2,1], brass: [2,1,1],
    rim: [1,1,2], inner: [5,4,4], transition: [6,6,6],
};
const resources = ['nodes', 'osc', 'buffers'];
const borrowOrder = ['rim','brass','bell','choir','strings','cello','pluck','bass','kick'];

export function estimateVoiceCost({ recipe, role, articulation, quality = 'high', renderMode, excitation, noPan }) {
    const kick = role === 'kick' || (role === 'perc' && articulation === 'kick');
    const mono = kick || role === 'bass';
    const bell = role === 'bell';
    const rim = role === 'rim' || (role === 'perc' && !kick);
    const simple = quality === 'low' || renderMode === 'simple';
    const inner = renderMode === 'inner';
    const medium = quality === 'medium';
    let osc = bell ? 5 : rim ? 3 : 2;
    let body = recipe.body.length;
    if (medium && !kick) {
        osc = bell || rim ? 2 : 1;
        body = bell ? 0 : role === 'choir' ? 3 : role === 'strings' || rim ? 2 : 1;
    }
    if (simple || inner) {
        osc = 1;
        body = 0;
    }
    const weights = osc > 1 && (mono || bell || (rim && !medium)) ? osc : 0;
    const pans = simple || mono || noPan ? 0 : Math.min(osc, bell ? 2 : 3);
    const buffers = Number(!!excitation && !simple && !inner && role !== 'bass');
    return { nodes: 2 + body + osc + weights + pans + 3 * buffers, osc, buffers, body, pans, weights };
}

export class BgmVoiceBudget {
    constructor({ limits, getUsage }) {
        this.limits = limits;
        this.getUsage = getUsage;
        this.tickets = new Set();
        this.rejected = {};
        this.reduced = 0;
        this.peak = { nodes: 0, buffers: 0, osc: 0 };
    }

    reserve(request) {
        const { quality = 'high', role, bucket = role, level = 5, critical, decoration, at } = request;
        const limits = this.limits;
        const cap = { ...limits, nodes: limits.levels?.[level] ?? limits.nodes };
        const deny = reason => {
            const name = request.textureId ?? role;
            this.rejected[name] = (this.rejected[name] ?? 0) + 1;
            return { accepted: false, renderMode: null, cost: null, ticket: null, reason };
        };
        if (this.disposed) return deny('disposed');
        const used = { ...this.getUsage(at) };
        const occupied = {};
        let noise = 0;
        for (const ticket of this.tickets) {
            // Pre-rendered future timelines compare interval overlap only. Live
            // sources (including stop requests) are charged until onended.
            if (request.offline && ticket.until <= at) continue;
            if (!ticket.committed) for (const key of resources) used[key] += ticket.cost[key];
            occupied[ticket.bucket] = (occupied[ticket.bucket] ?? 0) + 1;
            if (ticket.bucket !== 'kick') noise += ticket.cost.buffers;
        }
        const tier = ['high','medium','low'].indexOf(quality);
        const full = key => (occupied[key] ?? 0) >= slots[key]?.[tier];
        let pool = critical ? 'transition' : bucket;
        if (full(pool) && critical) return deny('transition slots');
        if (full(pool)) pool = 'inner';
        // An unused timbre slot may host one reduced voice. Never borrow
        // a transition slot or charge a borrowed slot as a full timbre.
        const borrowed = full(pool);
        if (borrowed) {
            pool = borrowOrder.find(key => !full(key));
            // A medium voice can finish its release while a reduced attack
            // uses idle capacity. Never borrow from the transition reserve.
            if (!pool && quality === 'medium' && (occupied.flex ?? 0) < 2) pool = 'flex';
            if (!pool) return deny('polyphony');
        }
        const core = critical || request.priority >= 85;
        const reserve = Math.max(0, 6 - (occupied.transition ?? 0));
        const protect = !core && decoration ? 1 : 0;
        if (!critical) {
            // Lower levels already leave headroom below the quality ceiling.
            cap.nodes = Math.min(cap.nodes, (limits.levels?.at(-1) ?? limits.nodes) - (reserve + protect) * 3);
            cap.osc -= reserve + protect;
        }
        const excite = request.excitation && (bucket === 'kick' || noise < limits.noise);
        const mode = quality === 'low' || critical || pool === 'flex' ? 'simple' :
            pool === 'inner' || borrowed ? 'inner' : 'full';
        const candidates = [[mode, excite]];
        if (excite) candidates.push([mode, false]);
        if (mode !== 'simple') candidates.push(['inner', false], ['simple', false]);
        for (const [renderMode, excitation] of candidates) {
            const cost = estimateVoiceCost({ ...request, renderMode, excitation });
            if (resources.some(key => used[key] + cost[key] > cap[key])) continue;
            const ticket = { bucket: pool, cost, used, until: request.until, committed: false };
            this.tickets.add(ticket);
            if (renderMode !== 'full') this.reduced++;
            return { accepted: true, renderMode, cost, ticket, reason: null };
        }
        return deny('capacity');
    }

    commit(ticket, actualCost) {
        if (!this.tickets.has(ticket) || ticket.committed) throw new Error('Invalid BGM reservation');
        if (resources.some(key => ticket.cost[key] !== actualCost[key])) {
            this.release(ticket);
            throw new Error('BGM voice cost does not match its reservation');
        }
        ticket.committed = true;
        for (const key of resources)
            this.peak[key] = Math.max(this.peak[key], ticket.used[key] + actualCost[key]);
    }

    release(ticket) { return this.tickets.delete(ticket); }
    getDiagnostics() {
        return { held: this.tickets.size, peak: { ...this.peak }, reduced: this.reduced, rejected: { ...this.rejected } };
    }
    dispose() {
        this.disposed = true;
        this.tickets.clear();
    }
}
