// Three fractional phases plus the original samples form a 4x reconstruction.
// A linked peak detector drives a delayed stereo pair. No allocations in process().
class TruePeak extends AudioWorkletProcessor {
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
        this.port.onmessage = () => {
            this.closed = true;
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
        if (jump < 0.28) return;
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
    process(inputs, outputs) {
        if (this.closed) return false;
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
            const side = (l - r) * 0.5;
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
            output[0][i] = left[(n - this.delay) & 1023] * this.gain;
            output[1][i] = right[(n - this.delay) & 1023] * this.gain;
        }
        return true;
    }
}
registerProcessor('ea-bgm-true-peak', TruePeak);
