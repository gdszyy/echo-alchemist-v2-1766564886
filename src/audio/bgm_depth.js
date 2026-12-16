import { sampleHeadroom } from './bgm_voice_budget.js';
import { STAGE_LANES, MODERN_MOTIF_BALANCE, MODERN_LEAD_PRESETS } from './bgm_modern_mix.js';

const modules = new WeakMap();

// Scene changes can be scheduled ahead of a newer, immediate user gesture.
export function smooth(param, value, when, tau) {
    if (!param || !Number.isFinite(value)) return;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
    else param.cancelScheduledValues?.(when);
    param.setTargetAtTime(value, when, tau);
}

export const DEFAULT_LEAD_FX = Object.freeze({reverb:.65,delay:.42});
const distances = {
    front: { send: 0.18, dry: 1, highpass: 360, cutoff: 12000, delay: 0, width: 0.18 },
    mid: { send: 0.22, dry: 0.95, highpass: 280, cutoff: 9000, delay: 0.005, width: 0.31 },
    rear: { send: 0.26, dry: 0.86, highpass: 320, cutoff: 6800, delay: 0.011, width: 0.46 },
};

export class BgmDepthRouter {
    constructor(ctx, { mix, own = node => mix.own(node), quality }) {
        this.mix = mix;
        this.quality = quality;
        this.leadFx = {...DEFAULT_LEAD_FX};
        this.sends = {};
        this.highpasses = {};
        for (const [name, settings] of Object.entries(distances)) {
            const hp = own(ctx.createBiquadFilter());
            hp.type = 'highpass';
            hp.frequency.value = settings.highpass;
            this.highpasses[name]=hp;
            if (settings.delay) {
                const delay = own(ctx.createDelay(0.04));
                delay.delayTime.value = settings.delay;
                hp.connect(delay);
                delay.connect(mix.space);
            } else hp.connect(mix.space);
            for (const group of name === 'rear' ? ['rearFixed', 'rearMotion'] : [name]) {
                const send = own(ctx.createGain());
                send.gain.value = settings.send;
                send.connect(hp);
                this.sends[group] = send;
            }
        }
        this.echo = own(ctx.createGain());
        this.echo.gain.value = 0.15;
        this.echo.connect(mix.delaySend);
        this.viola = own(ctx.createBiquadFilter());
        this.viola.type = 'highpass';
        this.viola.frequency.value = 210;
        this.viola.connect(mix.motion);
    }

    async installStage() {
        const {mix}=this;
        const {ctx,engine}=mix;
        if (!ctx.audioWorklet || typeof AudioWorkletNode==='undefined') return;
        let stage;
        try {
            if (!modules.has(ctx)) modules.set(ctx,
                ctx.audioWorklet.addModule(new URL('./bgm_stage.worklet.js',import.meta.url)));
            await modules.get(ctx);
            if (this.disposed) return;
            stage=new AudioWorkletNode(ctx,'ea-bgm-stage-v1',{
                numberOfInputs:2+STAGE_LANES.length,numberOfOutputs:9,outputChannelCount:Array(9).fill(2),
                processorOptions:{lanes:STAGE_LANES,low:this.quality==='low',
                    scenes:Object.values(MODERN_MOTIF_BALANCE),presets:Object.values(MODERN_LEAD_PRESETS)},
            });
            stage.gain=stage.parameters.get('echoGain');
            stage.gain.value=this.veil ? 0 : .15;
            stage.parameters.get('modernMix').value=Number(mix.modern);
            stage.parameters.get('scene').value=Object.keys(MODERN_MOTIF_BALANCE).indexOf(mix.profile.scene);
            stage.parameters.get('preset').value=Object.keys(MODERN_LEAD_PRESETS).indexOf(engine.director.leadTimbre);
            // All returns are downstream. Ports 5 and 6 are observation
            // outputs on the same node, not extra GainNodes or monitor sends.
            const returns=[mix.delaySend,mix.motion,mix.fixed,mix.celloBodyBus,this.viola,
                null,null,engine.reverbSend,mix.space];
            returns.forEach((node,i)=>{ if (node) stage.connect(node,i); });
            if (this.leadReverb) {
                this.leadReverb.connect(stage,0,1);
                this.leadReverb.disconnect(engine.reverbSend);
            }
            const old=this.echo;
            for (const voice of engine.voices.active) {
                if (voice.echo===old) {
                    voice.env.disconnect(old);
                    voice.env.connect(stage);
                    voice.echo=stage;
                }
            }
            old.disconnect();
            mix.nodes.delete(old);
            this.stage=this.echo=mix.own(stage);
            mix.leadPreBus={node:stage,output:5};
            mix.accPreBus={node:stage,output:6};
        } catch (error) {
            stage?.disconnect();
            stage?.port.close();
            this.stageError=String(error);
        }
    }

