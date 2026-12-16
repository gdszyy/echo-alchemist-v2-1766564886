import { BGM_PROFILES, resolveBgmProfile, resolveScoreContext } from './bgm_profiles.js';
import { arrangeLead, getLeitmotifPosition, getSharedHarmony, planLeitmotifBar, gateLimit, validateScoreNote } from './bgm_leitmotif.js';

const dynamics = {sanctuary:[66,48],combat:[54,72],boss_calm:[64,82],boss_rage:[72,98]};
const sceneRank = Object.keys(dynamics);
const edge = beat => 4*Math.ceil(beat/4);
const targetKey = t => [t.scene,t.bossId ?? ''].join('/');
const resolved = (status,accepted=false) => ({accepted,cancel:()=>false,finished:Promise.resolve({status})});

// Musical intents share the transport queue. Only the latest uncommitted
// intent owns a landing. Audible time, not the pump horizon, settles it.
export class BgmTransitionBridge {
    constructor({transport,director,mix,sampler}) {
        Object.assign(this,{transport,director,mix,sampler});
        this.generation = 0;
        this.listeners = new Set();
    }
    subscribe(listener) {
        if (!this.disposed) this.listeners.add(listener);
        return ()=>this.listeners.delete(listener);
    }
    _emit(type,data) {
        const event = {type:'bgm:'+type,generation:this.generation,...data};
        this.director._publish(event.type,event);
        for (const fn of this.listeners) fn(event);
    }
    _safeBeat() {
        const t = this.transport;
        return Math.ceil(Math.max(t.nextSlot/4,t.beatAtTime(t.ctx.currentTime+.128))*4)/4;
    }
    request(target,options={}) {
        if (typeof target==='string') target = {scene:target};
        if (this.disposed) return resolved('disposed');
        if (!Object.hasOwn(BGM_PROFILES,target?.scene) || (target.modulationSemis ?? 0)!==0 ||
            (target.transitionMode!=null && !['legacy','seamless','barCut'].includes(target.transitionMode)) ||
            (target.landingBeat!=null && !Number.isFinite(target.landingBeat))) return resolved('blocked');
        if (target.level!=null) target={...target,level:Number.isFinite(target.level)
            ? Math.max(0,Math.min(5,Math.round(target.level))) : this.director.level};
        const from = this.director.profile;
        if (this.intent && targetKey(this.intent.target)===targetKey(target)) {
            if (options.warning) this.intent.options.warning=options.warning;
            if (Number.isFinite(target.level)) {
                this.intent.target.level=target.level;
                if (this.intent.committed) this.director.setIntensityLevel(target.level);
            }
            return this.intent.handle;
        }
        if (!this.intent && from.scene===target.scene && (target.bossId ?? from.scene)===from.id) {
            if (Number.isFinite(target.level)) this.director.setIntensityLevel(target.level);
            return resolved('completed',true);
        }
        const redirect=this.intent?.seamless;
        this.cancel('superseded');
        const generation = ++this.generation;
        const boss = target.bossId && this.mix.engine._bossProfiles()[target.bossId];
        const raw = resolveBgmProfile(target.scene,{bossId:target.bossId,boss,rage:target.scene==='boss_rage'});
        const profile = resolveScoreContext(raw,{scoreMode:this.director.scoreMode});
        const {promise,resolve} = Promise.withResolvers();
        const handle = {generation,accepted:true,finished:promise,
            cancel:()=>this.intent?.generation===generation && this.cancel('cancelled')};
        this.intent = {generation,from,profile,target:{...target},handle,resolve,options,
            requestedBeat:target.requestedBeat ?? this.transport.getPosition().beat,phase:'prepare'};
        if (!this.transport.running) {
            this.director.commitMusicalScene(this.intent,{beat:0,when:this.transport.ctx.currentTime,initial:true});
            this.transport.setTempoAtBeat(profile.bpm,0);
            this._finish('completed');
        } else {
            this._plan();
            // A superseding request may be blocked, veiled or waiting for IO.
            // Never let the cancelled curve settle at an abandoned target.
            if (redirect && !this.intent?.seamless) this._restoreTempo();
        }
        return handle;
    }
    retarget(target,options) { return this.request(target,options); }
    _plan() {
        const p = this.intent;
        if (this.director.veil) return;
        const {target,profile,from,generation} = p;
        const t = this.transport;
        const q = this._safeBeat();
        const seamless = (target.transitionMode ?? this.director.transitionMode)==='seamless';
        let T = edge(Math.max(q+(seamless?2:0),target.landingBeat ?? 0));
        const occupied = this.director.transitions.getOccupiedWindow(q,T);
        for (const fx of occupied) if (fx.beat>T) T=edge(fx.beat);
        const harmony = getSharedHarmony(T/4-1,15);
        if (this.director.voices.voiceEngine==='sample' && this.director.scoreMode==='leitmotif') {
            const required = planLeitmotifBar({absoluteBar:T/4,scene:target.scene,profile,
                level:target.level ?? this.director.level}).notesBySlot.flatMap(lane=>
                    arrangeLead(lane,this.director.leadTimbre,target.scene));
            if (seamless && !occupied.length) {
                const brass=target.scene.startsWith('boss');
                for (const midi of harmony.pickup) required.push({role:brass?'brass':'pluck',
                    articulation:brass?'staccato':'pluck',midi,durationBeats:.21});
            }
            const checks=required.map(n=>validateScoreNote(n,this.sampler));
            const invalid=checks.filter(n=>!n.ok);
            const missing = required.filter(n=>!this.sampler.canPlayScore([n],{
                gateSec:Math.min(gateLimit(n),n.durationBeats*60/96)}));
            if (invalid.length || missing.length) {
                const roles = [...new Set(missing.map(n=>n.role))];
                // There can be zero in-flight decodes between preloading two
                // scenes. Wait for the load generation, not a partial notification.
                const pending=this.sampler.binding?.pending;
                if (pending && !roles.some(r=>this.sampler.failed.has(r))) {
                    if (p.waiting!==pending) {
                        p.waiting=pending;
                        const retry=()=>{if (this.intent===p && !p.commit) this._plan();};
                        pending.then(retry,retry);
                    }
                    return;
                }
                this._emit('transitionBlocked',{scene:target.scene,reason:'score_invalid',
                    missingZoneIds:missing.map(n=>n.id ?? n.role+'-'+n.midi)});
                p.handle.accepted=false;
                this._finish('blocked');
                return;
            }
            this._emit('scoreValidation',{checked:checks.length,outOfRange:checks.filter(c=>c.reason==='range').length,
                implicitFold:checks.filter(c=>c.reason==='fold').length,invalidArticulation:checks.filter(c=>c.reason==='zone').length,
                sampleFallbacks:this.director.voices.fallbacks});
        }
        const wide = from.scene==='boss_rage' || Math.abs(sceneRank.indexOf(from.scene)-sceneRank.indexOf(target.scene))>=2;
        const fields = {safeBeat:q,bridgeStartBeat:seamless?Math.max(q,T-4):T,landingBeat:T,
            mixEndBeat:T+(seamless?(wide?8:4):0),pivotMidi:harmony.pivot,pickupMidi:harmony.pickup};
        Object.assign(p,fields,{seamless});
        if (seamless) {
            p.impulse=this.mix.prepareScene(profile);
            // A long, explicit build owns the approach. Change tempo in its
            // final bars rather than accelerating before the build begins.
            const startBeat=occupied.length ? Math.max(q,T-8) : q;
            const tempo = t.retargetTempo(profile.bpm,{startBeat,generation});
            p.tempoEndBeat = tempo.endBeat;
            this.mix.prepareTempoMorph(tempo,t);
            for (const voice of this.director.voices.active) {
                if (voice.endBeat>q) {
                    if (voice.role==='bass') voice.endBeat=Math.min(voice.endBeat,T-.15);
                    this.director.voices.retimeSustain(voice.id,voice.endBeat,t);
                }
            }
            this._emit('tempoPlan',tempo);
        } else p.tempoEndBeat=T;
        Object.assign(p.handle,fields,{tempoEndBeat:p.tempoEndBeat});
        p.commit=t.schedule({id:'bridge-'+generation,kind:'commit',callback:(when,beat)=>{
            if (this.intent===p) this.commitBoundary({when,beat,late:when>t.timeAtBeat(beat)+.002});
        }},{beat:T});
        this._emit('transitionRequested',{fromScene:from.scene,targetScene:target.scene,requestedBeat:p.requestedBeat,landingBeat:T});
    }
    resume() { if (this.intent && !this.intent.commit) this._plan(); }
    commitBoundary(boundary) {
        const p=this.intent;
        if (!p || p.committed || boundary.beat!==p.landingBeat) return false;
        if (this.director.veil) {
            p.commit=null;
            return false;
        }
        p.committed=true;
        const {beat,when}=boundary;
        if (!p.seamless) this.transport.setTempoAtBeat(p.profile.bpm,beat);
        this.director.commitMusicalScene(p,boundary);
        if (p.seamless && this.director.scoreMode==='leitmotif') {
            const fromRole=this.director.lastMotif?.role;
            const entry=planLeitmotifBar({absoluteBar:beat/4,scene:p.profile.scene,profile:p.profile,
                level:this.director.level}).notesBySlot[0];
            const arrival=arrangeLead(entry,this.director.leadTimbre,p.profile.scene).find(n=>n.motifLead);
            p.handoff={structureId:arrival.id,fromRole,toRole:arrival.role,
                oldWeight:Math.SQRT1_2,newWeight:Math.SQRT1_2,startBeat:beat-.5,endBeat:beat+.5};
            this._emit('handoff',p.handoff);
        }
        this._emit('transitionLanded',{...boundary,scene:p.profile.scene,profileId:p.profile.id,
            currentBpm:this.transport.tempoAtBeat(beat),targetBpm:p.profile.bpm});
        return true;
    }
    tick(now) {
        const p=this.intent;
        if (!p?.commit) return;
        const beat=this.transport.beatAtTime(now);
        if (p.committed && beat>=Math.max(p.tempoEndBeat,p.mixEndBeat)) {
            this._emit('transitionSettled',{scene:p.profile.scene,bpm:p.profile.bpm,mixComplete:true,
                activeVoices:this.director.voices.active.size});
            this._finish('completed');
            return;
        }
        const left=p.landingBeat-beat;
        const phase=left>2?'prepare':left>.5?'pivot':left>0?'pickup':left>-1?'handoff':'settle';
        if (phase!==p.phase) {
            p.phase=phase;
            this._emit('transitionPhase',{phase,beat,when:now,pivotMidi:p.pivotMidi,pickupMidi:p.pickupMidi});
        }
    }

