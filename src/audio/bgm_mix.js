import { randomStream } from './bgm_midi_adapter.js';
import { BGM_PROFILES, LAYERS } from './bgm_profiles.js';
import { BgmDepthRouter, smooth } from './bgm_depth.js';
import { PUNCH_GLUE, MODERN_MOTIF_BALANCE, MODERN_LEAD_PRESETS, resolveMixProfile, resolveMixTargets } from './bgm_modern_mix.js';
export { smooth };

const processors = new WeakMap();
export async function installPeakLimiter(ctx, source, destination, isDisposed = () => false, options = {}) {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return null;
    try {
        if (!processors.has(ctx))
            processors.set(
                ctx,
                ctx.audioWorklet.addModule(new URL('./bgm_peak_limiter.worklet.js', import.meta.url))
            );
        await processors.get(ctx);
        if (isDisposed()) return null;
        const node = new AudioWorkletNode(ctx, 'ea-bgm-true-peak', {
            outputChannelCount: [2],
            processorOptions: options,
        });
        node.connect(destination);
        source.disconnect(destination);
        source.connect(node);
        return node;
    } catch (error) {
        console.warn('BGM limiter unavailable', error);
        return null;
    }
}

const rooms = new WeakMap();
export function createBgmImpulse(ctx, profile, mode='classic') {
    if (!rooms.has(ctx)) rooms.set(ctx, new Map());
    const cache = rooms.get(ctx);
    const rate = ctx.sampleRate;
    const key=[profile.scene,mode,rate,'v1'].join('/');
    if (cache.has(key)) return cache.get(key);
    const modern=mode==='modern';
    const buffer = ctx.createBuffer(2, Math.ceil(rate * profile.seconds), rate);
    const start = Math.round((rate * profile.pre) / 1000);
    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        const noise=modern ? new Float32Array(data.length) : null;
        const rand = randomStream(12086 + ch, profile.scene);
        // Cascaded constant-peak resonators isolate the six independent noise tails.
        for (const [band, hz] of [125, 500, 1000, 2000, 4000, 8000].entries()) {
            const w = (2 * Math.PI * hz) / rate;
            const alpha = Math.sin(w) / (modern ? 5.4 : 7);
            const a = (2 * Math.cos(w)) / (1 + alpha),
                b = (alpha - 1) / (alpha + 1),
                c = alpha / (1 + alpha);
            const decay = Math.exp(-6.907755 / (rate * profile.rt[band]));
            let envelope = 1,
                x1 = 0,
                x2 = 0,
                y1 = 0,
                y2 = 0,
                z1 = 0,
                z2 = 0;
            let power=0;
            for (let i = start; i < data.length; i++) {
                const x = rand() - 0.5;
                const y = c * (x - x2) + a * y1 + b * y2;
                const z = c * (y - y2) + a * z1 + b * z2;
                if (modern) {
                    power+=z*z;
                    noise[i]=z*envelope;
                } else data[i] += z * envelope;
                envelope *= decay;
                x2 = x1;
                x1 = x;
                y2 = y1;
                y1 = y;
                z2 = z1;
                z1 = z;
            }
            if (modern) {
                // Normalize before applying RT60. Rebalance the *diffuse* bed
                // rather than dimming the early reflections. Give 8 kHz enough
                // energy for its own decay to dominate leakage from 4 kHz.
                const weight=10**([-15,-15,-7,0,2,0][band]/20);
                const scale=.035*weight*Math.sqrt((data.length-start)/power);
                for (let i=start;i<data.length;i++) data[i]+=noise[i]*scale;
            }
        }
        if (modern) {
            const times=MODERN_MOTIF_BALANCE[profile.scene].er;
            const kernel=[.27,.38,.25,.08,-.09,-.21,-.29,-.26,-.13];
            times.forEach((ms,i)=>{
                const offset=i ? (.3+i*.23)*ch : 0;
                const at=Math.round((ms+offset)*rate/1000);
                const gain=10**(([-3,-5,-7,-8.5,-10.5,-13][i]+(ch ? .6 : -.6)*(i%2?1:-1))/20);
                kernel.forEach((v,j)=>{data[at+j]+=v*gain;});
            });
            continue;
        }
        data[start] = 0.22;
        for (const ms of [7, 13, 19, 31]) data[start + Math.round(((ms + ch * 2) * rate) / 1000)] += 0.3;
    }
    cache.set(key, buffer);
    return buffer;
}

