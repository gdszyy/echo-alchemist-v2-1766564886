import { LAYERS, resolveBgmProfile, resolveScoreContext } from './bgm_profiles.js';
import { BgmTransitionBridge } from './bgm_transition_bridge.js';
import { DRUM_FILL_IDS, assignDrumStroke } from './bgm_drum_grooves.js';
import { planPerformanceBar, getMacroPosition, MACRO_SECTIONS } from './bgm_macro_form.js';
import { planLeitmotifBar, arrangeLead, LEAD_TIMBRE_PRESETS, gateLimit, getSharedHarmony } from './bgm_leitmotif.js';
import { BgmTransitionScheduler } from './bgm_transitions.js';
import { BgmTransientGuard } from './bgm_transient_guard.js';
import { BgmPhrasePlanner } from './bgm_phrase.js';
import { TRANSITION_RESERVE } from './bgm_voice_budget.js';
import { LATE_TOLERANCE_SEC } from './bgm_transport.js';
import { applyModernPerformance, planModernExtensions } from './bgm_modern_mix.js';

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
        this.pendingVoices = [];
        this.scoreMode = this.transitionMode = 'legacy';
        this.leadTimbre='relay';
        this.formMode='auto';
        this.drumMonitor='normal';
        this.formGeneration=0;
        this._resetForm();
        this.bridge = new BgmTransitionBridge({transport,director:this,mix,sampler:voices.sampler});
        this.core = this.drops = 0;
        this.transitionNotes = this.transitionHits = this.transitionDrops = 0;
        this.bindAheadSec = 2 * transport.schedulerIntervalMs / 1000;
        transport.onTick = (now) => {
            this.guard.update(now);
            mix.guardLevel = this.guard.current;
            mix.collectRoom(now);
            if (this.scoreMode==='leitmotif' && !mix.depth.leadReverb) mix.depth.enableLead();
            this.bridge.tick(now);
            this._landForm(now);
            while (this.pendingVoices.length && this.pendingVoices[0].when <= now + this.bindAheadSec) {
                const batch = this.pendingVoices[0];
                // These slots already advanced nextSlot. Count a missed slot
                // once, without replaying its attacks or its state commits.
                if (batch.when < now - LATE_TOLERANCE_SEC) {
                    this.pendingVoices.shift();
                    transport.lateSlots++;
                    for (const fx of batch.effects ?? []) this.missTransition(fx.note,fx.options);
                    continue;
                }
                // Keep a pickup chord together until enough ended callbacks
                // have arrived. Never wait past the last on-time pump.
                const remaining = batch.when - now - transport.schedulerIntervalMs/1000;
                if (remaining > LATE_TOLERANCE_SEC && batch.effects &&
                    this.voices.allocator.transitionCount()+batch.effects.length > TRANSITION_RESERVE) break;
                if (remaining > .010 && batch.notes &&
                    batch.notes.length > this.voices.scoreSpace(batch.when,batch.notes)) break;
                this.pendingVoices.shift();
                for (const fx of batch.effects ?? []) this._playTransition(fx.note,fx.options);
                if (batch.notes) this._playSlot(batch);
            }
        };
        transport.onSlot = (slot, when) => this.slot(slot, when);
        transport.hasGridCue = beat => {
            for (const t of this.transitions.pending.values()) {
                if (beat >= t.beat - t.lead && beat <= t.beat) return true;
            }
            return false;
        };
        transport.onMissedSlot = (slot, when) => {
            const beat = slot / 4;
            if (this.transitions.pending.size) {
                this.transitions.commitBoundary({ beat, when, late: true }, this);
            }
        };
    }

    _resetForm() {
        this.formOffsetBars=0;
        this.formSeek=null;
        this.preview=null;
        this.drumStrokes=new Map();
        this.latchedMacro=null;
        this.formStats={planned:0,admitted:0,plannedOmissions:0,qualityOmissions:0,guardOmissions:0,drops:0};
    }

    setFormMode(mode) {
        if (this.transport.disposed || !['auto','phrase16','macro64'].includes(mode)) return false;
        if (mode!==this.formMode) {
            this.formMode=mode;
            this._resetForm();
            this.barPlan=null;
        }
        return true;
    }
    getFormMode() { return this.formMode; }

    _macroEnabled(profile=this.profile) {
        if (this.scoreMode!=='leitmotif' || this.voices.voiceEngine!=='sample' || profile.hybridSafe ||
            this.voices.sampler?.packVersion!==2 || !this.mix.sampleBalance || this.arrangement==='auto' ||
            !this.voices.sampler.getDiagnostics().readyForPerformance) return false;
        return this.formMode==='auto' ? (this.latchedMacro ?? this.mix.modern) : this.formMode==='macro64';
    }

    // Preview overlays the score, never the transport. In each eight-beat
    // excerpt the pickup and landing share a physical bar on repeated plays.
    _previewPart(beat) {
        const p=this.preview;
        if (!p || beat<p.startBeat || beat>=p.endBeat) return null;
        const phase=(beat-p.startBeat)%8;
        return p.contextual ? Math.floor((phase-2)/4) : Math.floor(phase/4);
    }

    scoreBarAt(bar,part=this._previewPart(bar*4)) {
        if (!this._macroEnabled()) return Math.max(0,bar);
        if (part!==null && this.preview.contextual) return this.preview.scoreBar+part;
        const offset=this.formSeek && bar>=this.formSeek.bar ? this.formSeek.offset : this.formOffsetBars;
        return Math.max(0,bar+offset);
    }

    getMacroFormState() {
        const {bar,absoluteSlot,generation}=this.transport.getPosition();
        return {...getMacroPosition(this.scoreBarAt(bar,this._previewPart(absoluteSlot/4))),playbackBar:bar,generation,
            formMode:this.formMode,effectiveMode:this._macroEnabled()?'macro64':'phrase16',
            scene:this.profile.scene,level:this.level,monitor:this.drumMonitor,
            pendingBar:this.formSeek?.targetBar ?? null,preview:this.preview?.id ?? null};
    }
    getMacroDiagnostics() { return {...this.getMacroFormState(),...this.formStats}; }

    _macroContext(bar,profile,level,absoluteBar=this.scoreBarAt(bar),part=this._previewPart(bar*4)) {
        return {absoluteBar,playbackBar:bar,profile,level,scoreSeed:this.planner.scoreSeed,
            bpm:profile.bpm,quality:this.voices.quality,timeAtBeat:beat=>this.transport.timeAtBeat(beat),
            preview:part===0 ? this.preview.id : null,previewLanding:part===1,
            endSlot:part===1 && this.preview.contextual ? 8 : 16,
            bridgeOccupied:!this.bridge.intent?.committed && this.bridge.intent?.landingBeat===bar*4+4};
    }
    previewScoreBar(bar,profile,level,absoluteBar=this.scoreBarAt(bar),part=this._previewPart(bar*4)) {
        const base=planLeitmotifBar({absoluteBar,profile,scene:profile.scene,level,scoreSeed:this.planner.scoreSeed});
        return this._macroEnabled(profile) ?
            planPerformanceBar(base,this._macroContext(bar,profile,level,absoluteBar,part)) : base;
    }
    seekMacroBar(targetBar,options) {
        const {quantize='1bar'}=options && typeof options==='object' ? options : {};
        if (typeof targetBar==='string') targetBar=MACRO_SECTIONS[targetBar];
        if (!this._macroEnabled() || !Number.isInteger(targetBar) || targetBar<1 || targetBar>64 ||
            quantize!=='1bar' || this.transport.disposed) return false;
        const {beat}=this.transport.quantize('1bar',this.transport.ctx.currentTime+.13);
        const bar=beat/4;
        const score=Math.floor(this.scoreBarAt(bar,null)/64)*64+targetBar-1;
        const plan=this.previewScoreBar(bar,this.profile,this.level,score,null);
        const required=plan.notesBySlot.flatMap(lane=>arrangeLead(lane,this.leadTimbre,this.profile.scene));
        if (!this.voices.sampler.canPlayScore(required)) return false;
        if (this.preview) this.cancelDrumPreview();
        this.formSeek={bar,targetBar,offset:score-bar,generation:++this.formGeneration};
        this._publish('bgm:formSeekRequested',{fromBar:this.getMacroFormState().barInForm,
            targetBar,landingBeat:beat,generation:this.formGeneration});
        return true;
    }
    _landForm(now) {
        if (!this.formSeek && !this.preview) return;
        const seek=this.formSeek;
        if (seek && this.transport.beatAtTime(now)>=4*seek.bar) {
            this.formOffsetBars=seek.offset;
            this.formSeek=null;
            this._publish('bgm:formSeekLanded',{targetBar:seek.targetBar,actualBeat:4*seek.bar,generation:seek.generation});
        }
        if (this.preview && now>=this.transport.timeAtBeat(this.preview.endBeat)) this.preview=null;
    }
    _monitorAllows(role) {
        return this.drumMonitor==='normal' || (role==='perc')===(this.drumMonitor==='solo');
    }
    setDrumMonitorMode(mode) {
        if (this.transport.disposed || !['normal','solo','mute'].includes(mode)) return false;
        this.drumMonitor=mode;
        const when=this.transport.ctx.currentTime;
        for (const v of this.voices.active) if (!this._monitorAllows(v.role)) v.release(when,.012);
        this._publish('bgm:drumMonitorChanged',{mode,when,generation:this.transport.generation});
        return true;
    }
    triggerDrumFillPreview(id,options) {
        if (typeof id==='number') id='F'+id;
        const {repeat=1}=options && typeof options==='object' ? options : {};
        if (!this._macroEnabled() || !DRUM_FILL_IDS.includes(id) || this.transport.disposed ||
            !Number.isSafeInteger(repeat) || repeat<1) return false;
        if (this.preview) this.cancelDrumPreview();
        const contextual=id==='F16' || id==='F64';
        const t=this.transport;
        const earliest=Math.max(t.nextSlot/4,t.beatAtTime(t.ctx.currentTime+.13));
        const pickup=contextual ? 2 : 0;
        const startBeat=4*Math.ceil((earliest-pickup)/4)+pickup;
        this.preview={id,contextual,scoreBar:Number(id.slice(1))-1,startBeat,endBeat:startBeat+8*repeat,
            strokes:new Map()};
        return true;
    }
    cancelDrumPreview() {
        this.preview=null;
        const now=this.transport.ctx.currentTime;
        for (const v of this.voices.active) if (v.preview && v.startedAt>now) v.release(now,.007);
        return true;
    }

    _recordBar(plan,effectiveBeat,part) {
        const {planned,admitted,plannedOmissions,qualityOmissions,fillId,form}=plan;
        const stats=this.formStats;
        stats.planned+=planned;
        stats.admitted+=admitted;
        stats.plannedOmissions+=plannedOmissions;
        stats.qualityOmissions+=qualityOmissions;
        stats.guardOmissions+=plan.guardOmissions;
        const {formIndex,cycle,section,barInForm,barInCycle,scene,level}=form;
        this._publish('bgm:formChanged',{formIndex,cycle,section,barInForm,barInCycle,scene,level,
            effectiveBeat,previewId:part===null ? null : this.preview.id,previewPart:part,
            generation:this.transport.generation});
        if (fillId) {
            const notes=plan.notesBySlot.flat().filter(n=>n.fill);
            this._publish('bgm:drumFill',{templateId:fillId,barInForm,notes,firstSlot:notes[0]?.slot,
                lastSlot:notes.at(-1)?.slot,suppressedReason:form.bridgeOccupied?'bridge':null});
        }
        if (this.listeners.size) this._publish('bgm:formBudget',{...stats,
            ...this.voices._usage(this.transport.ctx.currentTime),pcmBytes:this.voices.sampler.pcmBytes});
    }

    resolvePerformance(note,context) {
        if (note.macro) return {...note};
        return this.mix.modern ? applyModernPerformance(note,context) : {...note};
    }
    setLeadTimbre(preset) {
        if (this.transport.disposed || typeof preset!=='string' || !Object.hasOwn(LEAD_TIMBRE_PRESETS,preset))
            return false;
        this.leadTimbre=preset;
        this.mix.setStagePreset(preset);
        return true;
    }
    setScoreMode(mode,{transitionMode=mode==='leitmotif'?'seamless':'legacy',modulationSemis=0}={}) {
        if (this.transport.disposed || !['legacy','leitmotif'].includes(mode) || modulationSemis!==0 ||
            !['legacy','barCut','seamless'].includes(transitionMode)) return false;
        this.bridge.cancel('modeChanged');
        if (mode!==this.scoreMode) this._resetForm();
        this.scoreMode=mode;
        if (mode==='leitmotif') this.mix.depth.enableLead();
        else this.mix.depth.disableLead();
        this.transitionMode=transitionMode;
        this.planner.setScoreMode(mode);
        this.mix.refreshMixProfile();
        this.barPlan=null;
        this._publish('bgm:scoreMode',{scoreMode:mode,transitionMode,voiceEngine:this.voices.voiceEngine,
            arrangement:this.mix.engine.sm?._musicController?.arrangement});
        return true;
    }
    requestMusicalScene(target,options) { return this.bridge.request(target,options); }
    getTransitionState() { return this.bridge.getState(); }
    subscribeTransition(fn) { return this.bridge.subscribe(fn); }
    commitMusicalScene(p,{when,beat,initial}) {
        const {target,profile,from,generation,mixEndBeat}=p;
        this.profile=profile;
        this.sceneOptions={bossId:target.bossId,rage:profile.scene==='boss_rage'};
        this.planner.setProfile(profile);
        if (Number.isFinite(target.level)) this.setIntensityLevel(target.level,{immediate:true,sceneCommit:true});
        if (initial || !p.seamless) this.mix.setScene(profile,when);
        else this.mix.applySceneMorph({from,to:profile,startBeat:beat,endBeat:mixEndBeat,
            level:this.level,generation,transport:this.transport,impulse:p.impulse});
        this.mix.engine.commitScoreProfile(profile,target);
        if (this.scoreMode==='leitmotif' && (target.transitionMode ?? this.transitionMode)==='barCut')
            this.mix.engine._syncDelay(when);
    }

    setScene(key, options = {}, when = this.transport.ctx.currentTime) {
        this.sceneOptions = options;
        this.profile = resolveScoreContext(resolveBgmProfile(key, options),{scoreMode:this.scoreMode});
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
    setIntensityLevel(level, { immediate = false, sceneCommit = false } = {}) {
        const next = Math.max(0, Math.min(5, Math.round(Number(level) || 0)));
        if (next !== this.target || immediate) this.changed = this.transport.getPosition().beat;
        this.target = next;
        if (immediate || !this.transport.running) {
            this.level = next;
            if (!sceneCommit) this.mix.setPerformanceLevel(next,this.transport.ctx.currentTime,true);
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
        if (!on) this.bridge.resume();
    }
    resolveAtBar(bar,when=this.transport.ctx.currentTime) {
        const beat = bar * 4;
        if (beat >= this.holdUntil && !this.veil) {
            const rising = this.target > this.level;
            const allowed = rising
                ? beat - this.changed >= 1 && beat - this.lastStep >= 4
                : beat - this.changed >= 8 && beat - this.lastStep >= 8;
            if (this.target !== this.level && allowed) {
                this.level += rising ? 1 : -1;
                this.mix.setPerformanceLevel(this.level,when,false);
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
        if (role?.startsWith('fx.')) {
            const fx=this.transitions.request(role,payload);
            if (fx && payload.targetBossProfile && this.scoreMode==='leitmotif' && !this.profile.hybridSafe) {
                // Ownership is exclusive even on preflight failure. A veto
                // must never turn into a legacy onBoss downbeat.
                fx.bridgeOwned=true;
                const handle=this.requestMusicalScene(
                    {scene:'boss_calm',bossId:payload.targetBossProfile,landingBeat:fx.beat},{warning:fx});
                if (!handle.accepted) this.transitions.cancelWarning(fx);
            }
            return fx;
        }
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
        if (s === 0) this.resolveAtBar(bar,when);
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
            this.mix.space.gain.setTargetAtTime((this.mix.targets.space * LAYERS.wet[l]) / 0.2, when, 0.2);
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
        this.drumStrokes.clear();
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

    _pending(when) {
        const last = this.pendingVoices.at(-1);
        if (last?.when === when) return last;
        const batch = {when};
        this.pendingVoices.push(batch);
        return batch;
    }

    playTransition(note,options) {
        const { when } = options;
        // A later pickup must not take the first ticket freed for the chord
        // at the head of the queue, even if it enters the 120 ms horizon now.
        if (!this.voices.offline &&
            when > this.transport.ctx.currentTime + this.transport.schedulerIntervalMs/1000 + LATE_TOLERANCE_SEC &&
            (this.voices.allocator.transitionCount() >= TRANSITION_RESERVE ||
             this.pendingVoices.some(batch => batch.effects?.length && batch.when <= when))) {
            const batch = this._pending(when);
            (batch.effects ??= []).push({note,options});
            return;
        }
        this._playTransition(note,options);
    }

    _playTransition(note,options) {
        if (!this._monitorAllows(note.role)) return;
        const voice = this.voices.scheduleNote(note,options);
        this._recordTransition(note,options,voice);
    }

    missTransition(note,options) {
        this._recordTransition(note,options,null);
    }

    _recordTransition(note,options,voice) {
        this.transitionNotes++;
        if (voice && !voice.fallbackReason) this.transitionHits++;
        else this.transitionDrops++;
        this._recordNote(note,voice,options.when,options.durationSec,0);
    }
    getTextureDiagnostics() {
        const pos = this.planner.getPosition(this.transport.getPosition().bar);
        const active = [...this.voices.active];
        const budget = this.voices.allocator.getDiagnostics();
        const usage = this.voices._usage(this.transport.ctx.currentTime);
        return { ...pos, macro:this.getMacroDiagnostics(),textureVersion:this.textureVersion, intensityLevel:this.level,
            scoreSeed:this.planner.scoreSeed, performanceSeed:this.voices.seed,
            activeTextureIds:[...new Set(active.map(v => v.textureId).filter(Boolean))],
            activeRecipeIds:[...new Set(active.map(v => v.role))], budget,
            peakOwnedNodes:budget.peak.nodes, activeOscillators:usage.osc, activeBufferSources:usage.buffers,
            core:this.core, drops:this.drops, transitionNotes:this.transitionNotes,
            transitionHits:this.transitionHits, transitionDrops:this.transitionDrops,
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
        const part=this.preview && this._macroEnabled(profile) ? this._previewPart(bar*4+slot/4) : null;
        const preview=part===null ? null : this.preview;
        if (this.barPlan?.absoluteBar !== bar || this.barPlan.level !== level ||
            this.barPlan.preview!==preview || this.barPlan.previewPart!==part) {
            if (this.latchedMacro===null && this.formMode==='auto' && this.scoreMode==='leitmotif' &&
                this.arrangement!=='auto' && !profile.hybridSafe && this.voices.voiceEngine==='sample' &&
                this.voices.sampler?.packVersion===2 && this.voices.sampler.getDiagnostics().readyForPerformance)
                this.latchedMacro=this.mix.modern;
            const macro=this._macroEnabled(profile) ? {
                ...this._macroContext(bar,profile,level,this.scoreBarAt(bar,part),part),
                firstSlot:preview || this.barPlan?.preview ? slot : 0,occupancy:this.voices.active} : null;
            const plan = this.planner.planBar({ absoluteBar:bar, profile, level, macro,
                arrangement:profile.hybridSafe ? 'hybridSafe' : 'layered',
                transitionState:{ guardLevel, occupied, generation:this.bridge.generation } });
            this.barPlan = { ...plan, level, preview,previewPart:part };
            if (macro) this._recordBar(plan,bar*4+slot/4,part);
            this.performancePlan = null;
            if (plan.motifId) this._publish('bgm:harmony',{barInPhrase:plan.barInPhrase,chordId:plan.chord.id,
                tones:plan.chord.tones,bass:plan.chord.bass,nextChordId:plan.nextChord.id,
                pivotMidi:plan.chord.pivot,color:plan.chord.color});
            this.chordRoot = plan.chord.rootSemis;
            this.scheduled = this.played = 0;
            if (this.listeners.size) {
                const notes = this._performanceBar().notesBySlot.flat();
                if (bar % 4 === 0) this._publish('bgm:phrase', { scene:profile.scene, profileId:profile.id,
                    phraseIndex:plan.phraseIndex, section:plan.section, startBeat:bar*4, scoreSeed:this.planner.scoreSeed });
                this._publish('bgm:variation', { variantId:plan.variantId, harmonyId:plan.chord.name,
                    motifId:plan.motifId ?? profile.id, fillId:notes.some(n => n.fill) ? plan.barInPhrase : null });
                this._publish('bgm:texture', { level, plannedCount:notes.length, textureIds:[...new Set(notes.map(n => n.textureId))],
                    recipeIds:[...new Set(notes.map(n => n.role))], depthGroups:[...new Set(notes.map(n => n.depth))] });
                this._publish('bgm:depth', this.mix.depth.getDiagnostics());
            }
        }
        if (this.barPlan.motifId && slot===8 && this.barPlan.chord.id==='A7sus4') {
            const chord=getSharedHarmony(this.scoreBarAt(bar,part),slot);
            this.barPlan.resolvedChord=chord;
            this._publish('bgm:harmony',{barInPhrase:this.barPlan.barInPhrase,chordId:chord.id,
                tones:chord.tones,bass:chord.bass,nextChordId:this.barPlan.nextChord.id,
                pivotMidi:chord.pivot,color:chord.color});
        }
        const period = 60 / this.transport.getPosition(when).bpm;
        const phase = Math.sin(bar * Math.PI / 4);
        if (slot === 0 && !this.barPlan.motifId) {
            this.mix.space.gain.setTargetAtTime(this.mix.targets.space * LAYERS.wet[level] / 0.2, when, 0.2);
            this.mix.fx.gain.setTargetAtTime(profile.scene === 'sanctuary' ? 10 ** (0.55*phase/20) : 1, when, 0.18);
        }
        // Revoice only the next unscheduled slot. Do not restart the phrase
        // or alter counterpoint, Boss themes or notes already sounding.
        const prepared=this.barPlan.motifId ? this.bridge.prepareBar(bar,this._performanceBar(),slot) : this.barPlan;
        const lane=prepared.notesBySlot[slot];
        if (this.barPlan.form && prepared!==this.barPlan) {
            this.formStats.guardOmissions+=this.barPlan.notesBySlot[slot].filter(n=>!lane.some(e=>e.id===n.id)).length;
        }
        const notes=this.barPlan.motifId ? arrangeLead(lane,this.leadTimbre,profile.scene) : lane;
        const batch = {notes, profile, when, period, phase, occupied, boundary, absoluteBar:bar,
            preview,form:this.barPlan.form,
            seed:this.voices.seed, bpm:60/period};
        // Plan on the normal 120 ms horizon. Under sample pressure only, bind
        // the ordered attacks two pump intervals ahead, after real ended events.
        // No estimated ticket return, extra timer or shift to the beat grid.
        const synthScore = this.barPlan.motifId && this.voices.voiceEngine==='synth';
        const sampled = this.voices.voiceEngine==='sample' && this.mix.sampleBalance;
        if (notes.length && !this.voices.offline && (sampled || synthScore) &&
            when > this.transport.ctx.currentTime + this.bindAheadSec &&
            // Do not let a later upbeat take the last sources from a
            // pressure-delayed chord earlier on the same timeline.
            ((synthScore ? this.voices.scoreSpace(when,notes)<=notes.length+2 :
                this.voices.needsSampleSpace(notes,when,this.bindAheadSec)) ||
                this.pendingVoices.some(b=>b.notes?.length && b.when<when))) {
            Object.assign(this._pending(when),batch);
            return;
        }
        this._playSlot(batch);
    }

    _performanceBar() {
        if (this.barPlan.form || !this.mix.modern) return this.barPlan;
        if (!this.performancePlan) {
            const extra=planModernExtensions(this.barPlan,{profile:this.profile});
            const notesBySlot=this.barPlan.notesBySlot.slice();
            for (const note of extra) notesBySlot[note.slot]=[...notesBySlot[note.slot],note];
            this.performancePlan={...this.barPlan,notesBySlot};
        }
        return this.performancePlan;
    }

    _playSlot(batch) {
        const {notes, profile, when, period, phase, occupied, boundary} = batch;
        if (batch.preview && batch.preview!==this.preview) return;
        const guardLevel = this.guard.current ?? 0;
        const pairedLead=notes.find(n=>n.sharedVoiceId);
        let pairedVoice;
        for (const planned of notes) {
            if (planned.modernExtension && !this.mix.modern) continue;
            const note=this.resolvePerformance(planned,batch);
            if (!this._monitorAllows(note.role)) continue;
            if (this.muted.has(note.textureId) || (this.solo.size && !this.solo.has(note.textureId))) continue;
            const optional=!note.theme && !note.melody && !note.fixed;
            if ((!note.fixed && (this.veil || this.transitions.closing)) || (boundary && note.part==='kick') ||
                (note.fill && occupied) ||
                (guardLevel>=2 && (['grace','ghost','snareGhost'].includes(note.articulation) || optional && note.midi>=74)) ||
                (guardLevel===3 && optional &&
                    !['warDrum','stringBed','choirBed','bassPulse','violaInner','celloBow'].includes(note.textureId)) ||
                (guardLevel>=3 && ['microPulse','metalSync'].includes(note.textureId))) {
                if (note.macro) this.formStats.guardOmissions++;
                continue;
            }
            const limit = Math.min(0.008,period/64);
            let offset = Math.max(-limit, Math.min(limit,note.performanceOffsetSec));
            if (when + offset < this.transport.ctx.currentTime + 0.008) {
                if (note.articulation === 'grace') continue;
                offset = 0;
            }
            if (note.macro && note.role==='perc')
                assignDrumStroke(note,batch.form,batch.preview?.strokes ?? this.drumStrokes);
            const endBeat = note.startBeat+note.durationBeats;
            const durationSec = note.strictSample ? Math.min(gateLimit(note),
                this.transport.durationBetweenBeats(note.startBeat,endBeat)) : note.durationBeats * period;
            const gain = note.gain * 10 ** (profile.dynamics * phase / 20);
            this.scheduled++;
            const failure={};
            // The higher-priority theme owns the source and formant. Bind the
            // complete physical envelope before sample selection and src.stop().
            // Keep each score event's own release and identity for diagnostics.
            const owner=pairedLead && note.id===pairedLead.sharedVoiceId;
            const physical={...note};
            if (batch.preview?.contextual) physical.preview=true;
            physical.gain=gain;
            physical.performanceOffsetSec=offset;
            if (this.formSeek?.bar===batch.absoluteBar && !note.slot && note.motifLead) physical.handoffSec=.1;
            let gate=durationSec;
            if (owner) {
                physical.motifLead=true;
                physical.releaseSec=Math.max(note.releaseSec,pairedLead.releaseSec);
                const leadEnd=pairedLead.startBeat+pairedLead.durationBeats;
                gate=Math.max(gate,Math.min(gateLimit(pairedLead),
                    this.transport.durationBetweenBeats(pairedLead.startBeat,leadEnd)));
            }
            const voice = note.sharedVoiceId ? pairedVoice : this.voices.scheduleNote(physical,
                { when:when+offset, durationSec:gate, profile:note.profileSnapshot ?? profile, failure });
            if (owner) pairedVoice=voice;
            if (note.macro && !voice) this.formStats.drops++;
            if (voice && note.role==='perc' && note.macro) this._publish('bgm:drumHit',{
                articulation:voice.articulation,midi:note.midi,variant:voice.variant,zoneId:voice.zoneId,
                velocity:note.velocity,when:when+offset,naturalEnd:voice.audibleEnd,stopAt:voice.stopAt});
            if (voice) {
                if (note.strictSample) {
                    voice.endBeat=note.sharedVoiceId ? Math.max(voice.endBeat,endBeat) : endBeat;
                    voice.bridgeGeneration=note.bridgeGeneration;
                    if (note.motifLead) {
                        this.lastMotif={...note,when};
                        this._publish('bgm:motif',this.lastMotif);
                    }
                }
                this.played++;
                if (note.articulation === 'chop') this.counter++;
            }
            this._recordNote(failure.reason?{...note,scoreFailure:failure.reason}:note,voice,when+offset,durationSec,offset,gain);
        }
    }

    _recordNote(note,voice,when,duration,offset,gain=note.gain) {
        if (note.critical || note.theme || note.priority>=85) {
            this.core++;
            if (!voice || voice.fallbackReason) this.drops++;
        }
        if (!this.listeners.size) return;
        this._publish('bgm:note', { ...note, part:voice?.part ?? note.part, gain,
            voiceSource:voice?.voiceSource, zoneId:voice?.zoneId, sampleId:voice?.zoneId,
            fallbackReason:voice?.fallbackReason, when, offset, duration, played:!!voice });
        if (voice?.zoneId) this._publish('bgm:samplePlayed', {
            noteId:note.id, role:note.role, sampleId:voice.zoneId, rootMidi:voice.rootMidi,
            midi:voice.foldedMidi, playbackRate:voice.playbackRate, when:voice.startedAt });
        if (voice?.fallbackReason) this._publish('bgm:sampleFallback', {
            noteId:note.id, role:note.role, midi:note.midi, articulation:note.articulation, reason:voice.fallbackReason });
        if (!voice || !['full','sample'].includes(voice.renderMode)) this._publish('bgm:budget', {
            quality:this.voices.quality, ...this.voices._usage(when), reserved:this.voices.allocator.tickets.size,
            reason:voice ? null : 'not scheduled', degraded:!!voice });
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
        this.bridge.cancel(this.mix.engine.disposed?'disposed':'stopped');
        this.pendingVoices.length = 0;
        this.barPlan = null;
        this.performancePlan = null;
        this._resetForm();
        this.planner.reset();
        this.scheduled = this.played = 0;
        this.cooldown.clear();
        this.changed = this.lastStep = this.holdUntil = 0;
        if (this.veil) this.pauseVeil(false);
        this.transitions.cancelPending();
        this.guard.reset();
    }
    dispose() {
        this.bridge.dispose();
        this.stop();
        this.guard.dispose();
        this.transitions.dispose();
        this.planner.dispose();
        this.listeners.clear();
        this.solo.clear();
        this.muted.clear();
    }
}
