import { normalizeInstruments, safeFiniteNumber as numeric, SAMPLE_COUNTS, validHash } from './audio_pack_manifest.js';
import { VOICE_RECIPES } from './bgm_voice_recipes.js';
import { BgmPhrasePlanner } from './bgm_phrase.js';
import { resolveBgmProfile } from './bgm_profiles.js';

const roles = Object.keys(SAMPLE_COUNTS);
const articulations = {
    bass:['sustain','spiccato'], cello:['sustain','spiccato'], strings:['sustain','spiccato'],
    brass:['sustain','staccato'], choir:['vowel','organ'], pluck:['pluck'], bell:['tubular','hand'],
    perc:['bassDrum','timpani','anvil','gong','cymbal','crash','frameDrum','rim'],
};
const attacks = ['spiccato','staccato','shortBow','muted'];
const sanctuary = ['bass','strings','choir','bell','pluck'];
const sceneRoles = { sanctuary:[...sanctuary,'cello'], combat:['bass','cello','perc','strings','brass','pluck'],
    boss:['brass','choir','perc','bass','strings','cello','bell','pluck'] };

export function foldVoiceMidi(role, midi) {
    if (!roles.includes(role) || !Number.isFinite(midi) || midi < 0 || midi > 127) return NaN;
    const [lo,hi] = VOICE_RECIPES[role].range;
    while (midi < lo) midi += 12;
    while (midi > hi) midi -= 12;
    return midi;
}

function zoneRecord(raw, directory) {
    if (!raw || !roles.includes(raw.role)) return null;
    const { role, id, articulation, loop } = raw;
    if (typeof id !== 'string' || !id.startsWith(role+'_') || !/^[a-zA-Z0-9_]+$/.test(id) || raw.licenseId !== id ||
        raw.url !== directory + role + '/' + id + '.ogg' || !validHash(raw.sha256) ||
        !articulations[role].includes(articulation) || loop !== ['sustain','vowel','organ'].includes(articulation)) return null;
    const z = { ...raw };
    for (const key of ['keyLo','keyHi','variant','sampleRate','frames','bytes','channels','maxTranspose',
        'tuneCents','gainDb','attackMs','releaseMs','leadMs']) {
        z[key] = numeric(raw[key]);
        if (!Number.isFinite(z[key])) return null;
    }
    if (![z.keyLo,z.keyHi,z.variant,z.frames,z.bytes,z.maxTranspose].every(Number.isInteger) ||
        z.keyLo < 0 || z.keyHi > 127 || z.keyHi < z.keyLo || z.variant < 1 || z.variant > 2 ||
        z.sampleRate !== 44100 || z.frames <= 0 || z.bytes <= 0 || ![1,2].includes(z.channels) ||
        z.leadMs < 0 || z.leadMs > 6 || Math.abs(z.tuneCents)>15 || z.gainDb < -18 || z.gainDb > 6 ||
        z.bytes > 6500000 || z.frames > 44100*30 ||
        z.maxTranspose < 0 || z.maxTranspose > 3 || z.attackMs < 0 || z.releaseMs <= 0) return null;
    if (role === 'perc') {
        if (raw.rootMidi !== null || z.keyHi !== z.keyLo || z.maxTranspose !== 0) return null;
    } else {
        z.rootMidi = numeric(raw.rootMidi);
        if (!Number.isInteger(z.rootMidi) || z.rootMidi < z.keyLo || z.rootMidi > z.keyHi ||
            Math.max(z.rootMidi-z.keyLo,z.keyHi-z.rootMidi)>z.maxTranspose) return null;
    }
    if (loop) {
        z.loopStart = numeric(raw.loopStart);
        z.loopEnd = numeric(raw.loopEnd);
        if (!(z.loopStart >= 0 && z.loopEnd > z.loopStart && z.loopEnd <= z.frames/z.sampleRate)) return null;
    } else if (z.loopStart !== null || z.loopEnd !== null) return null;
    return Object.freeze(z);
}

