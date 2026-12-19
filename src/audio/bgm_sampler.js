import { normalizeInstruments, safeFiniteNumber as numeric, SAMPLE_COUNTS, SAMPLE_COUNTS_V2, validHash } from './audio_pack_manifest.js';
import {getDrumKit, getSampleLoadPlan, pcmLayout, selectDrumVariant} from './bgm_drum_kit.js';
import { VOICE_RECIPES } from './bgm_voice_recipes.js';
import { BgmPhrasePlanner } from './bgm_phrase.js';
import { resolveBgmProfile } from './bgm_profiles.js';

const roles = Object.keys(SAMPLE_COUNTS);
const articulations = {
    bass:['sustain','spiccato'], cello:['sustain','spiccato'], strings:['sustain','spiccato'],
    brass:['sustain','staccato'], choir:['vowel','organ'], pluck:['pluck'], bell:['tubular','hand'],
    perc:Object.keys(getDrumKit(2)),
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

function zoneRecord(raw, directory, version) {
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
        const drum = getDrumKit(version)[articulation];
        if (!drum || raw.rootMidi !== null || z.keyHi !== z.keyLo || z.maxTranspose !== 0 ||
            drum.midi !== z.keyLo || id !== 'perc_'+articulation+'_0'+z.keyLo+'_v'+z.variant) return null;
        if (version===2 && (raw.playbackMode!=='oneShot' || (raw.chokeGroup ?? null)!==drum.chokeGroup ||
            raw.kitGroup!==(drum.chokeGroup ? 'hat' : articulation) ||
            z.frames < drum.minSec*z.sampleRate-1 || z.frames > drum.maxSec*z.sampleRate+1)) return null;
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

function selectZone(zones, role, midi, articulation, options = {}) {
    const {note = {}, durationSec, gateSec = durationSec, quality, profile, packVersion = 1} = options;
    // The lookup key, not the unrounded tuning pitch, selects a keyboard split.
    const key = Math.round(midi);
    const fits = z => z.loop || gateSec == null ||
        gateSec+sampleTailSec(z,note,quality) <= (z.frames/z.sampleRate-z.leadMs/1000)/zoneRate(z,midi);
    if (role === 'perc') {
        if (!packVersion) return;
        // The old groove's MIDI 36 "kick" is an orchestral pulse, not
        // the new kick on key 37. Preserve the score's original instrument.
        let kind = key===36 && articulation==='kick' && note.textureId==='warDrum' ? null : articulation;
        if (packVersion===2 && note.strictSample && Object.hasOwn(getDrumKit(2),kind) &&
            getDrumKit(2)[kind].midi!==key) return;
        if (!Object.hasOwn(getDrumKit(packVersion),kind)) {
            const trigger = packVersion===2 && !kind && Object.entries(getDrumKit(2)).find(([,d])=>d.midi===key);
            if (trigger && ![36,58,72].includes(key)) kind = trigger[0];
            else if (key <= 45) kind = profile?.scene === 'boss_rage' ? 'timpani' : 'bassDrum';
            else if (packVersion===2 && note.transition && note.releaseSec!=null) kind = 'rim';
            else if (note.critical) kind = key >= 70 ? 'crash' : 'gong';
            else if (note.textureId === 'metalSync') kind = 'anvil';
            else kind = key >= 70 ? 'cymbal' : key >= 64 ? 'frameDrum' : 'rim';
        }
        const variant = selectDrumVariant({...note,articulation:kind},{...options,packVersion});
        return zones.find(z => z.articulation === kind && z.variant === variant &&
            (z.playbackMode === 'oneShot' || fits(z)));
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

function coversRange(role, zones, version) {
    if (role === 'perc') return Object.keys(getDrumKit(version)).every(kind =>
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
function limiter(cap, available = () => Infinity) {
    const queue = [];
    let active = 0, reserved = 0;
    function pump() {
        while (active < cap && queue.length) {
            const job = queue[0];
            if (reserved + job.bytes > available()) {
                if (active) return;
                queue.shift();
                job.reject(new Error('PCM budget'));
                continue;
            }
            queue.shift();
            reserved += job.bytes;
            active++;
            Promise.resolve().then(job.task).then(job.resolve,job.reject).finally(() => {
                active--;
                reserved -= job.bytes;
                pump();
            });
        }
    }
    return (task, priority, bytes = 0) => new Promise((resolve,reject) => {
        queue.push({task,priority,bytes,resolve,reject});
        queue.sort((a,b) => a.priority-b.priority);
        pump();
    });
}

async function digest(data) {
    const hash = await globalThis.crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
}

// Fuse the mono fold and centered low-pass decimation. No intermediate
// full-rate mono buffer, latency or change to the loop times in seconds.
function convertPcm(ctx,buffer,{channels,length,stride}) {
    const output = ctx.createBuffer(channels,length,buffer.sampleRate/stride);
    const offsets = [], weights = [];
    let dc = 1/stride;
    for (let k=1;k<8*stride;k++) {
        if (k%stride===0) continue;
        const w = Math.sin(Math.PI*k/stride)/(Math.PI*k)*(.54+.46*Math.cos(Math.PI*k/(8*stride)));
        offsets.push(k);
        weights.push(w);
        dc += 2*w;
    }
    for (let ch=0;ch<buffer.numberOfChannels;ch++) {
        const input = buffer.getChannelData(ch);
        const out = output.getChannelData(ch%channels);
        const scale = channels/buffer.numberOfChannels/dc;
        if (stride===1) {
            for (let i=0;i<out.length;i++) out[i] += input[i]*scale;
            continue;
        }
        for (let i=0;i<out.length;i++) {
            const center = i*stride;
            let sum = input[center]/stride;
            for (let j=0;j<weights.length;j++) {
                const k = offsets[j];
                sum += weights[j]*((input[center-k] ?? 0)+(input[center+k] ?? 0));
            }
            out[i] += sum*scale;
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
        this.decodeSlot = limiter(Math.max(1,Math.min(2,decodeConcurrency|0)),()=>this.maxBytes-this.pcmBytes);
        this.inFlightDecodedBytes = this.conversionScratchBytes = 0;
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
        this.plan = null;
        this.packVersion = null;
        this.verified = new Set();
        this.peakManagedPcmBytes = this.inFlightDecodedBytes;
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
                    if (this.packVersion===1) this._setPlan(full);
                }
                // Keep the same pinned entries and LRU order. Only fetch
                // missing roots, e.g. a Low bank promoted to full audition.
                const missing = current.full ? this.zones.filter(z=>!this.verified.has(z.id)) :
                    this.workingSet.filter(z => !this.cache.has(z.id));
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
                if (file.packHash !== spec.packHash || numeric(file.version) !== spec.version ||
                    numeric(file.audioBytes) !== spec.audioBytes || numeric(file.fileCount) !== spec.fileCount)
                    throw new Error('version');
            }
            this.packVersion = spec.version;
            const counts = spec.version===2 ? SAMPLE_COUNTS_V2 : SAMPLE_COUNTS;
            if (!Array.isArray(index.zones)) throw new Error('missing zones');
            const ids = new Set();
            for (const raw of index.zones) {
                const z = zoneRecord(raw,directory,spec.version);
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
                const badCount = list.length !== counts[role] ||
                    [spec,entry,index].some(file => numeric(file.roles?.[role]) !== counts[role]);
                if (badCount || badSpacing || !coversRange(role,list,spec.version)) {
                    this.failed.add(role);
                    this.errors.push({role,reason:badCount ? 'zone count' : badSpacing ? 'root spacing' : 'key coverage'});
                }
            }
            this._setPlan(full);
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
            // At high device rates a stereo Gong can be larger than the final
            // free space. Verify those long files while the cache is still small.
            if (this.ctx.sampleRate>48000) {
                const spare = this.maxBytes-this.plan.estimatedPcmBytes;
                const long = (full ? this.zones : this.workingSet).filter(z=>
                    this._decodeCost(z,this.ctx.sampleRate).raw>spare);
                await this._preload(long,1);
                this._check(gen);
            }
            for (const [priority,scene] of ['sanctuary','combat','boss'].entries()) {
                await this.preloadScene(scene,{priority:priority+1});
                this._check(gen);
            }
            if (full && this.verified.size < this.zones.length) await this.preloadRoles(roles);
        } catch (error) {
            if (gen === this.generation) this.errors.push({reason:error.message});
        }
        return gen === this.generation ? this._notify() : {stale:true};
    }
    _setPlan(full) {
        this.tier = this.maxBytes<=28*2**20 ? 'low' : this.maxBytes<=48*2**20 ? 'medium' : this.quality;
        this.plan = getSampleLoadPlan({packVersion:this.packVersion,quality:this.tier,full,
            zones:this.zones,sampleRate:this.ctx.sampleRate ?? 44100});
        this.workingSet = this.zones.filter(z => !this.plan.optionalZoneIds.includes(z.id));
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
    _decodeCost(z,rate) {
        const frames = Math.ceil(z.frames*rate/z.sampleRate)+2;
        const raw = frames*z.channels*4;
        const layout = pcmLayout(z,this.tier,rate,frames);
        const scratch = layout.bytes===raw || this.plan.optionalZoneIds.includes(z.id) ? 0 : layout.bytes;
        return {raw,scratch};
    }
    _queue(z,gen,priority) {
        if (this.failed.has(z.role) || this.verified.has(z.id)) return;
        if (this.jobs.has(z.id)) return this.jobs.get(z.id);
        this.requested++;
        const job = this._read(z.url,z.sha256,gen,priority,z.bytes)
            .then(data => {
                this._check(gen);
                let decoder = this.ctx;
                let cost = this._decodeCost(z,decoder.sampleRate ?? 44100);
                // A later full scan may start with every performance zone pinned.
                // Bound verification-only decoding to the output format in that case.
                if (decoder.sampleRate>48000 && this.plan.optionalZoneIds.includes(z.id) &&
                    this.pcmBytes+cost.raw>this.maxBytes && globalThis.OfflineAudioContext) {
                    decoder = new OfflineAudioContext(1,1,48000);
                    cost = this._decodeCost(z,decoder.sampleRate);
                }
                return this.decodeSlot(()=>this._decode(z,data,gen,cost.raw,decoder),priority,cost.raw+cost.scratch);
            })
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
    _checkMemory() {
        const total = this.pcmBytes + this.inFlightDecodedBytes + this.conversionScratchBytes;
        if (total > this.maxBytes) throw new Error('PCM budget');
        this.peakManagedPcmBytes = Math.max(this.peakManagedPcmBytes,total);
    }
    async _decode(z,data,gen,raw,decoder) {
        this._check(gen);
        this.inFlightDecodedBytes += raw;
        try {
            this._checkMemory();
            const buffer = await decoder.decodeAudioData(data);
            this._check(gen);
            if (!Number.isSafeInteger(buffer?.length) || buffer.length<=0 || buffer.numberOfChannels !== z.channels ||
                !Number.isFinite(buffer.sampleRate) || buffer.sampleRate<=0 ||
                !Number.isFinite(buffer.duration) || buffer.duration<=0 ||
                Math.abs(buffer.duration-z.frames/z.sampleRate)>0.015 || z.loopEnd > buffer.duration)
                throw new Error('decoded dimensions');
            // Vorbis may trim one 128-frame short block at EOF. Allow resampling
            // rounding on that short side only, never on loops or extra frames.
            const missing = z.frames*buffer.sampleRate/z.sampleRate - buffer.length;
            const maxMissing = z.loop ? 2 : Math.ceil(128*buffer.sampleRate/z.sampleRate)+4;
            if (missing < -2 || missing > maxMissing) throw new Error('decoded dimensions');
            if (this.failed.has(z.role)) return;
            const actual = buffer.length*buffer.numberOfChannels*4;
            this.inFlightDecodedBytes += actual-raw;
            raw = actual;
            this._checkMemory();
            // A full audition scan validates omitted variants, but never
            // displaces playable roots or pins to keep archival PCM resident.
            if (!this.plan.optionalZoneIds.includes(z.id)) this._insert(z,buffer);
            this.verified.add(z.id);
        } finally {
            this.inFlightDecodedBytes -= raw;
            this.conversionScratchBytes = 0;
        }
    }
    _insert(z,buffer) {
        const layout = pcmLayout(z,this.tier,buffer.sampleRate,buffer.length);
        if (layout.channels!==buffer.numberOfChannels || layout.stride!==1) {
            this.conversionScratchBytes = layout.bytes;
            this._checkMemory();
            buffer = convertPcm(this.ctx,buffer,layout);
        }
        const size = buffer.length*buffer.numberOfChannels*4;
        if (size!==layout.bytes) throw new Error('conversion dimensions');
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
        const declaredCount = this.plan?.declaredCount ?? 0;
        const residentTarget = this.plan?.residentTarget ?? 0;
        return {generation:this.generation,maxDecodedBytes:this.maxBytes,requested:this.requested,loaded:this.cache.size,
            packVersion:this.packVersion,declaredCount,residentTarget,residentCount:this.cache.size,
            verifiedCount:this.verified.size,qualityOmissions:this.plan?.optionalZoneIds.length ?? 0,
            readyForPerformance:this.cache.size===residentTarget && roles.every(r=>byRole[r].ready),
            fullScanVerified:declaredCount>0 && this.verified.size===declaredCount && !this.errors.length,
            inFlightDecodedBytes:this.inFlightDecodedBytes,conversionScratchBytes:this.conversionScratchBytes,
            peakManagedPcmBytes:this.peakManagedPcmBytes,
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
            selectZone(this.zones,role,midi,articulation,{...options,quality:this.tier,packVersion:this.packVersion,note});
        if (!zone) return {valid:false,resident:false,generation:this.generation};
        const item = this.cache.get(zone.id);
        const playbackRate = zoneRate(zone,midi);
        const durationAvailableSec = zone.loop ? Infinity :
            ((item?.buffer.duration ?? zone.frames/zone.sampleRate)-zone.leadMs/1000)/playbackRate;
        const gate = options.gateSec ?? options.durationSec ?? 0;
        const natural = role==='perc' && zone.playbackMode==='oneShot';
        return {valid:natural || durationAvailableSec >= gate+sampleTailSec(zone,note,this.quality)+.015,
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
        const lookup = {...options,quality:this.tier,packVersion:this.packVersion};
        const z = selectZone(this.zones,role,folded,articulation,lookup);
        if (!z) {
            // Only report duration when a matching zone actually exists.
            // This unbounded check does not request or pin a sample.
            if (options.miss && selectZone(this.zones,role,folded,articulation,{...lookup,gateSec:null}))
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
        const qualityVariant = this.plan.variantsByArticulation[z.articulation]?.length===1 ? 1 : null;
        return {...z,midi:folded,buffer:item.buffer,playbackRate,generation:this.generation,source:'sample',qualityVariant,
            pin() { item.pins++; }, unpin() { item.pins--; }};
    }
}

export function createBgmSampler(ctx,options) { return new BgmSampler(ctx,options); }
