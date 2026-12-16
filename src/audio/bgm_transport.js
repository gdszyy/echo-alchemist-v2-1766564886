// Audio time is authoritative. Tempo segments join at a beat, never at a JS timer tick.
export const LATE_TOLERANCE_SEC = .002;
const GRIDS = { '1/16': 0.25, '1/8': 0.5, beat: 1, '1bar': 4, '4bar': 16, '8bar': 32, section: 32 };

// The brake is B_end - k*(length-x)^2. Integrate 60/B analytically
// around its vertex, with the matching inverse for the audio clock.
function brakeIntegral(s, z) {
    const k = s.slope / (2*s.length);
    const angle = z*Math.sqrt(Math.abs(k)/s.target);
    return (k>0 ? Math.atanh(angle) : Math.atan(angle))/Math.sqrt(s.target*Math.abs(k));
}
function segmentTime(s,x) {
    if (x<=0 || !s.curve) return x*60/s.bpm;
    if (s.curve==='brake') return 60*(brakeIntegral(s,s.length)-brakeIntegral(s,s.length-x));
    const angle = Math.PI*x/(2*s.length);
    return 120*s.length/(Math.PI*Math.sqrt(s.bpm*s.target))*
        Math.atan2(Math.sqrt(s.target)*Math.sin(angle),Math.sqrt(s.bpm)*Math.cos(angle));
}
function segmentBeat(s,dt) {
    if (dt<=0 || !s.curve) return dt*s.bpm/60;
    if (s.curve==='brake') {
        const k = s.slope/(2*s.length);
        const angle = (brakeIntegral(s,s.length)-dt/60)*Math.sqrt(s.target*Math.abs(k));
        return s.length-(k>0 ? Math.tanh(angle) : Math.tan(angle))*Math.sqrt(s.target/Math.abs(k));
    }
    const angle = Math.PI*Math.sqrt(s.bpm*s.target)*dt/(120*s.length);
    return 2*s.length/Math.PI*Math.atan2(Math.sqrt(s.bpm)*Math.sin(angle),Math.sqrt(s.target)*Math.cos(angle));
}

export class BgmTransport {
    constructor(ctx, options = {}) {
        this.ctx = ctx;
        this.scheduleAheadSec = options.scheduleAheadSec ?? 0.12;
        this.schedulerIntervalMs = options.schedulerIntervalMs ?? 25;
        this.segments = [{ time: ctx.currentTime, beat: 0, bpm: options.bpm ?? 96 }];
        this.queue = new Map();
        this.generation = 0;
        this.onSlot = options.onSlot;
        this.lateSlots = this.duplicateSlots = 0;
        this.nextSlot = 0;
        this.running = false;
    }

    start({ atTime = this.ctx.currentTime + 0.08, startBeat = 0, manual = false } = {}) {
        if (this.disposed || this.running) return;
        this.segments = [{ time: atTime, beat: startBeat, bpm: this.getPosition().bpm }];
        this.nextSlot = Math.ceil(startBeat * 4);
        this.lastSlot = this.nextSlot - 1;
        this.running = true;
        this.generation++;
        if (!manual) {
            this.timer = setInterval(() => this.pump(), this.schedulerIntervalMs);
            this.timer.unref?.();
            this.pump();
        }
    }

    timeAtBeat(beat) {
        const seg = this.segments.findLast((s) => s.beat <= beat) ?? this.segments[0];
        return seg.time + segmentTime(seg,beat-seg.beat);
    }

    beatAtTime(time) {
        const seg = this.segments.findLast((s) => s.time <= time) ?? this.segments[0];
        return seg.beat + segmentBeat(seg,time-seg.time);
    }

    tempoAtBeat(beat) {
        const s = this.segments.findLast(seg=>seg.beat<=beat) ?? this.segments[0];
        const x = beat-s.beat;
        if (x<=0 || !s.curve) return s.bpm;
        if (s.curve==='brake') return s.bpm+s.slope*x*(1-x/(2*s.length));
        return s.bpm+(s.target-s.bpm)*(1-Math.cos(Math.PI*x/s.length))/2;
    }
    slopeAtBeat(beat) {
        const s = this.segments.findLast(seg=>seg.beat<=beat);
        if (!s?.curve) return 0;
        const u = (beat-s.beat)/s.length;
        return s.curve==='brake' ? s.slope*(1-u) : (s.target-s.bpm)*Math.PI*Math.sin(Math.PI*u)/(2*s.length);
    }
    durationBetweenBeats(start,end) { return this.timeAtBeat(end)-this.timeAtBeat(start); }
    getTempoSegments() {
        return this.segments.map((s,i)=>({...s,endBeat:this.segments[i+1]?.beat ?? null}));
    }

    getPosition(audioTime = this.ctx.currentTime) {
        const beat = Math.max(0, this.beatAtTime(audioTime));
        const absoluteSlot = Math.floor(beat * 4 + 1e-8);
        const bpm = this.tempoAtBeat(beat);
        return {
            audioTime,
            beat,
            bar: Math.floor(absoluteSlot / 16),
            beatInBar: beat % 4,
            slot16: absoluteSlot % 16,
            absoluteSlot,
            bpm,
            generation: this.generation,
        };
    }

    quantize(grid = '1/16', afterTime = this.ctx.currentTime + 0.008) {
        const step = GRIDS[grid] ?? 0.25;
        const beat = Math.ceil(Math.max(this.nextSlot / 4, this.beatAtTime(afterTime)) / step - 1e-9) * step;
        return { beat, when: this.timeAtBeat(beat), absoluteSlot: Math.round(4 * beat) };
    }