// Differential dB for the v2 ensemble (81/155/520/2200/4350 Hz, Side, sum).
// Reuse the synth filters. The independent MP3 and SFX buses bypass them.
const SAMPLE_BALANCE = {
    sanctuary: { bands: [1, 0, -2, -2, 3], side: 6.8, sum: -0.65 },
    combat: { bands: [-6.8, 5.8, -2.4, -1.7, -4.7], side: 4.9, sum: -0.65 },
    boss_calm: { bands: [-4.7, 5.4, -1.9, -2.6, 3], side: 3.7, sum: 0 },
    boss_rage: { bands: [0, 1, -2, 0, -9.5], side: 4.8, sum: 0.1 },
};
// Long held D-minor strings and fewer sub-bass attacks than the texture score.
// Only the original instrument bank playing the new score uses this voicing.
const MOTIF_BALANCE = {
    // Focus the pick at 2.6 kHz instead of lifting the entire treble shelf.
    sanctuary: { bands: [11, -1.4, -3, 8, 0], presenceHz: 2600, presenceQ: .84, side: 5.6, sum: -2.8 },
    combat: { bands: [8, 4.2, -5.4, -5.6, 14.7], side: 4.2, sum: 0.2 },
    boss_calm: { bands: [6, 4.8, -4, -1.7, 12], side: 3.8, sum: 0.5 },
    boss_rage: { bands: [4, 1, -3, -1.3, 3.4], side: 4.8, sum: 1.8 },
};
const TEXTURE_BALANCE = {
    // Focus on pick definition rather than lifting the whole air band.
    sanctuary: { bands: [2.2, -5, -0.3, 7.2, 1.8], presenceHz: 2850, presenceQ: 3.5, side: 6.9, sum: 1.9 },
    combat:    { bands: [-4.7, -1.6, 0, -0.4, 8.2], side: 4, sum: 1.8 },
    boss_calm: { bands: [-2.1, 0.3, -0.8, 1.7, 1.1], side: 5.2, sum: 0.5 },
    boss_rage: { bands: [2.1, -2.8, 0.6, 1.5, -1.8], side: 5.2, sum: 1.2 },
};

