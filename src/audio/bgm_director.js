import { LAYERS, resolveBgmProfile } from './bgm_profiles.js';
import { BgmTransitionScheduler } from './bgm_transitions.js';
import { BgmTransientGuard } from './bgm_transient_guard.js';
import { BgmPhrasePlanner } from './bgm_phrase.js';

const up = [0.15, 0.32, 0.5, 0.7, 0.88],
    down = [0.09, 0.24, 0.42, 0.61, 0.78];
const clamp = (value) => Math.max(0, Math.min(1, Number(value) || 0));
// Select from the eight original phrases. The lower voices carry the
// functional progression; the ornaments retain the original passing tones.
const families = {
    suspended: [0],
    darkStable: [0, 2, 1, 5, 0, 2, 0, 5],
    pressure: [0, 2, 1, 3, 0, 2, 0, 7],
    bossRitual: [0, 2, 3, 0, 1, 2, 7, 0],
    frenzy: [0, 2, 6, 3, 1, 2, 6, 7],
};
const events = {
    paddleHit: ['1/8', 0.25],
    wallHit: ['1/16', 0.25],
    armorHit: ['1/8', 0.5],
    brickBreak: ['1/16', 0.25, 'pluck'],
    crystalBreak: ['1/8', 0.5, 'bell'],
    poisonBreak: ['1/8', 0.5, 'strings'],
    fireBreak: ['1/8', 0.5, 'brass'],
    comboUp: ['1bar', 2],
    multiBall: ['1bar', 4],
    danger: ['4bar', 4, 'fx.4barRiser'],
    bossWarning: ['4bar', 0, 'fx.bossWarningPreRoll'],
    dropTrigger: ['1bar', 0, 'fx.dropTrigger'],
    roomClear: ['section', 0, 'fx.roomClearTail'],
};

export class BgmDirector {
    constructor({ transport, mix, voices, progression }) {
        Object.assign(this, { transport, mix, voices, progression });
        this.transitions = new BgmTransitionScheduler(transport, mix, voices);
        this.guard = new BgmTransientGuard({ ctx: transport.ctx, mix });
        this.profile = resolveBgmProfile(mix.profile.scene);
        this.level = 1;
        this.target = 1;
        this.base = 0.3;
        this.threat = 0;
        this.veil = false;
        this.changed = 0;
        this.lastStep = 0;
        this.holdUntil = 0;
        this.cooldown = new Map();
        this.counter = 0;
        this.chordRoot = 0;
        this.planner = new BgmPhrasePlanner({ progression });
        this.textureVersion = 2;
        this.listeners = new Set();
        this.muted = new Set();
        this.solo = new Set();
        transport.onTick = (now) => {
            this.guard.update(now);
            mix.guardLevel = this.guard.current;
            mix.collectRoom(now);
        };
        transport.onSlot = (slot, when) => this.slot(slot, when);
        transport.onMissedSlot = (slot, when) => {
            const beat = slot / 4;
            if (this.transitions.pending.has(beat)) {
                this.transitions.commitBoundary({ beat, when, late: true }, this);
            }
        };
    }

    setScene(key, options = {}, when = this.transport.ctx.currentTime) {
        this.sceneOptions = options;
        this.profile = resolveBgmProfile(key, options);
        this.barPlan = null;
        this.planner.reset({ profile:this.profile });
        this.mix.setScene(this.profile, when);
        return this.profile;
    }
    setBossProfile(bossId, options = {}) {
        return this.setScene('boss', { ...options, bossId }).id === bossId;
    }
    setRage(on) {
        this.setScene('boss', { ...this.sceneOptions, rage: on });
    }
    setIntensity(value) {
        this.base = clamp(value);
        const v = Math.max(this.base, this.threat * 0.8);
        let target = this.level;
        while (target < 5 && v >= up[target]) target++;
        while (target > 0 && v < down[target - 1]) target--;
        this.setIntensityLevel(target);
    }
    setIntensityLevel(level, { immediate = false } = {}) {
        const next = Math.max(0, Math.min(5, Math.round(Number(level) || 0)));
        if (next !== this.target || immediate) this.changed = this.transport.getPosition().beat;
        this.target = next;
        if (immediate || !this.transport.running) {
            this.level = next;
            this.lastStep = this.transport.running ? this.changed : 0;
            this.holdUntil = 0;
        }
    }
    setThreat(value) {
        this.threat = clamp(value);
        this.setIntensity(this.base);
    }
    setPlayerDanger(value) {
        this.mix.setDanger(clamp(value));
    }
    pauseVeil(on, when = this.transport.ctx.currentTime) {
        this.veil = !!on;
        this.mix.setVeil(this.veil, when);
    }
    resolveAtBar(bar) {
        const beat = bar * 4;
        if (beat >= this.holdUntil && !this.veil) {
            const rising = this.target > this.level;
            const allowed = rising
                ? beat - this.changed >= 1 && beat - this.lastStep >= 4
                : beat - this.changed >= 8 && beat - this.lastStep >= 8;
            if (this.target !== this.level && allowed) {
                this.level += rising ? 1 : -1;
                this.lastStep = beat;
            }
        }
        return this.getState();
    }

