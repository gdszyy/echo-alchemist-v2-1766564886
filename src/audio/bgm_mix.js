import { randomStream } from './bgm_midi_adapter.js';
import { BGM_PROFILES } from './bgm_profiles.js';
import { BgmDepthRouter } from './bgm_depth.js';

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

export function smooth(param, value, when, tau) {
    if (!param || !Number.isFinite(value)) return;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(when);
    else param.cancelScheduledValues?.(when);
    param.setTargetAtTime(value, when, tau);
}

const rooms = new WeakMap();
export function createBgmImpulse(ctx, profile) {
    if (!rooms.has(ctx)) rooms.set(ctx, new Map());
    const cache = rooms.get(ctx);
    if (cache.has(profile.scene)) return cache.get(profile.scene);
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(2, Math.ceil(rate * profile.seconds), rate);
    const start = Math.round((rate * profile.pre) / 1000);
    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        const rand = randomStream(12086 + ch, profile.scene);
        // Cascaded constant-peak resonators isolate the six independent noise tails.
        for (const [band, hz] of [125, 500, 1000, 2000, 4000, 8000].entries()) {
            const w = (2 * Math.PI * hz) / rate;
            const alpha = Math.sin(w) / 7;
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
            for (let i = start; i < data.length; i++) {
                const x = rand() - 0.5;
                const y = c * (x - x2) + a * y1 + b * y2;
                const z = c * (y - y2) + a * z1 + b * z2;
                data[i] += z * envelope;
                envelope *= decay;
                x2 = x1;
                x1 = x;
                y2 = y1;
                y1 = y;
                z2 = z1;
                z1 = z;
            }
        }
        data[start] = 0.22;
        for (const ms of [7, 13, 19, 31]) data[start + Math.round(((ms + ch * 2) * rate) / 1000)] += 0.3;
    }
    cache.set(profile.scene, buffer);
    return buffer;
}

// Differential dB for the v2 ensemble (81/155/520/2200/4350 Hz, Side, sum).
// Reuse the synth filters. The independent MP3 and SFX buses bypass them.
const TEXTURE_BALANCE = {
    // Focus on pick definition rather than lifting the whole air band.
    sanctuary: { bands: [2.2, -5, -0.3, 7.2, 1.8], presenceHz: 2850, presenceQ: 3.5, side: 6.9, sum: 1.9 },
    combat:    { bands: [-4.7, -1.6, 0, -0.4, 8.2], side: 4, sum: 1.8 },
    boss_calm: { bands: [-2.1, 0.3, -0.8, 1.7, 1.1], side: 5.2, sum: 0.5 },
    boss_rage: { bands: [2.1, -2.8, 0.6, 1.5, -1.8], side: 5.2, sum: 1.2 },
};

export class BgmMix {
    constructor(ctx, { destination, engine, profile = BGM_PROFILES.sanctuary, quality = 'high' }) {
        this.ctx = ctx;
        this.engine = engine;
        this.quality = quality;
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
        const protection = { ceiling: 0.7, deClick: true };
        this.ready = installPeakLimiter(ctx, this.userGain, this.output, () => this.disposed, protection).then((node) => {
            if (!node) return;
            this.limiter = this.own(node);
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
    }

    setScene(profile, when) {
        const initial = !this.profile || !this.engine.playing;
        if (this.profile?.scene !== profile.scene) {
            this.impulse = createBgmImpulse(this.ctx, profile);
            this.collectRoom(Infinity);
            if (this.room) {
                smooth(this.roomGain.gain, 0, when, 0.055);
                this.retiring = { room: this.room, fader: this.roomGain, until: when + 0.42 };
                if (initial) this.collectRoom(Infinity);
            }
            this.room = this.own(this.ctx.createConvolver());
            this.room.buffer = this.impulse;
            this.roomGain = this.own(this.ctx.createGain());
            if (!initial) {
                this.roomGain.gain.value = 0;
                smooth(this.roomGain.gain, 1, when, 0.055);
            }
            this.highpass.connect(this.room);
            this.room.connect(this.roomGain);
            this.roomGain.connect(this.wetReturn);
        }
        this.profile = profile;
        this.depth.setProfile(profile, when);
        const assign = (param, value) => {
            if (initial) param.value = value;
            else smooth(param, value, when, 0.32);
        };
        this._applyBalance(assign);
        if (this.sideBody) assign(this.sideBody.gain, profile.sideBody ?? 0);
        if (this.sideBody) assign(this.sideBody.frequency, profile.scene === 'sanctuary' ? 160 : 183);
        assign(this.space.gain, profile.send);
        assign(this.engine._feedback.gain, this.veil ? 0.38 : profile.feedback);
    }

    setTextureBalance(enabled, when) {
        if (enabled === !!this.textureBalance) return;
        this.textureBalance = enabled;
        this._applyBalance((param, value) => smooth(param, value, when, 0.09));
    }

    _applyBalance(assign) {
        const profile = this.profile;
        const layer = this.textureBalance ? TEXTURE_BALANCE[profile.scene] : null;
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
        this.depth.dispose();
        this.limiter?.port.postMessage('dispose');
        this.limiter?.port.close();
        for (const node of this.nodes) node.disconnect();
        this.nodes.clear();
        this.ducks.clear();
    }
}