// The default envelope may begin releasing later than note-off, but the
// source must cover the entire scheduled tail, including that hold.
export function sampleTailSec(zone,note,quality) {
    if (note.releaseSec != null) return note.releaseSec;
    const natural = zone.releaseMs/1000;
    if (note.theme || note.critical) return natural;
    return Math.min(natural,{low:.038,medium:.15}[quality] ?? Infinity);
}

function zoneRate(zone,midi) {
    return zone.role==='perc' ? 1 : 2 ** (((midi-zone.rootMidi)*100+zone.tuneCents)/1200);
}

function selectZone(zones, role, midi, articulation, {note = {}, durationSec, gateSec = durationSec,
    quality, seed = 0, profile} = {}) {
    // The lookup key, not the unrounded tuning pitch, selects a keyboard split.
    const key = Math.round(midi);
    const fits = z => z.loop || gateSec == null ||
        gateSec+sampleTailSec(z,note,quality) <= (z.frames/z.sampleRate-z.leadMs/1000)/zoneRate(z,midi);
    if (role === 'perc') {
        let kind = articulation;
        if (!articulations.perc.includes(kind)) {
            if (key <= 45) kind = profile?.scene === 'boss_rage' ? 'timpani' : 'bassDrum';
            else if (note.critical) kind = key >= 70 ? 'crash' : 'gong';
            else if (note.textureId === 'metalSync') kind = 'anvil';
            else kind = key >= 70 ? 'cymbal' : key >= 64 ? 'frameDrum' : 'rim';
        }
        let hash = seed | 0;
        for (const c of String(note.id ?? '')) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
        const variant = note.variant ?? 1+(hash&1);
        return zones.find(z => z.articulation === kind && z.variant === variant && fits(z));
    }
    const candidates = zones.filter(z => z.role === role && key >= z.keyLo && key <= z.keyHi &&
        Math.abs(midi - z.rootMidi) <= z.maxTranspose && fits(z));
    if (role === 'choir') {
        const kind = key >= 60 || note.fixed || articulation === 'organ' ? 'organ' : 'vowel';
        return candidates.find(z => z.articulation === kind);
    }
    const short = attacks.includes(articulation) || (durationSec < 0.27 && articulation !== 'legato' &&
        !(note.strictSample && (articulation==='sustain' || note.articulationIntent==='legato')));
    return candidates.find(z => z.loop !== short) ?? candidates[0];
}

function coversRange(role, zones) {
    if (role === 'perc') return articulations.perc.every(kind =>
        [1,2].every(variant => zones.some(z => z.articulation === kind && z.variant === variant)));
    const [lo,hi] = VOICE_RECIPES[role].range;
    for (let key=lo;key<=hi;key++) {
        const hits = zones.filter(z => z.keyLo <= key && key <= z.keyHi);
        if (!hits.length) return false;
        if (role === 'choir') {
            if (!hits.some(z => z.articulation === 'organ') ||
                (key < 60 && !hits.some(z => z.articulation === 'vowel'))) return false;
        } else if (role !== 'bell' && !articulations[role].every(kind => hits.some(z => z.articulation === kind))) {
            return false;
        }
    }
    return true;
}

// One queue per resource, shared by all load generations. A stale decode still
// occupies its slot until the native promise settles.
function limiter(cap) {
    const queue = [];
    let active = 0;
    function pump() {
        while (active < cap && queue.length) {
            const job = queue.shift();
            active++;
            Promise.resolve().then(job.task).then(job.resolve,job.reject).finally(() => {
                active--;
                pump();
            });
        }
    }
    return (task, priority) => new Promise((resolve,reject) => {
        queue.push({task,priority,resolve,reject});
        queue.sort((a,b) => a.priority-b.priority);
        pump();
    });
}

async function digest(data) {
    const hash = await globalThis.crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
}