    setTempoAtBeat(bpm, beat) {
        if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240 || !Number.isFinite(beat)) return;
        const time = this.timeAtBeat(beat);
        this.segments = this.segments.filter((s) => s.beat < beat);
        this.segments.push({ beat, time, bpm });
    }

    _curve(beat,target,length,curve,generation,slope=0) {
        const time = this.timeAtBeat(beat);
        const bpm = this.tempoAtBeat(beat);
        this.segments = this.segments.filter(s=>s.beat<beat);
        const segment = {beat,time,bpm,target,length,curve,generation,slope};
        this.segments.push(segment,{beat:beat+length,time:time+segmentTime(segment,length),bpm:target,generation});
        return beat+length;
    }
    cancelTempoAfter(beat,generation) {
        if (generation!=null && this.segments.at(-1).generation!==generation) return false;
        this.setTempoAtBeat(this.tempoAtBeat(beat),beat);
        return true;
    }
    retargetTempo(target,{startBeat=this.nextSlot/4,generation,curve='cosine'}={}) {
        if (!Number.isFinite(target) || target<40 || target>240 || !Number.isFinite(startBeat) || curve!=='cosine')
            throw new RangeError('Invalid tempo plan');
        const fromBpm = this.tempoAtBeat(startBeat);
        const s = this.segments.findLast(seg=>seg.beat<=startBeat);
        const v = this.slopeAtBeat(startBeat);
        let beat = startBeat;
        if (s?.curve==='brake') beat = s.beat+s.length;
        else if (Math.abs(v)>1e-10) {
            const length = Math.min(2,s.beat+s.length-startBeat);
            beat = this._curve(beat,fromBpm+v*length/2,length,'brake',generation,v);
        }
        const delta = Math.abs(target-this.tempoAtBeat(beat));
        if (delta<1e-10) this.setTempoAtBeat(target,beat);
        else beat = this._curve(beat,target,delta<=16?4:delta<=30?6:8,curve,generation);
        this.segments.at(-1).generation = generation;
        return {generation,startBeat,endBeat:beat,fromBpm,targetBpm:target,curve};
    }
    glideTempo(bpm, durationBeats = 4, {curve='legacyLinear',startBeat=this.nextSlot/4,generation}={}) {
        const start = startBeat;
        if (curve==='cosine') {
            if (!(durationBeats>0) || !Number.isFinite(bpm) || bpm<40 || bpm>240) throw new RangeError('Invalid glide');
            return this._curve(start,bpm,durationBeats,curve,generation);
        }
        const from = this.getPosition(this.timeAtBeat(start)).bpm;
        const slots = Math.max(1, Math.round(durationBeats * 4));
        for (let i = 0; i <= slots; i++) this.setTempoAtBeat(from + ((bpm - from) * i) / slots, start + i / 4);
    }

    schedule(event, boundary) {
        if (this.disposed || this.queue.has(event.id)) return null;
        const slot = Math.round(boundary.beat * 4);
        if (slot < this.nextSlot || !Number.isSafeInteger(slot)) return null;
        const item = { ...event, slot, generation: this.generation };
        this.queue.set(event.id, item);
        return { id: event.id, beat: slot / 4, cancel: () => this.cancel(event.id) };
    }

    cancel(id) {
        return this.queue.delete(id);
    }

    pump() {
        if (!this.running || this.ctx.state === 'suspended' || this.ctx.state === 'closed') return;
        const now = this.ctx.currentTime;
        this.onTick?.(now);
        // Keep the active segment plus future changes. A long match need not
        // search through prior ramps on every timer wakeup.
        const active = this.segments.findLastIndex((s) => s.time <= now);
        if (active > 64) this.segments.splice(0, active - 1);
        if (this.timeAtBeat(this.nextSlot / 4) < now - LATE_TOLERANCE_SEC) {
            // Re-evaluate tempo after every missed commit. Recover ordinary
            // score slots with 8 ms for early attacks, but preserve on-grid
            // transition cues within the same tolerance as queued effects.
            while (this.running) {
                const beat = this.nextSlot / 4;
                const when = this.timeAtBeat(beat);
                if (when >= now + .008 || (when >= now - LATE_TOLERANCE_SEC && this.hasGridCue?.(beat))) break;
                const slot = this.nextSlot++;
                this.lateSlots++;
                this._dispatchEvents(slot, now, true);
                if (this.running) this.onMissedSlot?.(slot, now);
            }
        }
        while (this.running && this.timeAtBeat(this.nextSlot / 4) < now + this.scheduleAheadSec) this.dispatch();
    }

    dispatch() {
        const slot = this.nextSlot++;
        if (slot <= this.lastSlot) {
            this.duplicateSlots++;
            return;
        }
        this.lastSlot = slot;
        const when = this.timeAtBeat(slot / 4);
        this._dispatchEvents(slot, when, false);
        if (this.running) this.onSlot?.(slot, when);
    }

    _dispatchEvents(slot, when, late) {
        for (const event of this.queue.values()) {
            if (event.slot !== slot) continue;
            this.cancel(event.id);
            if (event.generation !== this.generation || (late && event.kind !== 'commit')) continue;
            event.callback(when, slot / 4);
        }
    }

    stop() {
        this.running = false;
        clearInterval(this.timer);
        this.timer = null;
        this.queue.clear();
    }
    dispose() {
        this.stop();
        this.disposed = true;
        this.onSlot = this.onTick = this.onMissedSlot = this.hasGridCue = null;
    }
}