export class BgmMix {
    constructor(ctx, { destination, engine, profile = BGM_PROFILES.sanctuary, quality = 'high',mixProfile }) {
        this.ctx = ctx;
        this.engine = engine;
        this.quality = quality;
        this.requestedMixProfile=mixProfile==='classic'?'classic':'modern';
        this.modern=false;
        this.mixGeneration=0;
        this.nodes = new Set();
        this.ducks = new Map();
        const gain = (value = 1) => {
            const node = this.own(ctx.createGain());
            node.gain.value = value;
            return node;
        };
        const filter = (type, freq, q = 0.7) => {
            const node = this.own(ctx.createBiquadFilter());
            node.type = type;
            node.frequency.value = freq;
            node.Q.value = q;
            return node;
        };
        this.input = gain();
        this.output = gain();
        this.userGain = gain();
        this.duckGain = gain();
        this.veilFilter = filter('lowpass', Math.min(18000, 0.45 * ctx.sampleRate));
        this.guardFilter = filter('peaking', 3464, 0.87);
        this.veilSend = gain(0);
        this.veilEcho = this.own(ctx.createDelay(0.5));
        this.veilEcho.delayTime.value = 0.095;
        this.input.connect(this.veilSend);
        this.veilSend.connect(this.veilEcho);
        this.veilEcho.connect(this.guardFilter);
        this.input.connect(this.guardFilter);
        this.guardFilter.connect(this.duckGain);
        this.duckGain.connect(this.veilFilter);
        this.veilFilter.connect(this.userGain);
        this.userGain.connect(this.output);
        this.output.connect(destination);
        // Leave room for effects above the dedicated music bus.
        const protection = { ceiling: 0.7, deClick: true, music:true };
        this.ready = installPeakLimiter(ctx, this.userGain, this.output, () => this.disposed, protection).then((node) => {
            if (!node) return;
            this.limiter = this.own(node);
            this.syncLimiterPhase();
            node.parameters.get('sideFloor').value=this.targets.target?.side[6] ?? 0;
            node.parameters.get('highSideDb').value=this.targets.target?.highSideDb ?? -1.5;
            if (this.depth?.leadReverb) node.parameters.get('impulseFloor').value = .16;
            this.truePeakProtection = true;
        });

        this.fixed = gain();
        this.motion = gain();
        this.fx = gain();
        this.fixed.connect(this.fx);
        this.motion.connect(this.fx);
        this.overlay = gain(0);
        this.fx.connect(engine.bedGain);
        this.fx.connect(this.overlay);
        this.overlay.connect(engine.busSum);
        this.celloBodyBus = filter('highpass', 150);
        this.celloBodyBus.connect(this.motion);
        this.transition = gain();
        this.transitionSend = gain(0);
        this.transitionReturn = gain(0);
        this.tailDelay = this.own(ctx.createDelay(1));
        this.tailDelay.delayTime.value = 0.18;
        this.tailFeedback = gain(0.49);
        // Keep transition tails out of the sustained bed's convolution and delay.
        this.transitionDry = gain(0.85);
        this.transition.connect(this.transitionDry);
        this.transitionDry.connect(engine.busSum);
        this.transition.connect(this.transitionSend);
        this.transitionSend.connect(this.tailDelay);
        this.tailDelay.connect(this.tailFeedback);
        this.tailFeedback.connect(this.tailDelay);
        this.tailDelay.connect(this.transitionReturn);
        this.transitionReturn.connect(engine.busSum);
        this.space = gain(0.25);
        this.highpass = filter('highpass', 320);
        this.space.connect(this.highpass);
        this.wetReturn = filter('lowpass', 8300);
        this.wetReturn.connect(this.fx);
        this.delaySend = filter('highpass', 320);
        this.delaySend.connect(engine.delaySend);
        this.depth = new BgmDepthRouter(ctx, { mix: this, quality });
        this.ready=Promise.all([this.ready,this.depth.installStage()]);
        this.eq = [
            filter('lowshelf', 81),
            filter('peaking', 155, 0.85),
            filter('peaking', 520, 0.75),
            filter('peaking', 2200, 0.78),
            filter('highshelf', 4350),
        ];
        this.trim = gain();
        let last = engine.musicGain;
        for (const node of this.eq) {
            last.connect(node);
            last = node;
        }
        // Reconstruct L/R from the mono sum and a high-passed stereo difference.
        if (ctx.createChannelSplitter && ctx.createChannelMerger) {
            const splitter = this.own(ctx.createChannelSplitter(2));
            const merger = this.own(ctx.createChannelMerger(2));
            const mid = gain(0.5),
                negative = gain(-0.5),
                positive = gain(0.5);
            const side = filter('highpass', 185);
            this.sideBody = filter('peaking', 183, 1.7);
            this.width = gain();
            const invert = gain(-1);
            last.connect(splitter);
            splitter.connect(mid, 0);
            splitter.connect(mid, 1);
            splitter.connect(positive, 0);
            splitter.connect(negative, 1);
            negative.connect(side);
            positive.connect(side);
            const subCut = filter('highpass', 105, 0.7);
            this.sideFilters=[side,subCut];
            side.connect(subCut);
            subCut.connect(this.sideBody);
            this.sideBody.connect(this.width);
            this.width.connect(invert);
            mid.connect(merger, 0, 0);
            mid.connect(merger, 0, 1);
            this.width.connect(merger, 0, 0);
            invert.connect(merger, 0, 1);
            last = merger;
        }
        last.connect(this.trim);
        this.trim.connect(this.input);
        this.setScene(profile, ctx.currentTime);
    }

    own(node) {
        this.nodes.add(node);
        return node;
    }

    collectRoom(now) {
        const old = this.retiring;
        if (!old || now < old.until) return;
        this.highpass.disconnect(old.room);
        old.room.disconnect();
        old.fader.disconnect();
        this.nodes.delete(old.room);
        this.nodes.delete(old.fader);
        this.retiring = null;
        if (this.waitingRoom) {
            const pending = this.waitingRoom;
            this.waitingRoom = null;
            this._exchangeRoom(pending.profile,now,pending.impulse,pending.duration);
        }
    }