// Linear-phase half-band decimator. The symmetric filter is centred on
// frame 2*i, so attacks and loop times in seconds keep their original origin.
const halfBand = Array.from({length:8}, (_,i) => {
    const k = 2*i+1;
    return Math.sin(Math.PI*k/2)/(Math.PI*k) * (.54+.46*Math.cos(Math.PI*k/16));
});
const dcGain = .5 + 2*halfBand.reduce((a,b) => a+b,0);
function halfRate(ctx,buffer) {
    const output = ctx.createBuffer(buffer.numberOfChannels,Math.ceil(buffer.length/2),buffer.sampleRate/2);
    for (let ch=0;ch<buffer.numberOfChannels;ch++) {
        const input = buffer.getChannelData(ch);
        const out = output.getChannelData(ch);
        for (let i=0;i<out.length;i++) {
            const center = i*2;
            let sum = .5*input[center];
            for (let j=0;j<halfBand.length;j++) {
                const k = 2*j+1;
                sum += halfBand[j]*((input[center-k] ?? 0)+(input[center+k] ?? 0));
            }
            out[i] = sum/dcGain;
        }
    }
    return output;
}

export class BgmSampleBank {
    constructor(ctx, {fetchImpl = globalThis.fetch, quality = 'high', engine = 'sample',
        maxDecodedBytes, fetchConcurrency = 4, decodeConcurrency = 2, onStatus} = {}) {
        this.ctx = ctx;
        this.fetchImpl = fetchImpl === globalThis.fetch && globalThis.location
            ? (url,options) => globalThis.fetch('/'+url,options) : fetchImpl;
        this.fetchSlot = limiter(Math.max(1,Math.min(4,fetchConcurrency|0)));
        this.decodeSlot = limiter(Math.max(1,Math.min(2,decodeConcurrency|0)));
        this.maxBytes = maxDecodedBytes ?? ({high:72,medium:48,low:28}[quality] ?? 72)*2**20;
        this.quality = quality;
        this.listeners = new Set();
        this.generation = 0;
        this.setEngine(engine);
        if (onStatus) this.subscribe(onStatus);
        this._reset();
    }
    _reset() {
        this.abort?.abort();
        this.generation++;
        this.binding = null;
        this.cache = new Map();
        this.jobs = new Map();
        this.failed = new Set();
        this.errors = [];
        this.zones = [];
        this.workingSet = [];
        this.protectedIds = new Set();
        this.bytes = this.pcmBytes = this.requested = this.skipped = this.evictions = 0;
    }
    _check(gen) {
        if (this.disposed || gen !== this.generation) throw new Error('stale');
    }
    _read(url, expected, gen, priority, bytes) {
        return this.fetchSlot(async () => {
            this._check(gen);
            const result = await this.fetchImpl(url, {signal:this.abort.signal});
            this._check(gen);
            if (!result.ok) throw new Error('HTTP ' + result.status);
            const data = await result.arrayBuffer();
            this._check(gen);
            if (bytes && data.byteLength !== bytes) throw new Error('length');
            if (await digest(data) !== expected) throw new Error('SHA-256');
            this._check(gen);
            return data;
        }, priority);
    }
    async load(manifest, {full = false, level = 3, scoreSeed} = {}) {
        if (this.disposed) return {stale:true};
        const spec = normalizeInstruments(manifest && Object.hasOwn(manifest,'instruments') ? manifest.instruments : manifest);
        // The normalizer constructs a canonical descriptor, including the
        // manifest digest and per-role counts. A hash alone cannot authorize
        // reuse after a malformed role or a changed pointer.
        const key = spec && JSON.stringify(spec);
        const current = this.binding;
        if (key && current?.ctx === this.ctx && current.key === key) {
            if (current.pending) {
                const result = await current.pending;
                if (this.binding !== current) return {stale:true};
                if (!full || current.full || result.failed) return result;
            }
            if (!this.errors.length && this.workingSet.length) {
                if (full && !current.full) {
                    current.full = true;
                    this.workingSet = this.zones;
                }
                // Keep the same pinned entries and LRU order. Only fetch
                // missing roots, e.g. a Low bank promoted to full audition.
                const missing = this.workingSet.filter(z => !this.cache.has(z.id));
                return missing.length ? this._preload(missing,0) : this.getDiagnostics();
            }
        }
        const replacing = this.generation > 1;
        this._reset();
        if (!spec) return this._notify();
        const binding = this.binding = {ctx:this.ctx,key,full};
        try {
            binding.pending = this._loadPack(spec,{full,level,scoreSeed,replacing});
            return await binding.pending;
        } finally {
            binding.pending = null;
        }
    }
    async _loadPack(spec, {full,level,scoreSeed,replacing}) {
        const gen = this.generation;
        this.abort = new AbortController();
        if (replacing) this._notify();
        try {
            const json = async (url, hash) => JSON.parse(new TextDecoder().decode(await this._read(url,hash,gen,0)));
            const entry = await json(spec.entry, spec.manifestSha256);
            this._check(gen);
            const directory = 'assets/audio/bgm_samples/packs/' + spec.packHash + '/';
            if (entry.packHash !== spec.packHash || entry.manifest !== directory + 'bgm_samples_manifest.json' ||
                !validHash(entry.manifestSha256)) throw new Error('entry');
            const index = await json(entry.manifest,entry.manifestSha256);
            this._check(gen);
            for (const file of [entry,index]) {
                if (file.packHash !== spec.packHash || numeric(file.version) !== 1 ||
                    numeric(file.audioBytes) !== spec.audioBytes || numeric(file.fileCount) !== 124) throw new Error('version');
            }
            if (!Array.isArray(index.zones)) throw new Error('missing zones');
            const ids = new Set();
            for (const raw of index.zones) {
                const z = zoneRecord(raw,directory);
                if (!z || ids.has(z.id)) {
                    this.errors.push({role:raw?.role, reason:'invalid zone'});
                    continue;
                }
                ids.add(z.id);
                this.zones.push(z);
            }
            for (const role of roles) {
                const list = this.zones.filter(z => z.role === role);
                const badSpacing = role !== 'perc' && articulations[role].some(kind => {
                    const roots = list.filter(z=>z.articulation===kind).map(z=>z.rootMidi).sort((a,b)=>a-b);
                    return !roots.length || roots.some((m,i)=>i>0 && (m-roots[i-1]<3 || m-roots[i-1]>5));
                });
                const badCount = list.length !== SAMPLE_COUNTS[role] ||
                    [spec,entry,index].some(file => numeric(file.roles?.[role]) !== SAMPLE_COUNTS[role]);
                if (badCount || badSpacing || !coversRange(role,list)) {
                    this.failed.add(role);
                    this.errors.push({role,reason:badCount ? 'zone count' : badSpacing ? 'root spacing' : 'key coverage'});
                }
            }
            // Four archival vowel roots below the choir fold are only used
            // by the full audition scan. Keep them out of Low's working set.
            this.workingSet = this.zones.filter(z => this.maxBytes > 28*2**20 || full ||
                z.role !== 'choir' || z.keyHi >= VOICE_RECIPES.choir.range[0]);
            const initial = new Set();
            const planner = new BgmPhrasePlanner({scoreSeed});
            const profile = resolveBgmProfile('sanctuary');
            for (let absoluteBar=0;absoluteBar<4;absoluteBar++) {
                const bar = planner.planBar({absoluteBar,profile,level});
                for (const note of bar.notesBySlot.flat()) {
                    if (!sanctuary.includes(note.role)) continue;
                    const zone = selectZone(this.zones,note.role,foldVoiceMidi(note.role,note.midi),note.articulation,
                        {note,durationSec:note.durationBeats*60/profile.bpm,quality:this.quality});
                    if (zone && initial.size < 24) initial.add(zone);
                }
            }
            planner.dispose();
            let total = 0;
            const first = [...initial].filter(z => (total += z.bytes) <= 1100000);
            this.protectedIds = new Set(first.map(z => z.id));
            await this._preload(first,0);
            this._check(gen);
            for (const [priority,scene] of ['sanctuary','combat','boss'].entries()) {
                await this.preloadScene(scene,{priority:priority+1});
                this._check(gen);
            }
            if (full && this.cache.size < this.zones.length) await this.preloadRoles(roles);
        } catch (error) {
            if (gen === this.generation) this.errors.push({reason:error.message});
        }
        return gen === this.generation ? this._notify() : {stale:true};
    }
    preloadScene(scene, options) {
        const wanted = sceneRoles[scene] ?? sceneRoles.boss;
        return this._preload(this.workingSet.filter(z => wanted.includes(z.role)),options?.priority ?? 0);
    }
    preloadRoles(wanted, {priority = 0} = {}) {
        return this._preload(this.zones.filter(z => wanted.includes(z.role)),priority);
    }
    async _preload(zones, priority) {
        const gen = this.generation;
        if (this.disposed) return {stale:true};
        await Promise.all(zones.map(z => this._queue(z,gen,priority)));
        return gen === this.generation ? this._notify() : {stale:true};
    }
    _queue(z,gen,priority) {
        if (this.failed.has(z.role) || this.cache.has(z.id)) return;
        if (this.jobs.has(z.id)) return this.jobs.get(z.id);
        this.requested++;
        const job = this._read(z.url,z.sha256,gen,priority,z.bytes)
            .then(data => this.decodeSlot(async () => {
                this._check(gen);
                const buffer = await this.ctx.decodeAudioData(data);
                this._check(gen);
                if (!buffer?.length || buffer.numberOfChannels !== z.channels ||
                    Math.abs(buffer.duration-z.frames/z.sampleRate)>0.015 || z.loopEnd > buffer.duration)
                    throw new Error('decoded dimensions');
                if (!this.failed.has(z.role)) this._insert(z,buffer);
            },priority))
            .catch(error => {
                if (gen !== this.generation) return;
                this.failed.add(z.role);
                this.errors.push({id:z.id,role:z.role,reason:error.message});
            }).finally(() => {
                if (gen === this.generation) this.jobs.delete(z.id);
            });
        this.jobs.set(z.id,job);
        return job;
    }
    _insert(z,buffer) {
        // Reserve stereo for the sustained spatial layers. The other voices
        // acquire their position from the factory's pan and depth sends.
        if (buffer.numberOfChannels === 2 && (this.maxBytes <= 48*2**20 ||
            !['strings','choir','cello'].includes(z.role))) {
            const mono = this.ctx.createBuffer(1,buffer.length,buffer.sampleRate);
            const out = mono.getChannelData(0);
            const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
            for (let i=0;i<out.length;i++) out[i]=(l[i]+r[i])*0.5;
            buffer = mono;
        }
        // Retain the full attack bandwidth of percussion and picks. Low
        // fits all playable roots without cycling through the bank on a miss.
        const compact = this.maxBytes <= 28*2**20 && !['perc','pluck'].includes(z.role);
        while (buffer.sampleRate > (compact ? 24000 : 48000)) buffer = halfRate(this.ctx,buffer);
        const size = buffer.length*buffer.numberOfChannels*4;
        for (const [id,item] of this.cache) {
            if (size+this.pcmBytes <= this.maxBytes) break;
            if (item.pins || this.protectedIds.has(id)) continue;
            this.cache.delete(id);
            this.evictions++;
            this.pcmBytes -= item.size;
            this.bytes -= item.bytes;
        }
        if (size+this.pcmBytes > this.maxBytes) { this.skipped++; return; }
        this.cache.set(z.id,{buffer,size,bytes:z.bytes,pins:0});
        this.pcmBytes += size;
        this.bytes += z.bytes;
    }
    subscribe(listener) {
        if (!this.disposed) this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    _notify() {
        const status = this.getDiagnostics();
        for (const fn of this.listeners) {
            try { fn(status); } catch { /* diagnostics cannot invalidate a bank */ }
        }
        return status;
    }
    isRoleReady(role) {
        const needed = this.workingSet.filter(z => z.role === role);
        return needed.length > 0 && !this.failed.has(role) && needed.every(z => this.cache.has(z.id));
    }
    getDiagnostics() {
        const byRole = {};
        for (const role of roles) {
            const loaded = this.zones.filter(z => z.role === role && this.cache.has(z.id)).length;
            byRole[role] = {loaded,ready:this.isRoleReady(role)};
        }
        return {generation:this.generation,maxDecodedBytes:this.maxBytes,requested:this.requested,loaded:this.cache.size,
            failed:this.errors.length,skipped:this.skipped,evictions:this.evictions,invalidRoles:[...this.failed],
            readyRoles:roles.filter(r => byRole[r].ready),byRole,bytes:this.bytes,pcmBytes:this.pcmBytes,
            errors:[...this.errors],inFlight:this.jobs.size,engine:this.engine};
    }
    setEngine(engine) {
        if (!this.disposed && ['sample','synth'].includes(engine)) this.engine = engine;
        return this.engine;
    }
    getEngine() { return this.engine; }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this._reset();
        this.listeners.clear();
        this.ctx = null;
    }
}

