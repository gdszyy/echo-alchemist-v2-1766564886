// Audio time is authoritative. Tempo segments join at a beat, never at a JS timer tick.
const GRIDS = { '1/16': 0.25, '1/8': 0.5, beat: 1, '1bar': 4, '4bar': 16, '8bar': 32, section: 32 };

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
        return seg.time + ((beat - seg.beat) * 60) / seg.bpm;
    }

    beatAtTime(time) {
        const seg = this.segments.findLast((s) => s.time <= time) ?? this.segments[0];
        return seg.beat + ((time - seg.time) * seg.bpm) / 60;
    }

    getPosition(audioTime = this.ctx.currentTime) {
        const beat = Math.max(0, this.beatAtTime(audioTime));
        const absoluteSlot = Math.floor(beat * 4 + 1e-8);
        const bpm = (this.segments.findLast((s) => s.time <= audioTime) ?? this.segments[0]).bpm;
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

    glideTempo(bpm, durationBeats = 4) {
        const start = this.nextSlot / 4;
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
        if (this.timeAtBeat(this.nextSlot / 4) < now - 0.008) {
            // Commits can change tempo at the original beat. Re-evaluate the next
            // boundary on that timeline, without replaying any expired notes.
            while (this.running && this.timeAtBeat(this.nextSlot / 4) < now + 0.008) {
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
        this.onSlot = this.onTick = this.onMissedSlot = null;
    }
}
