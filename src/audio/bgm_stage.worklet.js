// No graph mutations or coefficient messages at render time. AudioParams
// timestamp every change, including changes queued before startRendering().
const db = value => 10 ** (value / 20);
const pole = ms => 1 - Math.exp(-1000 / (sampleRate * ms));
const unit = x => Math.min(1, Math.max(0, x));
const soften = {
    strings:[4350,1.4,-2.8,7,115], pluck:[5000,2,-1.8,10,75],
    bell:[3900,2,-3.8,6,160], brass:[4200,1.3,-2.7,9,125],
    metal:[5300,1.2,-3,3,85], bus:[4750,.9,-1.5,10,140],
};
// One set of coefficients per stereo pair. The control thread only sends
// scene/preset indices; the processor owns both the targets and filter history.
class Filter {
    constructor() {
        this.b0=1;
        this.b1=this.b2=this.a1=this.a2=0;
        this.identity=true;
        this.initialized=false;
        this.pending=false;
        this.clear();
    }
    clear() {
        this.l1=this.l2=this.r1=this.r2=0;
    }
    // RBJ peaking EQ, high shelf (Q=0) or constant-peak bandpass (gain omitted).
    set(freq,q,gain) {
        const w=2*Math.PI*freq/sampleRate, c=Math.cos(w), s=Math.sin(w);
        const a=q ? s/(2*q) : 0;
        if (gain===0) {
            this.tb0=1;
            this.tb1=this.tb2=this.ta1=this.ta2=0;
        } else if (gain===undefined) {
            this.tb0=a/(1+a);
            this.tb1=0;
            this.tb2=-this.tb0;
            this.ta1=-2*c/(1+a);
            this.ta2=(1-a)/(1+a);
        } else if (q) {
            const A=db(gain/2), norm=1+a/A;
            this.tb0=(1+a*A)/norm;
            this.tb1=this.ta1=-2*c/norm;
            this.tb2=(1-a*A)/norm;
            this.ta2=(1-a/A)/norm;
        } else {
            const A=db(gain/2), m=A-1, p=A+1, k=Math.sqrt(2*A)*s, norm=p-m*c+k;
            this.tb0=A*(p+m*c+k)/norm;
            this.tb1=-2*A*(m+p*c)/norm;
            this.tb2=A*(p+m*c-k)/norm;
            this.ta1=2*(m-p*c)/norm;
            this.ta2=(p-m*c-k)/norm;
        }
        this.pending=true;
        if (!this.initialized) this.advance(1);
        this.initialized=true;
    }
    advance(fraction) {
        if (!this.pending) return;
        if (fraction>=1) {
            this.b0=this.tb0; this.b1=this.tb1; this.b2=this.tb2;
            this.a1=this.ta1; this.a2=this.ta2;
            this.pending=false;
            this.identity=this.b0===1 && !this.b1 && !this.b2 && !this.a1 && !this.a2;
            if (this.identity) this.clear();
            return;
        }
        this.identity=false;
        this.b0+=(this.tb0-this.b0)*fraction;
        this.b1+=(this.tb1-this.b1)*fraction;
        this.b2+=(this.tb2-this.b2)*fraction;
        this.a1+=(this.ta1-this.a1)*fraction;
        this.a2+=(this.ta2-this.a2)*fraction;
    }
    // DF-II transposed, block-local state. Input and output may alias.
    run(left,right,outL,outR,n) {
        if (this.identity) {
            if (left!==outL) {
                for (let i=0;i<n;i++) { outL[i]=left[i]; outR[i]=right[i]; }
            }
            return;
        }
        const {b0,b1,b2,a1,a2}=this;
        let {l1,l2,r1,r2}=this;
        for (let i=0;i<n;i++) {
            const l=left[i],r=right[i];
            const yl=b0*l+l1, yr=b0*r+r1;
            l1=b1*l-a1*yl+l2; l2=b2*l-a2*yl;
            r1=b1*r-a1*yr+r2; r2=b2*r-a2*yr;
            outL[i]=yl;
            outR[i]=yr;
        }
        this.l1=l1; this.l2=l2; this.r1=r1; this.r2=r2;
    }
}