    // The cathedral IR already starts with 16 ms of silence. A second delay
    // would double the pre-delay. Only the two sends need new nodes.
    enableLead() {
        if (this.disposed || this.leadReverb) return;
        const {ctx,engine}=this.mix;
        const voices=engine.voices;
        const free=sampleHeadroom(this.quality,voices._usage(ctx.currentTime),voices.allocator.transitionCount());
        if (free.nodes<2) return; // Retry after the outgoing voices end.
        this.leadReverb=this.mix.own(ctx.createGain());
        this.leadDelay=this.mix.own(ctx.createGain());
        this.leadReverb.gain.value=this.veil ? 0 : this.leadFx.reverb;
        this.leadDelay.gain.value=this.veil ? 0 : this.leadFx.delay;
        if (this.stage) this.leadReverb.connect(this.stage,0,1);
        else this.leadReverb.connect(engine.reverbSend);
        this.leadDelay.connect(this.mix.delaySend);
        this.mix.limiter?.parameters.get('impulseFloor').setValueAtTime(.16,ctx.currentTime);
        voices.observeGraph(ctx.currentTime);
    }

    disableLead() {
        if (!this.leadReverb) return;
        for (const node of [this.leadReverb,this.leadDelay]) {
            node.disconnect();
            this.mix.nodes.delete(node);
        }
        this.leadReverb=this.leadDelay=null;
        this.mix.limiter?.parameters.get('impulseFloor').setValueAtTime(.28,this.mix.ctx.currentTime);
    }

    getLeadFx() { return {...this.leadFx}; }
    setLeadFx(values) {
        if (!this.disposed) {
            for (const key of ['reverb','delay']) {
                const value=values?.[key];
                if (Number.isFinite(value)) this.leadFx[key]=Math.max(0,Math.min(1.5,value));
            }
            this._smoothLead(this.mix.ctx.currentTime);
        }
        return this.getLeadFx();
    }
    _smoothLead(when) {
        if (!this.leadReverb) return;
        smooth(this.leadReverb.gain,this.veil ? 0 : this.leadFx.reverb,when,.04);
        smooth(this.leadDelay.gain,this.veil ? 0 : this.leadFx.delay,when,.04);
    }

    routeFor(note,voice) {
        if (this.disposed) return null;
        const { role, textureId, fixed, depth } = note;
        const name = fixed ? 'rear' : depth ?? (role === 'brass' ? 'front' : 'mid');
        const group = name === 'rear' ? (fixed ? 'rearFixed' : 'rearMotion') : name;
        const out = fixed ? this.mix.fixed : textureId === 'violaInner' ? this.viola :
            role === 'cello' ? this.mix.celloBodyBus : this.mix.motion;
        const route={...distances[name],out,stageRoute:voice?.port,roleGroup:voice?.key};
        if ((note.motifLead || note.leadChime) && this.leadReverb) {
            return {...route,input:this.leadReverb,echo:this.leadDelay};
        }
        return { ...route, input: this.sends[group],
            echo: role === 'pluck' || role === 'bell' ? this.echo : null };
    }

    setProfile(profile, when, {durationSec}={}) {
        if (this.disposed) return;
        this.profile = profile.id;
        if (durationSec && !this.veil) {
            const tau = Math.min(.75,Math.max(.35,durationSec/4));
            for (const [name,send] of Object.entries(this.sends)) {
                smooth(send.gain,(distances[name] ?? distances.rear).send,when,tau);
            }
            return;
        }
        this.setVeil(this.veil, when);
    }
    setVeil(enabled, when) {
        if (this.disposed) return;
        this.veil = !!enabled;
        this._smoothLead(when);
        for (const [name, send] of Object.entries(this.sends)) {
            const amount = (distances[name] ?? distances.rear).send;
            const scale = name === 'rearFixed' ? 0.76 : 0.0001;
            smooth(send.gain,enabled ? amount * scale : amount,when,0.035);
        }
        smooth(this.echo.gain,enabled ? 0 : 0.15,when,0.035);
    }
    getDiagnostics() {
        if (this.disposed) return { profile: this.profile, veil: this.veil, sends: {} };
        return { profile: this.profile, veil: this.veil,
            sends: Object.fromEntries(Object.entries(this.sends).map(([k,v]) => [k,v.gain.value])) };
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.disableLead();
        this.stage?.port.postMessage('dispose');
        this.stage?.port.close();
        this.stage=null;
        this.highpasses={};
        // BgmMix owns and disconnects the rest of the shared graph.
        this.sends = {};
        this.echo = this.viola = this.mix = null;
    }
}