    // Derive only unbound slots. Never edit the source bar or replay a
    // structural note that was handed to Web Audio by a previous intent.
    prepareBar(absoluteBar,plan,onlySlot) {
        const p=this.intent;
        if (!p?.seamless || !p.commit || this.director.veil || !plan.motifId) return plan;
        if (p.committed) {
            // A sustained pivot already carries this pitch across the bar.
            // Keep its existing source rather than doubling a coherent attack.
            if (absoluteBar*4!==p.landingBeat || (onlySlot!=null && onlySlot!==0)) return plan;
            const notesBySlot=plan.notesBySlot.slice();
            notesBySlot[0]=notesBySlot[0].filter(n=>{
                if (!p.held || !n.fixed || n.role!==p.held.role || n.midi!==p.held.foldedMidi) return true;
                if (!this.director.voices.retimeSustain(p.held.id,n.startBeat+n.durationBeats,this.transport)) return true;
                p.held.endBeat=n.startBeat+n.durationBeats;
                return false;
            }).map(n=>n.motifLead && !n.sharedVoiceId && p.handoff?.fromRole!==n.role
                ? {...n,handoffSec:this.transport.durationBetweenBeats(p.landingBeat,p.landingBeat+.5)} : n);
            return {...plan,notesBySlot};
        }
        if (absoluteBar!==p.landingBeat/4-1) return plan;
        const T=p.landingBeat;
        const dest=p.profile.scene;
        const fx=this.director.transitions.getOccupiedWindow(T-2,T);
        const notesBySlot=plan.notesBySlot.map((lane,slot)=>{
            if (onlySlot!=null && slot!==onlySlot) return lane;
            const beat=absoluteBar*4+slot/4;
            if (beat<p.bridgeStartBeat) return lane;
            const left=T-beat;
            const next=lane.filter(n=>!n.fill && !(left<=2 && n.role==='perc') &&
                !(left<=.5 && !n.theme && !n.motifLead && !n.fixed)).map(n=>{
                if (n.theme) return n;
                if (n.motifLead) {
                    if (left>.5) return n;
                    return {...n,gain:n.gain*Math.cos((.5-left)*Math.PI/2)};
                }
                if (n.fixed && n.role==='bass') return {...n,durationBeats:Math.min(n.durationBeats,left-.15)};
                if (n.fixed && p.pivotMidi.includes(n.midi)) return {...n,durationBeats:left+1,pivot:true};
                return n.priority<85 ? {...n,gain:n.gain*.72} : n;
            });
            const add=(role,midi,articulation,velocity,gain,durationBeats,kind)=>{
                const duplicate=next.findIndex(n=>n.role===role && n.midi===midi);
                if (duplicate>=0) {
                    const held=next[duplicate];
                    if (kind==='pivot') {
                        next[duplicate]={...held,pivot:true,durationBeats,articulation:'legato',priority:95};
                    }
                    return;
                }
                next.push({role,midi,articulation,velocity,gain,durationBeats,slot,priority:95,
                    strictSample:true,textureId:kind,bridgeGeneration:p.generation,scoreGeneration:p.generation,
                    id:['bridge',p.generation,slot,kind].join(':'),performanceOffsetSec:0,
                    plannedBeat:beat,startBeat:beat,performedMidi:midi,level:plan.level,fixed:kind==='pivot',
                    depth:kind==='pivot'?'rear':'mid',profileSnapshot:p.profile});
            };
            if (left===2 && !this._extendPivot(p)) add('strings',p.pivotMidi[0],'legato',70,.27,3,'pivot');
            if (!fx.length && left<=.5) {
                const i=slot-14;
                const brass=dest.startsWith('boss');
                add(brass?'brass':'pluck',p.pickupMidi[i],brass?'staccato':'pluck',dynamics[dest][i],dest==='boss_rage' && p.from.scene==='sanctuary' ? .21 : .34,.21,'pickup');
            }
            if (!fx.length && dest!=='sanctuary') {
                const frame=dest==='combat';
                const hits=frame?[1,.5]:dest==='boss_rage'?[1,.75,.5,.25]:[1.5,1,.5];
                if (hits.includes(left)) add('perc',frame?67:36,frame?'frameDrum':'timpani',80-left*16,.24,.16,'roll');
            }
            return next;
        });
        return {...plan,notesBySlot};
    }
    _extendPivot(p) {
        if (p.held!=null) return p.held;
        for (const voice of this.director.voices.active) {
            if (!voice.fixed || !p.pivotMidi.includes(voice.foldedMidi) || voice.endBeat<p.landingBeat-.5) continue;
            if (this.director.voices.retimeSustain(voice.id,p.landingBeat+1,this.transport)) {
                voice.endBeat=p.landingBeat+1;
                return p.held=voice;
            }
        }
        return p.held=false;
    }
    _finish(status) {
        const p=this.intent;
        this.intent=null;
        if (status!=='completed' && p.options.warning)
            this.director.transitions.cancelWarning(p.options.warning);
        p.resolve({status,generation:p.generation,scene:p.profile.scene});
    }
    _restoreTempo() {
        const plan=this.transport.retargetTempo(this.director.profile.bpm,{
            startBeat:this._safeBeat(),generation:this.generation});
        this.mix.prepareTempoMorph(plan,this.transport);
    }
    cancel(reason='superseded') {
        const p=this.intent;
        if (!p) return false;
        p.commit?.cancel();
        const t=this.transport, now=t.ctx.currentTime;
        for (const batch of this.director.pendingVoices) {
            if (batch.notes) batch.notes=batch.notes.filter(n=>n.bridgeGeneration!==p.generation);
            if (batch.effects) batch.effects=batch.effects.filter(e=>e.note.bridgeGeneration!==p.generation);
        }
        for (const v of this.director.voices.active) {
            if (v.bridgeGeneration===p.generation && v.textureId!=='roll')
                v.release(now,v.textureId==='pivot' ? .09 : .03);
        }
        if (t.running && p.seamless && !this.disposed) {
            if (p.committed) this.mix.cancelSceneMorph(t.timeAtBeat(this._safeBeat()),p.generation);
            // A Stem handoff installs its own tempo and delay plan immediately.
            if (reason!=='superseded' && reason!=='stemLocked') this._restoreTempo();
        }
        this._emit('transitionCancelled',{reason,beat:t.getPosition().beat,bpm:t.getPosition().bpm,
            supersededBy:reason==='superseded'?this.generation+1:null});
        this._finish(reason);
        return true;
    }
    getState() {
        const p=this.intent, t=this.transport;
        const pos=t.getPosition(), profile=this.director.profile;
        return {state:!p?'idle':p.committed?'landed':'bridging',phase:p?.phase ?? 'none',
            generation:this.generation,mode:profile.hybridSafe?'stemLocked':'engine',
            fromScene:p?.from.scene ?? profile.scene,targetScene:p?.profile.scene ?? profile.scene,
            requestedBeat:p?.requestedBeat,safeBeat:p?.safeBeat,bridgeStartBeat:p?.bridgeStartBeat,
            landingBeat:p?.landingBeat,tempoEndBeat:p?.tempoEndBeat,mixEndBeat:p?.mixEndBeat,
            currentBpm:pos.bpm,targetBpm:p?.profile.bpm ?? profile.bpm,tonicMidi:38,
            ...getLeitmotifPosition(pos.bar),pivotMidi:p?.pivotMidi ?? [],pickupMidi:p?.pickupMidi ?? [],
            handoff:p?.handoff,committed:!!p?.committed};
    }
    dispose() {
        this.disposed=true;
        this.cancel('disposed');
        this.listeners.clear();
    }
}
