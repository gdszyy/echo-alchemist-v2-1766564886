import { resolveBgmProfile } from './bgm_profiles.js';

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
    cancelWarning(item) {
        if (this.pending.get(item.beat)===item) this.pending.delete(item.beat);
    }
    getOccupiedWindow(fromBeat,toBeat) {
        const events = [...this.pending.values()].filter(t=>t.beat>=fromBeat && t.beat-t.lead<=toBeat);
        if (this.active && this.active.end>=fromBeat && this.active.beat<=toBeat) events.push(this.active);
        return events;
    }
    getLandingAt(beat) { return this.pending.get(beat) ?? null; }
    commitBoundary({ beat, when, late = false }, director) {
        this.closing = false;
        if (this.active && beat >= this.active.end) this.active = null;
        const target = this.pending.get(beat)?.options.targetBossProfile;
        if (target && !this.pending.get(beat)?.bridgeOwned && (late || !director.veil)) director.onBoss?.(target, { beat, when });
        const period = 60 / this.transport.getPosition(when).bpm;
        for (const [boundary, t] of this.pending) {
            const left = boundary - beat;
            const warning = t.id === 'fx.bossWarningPreRoll';
            if (t.bridgeOwned && director.bridge.intent?.options.warning===t &&
                !director.bridge.intent.commit && !director.bridge.intent.committed) continue;
            // A missed warning still contributes its planned notes to the ledger.
            if (late && left !== 0 && !warning) continue;
            if (left < 0 || (left === 0 && director.veil)) this.pending.delete(boundary);
            if (left < 0 || left > t.lead || (director.veil && !late)) continue;
            // Sanctuary's score deliberately mutes brass. Give only its warning
            // pickup the destination timbre, without switching the active scene.
            const profile = warning && left > 0 && director.profile.scene === 'sanctuary'
                ? resolveBgmProfile('boss',{bossId:t.options.targetBossProfile}) : director.profile;
            const shared = director.scoreMode==='leitmotif' && !director.profile.hybridSafe;
            const root = shared ? 38 : 69 + 12 * Math.log2(profile.rootHz / 440);
            const play = (role, midi, gain, duration, releaseSec) => {
                const note = {role,midi,gain,velocity:110,id:'transition-'+beat+role,
                    critical:true,transition:true,startBeat:beat,releaseSec};
                if (t.bridgeOwned && director.bridge.intent?.options.warning===t)
                    note.bridgeGeneration=director.bridge.intent.generation;
                if (shared) {
                    note.strictSample=true;
                    if (role==='perc') note.articulation=midi===36?'bassDrum':'rim';
                    if (role==='brass') {
                        note.midi=root+12+(progress>=.75?1:0);
                        note.articulation='legato';
                    }
                }
                const options = {when:late ? this.transport.timeAtBeat(beat) : when,
                    durationSec:duration,profile,destination:this.mix.transition};
                if (late) director.missTransition(note,options);
                else director.playTransition(note,options);
            };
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
                    if (warning) {
                        if (left % 4 === 0) play('choir', root + 19, 0.47, period * 1.5);
                        if (left <= 2) {
                            // Retriggered pickups release into the next subdivision.
                            // Preserve every attack and gate, and the full landing tail.
                            play('perc', 58, 0.36, 0.08, Math.max(.02,period*.25-.08));
                            if (Number.isInteger(left * 2)) play('bass', root, 0.46, period * 0.28, period*.22);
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
            if (late) {
                if (warning) play('perc',36,1,0.13);
                return null;
            }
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