    prepareScene(profile) {
        return createBgmImpulse(this.ctx,profile,this.getMixProfile());
    }
    _exchangeRoom(profile,when,impulse=this.prepareScene(profile),duration=this.impulse.duration) {
        this.waitingRoom = null;
        if (this.impulse===impulse) return;
        if (this.retiring) {
            this.waitingRoom = {profile,impulse,duration};
            return;
        }
        const until = when+duration;
        const old = this.roomGain;
        const oldScale=this.roomScale;
        this.roomScale=this.targets.calibration;
        this.retiring = {room:this.room,fader:old,until};
        this.impulse = impulse;
        this.room = this.own(this.ctx.createConvolver());
        this.room.normalize=true;
        this.room.buffer = impulse;
        this.roomGain = this.own(this.ctx.createGain());
        this.roomGain.gain.value = 0;
        this.highpass.connect(this.room);
        this.room.connect(this.roomGain);
        this.roomGain.connect(this.wetReturn);
        old.gain.setValueAtTime(oldScale,when);
        this.roomGain.gain.setValueAtTime(0,when);
        for (let i=1;i<=32;i++) {
            const angle = Math.PI*i/64;
            old.gain.linearRampToValueAtTime(oldScale*Math.cos(angle),when+(until-when)*i/32);
            this.roomGain.gain.linearRampToValueAtTime(this.roomScale*Math.sin(angle),when+(until-when)*i/32);
        }
        this.engine.voices?.observeGraph(when);
    }
    prepareTempoMorph({startBeat,endBeat,targetBpm},transport) {
        const start = transport.timeAtBeat(startBeat), end = transport.timeAtBeat(endBeat);
        const feedback = this.engine._feedback.gain;
        const send = this.engine.delaySend.gain;
        if (end>start) {
            smooth(feedback,Math.max(.12,this.profile.feedback-.1),start,.08);
            smooth(send,.22*10**(-6/20),start,.10);
        }
        const eighth = 30/targetBpm;
        const taps = [this.engine._delayA,this.engine._delayB,this.engine._delayRepeat];
        taps.forEach((tap,i)=>{
            tap.delayTime.cancelScheduledValues(start);
            tap.delayTime.setTargetAtTime(eighth*[1,1.5,2.5][i],end,.15);
        });
        send.setTargetAtTime(.22,end,.15);
        feedback.setTargetAtTime(this.profile.feedback,end,.15);
        this.tempoStableAt = end;
    }
    // Piecewise ramps allow a later intent to hold the exact current value
    // even on AudioParam implementations without cancelAndHoldAtTime.
    cancelSceneMorph(when=this.ctx.currentTime,generation) {
        if (!this.morph || (generation!=null && this.morph.generation!==generation)) return;
        const held = new Map();
        for (const [param,points] of this.morph.curves) {
            const i = points.findLastIndex(p=>p.time<=when);
            const a = points[Math.max(i,0)], b = points[i+1];
            const value = i>=0 && b ? a.value+(b.value-a.value)*(when-a.time)/(b.time-a.time) : a.value;
            held.set(param,value);
            if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
            else {
                param.cancelScheduledValues(when);
                param.linearRampToValueAtTime(value,when);
            }
        }
        this.morph = null;
        return held;
    }
    applySceneMorph({from,to,startBeat,endBeat,transport,level,generation,impulse}) {
        const start = transport.timeAtBeat(startBeat), end = transport.timeAtBeat(endBeat);
        const curves = new Map();
        const held=this.cancelSceneMorph(start);
        this._resolve(to);
        this._exchangeRoom(to,start,this.prepareScene(to));
        const ramp = (param,target,reset) => {
            const log = param===this.trim.gain || param===this.eq[3].frequency || param===this.sideBody?.frequency;
            const initial = reset ?? held?.get(param) ?? param.value;
            if (!held?.has(param)) {
                if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(start);
                else param.cancelScheduledValues(start);
            }
            if (reset!=null) param.setValueAtTime(initial,start);
            const points = [{time:start,value:initial}];
            const beats = param===this.eq[3].Q ? 4 : endBeat-startBeat;
            for (let step=1;step<=32;step++) {
                const u = (1-Math.cos(Math.PI*step/32))/2;
                const time = transport.timeAtBeat(startBeat+beats*step/32);
                const value = log ? initial*(target/initial)**u : initial+(target-initial)*u;
                param.linearRampToValueAtTime(value,time);
                points.push({time,value});
            }
            curves.set(param,points);
        };
        this.profile = to;
        this.depth.setProfile(to,start,{durationSec:end-start});
        this._applyBalance(ramp);
        this._applySpace(ramp,start,false,Math.max(.35,end-start),true);
        ramp(this.space.gain,this.targets.space*LAYERS.wet[level]/.2);
        // One shared bed, not two phase-coherent copies. Ease the sustained
        // layer back slightly under the faster melodic relay.
        if (!this.veil) ramp(this.fixed.gain,to.scene==='boss_rage' ? .94 : to.scene==='combat' ? .97 : 1);
        this.engine._feedback.gain.setTargetAtTime(this.veil ? .38 : to.feedback,Math.max(start,this.tempoStableAt ?? 0),.15);
        this.morph = {generation,from:from.scene,to:to.scene,startBeat,endBeat,start,end,curves};
    }
    getMorphState() {
        if (!this.morph) return null;
        const {curves,...state} = this.morph;
        return {...state,active:this.ctx.currentTime<state.end};
    }
    setScene(profile, when) {
        const restoreBed=this.morph && !this.veil;
        this.waitingRoom = null;
        this.cancelSceneMorph(when);
        if (restoreBed) smooth(this.fixed.gain,1,when,.12);
        const initial = !this.profile || !this.engine.playing;
        const previous=this.modern;
        this._resolve(profile);
        if (this.profile?.scene !== profile.scene || this.impulse!==this.prepareScene(profile)) {
            this.impulse = this.prepareScene(profile);
            this.roomScale=this.targets.calibration;
            this.collectRoom(Infinity);
            if (this.room) {
                smooth(this.roomGain.gain, 0, when, 0.055);
                this.retiring = { room: this.room, fader: this.roomGain, until: when + 0.42 };
                if (initial) this.collectRoom(Infinity);
            }
            this.room = this.own(this.ctx.createConvolver());
            this.room.normalize=true;
            this.room.buffer = this.impulse;
            this.roomGain = this.own(this.ctx.createGain());
            if (!initial) {
                this.roomGain.gain.value = 0;
                smooth(this.roomGain.gain, this.roomScale, when, 0.055);
            } else this.roomGain.gain.value=this.roomScale;
            this.highpass.connect(this.room);
            this.room.connect(this.roomGain);
            this.roomGain.connect(this.wetReturn);
            this.engine.voices?.observeGraph(when);
        }
        this.profile = profile;
        this.depth.setProfile(profile, when);
        const assign = (param, value) => {
            if (initial) {
                // An already-loaded bank can have queued Classic sample EQ
                // before the director selects the initial score in this tick.
                if (this.modern || previous) param.cancelScheduledValues(when);
                param.value = value;
            } else smooth(param, value, when, 0.32);
        };
        this._applyBalance(assign);
        this._applySpace(assign,when,false,initial ? 0 : .32);
        if (previous!==this.modern) this._retargetVoices(when);
        assign(this.space.gain, this.targets.space);
        assign(this.engine._feedback.gain, this.veil ? 0.38 : profile.feedback);
    }

