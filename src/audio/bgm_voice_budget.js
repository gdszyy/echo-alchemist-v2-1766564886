// Limits include the real shared graph, Stem exits, and the transition reserve.
export const TEXTURE_LIMITS = {
    high:   { levels: [203,265,288,308,328,344], osc: 60, buffers: 10, noise: 4 },
    medium: { levels: [171,200,214,229,238,247], osc: 39, buffers: 6, noise: 1 },
    low:    { levels: [138,147,153,159,165,174], osc: 24, buffers: 4, noise: 0 },
};
export const SAMPLE_LIMITS = {
    high:   { nodes:360, osc:84, buffers:36, regular:26 },
    medium: { nodes:260, osc:64, buffers:34, regular:24 },
    low:    { nodes:180, osc:44, buffers:28, regular:18 },
};
export const TRANSITION_RESERVE = 6;
export const ROOM_RESERVE = 2;
// Low can route the dry pickup through source + envelope at saturation.
// The shared transition bus still supplies the filtered space return.
const transitionNodes = quality => quality === 'low' ? 2 : 3;

// Charge only the *unused* part of the FX pool. Existing FX are already
// counted in the graph, including sources waiting for an ended callback.
export function sampleHeadroom(quality, used, transitionCount) {
    const limits = SAMPLE_LIMITS[quality];
    const reserved = Math.max(0, TRANSITION_RESERVE - transitionCount);
    return {
        buffers: limits.buffers - used.buffers - reserved,
        nodes: limits.nodes - used.nodes - (used.roomReserve ?? ROOM_RESERVE) - transitionNodes(quality)*reserved,
    };
}
const slots = {
    bass: [4,3,2], kick: [2,1,1], strings: [4,4,3], choir: [1,1,1],
    cello: [2,2,1], pluck: [3,3,2], bell: [2,2,1], brass: [2,1,1],
    rim: [1,1,2], inner: [5,4,4], transition: [6,6,6],
};
const resources = ['nodes', 'osc', 'buffers'];
const borrowOrder = ['rim','brass','bell','choir','strings','cello','pluck','bass','kick'];