const rms=pole(18), attack=pole(12), dc=pole(1000/(2*Math.PI*15));
const fast=pole(2.5), body=pole(50), shapeSlew=pole(1.5);
const tailFrames=Math.ceil(.09*sampleRate);
const logScale=10/Math.LN10;
const cosine=x=>.5-.5*Math.cos(Math.PI*unit(x));
const pickRise=pole(9), pickBody=pole(95);

// Spread a pick/metal attack across early reflections instead of cutting
// the air shelf. A complementary split leaves the low fundamental in time.
// Matched allpasses on L/R. The last reflection only blooms in Rage.
const splitGain=1/(1+Math.tan(Math.PI*2050/sampleRate));
class AttackDiffuser {
    constructor() {
        this.lines=[7.1,13.7,26.3,48.9,103].map(ms=>({
            samples:new Float32Array(2*Math.round(ms*.001*sampleRate)), head:0,
        }));
        this.rageLine=this.lines.at(-1);
        this.clear();
    }
    clear() {
        this.prevL=this.prevR=this.hpL=this.hpR=0;
        for (const line of this.lines) line.samples.fill(0);
    }
    process(l,r,tmpL,tmpR,n,mix,rage) {
        const feedback=2*splitGain-1;
        let {prevL,prevR,hpL,hpR}=this;
        for (let i=0;i<n;i++) {
            hpL=splitGain*(l[i]-prevL)+feedback*hpL;
            hpR=splitGain*(r[i]-prevR)+feedback*hpR;
            prevL=l[i]; prevR=r[i];
            tmpL[i]=hpL; tmpR[i]=hpR;
            l[i]-=mix*hpL; r[i]-=mix*hpR;
        }
        this.prevL=prevL; this.prevR=prevR; this.hpL=hpL; this.hpR=hpR;
        const reflection=.56+.11*rage;
        for (const line of this.lines) {
            const last=line===this.rageLine;
            if (last && !rage) {
                if (this.rageActive) line.samples.fill(0);
                this.rageActive=false;
                continue;
            }
            if (last) this.rageActive=true;
            const data=line.samples;
            let j=line.head;
            for (let i=0;i<n;i++) {
                const a=tmpL[i],b=tmpR[i];
                const x=data[j]+reflection*a,y=data[j+1]+reflection*b;
                data[j]=a-reflection*x; data[j+1]=b-reflection*y;
                tmpL[i]=last ? a+rage*(x-a) : x;
                tmpR[i]=last ? b+rage*(y-b) : y;
                j+=2;
                if (j===data.length) j=0;
            }
            line.head=j;
        }
        for (let i=0;i<n;i++) {
            l[i]+=mix*tmpL[i]; r[i]+=mix*tmpR[i];
        }
    }
}

function empty(left,right,n) {
    if (!left) return true;
    for (let i=0;i<n;i++) {
        if (Math.abs(left[i])>=1e-12 || Math.abs(right[i])>=1e-12) return false;
    }
    return true;
}

// Only tame the extra shelf energy above the knee, not the original hit.
// A linked instantaneous knee catches attacks before the 18 ms detector.
function shelfScale(peak) {
    if (peak<=.032) return 1;
    const over=peak-.032;
    return (.032+.024*over/(.024+over))/peak;
}