    setTextureBalance(enabled, when) {
        if (enabled === !!this.textureBalance) return;
        this.textureBalance = enabled;
        this._applyBalance((param, value) => smooth(param, value, when, 0.09));
    }

    setSampleBalance(enabled) {
        if (this.disposed || this.sampleBalance === enabled) return;
        this.sampleBalance = enabled;
        if (!this.refreshMixProfile())
            this._applyBalance((param,value) => smooth(param,value,this.ctx.currentTime,0.09));
    }

    getMixProfile() { return this.modern ? 'modern' : 'classic'; }
    resolveMixTargets(context) { return resolveMixTargets(context); }
    _resolve(profile) {
        const director=this.engine.director;
        const mode=resolveMixProfile({scoreMode:director?.scoreMode ?? profile.scoreMode,
            voiceEngine:this.engine.voices?.voiceEngine,sampleReady:this.sampleBalance,
            stemActive:!!this.engine.stemSources?.(),
            hybridSafe:profile.hybridSafe,requestedMixProfile:this.requestedMixProfile});
        this.modern=mode==='modern';
        this.targets=resolveMixTargets({profile,mode,level:director?.level,preset:director?.leadTimbre});
    }
    // The final limiter also carries independent masters. A loaded Modern
    // bank is not a playing score, and fading stems still own the shared bus.
    syncLimiterPhase(when=this.ctx.currentTime) {
        if (!this.limiter || this.disposed) return;
        const {engine,ctx}=this;
        const active=engine.playing || engine.voices?.activeSamples>0;
        const bed=active && !this.profile?.hybridSafe && !engine.stemSources?.();
        const target=Number(this.modern && bed);
        // A/B changes the mix, not the running v2 drum score. Keep the linked
        // slope guard through the crossfade and queued hits, independently of Side.
        const slew=Number(bed && engine.sampler?.packVersion===2 && engine.director?.scoreMode==='leitmotif' &&
            engine.voices?.voiceEngine==='sample' && (this.modern || this.slewTarget===1));
        if (target===this.phaseTarget && slew===this.slewTarget && when>=this.phaseWhen) return;
        const guard=this.limiter.parameters.get('slewGuard');
        guard.cancelScheduledValues(when);
        guard.setValueAtTime(slew,when);
        this.slewTarget=slew;
        const phase=this.limiter.parameters.get('phaseMix');
        if (engine.offline || this.phaseTarget===undefined) {
            phase.cancelScheduledValues(when);
            phase.setValueAtTime(target,when);
        } else {
            // Reach the exact endpoint before a scheduled attack, even at
            // k-rate. An exponential target would never fully bypass DSP.
            const start=Math.max(ctx.currentTime,when-.015-128/ctx.sampleRate);
            if (phase.cancelAndHoldAtTime) phase.cancelAndHoldAtTime(start);
            else {
                phase.cancelScheduledValues(start);
                phase.setValueAtTime(phase.value,start);
            }
            phase.linearRampToValueAtTime(target,start+.015);
        }
        this.phaseTarget=target;
        this.phaseWhen=when;
    }
    _mixTiming(options) {
        const {when,durationSec,rampSec}=options && typeof options==='object' ? options : {};
        const duration=durationSec ?? rampSec;
        return {
            when:Number.isFinite(when) && when>=0 ? when : this.ctx.currentTime,
            durationSec:Number.isFinite(duration) && duration>0 ? Math.max(.08,duration) : .18,
        };
    }
    setMixProfile(profile,options) {
        if (this.disposed || !['classic','modern'].includes(profile)) return false;
        this.refreshMixProfile(options,profile);
        return true;
    }
    refreshMixProfile(options,requested=this.requestedMixProfile) {
        if (this.disposed) return false;
        const timing=this._mixTiming(options);
        const previous=this.modern;
        this.requestedMixProfile=requested;
        this._resolve(this.profile);
        if (previous===this.modern) {
            // Classic can change score tables without changing the room or Stage.
            if (this.balanceKey===this._balanceLayer()) return false;
            this._applyBalance((param,value)=>smooth(param,value,timing.when,.09));
            return true;
        }
        this.applyMixProfile(this.profile,{...timing,generation:++this.mixGeneration});
        return true;
    }
    applyMixProfile(profile,options) {
        if (this.disposed || options?.generation!==this.mixGeneration) return;
        const {when,durationSec}=this._mixTiming(options);
        const initial=!this.engine.playing && !this.engine.transport.running;
        if (initial) {
            this.setScene(profile,when);
            return;
        }
        this.mixStart=when;
        this.mixDuration=durationSec;
        // A new profile owns only the shared balance automation. Retain
        // unrelated scene and transport intents and the original beat clock.
        const assign=(param,target)=>{
            this.morph?.curves.delete(param);
            const from=param.value;
            if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
            else param.cancelScheduledValues(when);
            const duration=param===this.trim.gain ? this.mixDuration : Math.min(.14,this.mixDuration);
            for (let i=1;i<=16;i++) {
                const u=(1-Math.cos(i*Math.PI/16))*.5;
                const value=from>0 && target>0 && (param===this.trim.gain || target>100)
                    ? from*(target/from)**u : from+(target-from)*u;
                param.linearRampToValueAtTime(value,when+duration*i/16);
            }
        };
        this._applyBalance(assign);
        this._applySpace(assign,when,true,this.mixDuration);
        assign(this.space.gain,this.targets.space*LAYERS.wet[this.engine.director.level]/.2);
        this._retargetVoices(when);
        this._exchangeRoom(profile,when,this.prepareScene(profile),.45);
    }
    _retargetVoices(when) {
        for (const voice of this.engine.voices?.active ?? [])
            if (voice.stopAt>when) voice.retargetMix?.(this.modern,when);
    }
    presenceGain(danger=0) {
        const base=danger>.35 ? Math.max(.8,3.2-danger*2.4) : 3.2;
        return base+(this.targets?.target?.presence?.[2] ?? 0);
    }
    _applySpace(assign,when,hot,sceneRampSec,beatMorph=false) {
        const {target,scene}=this.targets;
        const side=target?.side ?? [185,105,scene==='sanctuary'?160:183,1.7,this.profile.sideBody ?? 0];
        if (this.sideBody) {
            assign(this.sideFilters[0].frequency,side[0]);
            assign(this.sideFilters[1].frequency,side[1]);
            assign(this.sideBody.frequency,side[2]);
            assign(this.sideBody.Q,side[3]);
            assign(this.sideBody.gain,side[4]);
        }
        const modern=this.modern;
        // Shape the string fundamentals before compression, not with a second
        // shelf on the master. Keep the danger reduction relative to each scene.
        const {masterEQ,presenceEQ,airShelf}=this.engine;
        assign(masterEQ.frequency,modern?194:280);
        assign(masterEQ.Q,modern?2.3:1);
        assign(masterEQ.gain,target?.bodyDb ?? -2);
        assign(presenceEQ.frequency,modern ? target.presence?.[0] ?? 5100 : 2300);
        assign(presenceEQ.Q,modern ? target.presence?.[1] ?? 1.6 : .8);
        if (modern || this.presenceAdjusted)
            assign(presenceEQ.gain,this.presenceGain(this.engine._playerDanger));
        this.presenceAdjusted=modern;
        assign(airShelf.frequency,modern?5400:6500);
        const {musicComp,compMakeupGain,_wetHPF,_wetLPF}=this.engine;
        const glue=modern && this.engine.sampler?.packVersion===2 ? PUNCH_GLUE[scene] : target?.glue ?? [-18,2.8,10,.012,.22,1.36];
        // Lower makeup also reduces the drive into the existing masterSat.
        [musicComp.threshold,musicComp.ratio,musicComp.knee,musicComp.attack,musicComp.release,
            compMakeupGain.gain].forEach((param,i)=>assign(param,glue[i]));
        assign(_wetHPF.frequency,modern?240:320);
        assign(_wetLPF.frequency,modern?6200:7200);
        assign(this.highpass.frequency,modern?220:320);
        assign(this.highpass.Q,modern ? .60 : .7);
        assign(this.wetReturn.frequency,modern?5500:8300);
        assign(this.wetReturn.Q,modern ? .58 : .7);
        const hp=this.depth.highpasses;
        assign(hp.front.frequency,modern?150:360);
        assign(hp.mid.frequency,modern?145:280);
        assign(hp.rear.frequency,modern?165:320);
        const params=this.depth.stage?.parameters;
        if (params) {
            // Share the 32 beat-domain knots with the native EQ, including
            // tempo changes. A plain scene change uses the local cosine ramp.
            for (const key of ['scene','sceneRampSec','sceneProgress']) params.get(key).cancelScheduledValues(when);
            params.get('sceneRampSec').setValueAtTime(sceneRampSec,when);
            if (beatMorph) assign(params.get('sceneProgress'),1,0);
            else params.get('sceneProgress').setValueAtTime(-1,when);
            params.get('scene').setValueAtTime(Object.keys(MODERN_MOTIF_BALANCE).indexOf(scene),when);
            if (hot) smooth(params.get('modernMix'),Number(modern),when,.018);
            else assign(params.get('modernMix'),Number(modern));
        }
        if (this.limiter) {
            this.syncLimiterPhase(when);
            assign(this.limiter.parameters.get('sideFloor'),side[6] ?? 0);
            assign(this.limiter.parameters.get('highSideDb'),target?.highSideDb ?? -1.5);
        }
    }
    setStagePreset(preset,when=this.ctx.currentTime) {
        // installStage seeds this parameter. Scene lookahead must not own it.
        const param=this.depth.stage?.parameters.get('preset');
        if (!param) return;
        param.cancelScheduledValues(when);
        param.setValueAtTime(Object.keys(MODERN_LEAD_PRESETS).indexOf(preset),when);
    }
    getMixDiagnostics() {
        const stageReady=!!this.depth.stage;
        return {mixProfile:this.getMixProfile(),requestedMixProfile:this.requestedMixProfile,
            effectiveMixProfile:this.getMixProfile(),mixGeneration:this.mixGeneration,stageReady,
            processingMode:stageReady?'worklet':'native-limited',stageError:this.depth.stageError,
            transitionProgress:this.mixDuration ? Math.min(1,Math.max(0,(this.ctx.currentTime-this.mixStart)/this.mixDuration)) : 1,
            irVersion:this.targets.irVersion,leadPreset:this.engine.director?.leadTimbre,
            compressorReductionDb:this.engine.musicComp.reduction,retiringRooms:Number(!!this.retiring),
            ...this.engine.voices?.getDiagnostics()};
    }

