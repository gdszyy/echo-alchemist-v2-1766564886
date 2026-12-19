// Three fractional phases plus the original samples form a 4x reconstruction.
// A linked peak detector drives a delayed stereo pair. No allocations in process().
class TruePeak extends AudioWorkletProcessor {
    // Schedule score changes on the audio clock, including offline renders.
    static get parameterDescriptors() {
        return [{name:'impulseFloor',defaultValue:.28,automationRate:'k-rate'},
            {name:'phaseMix',defaultValue:0,automationRate:'k-rate'},
            {name:'slewGuard',defaultValue:0,automationRate:'k-rate'},
            {name:'highSideDb',defaultValue:-1.5,automationRate:'k-rate'},
            {name:'sideFloor',defaultValue:0,automationRate:'k-rate'}];
    }
    constructor({ processorOptions } = {}) {
        super();
        this.ceiling = processorOptions?.ceiling ?? 0.866;
        this.deClick = processorOptions?.deClick ?? false;
        this.delay = Math.ceil(sampleRate * 0.005);
        this.release = 1 - Math.exp(-1 / (sampleRate * 0.08));
        this.attack = 1 - Math.exp(-1 / (sampleRate * 0.0005));
        this.energyRate = 1 - Math.exp(-1 / (sampleRate * 0.01));
        this.midEnergy = this.sideEnergy = 0;
        this.sideGain = 1;
        this.previousL = this.previousR = 0;
        this.music=!!processorOptions?.music;
        this.crossovers=Float64Array.from([120,500,3500],hz=>1-Math.exp(-2*Math.PI*hz/sampleRate));
        this.midLow=new Float64Array(3);
        this.sideLow=new Float64Array(3);
        this.midBand=new Float64Array(4);
        this.sideBand=new Float64Array(4);
        this.bandGain=new Float64Array(4).fill(1);
        this.ratio=Float64Array.from([-18,-2.5,-.9,-1.5],dB=>10**(dB/10));
        this.bandRate=1-Math.exp(-1/(sampleRate*.040));
        this.closeRate=1-Math.exp(-1/(sampleRate*.008));
        this.openRate=1-Math.exp(-1/(sampleRate*.18));
        this.ring = [new Float32Array(1024), new Float32Array(1024)];
        this.cursor = 0;
        this.gain = this.target = 1;
        this.hold = 0;
        this.fir = [0.25, 0.5, 0.75].map((phase) => {
            const taps = Float64Array.from({ length: 16 }, (_, i) => {
                const x = (i - 8 + phase) * Math.PI;
                return (Math.sin(x) / x) * (0.5 + 0.5 * Math.cos(x / 8));
            });
            const sum = taps.reduce((a, b) => a + b, 0);
            return taps.map((v) => v / sum);
        });
        this.port.onmessage = ({data} = {data:'dispose'}) => {
            if (data === 'dispose') this.closed = true;
            if (data === 'meter' && !this.closed)
                this.port.postMessage({limiterDb:20*Math.log10(Math.max(1e-9,this.gain))});
        };
    }
    // Use the existing lookahead to distinguish isolated discontinuities from
    // bright hits, whose neighbours also carry high-frequency energy. A repair
    // spans just 16 samples, with the same endpoints on both stereo channels.
    repairImpulse(center) {
        const at = center & 1023;
        const prev = (center - 1) & 1023;
        const left = this.ring[0];
        const right = this.ring[1];
        const dl = Math.abs(left[at] - left[prev]);
        const dr = Math.abs(right[at] - right[prev]);
        const jump = Math.max(dl, dr);
        // Preserve the plectrum's normal attack. Start below 0.35 FS so that
        // the detection still has headroom for small inter-sample overshoots.
        if (jump < this.impulseFloor) return;
        const channel = dl > dr ? left : right;
        let power = 0;
        for (let j = 0; j < 20; j++) {
            const before = center - 28 + j;
            const after = center + 13 + j;
            power += (channel[before & 1023] - channel[(before - 1) & 1023]) ** 2;
            power += (channel[after & 1023] - channel[(after - 1) & 1023]) ** 2;
        }
        if (jump * jump < (64 * power) / 40) return;
        for (let ch = 0; ch < 2; ch++) {
            const data = this.ring[ch];
            const start = data[(center - 5) & 1023];
            const step = (data[(center + 11) & 1023] - start) / 16;
            for (let j = 1; j < 16; j++) data[(center - 5 + j) & 1023] = start + j * step;
        }
    }
    // Complementary differences telescope to the unmodified Side when
    // every band is open. Never change Mid or the shared SFX limiter.
    protect(mid,side,floor) {
        let m=0,s=0,sum=0;
        for (let i=0;i<4;i++) {
            const oldM=m, oldS=s;
            m=i===3 ? mid : (this.midLow[i]+=(mid-this.midLow[i])*this.crossovers[i]);
            s=i===3 ? side : (this.sideLow[i]+=(side-this.sideLow[i])*this.crossovers[i]);
            this.midBand[i]+=((m-oldM)**2-this.midBand[i])*this.bandRate;
            this.sideBand[i]+=((s-oldS)**2-this.sideBand[i])*this.bandRate;
            const limit=this.ratio[i]*this.midBand[i];
            const target=this.sideBand[i]>Math.max(limit,1e-12)
                ? Math.max(i===3 ? floor : 0,Math.sqrt(limit/this.sideBand[i])) : 1;
            this.bandGain[i]+=(target-this.bandGain[i])*(target<this.bandGain[i]?this.closeRate:this.openRate);
            sum+=(s-oldS)*this.bandGain[i];
        }
        return sum;
    }
    process(inputs, outputs, parameters) {
        if (this.closed) return false;
        this.impulseFloor = parameters?.impulseFloor?.[0] ?? .28;
        const phase=this.music ? parameters?.phaseMix?.[0] ?? 0 : 0;
        const slew=this.music && parameters?.slewGuard?.[0] ? 1 : phase;
        const floor=phase ? 10**((parameters.sideFloor?.[0] ?? 0)/20) : 1;
        if (phase>0) this.ratio[3]=10**((parameters.highSideDb?.[0] ?? -1.5)/10);
        const input = inputs[0],
            output = outputs[0];
        const left = this.ring[0],
            right = this.ring[1];
        for (let i = 0; i < output[0].length; i++) {
            const n = this.cursor++ & 1023;
            // Cancellation between two overlapping rooms can invert the stereo
            // image even if each scene is safe on its own. Preserve the mono sum,
            // narrowing only while the difference carries more power than it.
            const l = input[0]?.[i] ?? 0;
            const r = input[1]?.[i] ?? l;
            const mid = (l + r) * 0.5;
            let side = (l - r) * 0.5;
            if (phase>0) side+=phase*(this.protect(mid,side,floor)-side);
            this.midEnergy += (mid * mid - this.midEnergy) * this.energyRate;
            this.sideEnergy += (side * side - this.sideEnergy) * this.energyRate;
            const width = this.sideEnergy > this.midEnergy
                ? Math.sqrt((this.midEnergy + 1e-14) / (this.sideEnergy + 1e-14))
                : 1;
            this.sideGain += (width - this.sideGain) * (width < this.sideGain ? this.attack : this.energyRate);
            left[n] = mid + this.sideGain * side;
            right[n] = mid - this.sideGain * side;
            if (this.deClick) this.repairImpulse(n - 32);
            let peak = Math.max(Math.abs(left[n]), Math.abs(right[n]));
            for (let p = 0; p < 3; p++) {
                const taps = this.fir[p];
                let a = 0,
                    b = 0;
                for (let j = 0; j < 16; j++) {
                    a += left[(n - j) & 1023] * taps[j];
                    b += right[(n - j) & 1023] * taps[j];
                }
                peak = Math.max(peak, Math.abs(a), Math.abs(b));
            }
            const requested = this.ceiling / Math.max(this.ceiling, peak);
            if (requested < this.target) {
                this.target = requested;
                this.hold = this.delay + 8;
            } else if (--this.hold <= 0) {
                this.target = Math.min(requested, this.target + (1 - this.target) * this.release);
            }
            this.gain += (this.target - this.gain) * this.attack;
            let outL = left[(n - this.delay) & 1023] * this.gain;
            let outR = right[(n - this.delay) & 1023] * this.gain;
            if (slew>0) {
                // True peak alone does not bound opposite-polarity neighbours.
                // Stereo-linked, unity slope up to the knee, then approach
                // 0.27 FS per frame. Convex interpolation cannot raise peaks.
                const dl=outL-this.previousL, dr=outR-this.previousR;
                const slope=Math.max(Math.abs(dl),Math.abs(dr));
                if (slope>.20) {
                    const excess=slope-.20;
                    const scale=(.20+.07*excess/(.07+excess))/slope;
                    outL-=slew*(1-scale)*dl;
                    outR-=slew*(1-scale)*dr;
                }
            }
            this.previousL=output[0][i]=outL;
            this.previousR=output[1][i]=outR;
        }
        return true;
    }
}
registerProcessor('ea-bgm-true-peak', TruePeak);