export function estimateVoiceCost({ recipe, role, articulation, quality = 'high', renderMode, excitation, noPan,
    voiceSource, critical, formant, strictSample }) {
    const kick = role === 'kick' || (role === 'perc' && articulation === 'kick');
    const mono = kick || role === 'bass';
    if (voiceSource === 'sample') {
        const pans = Number(!noPan && !mono && !critical && quality !== 'low');
        const body = Number(!!formant);
        return {nodes:3+pans+body, osc:0, buffers:1, pans, body};
    }
    const bell = role === 'bell';
    // A single periodic sine stored in memory, still charged as a live
    // BufferSource. A single bell partial has no upper harmonics to filter.
    if (renderMode==='sineTable') {
        const skipLowpass = bell || kick;
        return {nodes:skipLowpass?2:3,osc:0,buffers:1,body:0,pans:0,weights:0,skipLowpass};
    }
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
    // A single sine bass partial is already band limited. Keep its envelope
    // and the six physical FX slots while the melody's new tails overlap.
    const skipLowpass = strictSample && quality==='low' && mono && osc===1;
    return { nodes: 2 + body + osc + weights + pans + 3 * buffers - Number(!!skipLowpass),
        osc, buffers, body, pans, weights, skipLowpass };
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

    transitionCount() {
        let count = 0;
        for (const ticket of this.tickets) if (ticket.bucket === 'transition') count++;
        return count;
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
        let samples = 0;
        let noise = 0;
        for (const ticket of this.tickets) {
            // Pre-rendered future timelines compare interval overlap only. Live
            // sources (including stop requests) are charged until onended.
            if (request.offline && ticket.until <= at) continue;
            if (!ticket.committed) for (const key of resources) used[key] += ticket.cost[key];
            occupied[ticket.bucket] = (occupied[ticket.bucket] ?? 0) + 1;
            if (ticket.sample) samples++;
            else if (ticket.bucket !== 'kick') noise += ticket.cost.buffers;
        }
        const sampleCap = SAMPLE_LIMITS[quality];
        if (request.voiceSource === 'sample') {
            // Score leads are protected, not transition effects. Keep their
            // panning and envelope, and leave the six FX tickets independent.
            const core = request.theme || request.priority >= 85;
            const group = critical ? 'transition' : core ? 'core' : 'sample';
            const transitions = occupied.transition ?? 0;
            if (critical && transitions >= TRANSITION_RESERVE) return deny('transition slots');
            if (group === 'sample' && occupied.sample >= sampleCap.regular) return deny('sample slots');
            const cost = estimateVoiceCost(request);
            const free = sampleHeadroom(quality,used,transitions + Number(!!critical));
            // Leave room for the next original chord before binding optional pickups.
            if (request.modernExtension) {
                const reserve=request.articulation==='rim' ? 8 : request.role==='brass' ? 7 : core ? 1 : 5;
                if (free.buffers<=reserve || free.nodes<cost.nodes+reserve*3) return deny('extension headroom');
            }
            if (free.buffers < 1 || used.osc > sampleCap.osc) return deny('sample capacity');
            // Keep the individual lowpass until the remaining score lanes
            // would no longer fit. Never remove the lead's formant.
            const optional=free.nodes-(request.modern ? 4 : 0);
            if (quality === 'low' && (cost.nodes > optional || request.sharedLowpass ||
                (!critical && cost.nodes + (free.buffers-1)*3 > optional))) {
                cost.skipLowpass = true;
                cost.nodes--;
            }
            if (cost.nodes > free.nodes) return deny('sample capacity');
            const ticket = {sample:true, oneShot:!!request.oneShot, bucket:group, cost, used, until:request.until, committed:false};
            this.tickets.add(ticket);
            return {accepted:true, renderMode:'sample', cost, ticket, reason:null};
        }
        // A synth fallback can coexist with live sampler tails. Its own noise
        // allocation remains capped; the shared physical count includes both.
        if (samples) {
            const free = sampleHeadroom(quality,used,(occupied.transition ?? 0)+Number(!!critical));
            cap.buffers = Math.min(used.buffers+free.buffers,cap.buffers+samples);
            cap.nodes = Math.min(cap.nodes,used.nodes+free.nodes);
        }
        const tier = ['high','medium','low'].indexOf(quality);
        const full = key => (occupied[key] ?? 0) >= slots[key]?.[tier];
        // Shared-score counterthemes double several instruments on the same
        // slot. Pool them by musical priority, not the legacy timbre quotas.
        // Admission is still charged against the actual oscillators and nodes.
        const score = request.strictSample && !critical;
        const core = critical || request.theme || request.motifLead || request.priority >= 85;
        let pool = critical ? 'transition' : score ? (core?'scoreCore':'scoreSupport') : bucket;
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
        const reserve = Math.max(0, 6 - (occupied.transition ?? 0));
        const protect = !core && (decoration || score) ? 1 : 0;
        if (!critical) {
            // Lower levels already leave headroom below the quality ceiling.
            cap.nodes = Math.min(cap.nodes, (limits.levels?.at(-1) ?? limits.nodes) - (reserve + protect) * 3);
            cap.osc -= reserve + protect;
        }
        const excite = request.excitation && (bucket === 'kick' || noise < limits.noise);
        const reduce = score && (used.osc+16>cap.osc || (!core && quality==='medium'));
        const mode = quality === 'low' || critical || pool === 'flex' || reduce ? 'simple' :
            pool === 'inner' || borrowed ? 'inner' : 'full';
        const candidates = [[mode, excite]];
        if (score && quality==='low' && (role==='bell' || role==='rim' || role==='kick'))
            candidates.unshift(['sineTable',false]);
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

    // Retiming affects offline interval overlap, never the live ticket count.
    // Even after a hat choke only the ended callback can return its slot.
    shorten(ticket,until) {
        if (this.tickets.has(ticket)) ticket.until = Math.min(ticket.until,until);
    }
    release(ticket) { return this.tickets.delete(ticket); }
    getDiagnostics() {
        const oneShots = [...this.tickets].filter(t=>t.oneShot).length;
        return { held: this.tickets.size, oneShots, peak: { ...this.peak }, reduced: this.reduced, rejected: { ...this.rejected } };
    }
    dispose() {
        this.disposed = true;
        this.tickets.clear();
    }
}