    setPerformanceLevel(level,when,immediate) {
        if (!this.modern || this.profile.scene!=='combat' || this.targets.level===level) return;
        this.targets=resolveMixTargets({...this.targets,profile:this.profile,level});
        const end=when+240/this.profile.bpm;
        this._applyDynamics((param,value)=>{
            this.morph?.curves.delete(param);
            if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
            else {
                param.cancelScheduledValues(when);
                param.setValueAtTime(param.value,when);
            }
            if (immediate) param.setValueAtTime(value,when);
            else param.linearRampToValueAtTime(value,end);
        });
    }

    _applyDynamics(assign) {
        const {target,intensity}=this.targets;
        assign(this.trim.gain,this.profile.trim*10**((target.sum+intensity.trimDb)/20));
        assign(this.eq[3].gain,target.bands[3]+target.correction[3]+intensity.presenceDb);
        assign(this.eq[4].gain,target.bands[4]+target.correction[4]+intensity.airDb);
    }

    _balanceLayer() {
        const {profile}=this;
        if (this.modern) return this.targets.target;
        const score=this.engine.director?.scoreMode ?? profile.scoreMode;
        const samples=score==='leitmotif' && !profile.hybridSafe ? MOTIF_BALANCE : SAMPLE_BALANCE;
        return this.sampleBalance ? samples[profile.scene] : this.textureBalance ? TEXTURE_BALANCE[profile.scene] : null;
    }
    _applyBalance(assign) {
        const profile = this.profile;
        const target=this.targets.target;
        const layer=this._balanceLayer();
        this.balanceKey=layer;
        const frequencies=target ? [52,150,target.bodyCut?.[0] ?? 480,2100,8500] : [81,155,520,2200,4350];
        this.eq.forEach((node,i)=>{
            if (i!==3 || target) assign(node.frequency,frequencies[i]);
        });
        assign(this.eq[2].Q,target ? target.bodyCut?.[1] ?? .80 : .75);
        if (target) {
            assign(this.eq[3].Q,.82);
            for (let i=0;i<3;i++) assign(this.eq[i].gain,target.bands[i]+target.correction[i]);
            if (this.width) assign(this.width.gain,target.side[5]);
            this._applyDynamics(assign);
            return;
        }
        assign(this.eq[3].frequency, layer?.presenceHz ?? 2200);
        assign(this.eq[3].Q, layer?.presenceQ ?? 0.78);
        this.eq.forEach((node, i) => assign(node.gain, profile.eq[i] + (layer?.bands[i] ?? 0)));
        if (this.width) assign(this.width.gain, profile.width * 10 ** ((layer?.side ?? 0) / 20));
        assign(this.trim.gain, profile.trim * 10 ** ((layer?.sum ?? 0) / 20));
    }