    emit(type, payload = {}) {
        if (this.transport.disposed) return null;
        const mapping = events[type];
        if (type === 'collision') return this.guard.observe(payload);
        if (!mapping) return this.transitions.request(type, payload);
        const [grid, cooldown, role] = mapping;
        const next = this.transport.quantize(grid);
        if (next.beat < (this.cooldown.get(type) ?? -1)) return null;
        this.cooldown.set(type, next.beat + cooldown);
        if (role?.startsWith('fx.')) return this.transitions.request(role, payload);
        if (!role && type !== 'comboUp' && type !== 'multiBall') return this.guard.observe(payload);
        return this.transport.schedule(
            {
                id: payload.id ?? type + '-' + next.beat,
                kind: role ? 'note' : 'commit',
                callback: (when) => {
                    if (this.veil) return;
                    if (!role) this.setIntensityLevel(this.level + 1);
                    else
                        this.voices.scheduleNote(
                            { id: type + next.beat, role, midi: 62 + this.chordRoot, velocity: 86, gain: 0.5 },
                            { when, durationSec: 0.18, profile: this.profile }
                        );
                },
            },
            next
        );
    }

    slot(slot, when) {
        const bar = Math.floor(slot / 16),
            s = slot % 16;
        if (s === 0) this.resolveAtBar(bar);
        const boundary = this.transitions.commitBoundary({ beat: slot / 4, when }, this);
        this.mix.setTextureBalance(this.textureVersion === 2, when);
        if (this.textureVersion === 2) return this._textureSlot(bar, s, when, boundary);
        const p = this.profile;
        const l = this.level;
        const sanctuary = p.scene === 'sanctuary';
        const boss = p.scene.startsWith('boss');
        const family = families[this.emotion()];
        const chord = this.progression[family[bar % family.length]];
        const root = 69 + 12 * Math.log2(p.rootHz / 440) + (p.sig.keyShiftSemis ?? 0);
        this.chordRoot = chord.rootSemis;
        const period = 60 / this.transport.getPosition(when).bpm;
        const accent = 10 ** ((p.dynamics * Math.sin((bar * Math.PI) / 4)) / 20);
        const phrasing = sanctuary ? 10 ** ((0.55 * Math.sin((bar * Math.PI) / 4)) / 20) : 1;
        if (s === 0) this.mix.fx.gain.setTargetAtTime(phrasing, when, 0.18);
        const play = (role, midi, beats, gain, velocity, articulation = 'sustain', offset = 0, fixed = false) => {
            if (!gain || (this.veil && !fixed)) return;
            const id = slot + '-' + role + '-' + midi + '-' + offset;
            this.voices.scheduleNote(
                { role, midi, velocity, gain: gain * accent, articulation, id, fixed },
                { when: when + offset, durationSec: beats * period, profile: p }
            );
        };
        const [low, mid, hit] = p.velocity;
        if (s === 0) {
            this.mix.space.gain.setTargetAtTime((p.send * LAYERS.wet[l]) / 0.2, when, 0.2);
            play('bass', root, 4, LAYERS.drone[l] * (sanctuary ? 0.72 : 1), low, 'legato', 0, true);
            for (let i = 0; i < 3; i++) {
                const interval = this.veil || !l ? [0, 7, 12][i] : chord.chord[i];
                play(
                    'strings',
                    root + [12, 24, 24][i] + interval,
                    3.9,
                    LAYERS.strings[l] * (sanctuary ? 2.1 : 1),
                    mid,
                    'legato',
                    i * 0.009,
                    true
                );
            }
            const third = this.veil || !l ? 7 : chord.chord[1];
            play(
                'choir',
                root + 24 + third,
                3.75,
                LAYERS.choir[l] * (sanctuary ? 2.2 : 1),
                mid,
                'sustain',
                0.013,
                true
            );
        }
        if (this.veil || this.transitions.closing) return;
        if (s === 0 || (s === 8 && l >= 1) || (l >= 4 && s % 4 === 0)) {
            if (!sanctuary && l > 0 && !boundary && (!p.kickHalf || s % 8 === 0))
                play('perc', 36, 0.35, LAYERS.perc[l], hit + 5);
            if (l > 0)
                play(
                    'bass',
                    root + chord.rootSemis,
                    l > 2 ? 0.7 : 1.7,
                    LAYERS.pulse[l] * (sanctuary ? 0.66 : 1),
                    low + 4
                );
        }
        const pattern = p.pattern?.[bar % p.pattern.length] ?? chord.cello;
        if (l >= 2 && pattern[s] != null && (l >= 4 || s % 2 === 0 || s === 3))
            play(
                'cello',
                root + 12 + pattern[s],
                boss ? 0.68 : 0.48,
                LAYERS.bass[l],
                low,
                l >= 3 ? 'shortBow' : 'legato'
            );
        if (s % 4 === 2 || (l >= 3 && s % 4 === 1) || p.sig.harpsichordArp)
            play(
                'pluck',
                root + 12 + chord.arp[s],
                0.46,
                LAYERS.pluck[l] * (sanctuary ? 4.2 : 1),
                mid + (s === 2 ? 9 : 0),
                'pluck'
            );
        if (s === 6 || (s === 14 && (l >= 3 || p.sig.glassBells || p.sig.churchBell)))
            play('bell', root + chord.bell, 1.2, LAYERS.bell[l], mid);
        if (l >= 3 && (s === 4 || s === 12 || (l === 5 && s >= 13)))
            play('perc', 58, 0.21, LAYERS.perc[l] * 0.55, hit);
        if (l >= 4 && s % 8 === 0) {
            play('brass', root + 12 + chord.chord[s === 0 ? 0 : 2], 1.4, LAYERS.brass[l], mid + 10);
            play('strings', root + 36 + chord.chord[1], 1.6, LAYERS.lead[l], mid);
        }
        if (l === 5 && s % 4 === 3)
            play(
                'pluck',
                root + (p.leadNotes?.[bar % p.leadNotes.length] ?? chord.arp[s] + 24),
                0.31,
                LAYERS.lead[l],
                mid + 14,
                'accent'
            );
        const chop = p.sig.chopStep || 4;
        if ((p.sig.vocalChop && s % chop === 2 % chop) || (p.sig.fullChoir && s % 4 === 0)) {
            play('choir', root + 24 + (p.sig.chopDeg ?? p.scale[4]), 0.27, 0.6, mid);
            this.counter++;
        }
    }
    setTextureVersion(version) {
        if (![1,2].includes(version) || this.transport.disposed) return false;
        this.textureVersion = version;
        this.barPlan = null;
        this.planner.reset();
        return true;
    }
    setScoreSeed(scoreSeed) {
        if (!Number.isInteger(scoreSeed) || this.transport.disposed) return false;
        this.planner.reset({ scoreSeed });
        this.barPlan = null;
        return true;
    }
    setTextureSolo(ids) { this.solo = new Set(ids ?? []); }
    setTextureMuted(ids) { this.muted = new Set(ids ?? []); }
    subscribeTexture(listener) {
        if (typeof listener !== 'function') throw new TypeError('Expected a texture listener');
        if (!this.transport.disposed) this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    _publish(type, data) {
        for (const fn of this.listeners) fn({ type, ...data });
    }
    getTextureDiagnostics() {
        const pos = this.planner.getPosition(this.transport.getPosition().bar);
        const active = [...this.voices.active];
        const budget = this.voices.allocator.getDiagnostics();
        const usage = this.voices._usage(this.transport.ctx.currentTime);
        return { ...pos, textureVersion:this.textureVersion, intensityLevel:this.level,
            scoreSeed:this.planner.scoreSeed, performanceSeed:this.voices.seed,
            activeTextureIds:[...new Set(active.map(v => v.textureId).filter(Boolean))],
            activeRecipeIds:[...new Set(active.map(v => v.role))], budget,
            peakOwnedNodes:budget.peak.nodes, activeOscillators:usage.osc, activeBufferSources:usage.buffers,
            lateSlots:this.transport.lateSlots, duplicateSlots:this.transport.duplicateSlots,
            scheduledNotesThisBar:this.scheduled ?? 0, playedNotesThisBar:this.played ?? 0,
            rejectedNotesThisBar:(this.scheduled ?? 0)-(this.played ?? 0) };
    }

    _textureSlot(bar, slot, when, boundary) {
        const profile = this.profile;
        const level = this.level;
        const guardLevel = this.guard.current ?? 0;
        this.mix.guardLevel = guardLevel;
        const occupied = this.transitions.active || [...this.transitions.pending.values()].some(t =>
            t.beat >= bar*4 && t.beat-t.lead < (bar+1)*4);
        if (this.barPlan?.absoluteBar !== bar || this.barPlan.level !== level) {
            const plan = this.planner.planBar({ absoluteBar:bar, profile, level,
                arrangement:profile.hybridSafe ? 'hybridSafe' : 'layered',
                transitionState:{ guardLevel, occupied } });
            this.barPlan = { ...plan, level };
            this.chordRoot = plan.chord.rootSemis;
            this.scheduled = this.played = 0;
            if (this.listeners.size) {
                const notes = plan.notesBySlot.flat();
                if (bar % 4 === 0) this._publish('bgm:phrase', { scene:profile.scene, profileId:profile.id,
                    phraseIndex:plan.phraseIndex, section:plan.section, startBeat:bar*4, scoreSeed:this.planner.scoreSeed });
                this._publish('bgm:variation', { variantId:plan.variantId, harmonyId:plan.chord.name,
                    motifId:profile.id, fillId:notes.some(n => n.fill) ? plan.barInPhrase : null });
                this._publish('bgm:texture', { level, textureIds:[...new Set(notes.map(n => n.textureId))],
                    recipeIds:[...new Set(notes.map(n => n.role))], depthGroups:[...new Set(notes.map(n => n.depth))] });
                this._publish('bgm:depth', this.mix.depth.getDiagnostics());
            }
        }
        const period = 60 / this.transport.getPosition(when).bpm;
        const phase = Math.sin(bar * Math.PI / 4);
        if (slot === 0) {
            this.mix.space.gain.setTargetAtTime(profile.send * LAYERS.wet[level] / 0.2, when, 0.2);
            this.mix.fx.gain.setTargetAtTime(profile.scene === 'sanctuary' ? 10 ** (0.55*phase/20) : 1, when, 0.18);
        }
        for (const note of this.barPlan.notesBySlot[slot]) {
            if (this.muted.has(note.textureId) || (this.solo.size && !this.solo.has(note.textureId))) continue;
            if ((!note.fixed && (this.veil || this.transitions.closing)) || (boundary && note.part === 'kick')) continue;
            if (note.fill && occupied) continue;
            if (guardLevel >= 2 && ['grace','ghost'].includes(note.articulation)) continue;
            if (guardLevel >= 2 && !note.theme && !note.melody && !note.fixed && note.midi >= 74) continue;
            if (guardLevel === 3 && !note.fixed && !note.theme && !note.melody &&
                !['warDrum','stringBed','choirBed','bassPulse','violaInner','celloBow'].includes(note.textureId)) continue;
            if (guardLevel >= 3 && ['microPulse','metalSync'].includes(note.textureId)) continue;
            const limit = Math.min(0.008,period/64);
            let offset = Math.max(-limit, Math.min(limit,note.performanceOffsetSec));
            if (when + offset < this.transport.ctx.currentTime + 0.008) {
                if (note.articulation === 'grace') continue;
                offset = 0;
            }
            const durationSec = note.durationBeats * period;
            const gain = note.gain * 10 ** (profile.dynamics * phase / 20);
            this.scheduled++;
            const voice = this.voices.scheduleNote({ ...note, gain, performanceOffsetSec:offset },
                { when:when+offset, durationSec, profile });
            if (voice) {
                this.played++;
                if (note.articulation === 'chop') this.counter++;
            }
            if (!this.listeners.size) continue;
            this._publish('bgm:note', { ...note, part:voice?.part ?? note.part, gain,
                when:when+offset, offset, duration:durationSec, played:!!voice });
            if (!voice || voice.renderMode !== 'full') this._publish('bgm:budget', {
                quality:this.voices.quality, ...this.voices._usage(when), reserved:this.voices.allocator.tickets.size,
                reason:voice ? null : 'not scheduled', degraded:!!voice });
        }
    }
    emotion() {
        const boss = this.profile.scene.startsWith('boss');
        return this.veil || this.level === 0
            ? 'suspended'
            : boss
              ? this.level >= 4
                  ? 'frenzy'
                  : 'bossRitual'
              : this.level >= 3
                ? 'pressure'
                : 'darkStable';
    }
    getState() {
        const emotionId = this.emotion();
        return {
            profileId: this.profile.id,
            level: this.level,
            targetLevel: this.target,
            emotionId,
            veil: this.veil,
            guard: this.guard.state,
            transition: this.transitions.active?.id ?? null,
        };
    }
    stop() {
        this.barPlan = null;
        this.planner.reset();
        this.scheduled = this.played = 0;
        this.cooldown.clear();
        this.changed = this.lastStep = this.holdUntil = 0;
        if (this.veil) this.pauseVeil(false);
        this.transitions.cancelPending();
        this.guard.reset();
    }
    dispose() {
        this.stop();
        this.guard.dispose();
        this.transitions.dispose();
        this.planner.dispose();
        this.listeners.clear();
        this.solo.clear();
        this.muted.clear();
    }
}