class Lane {
    constructor(info,low) {
        Object.assign(this,info);
        this.low=low;
        this.left=low ? Math.SQRT2*Math.cos((1+this.pan)*Math.PI/4) : 1;
        this.right=low ? Math.SQRT2*Math.sin((1+this.pan)*Math.PI/4) : 1;
        this.lp=low && info.out===2 && info.key!=='bass' ? 1-Math.exp(-2*Math.PI*4250/sampleRate) : 1;
        this.body=new Filter();
        this.presence=new Filter();
        this.eq=Array.from({length:4},()=>new Filter());
        this.detector=new Filter();
        this.detector.set(1900,.62);
        this.edge=new Filter();
        this.edge.set(4950,1.43);
        this.deharsh=new Filter();
        this.memory=new Float64Array(2);
        this.bias=new Float64Array(2);
        this.level=this.edgeLevel=this.amount=this.tail=0;
        this.control=0;
        this.gain=1;
        if (!info.theme && ['rim','cymbal','anvil','frameDrum','gong','crashL','crashR'].includes(info.key))
            this.diffuser=new AttackDiffuser();
        const group=['strings','inner','lowStrings','viola'].includes(info.key) ? 'strings' :
            ['rim','cymbal','anvil','crashL','crashR'].includes(info.key) ? 'metal' : info.key;
        const shape=soften[group] ?? soften.bus;
        this.deharsh.set(shape[0],shape[1],shape[2]);
        this.rise=pole(shape[3]);
        this.fall=pole(shape[4]);
    }
    configure(scene,preset,initial) {
        const air=this.lead && preset.filters[3];
        if (air) this.eq[3].set(...air);
        else this.eq[3].set(5400,0,this.weight===.15 ? Math.min(1,scene.airDb) : scene.airDb);
        if (this.lead) {
            this.sceneTarget=db(scene.lead[0]);
            this.presetTarget=db(preset.db);
            if (initial) {
                this.sceneGain=this.sceneTarget;
                this.presetGain=this.presetTarget;
                this.gain=this.sceneGain*this.presetGain;
            }
            this.body.set(scene.lead[1],scene.lead[2],scene.lead[3]);
            for (let j=0;j<3;j++) this.eq[j].set(...preset.filters[j]);
        } else if (this.key==='bass') {
            this.body.set(46,.8,scene.bass[0]);
            this.presence.set(100,.95,scene.bass[1]);
        } else if (this.weight) {
            this.body.set(scene.box[0],scene.box[1],scene.box[2]*this.weight);
            const extra=this.out===2 ? preset.bedCut : 0;
            this.presence.set(scene.pocket[0],scene.pocket[1],(scene.pocket[2]-extra)*this.weight);
        }
    }
    advance(sceneStep,presetStep) {
        // Advance idle lanes too. The first attack after a rest must inherit
        // the current bar's EQ, not restart the morph at the old scene.
        this.body.advance(sceneStep);
        this.presence.advance(this.out===2 ? Math.min(sceneStep,presetStep) : sceneStep);
        this.eq[3].advance(this.lead ? Math.min(sceneStep,presetStep) : sceneStep);
        if (this.lead) {
            for (let j=0;j<3;j++) this.eq[j].advance(presetStep);
            this.sceneGain+=(this.sceneTarget-this.sceneGain)*sceneStep;
            this.presetGain+=(this.presetTarget-this.presetGain)*presetStep;
        }
    }
    reset() {
        if (!this.tail) return;
        this.tail=this.level=this.edgeLevel=this.amount=this.control=0;
        this.memory.fill(0);
        this.diffuser?.clear();
        this.bias.fill(0);
        this.body.clear(); this.presence.clear();
        this.detector.clear(); this.edge.clear(); this.deharsh.clear();
        for (let i=0;i<4;i++) this.eq[i].clear();
    }
    process(input,output,tap,stage,n,params) {
        const left=input[0], right=input[1] ?? left;
        const silent=empty(left,right,n);
        if (silent && !this.tail) {
            if (this.lead) this.gain=this.sceneGain*this.presetGain;
            return;
        }
        if (!silent) this.tail=this.diffuser ? .55*sampleRate : tailFrames;
        const {l,r,auxL,auxR,keyL,keyR,edgeL,edgeR,brightL,brightR,blend}=stage;
        const inL=left ?? stage.zero, inR=right ?? stage.zero;
        if (this.lp===1) this.body.run(inL,inR,l,r,n);
        else {
            const lp=this.lp;
            let a=this.memory[0],b=this.memory[1];
            for (let i=0;i<n;i++) {
                l[i]=a+=(inL[i]-a)*lp;
                r[i]=b+=(inR[i]-b)*lp;
            }
            this.memory[0]=a; this.memory[1]=b;
            this.body.run(l,r,l,r,n);
        }
        if (this.lead) {
            for (let j=0;j<3;j++) this.eq[j].run(l,r,l,r,n);
            let gain=this.gain;
            this.gain=this.sceneGain*this.presetGain;
            const increment=(this.gain-gain)/n;
            for (let i=0;i<n;i++) {
                gain+=increment;
                l[i]*=gain; r[i]*=gain;
            }
        } else if (this.key==='bass') {
            this.presence.run(l,r,l,r,n);
            const duck=stage.duck;
            for (let i=0;i<n;i++) {
                const gain=1+duck[i]*stage.duckGain;
                l[i]*=gain; r[i]*=gain;
            }
        } else if (!this.presence.identity) {
            this.presence.run(l,r,auxL,auxR,n);
            const activity=stage.activity, depth=params.pocketDepth[0];
            for (let i=0;i<n;i++) {
                const weight=activity[i]*depth;
                l[i]+=(auxL[i]-l[i])*weight;
                r[i]+=(auxR[i]-r[i])*weight;
            }
        }
        this.detector.run(l,r,keyL,keyR,n);
        this.edge.run(l,r,edgeL,edgeR,n);
        this.deharsh.run(l,r,auxL,auxR,n);
        let {level,edgeLevel,amount,control}=this;
        const {rise,fall}=this;
        const activity=this.lead ? stage.activity : null;
        for (let i=0;i<n;i++) {
            const power=.5*(keyL[i]*keyL[i]+keyR[i]*keyR[i]);
            const edge=.5*(edgeL[i]*edgeL[i]+edgeR[i]*edgeR[i]);
            if (activity) activity[i]+=power;
            l[i]+=(auxL[i]-l[i])*amount;
            r[i]+=(auxR[i]-r[i])*amount;
            auxL[i]=edgeLevel;
            level+=(power-level)*rms;
            edgeLevel+=(edge-edgeLevel)*rms;
            // Sample the slow control signal at 3 kHz, keep both followers
            // and gain smoothing at audio rate.
            if ((i&15)===0) control=edgeLevel<1e-11 ? 0 :
                unit((logScale*Math.log(edgeLevel/(level+1e-14))+7)/6);
            amount+=(control-amount)*(control>amount ? rise : fall);
        }
        this.level=level; this.edgeLevel=edgeLevel; this.amount=amount; this.control=control;
        this.eq[3].run(l,r,brightL,brightR,n);
        const boost=this.eq[3].tb0>1 || this.eq[3].b0>1;
        for (let i=0;i<n;i++) {
            const dl=brightL[i]-l[i],dr=brightR[i]-r[i];
            const scale=(boost ? shelfScale(Math.max(Math.abs(dl),Math.abs(dr))) : 1)/(1+800*auxL[i]);
            l[i]+=dl*scale; r[i]+=dr*scale;
        }
        // Reuse the detector scratch space. Retain a direct treble path for
        // the Sanctuary pick, then fade it out as the full kit takes over.
        if (this.diffuser) this.diffuser.process(l,r,keyL,keyR,n,1-.48*stage.sanctuary,stage.rage);
        const width=this.low ? params.lowWidth[0] : params.highWidth[0];
        const panL=1+(this.left-1)*width, panR=1+(this.right-1)*width;
        const outL=output[0],outR=output[1],tapL=tap[0],tapR=tap[1];
        const duck=this.key==='kick' ? stage.duck : null;
        let biasL=this.bias[0],biasR=this.bias[1];
        for (let i=0;i<n;i++) {
            let a=l[i],b=r[i];
            a+=.20*(Math.tanh(.8*(a+.025*a*a))/.8-a);
            b+=.20*(Math.tanh(.8*(b+.025*b*b))/.8-b);
            biasL+=(a-biasL)*dc;
            biasR+=(b-biasR)*dc;
            const x=inL[i],y=inR[i];
            const dryL=x+((a-biasL)*panL-x)*blend[i];
            const dryR=y+((b-biasR)*panR-y)*blend[i];
            outL[i]+=dryL; outR[i]+=dryR;
            tapL[i]+=dryL; tapR[i]+=dryR;
            if (duck) duck[i]+=.5*(x*x+y*y);
        }
        this.bias[0]=biasL; this.bias[1]=biasR;
        if (silent) {
            if (this.tail<=n) this.reset();
            else this.tail-=n;
        }
    }
}

class BgmStageProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
        return Object.entries({echoGain:.15,modernMix:0,pocketDepth:1,lowWidth:1,highWidth:1,
            roomSendScale:1,leadHallShare:.65,scene:0,preset:0,sceneRampSec:0,sceneProgress:-1}).map(([name,defaultValue])=>
                ({name,defaultValue,automationRate:'k-rate'}));
    }
    constructor({processorOptions:options}) {
        super();
        this.scenes=options.scenes;
        this.presets=options.presets;
        this.lanes=options.lanes.map(info=>new Lane(info,options.low));
        // Keep the same summation order on both paths (Float32 output buses).
        this.order=this.lanes.map((_,i)=>i);
        const keyed=i=>Number(this.lanes[i].lead || this.lanes[i].key==='kick');
        this.order.sort((a,b)=>keyed(b)-keyed(a));
        // One reusable work area for all lanes; no buffer allocations on the render thread.
        for (const name of ['l','r','auxL','auxR','keyL','keyR','edgeL','edgeR','brightL','brightR','zero'])
            this[name]=new Float64Array(2048);
        this.rel=this.duckGain=this.duckIn=this.duckOut=this.attackLift=0;
        this.activity=new Float64Array(2048);
        this.duck=new Float64Array(2048);
        this.blend=new Float64Array(2048);
        this.energy=this.envelope=this.hold=this.kick=0;
        this.fastPower=this.bodyPower=this.shaping=0;
        this.rage=this.sanctuary=this.pickFast=this.pickSlow=0;
        this.pickBands=Array.from({length:6},()=>{
            const band=new Filter();
            band.set(3400,.95);
            return band;
        });
        this.port.onmessage=({data})=>{
            if (data==='dispose') this.closed=true;
            // Pull only from the visible lab. Report the centre-frequency
            // reduction of a full-weight lane, not the raw detector level.
            if (data==='meter' && !this.closed) {
                const amount=this.envelope*this.blend[0];
                const leadPocketDb=this.scene ? 20*Math.log10(1+amount*(db(this.scene.pocket[2])-1)) : 0;
                this.port.postMessage({leadPocketDb});
            }
        };
    }
    // Recover the front of attacks without raising the compression ratio.
    // One linked, bounded envelope for dry lanes and their two analysis taps.
    shapeAttacks(outputs,n,amount) {
        const lead=outputs[5], acc=outputs[6];
        for (let i=0;i<n;i++) {
            const l=lead[0][i]+acc[0][i], r=lead[1][i]+acc[1][i];
            const power=.5*(l*l+r*r);
            this.fastPower+=(power-this.fastPower)*fast;
            this.bodyPower+=(power-this.bodyPower)*body;
            const spread=(this.fastPower-this.bodyPower)/(this.fastPower+this.bodyPower+1e-5);
            this.shaping+=(spread-this.shaping)*shapeSlew;
            const gain=1+this.blend[i]*amount*this.shaping/(1+20*this.fastPower);
            for (let port=1;port<=6;port++) {
                outputs[port][0][i]*=gain;
                outputs[port][1][i]*=gain;
            }
        }
    }
    // Detect bow/pick contrast on the summed upper mids, not on the bass.
    // Use the same linked envelope for the four dry outputs and both taps.
    shapePicks(outputs,n) {
        const {l,r,keyL,keyR,auxL,auxR}=this;
        const lead=outputs[5], bed=outputs[6];
        this.pickBands[4].run(lead[0],lead[1],l,r,n);
        this.pickBands[5].run(bed[0],bed[1],auxL,auxR,n);
        let quick=this.pickFast,slow=this.pickSlow;
        for (let i=0;i<n;i++) {
            const a=l[i]+auxL[i], b=r[i]+auxR[i], power=.5*(a*a+b*b);
            quick+=(power-quick)*pickRise;
            slow+=(power-slow)*pickBody;
            const contrast=(quick-slow)/(quick+slow+1e-11);
            const amount=1.95*this.sanctuary*this.blend[i]*Math.max(-.48,Math.min(.62,contrast-.18));
            lead[0][i]+=amount*l[i]; lead[1][i]+=amount*r[i];
            bed[0][i]+=amount*auxL[i]; bed[1][i]+=amount*auxR[i];
            l[i]=amount;
        }
        this.pickFast=quick; this.pickSlow=slow;
        for (let port=1;port<=4;port++) {
            const left=outputs[port][0], right=outputs[port][1];
            this.pickBands[port-1].run(left,right,keyL,keyR,n);
            for (let i=0;i<n;i++) {
                left[i]+=l[i]*keyL[i]; right[i]+=l[i]*keyR[i];
            }
        }
    }
    update(scene,preset,p,n) {
        const initial=!this.scene;
        const phase=p.sceneProgress?.[0] ?? -1;
        const retarget=scene!==this.scene || (phase>=0 && phase<this.phase);
        const newPreset=preset!==this.preset;
        this.phase=phase;
        if (retarget || newPreset) {
            this.scene=scene;
            this.preset=preset;
            if (retarget) {
                this.duration=initial ? 0 : (p.sceneRampSec?.[0] ?? .32)*sampleRate;
                this.elapsed=this.progress=0;
                this.relTarget=pole(scene===this.scenes[0]?200:150);
                this.duckTarget=db(scene.bass[2] ? -2.5 : 0)-1;
                this.inTarget=pole(4);
                this.outTarget=pole(100);
            }
            if (newPreset) this.presetFrames=initial ? 0 : .12*sampleRate;
            for (const lane of this.lanes) lane.configure(scene,preset,initial);
        }
        if (!retarget && !newPreset && this.progress===1 && !this.presetFrames) return;
        this.elapsed+=n;
        const previous=this.progress;
        const next=phase>=0 ? unit(phase) : cosine(this.elapsed/Math.max(1,this.duration));
        this.progress=this.duration ? Math.max(previous,next) : 1;
        // Move by the remaining fraction, so a reversal starts at the audible
        // values and reaches the exact endpoint of the shared native EQ curve.
        const step=this.progress>=1 ? 1 : (this.progress-previous)/(1-previous);
        const presetStep=this.presetFrames>n ? n/this.presetFrames : 1;
        this.presetFrames=Math.max(0,this.presetFrames-n);
        this.rel+=(this.relTarget-this.rel)*step;
        this.duckGain+=(this.duckTarget-this.duckGain)*step;
        this.duckIn+=(this.inTarget-this.duckIn)*step;
        this.duckOut+=(this.outTarget-this.duckOut)*step;
        this.attackLift+=(scene.attackLift-this.attackLift)*step;
        const sanctuary=Number(scene===this.scenes[0]);
        this.sanctuary+=(sanctuary-this.sanctuary)*step;
        this.rage+=(Number(scene===this.scenes[3])-this.rage)*step;
        for (let j=0;j<this.lanes.length;j++) this.lanes[j].advance(step,presetStep);
    }
    passThrough(inputs,outputs,p,n) {
        for (let c=0;c<2;c++) {
            const echo=inputs[0][c] ?? inputs[0][0], wet=inputs[1][c] ?? inputs[1][0];
            if (wet) outputs[7][c].set(wet);
            if (echo) for (let i=0;i<n;i++) outputs[0][c][i]=echo[i]*p.echoGain[0];
        }
        for (let k=0;k<this.order.length;k++) {
            const j=this.order[k];
            const lane=this.lanes[j],input=inputs[j+2];
            if (!input[0]) continue;
            const out=outputs[lane.out], tap=outputs[lane.lead ? 5 : 6];
            for (let c=0;c<2;c++) {
                const x=input[c] ?? input[0], a=out[c], b=tap[c];
                for (let i=0;i<n;i++) { a[i]+=x[i]; b[i]+=x[i]; }
            }
        }
    }
    process(inputs,outputs,p) {
        if (this.closed) return false;
        const scene=this.scenes[Math.round(p.scene[0])], preset=this.presets[Math.round(p.preset[0])];
        const n=outputs[0][0].length;
        const target=p.modernMix[0];
        const from=this.previousMix ?? target;
        this.previousMix=target;
        if (!target && !from) {
            if (this.scene) {
                for (const lane of this.lanes) lane.reset();
                this.scene=this.preset=null;
                this.energy=this.envelope=this.hold=this.kick=0;
                this.fastPower=this.bodyPower=this.shaping=0;
                this.sanctuary=this.pickFast=this.pickSlow=0;
                for (const band of this.pickBands) band.clear();
            }
            this.passThrough(inputs,outputs,p,n);
            return true;
        }
        this.update(scene,preset,p,n);
        for (let i=0;i<n;i++) this.blend[i]=from+(target-from)*(i+1)/n;
        for (let c=0;c<2;c++) {
            const echo=inputs[0][c] ?? inputs[0][0], wet=inputs[1][c] ?? inputs[1][0];
            for (let i=0;i<n;i++) {
                const hall=this.blend[i]*p.leadHallShare[0];
                outputs[0][c][i]=(echo?.[i] ?? 0)*p.echoGain[0];
                outputs[7][c][i]=(wet?.[i] ?? 0)*(1-hall);
                outputs[8][c][i]=(wet?.[i] ?? 0)*hall*p.roomSendScale[0];
            }
        }
        this.activity.fill(0,0,n);
        this.duck.fill(0,0,n);
        // The detector sums channel powers, not waveforms. Compute the whole
        // key block before applying one linked envelope to the other lanes.
        for (let j=0;j<this.lanes.length;j++) {
            const lane=this.lanes[j];
            if (lane.lead || lane.key==='kick')
                lane.process(inputs[j+2],outputs[lane.out],outputs[lane.lead?5:6],this,n,p);
        }
        for (let i=0;i<n;i++) {
            this.energy+=(this.activity[i]-this.energy)*rms;
            let control=unit((10*Math.log10(this.energy+1e-14)+40)/15);
            if (control>=this.envelope) this.hold=.035*sampleRate;
            else if (this.hold>0) { control=this.envelope; this.hold--; }
            this.envelope+=(control-this.envelope)*(control>this.envelope ? attack : this.rel);
            this.activity[i]=this.envelope;
            const kick=unit(this.duck[i]*400);
            this.kick+=(kick-this.kick)*(kick>this.kick ? this.duckIn : this.duckOut);
            this.duck[i]=this.kick;
        }
        for (let j=0;j<this.lanes.length;j++) {
            const lane=this.lanes[j];
            if (!lane.lead && lane.key!=='kick') lane.process(inputs[j+2],outputs[lane.out],outputs[6],this,n,p);
        }
        this.shapeAttacks(outputs,n,this.attackLift);
        if (this.sanctuary) this.shapePicks(outputs,n);
        return true;
    }
}
registerProcessor('ea-bgm-stage-v1',BgmStageProcessor);