    setUserGain(value, when = this.ctx.currentTime) {
        smooth(this.userGain.gain, value, when, 0.08);
    }

    setVeil(on, when = this.ctx.currentTime) {
        this.veil = on;
        this.depth.setVeil(on, when);
        smooth(this.motion.gain, on ? 0.0001 : 1, when, on ? 0.035 : 0.12);
        smooth(this.fixed.gain, on ? 0.76 : 1, when, on ? 0.12 : 0.18);
        smooth(this.veilFilter.Q, on ? 0.78 : 0.7, when, 0.1);
        smooth(this.veilSend.gain, on ? 0.65 : 0, when, on ? 0.12 : 0.2);
        smooth(this.engine.fxBus.gain, on ? 0.0001 : 0.85, when, 0.04);
        smooth(this.transitionDry.gain, on ? 0.0001 : 0.85, when, 0.04);
        if (on) smooth(this.transitionReturn.gain, 0, when, 0.04);
        smooth(this.engine._feedback.gain, on ? 0.38 : this.profile.feedback, when, on ? 0.15 : 0.22);
        this.applyCutoff(when);
    }
    setDanger(value, when = this.ctx.currentTime) {
        this.danger = value;
        this.applyCutoff(when);
    }
    applyCutoff(when) {
        const param = this.veilFilter.frequency;
        const limit = this.danger > 0.3 ? 13600 - 10800 * ((this.danger - 0.3) / 0.7) ** 1.15 : 18000;
        const cutoff = Math.min(
            this.veil ? 680 : 18000,
            this.ctx.sampleRate * 0.45,
            limit,
            ...Array.from(this.ducks.values(), (d) => d.cutoffHz ?? 18000)
        );
        if (this.cutoff === cutoff) return;
        this.cutoff = cutoff;
        // Danger and ceremony can retarget an unfinished Veil in the same
        // render quantum. Anchor the exponential ramp explicitly: a cancelled
        // implicit ramp can otherwise mute the filter until its next endpoint.
        const heldHz = Math.max(1, param.value);
        param.cancelScheduledValues?.(when);
        param.setValueAtTime(heldHz, when);
        param.exponentialRampToValueAtTime(cutoff, when + (this.veil ? 0.32 : 0.45));
    }
    setDuck(token, { gain = 1, cutoffHz, band = 0, when = this.ctx.currentTime, tau = 0.08 }) {
        this.ducks.set(token, { gain, cutoffHz, band });
        this.applyDuck(when, tau);
    }
    releaseDuck(token, when = this.ctx.currentTime) {
        const removed = this.ducks.delete(token);
        if (removed) this.applyDuck(when, 0.12);
        return removed;
    }
    applyDuck(when, tau) {
        const values = [...this.ducks.values()];
        smooth(this.duckGain.gain, Math.min(1, ...values.map((d) => d.gain)), when, tau);
        smooth(this.guardFilter.gain, Math.min(0, ...values.map((d) => d.band)), when, tau);
        this.applyCutoff(when);
    }
    getDiagnostics() {
        return { ownedNodes: this.nodes.size, truePeakProtection: !!this.truePeakProtection, veil: !!this.veil };
    }
    dispose() {
        this.disposed = true;
        this.waitingRoom = this.morph = null;
        this.depth.dispose();
        this.leadPreBus=this.accPreBus=null;
        this.limiter?.port.postMessage('dispose');
        this.limiter?.port.close();
        for (const node of this.nodes) node.disconnect();
        this.nodes.clear();
        this.ducks.clear();
    }
}