export class BgmSampler extends BgmSampleBank {
    inspectVoiceZone(role,midi,articulation,options={}) {
        const note = {...options.note,strictSample:true};
        const zone = !this.disposed && !this.failed.has(role) && foldVoiceMidi(role,midi)===midi &&
            selectZone(this.zones,role,midi,articulation,{quality:this.quality,...options,note});
        if (!zone) return {valid:false,resident:false,generation:this.generation};
        const item = this.cache.get(zone.id);
        const playbackRate = zoneRate(zone,midi);
        const durationAvailableSec = zone.loop ? Infinity :
            ((item?.buffer.duration ?? zone.frames/zone.sampleRate)-zone.leadMs/1000)/playbackRate;
        const gate = options.gateSec ?? options.durationSec ?? 0;
        return {valid:durationAvailableSec >= gate+sampleTailSec(zone,note,this.quality)+.015,
            resident:!!item,zoneId:zone.id,articulation:zone.articulation,rootMidi:zone.rootMidi,
            playbackRate,loop:zone.loop,durationAvailableSec,generation:this.generation};
    }
    canPlayScore(notes,options={}) {
        return notes.every(note=>{
            const z = this.inspectVoiceZone(note.role,note.midi,note.articulation,
                {...options,note,durationSec:note.durationSec ?? options.durationSec});
            return z.valid && z.resident;
        });
    }

    getVoiceBuffer(role,midi,articulation,options = {}) {
        if (this.disposed || this.engine !== 'sample' || this.failed.has(role)) return null;
        const folded = foldVoiceMidi(role,midi);
        if (!Number.isFinite(folded)) return null;
        const z = selectZone(this.zones,role,folded,articulation,{quality:this.quality,...options});
        if (!z) {
            // Only report duration when a matching zone actually exists.
            // This unbounded check does not request or pin a sample.
            if (options.miss && selectZone(this.zones,role,folded,articulation,{...options,gateSec:null}))
                options.miss.reason = 'length underrun';
            return null;
        }
        const item = this.cache.get(z.id);
        if (!item) {
            // Only enqueue misses; never block the transport on IO.
            this._queue(z,this.generation,-1);
            return null;
        }
        this.cache.delete(z.id);
        this.cache.set(z.id,item);
        const playbackRate = zoneRate(z,folded);
        return {...z,midi:folded,buffer:item.buffer,playbackRate,generation:this.generation,source:'sample',
            pin() { item.pins++; }, unpin() { item.pins--; }};
    }
}

export function createBgmSampler(ctx,options) { return new BgmSampler(ctx,options); }
