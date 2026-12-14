function template(grid, lead, tail, priority) {
    return { grid, lead, priority, opensNewMelody: false, tailBudget: { maxBeats: tail, sendOnly: true } };
}
export const BGM_TRANSITIONS = {
    'fx.1barPickup': template(16, 2, 0.5, 2),
    'fx.2barDrumFill': template(32, 8, 1, 4),
    'fx.4barRiser': template(16, 16, 1, 6),
    'fx.8barBuild': template(32, 32, 2, 7),
    'fx.dropTrigger': template(4, 0.5, 2, 10),
    'fx.roomClearTail': template(32, 1, 4, 9),
    'fx.bossWarningPreRoll': template(16, 16, 2, 9),
};
export class BgmTransitionScheduler {
    constructor(transport, mix, voices) {
        this.transport = transport;
        this.mix = mix;
        this.voices = voices;
        this.pending = new Map();
        this.history = [];
    }
    request(id, options = {}) {
        const spec = BGM_TRANSITIONS[id];
        if (!spec || this.disposed) return null;
        const lead = id === 'fx.bossWarningPreRoll' && options.preRollBars === 8 ? 32 : spec.lead;
        const first = this.transport.quantize('1/16').beat;
        const earliest = first + (id === 'fx.dropTrigger' ? 0 : lead);
        const beat = Math.ceil(earliest / spec.grid) * spec.grid;
        const existing = this.pending.get(beat);
        if (existing && existing.priority >= spec.priority) return null;
        const item = { ...spec, lead, beat, id, options };
        this.pending.set(beat, item);
        return item;
    }
    commitBoundary({ beat, when, late = false }, director) {
        this.closing = false;
        if (this.active && beat >= this.active.end) this.active = null;
        const target = this.pending.get(beat)?.options.targetBossProfile;
        if (target && (late || !director.veil)) director.onBoss?.(target, { beat, when });
        const p = director.profile;
        const root = 69 + 12 * Math.log2(p.rootHz / 440);
        const period = 60 / this.transport.getPosition(when).bpm;
        const play = (role, midi, gain, duration) =>
            this.voices.scheduleNote(
                {
                    role,
                    midi,
                    gain,
                    velocity: 110,
                    id: 'transition-' + beat + role,
                    critical: true,
                },
                { when, durationSec: duration, profile: p, destination: this.mix.transition }
            );
        for (const [boundary, t] of this.pending) {
            const left = boundary - beat;
            // On recovery, commit only the missed landing. No pickup, impact or stale tail.
            if (late && left !== 0) continue;
            if (left < 0 || (left === 0 && director.veil)) this.pending.delete(boundary);
            if (left < 0 || left > t.lead || (director.veil && !late)) continue;
            const progress = 1 - left / t.lead;
            if (left > 0) {
                if (t.id === 'fx.4barRiser' && left === t.lead) {
                    this.history.push({ id: t.id, beat, when, end: boundary });
                    if (this.history.length > 32) this.history.shift();
                }
                if (t.id === 'fx.roomClearTail' || t.id === 'fx.dropTrigger') {
                    if (t.id === 'fx.roomClearTail') this.closing = true;
                    if (left === t.lead)
                        this.mix.motion.gain.setTargetAtTime(t.lead === 1 ? 0.6 : 0.707, when, 0.04);
                } else if (t.id === 'fx.1barPickup') play('bass', root, 0.38, 0.08);
                else if (t.id === 'fx.2barDrumFill') {
                    if (left < 2 || Number.isInteger(left * 2)) play('perc', 58, 0.2 + progress * 0.3, 0.07);
                } else {
                    if (t.id === 'fx.8barBuild') director.level = 2 + Math.floor(progress * 4);
                    if (Number.isInteger(left))
                        play('brass', root + 12 + progress, 0.15 + progress * 0.4, period * 0.8);
                    if (t.id === 'fx.bossWarningPreRoll') {
                        if (left % 4 === 0) play('choir', root + 19, 0.47, period * 1.5);
                        if (left <= 2) {
                            play('perc', 58, 0.36, 0.08);
                            if (Number.isInteger(left * 2)) play('bass', root, 0.46, period * 0.28);
                        }
                    }
                }
                continue;
            }
            this.pending.delete(boundary);
            const room = t.id === 'fx.roomClearTail';
            const drop = t.id === 'fx.dropTrigger' || t.options.landDrop;
            if (drop) {
                director.level = 5;
                director.holdUntil = beat + 8;
                if (!late) director.guard.observe({ type: 'drop', priority: 100, when });
            }
            if (room) {
                director.setIntensityLevel(2, { immediate: true });
                if (!late) play('choir', root + 19, 0.68, 0.16);
            }
            this.mix.motion.gain.setTargetAtTime(1, when, 0.06);
            if (late) return null;
            play('perc', 36, 1, 0.13);
            const end = beat + (drop ? 2 : t.tailBudget.maxBeats);
            const stop = this.transport.timeAtBeat(end);
            const dry = this.mix.transitionDry.gain;
            dry.cancelScheduledValues(when);
            dry.setValueAtTime(0.85, when);
            dry.linearRampToValueAtTime(0, when + period * 0.5);
            dry.setValueAtTime(0.85, stop);
            const send = this.mix.transitionSend.gain;
            const wet = this.mix.transitionReturn.gain;
            send.cancelScheduledValues(when);
            send.setValueAtTime(room ? 0.8 : 0.5, when);
            send.linearRampToValueAtTime(0, Math.min(stop, when + period * 0.5));
            wet.cancelScheduledValues(when);
            wet.setValueAtTime(1, when);
            wet.exponentialRampToValueAtTime(0.0001, stop - 0.001);
            wet.setValueAtTime(0, stop);
            this.active = { id: drop ? 'fx.dropTrigger' : t.id, beat, when, end, stop };
            this.history.push(this.active);
            if (this.history.length > 32) this.history.shift();
            return this.active;
        }
        return null;
    }
    cancelPending() {
        const count = this.pending.size;
        this.pending.clear();
        this.active = null;
        return count;
    }
    dispose() {
        this.cancelPending();
        this.disposed = true;
    }
}
