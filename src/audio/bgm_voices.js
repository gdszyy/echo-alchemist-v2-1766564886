import { resolveVoiceRecipe } from './bgm_voice_recipes.js';
import { randomStream } from './bgm_midi_adapter.js';
import { BgmVoiceBudget, TEXTURE_LIMITS } from './bgm_voice_budget.js';

export const BUDGETS = {
    high: { nodes: 360, osc: 84, buffers: 18 },
    medium: { nodes: 260, osc: 64, buffers: 12 },
    low: { nodes: 180, osc: 44, buffers: 8 },
};

const glass = [1, 1, 2.012, 2.756, 4.086];
const gains = [0.4, 0.38, 0.12, 0.065, 0.035];
const vowel = [720, 1180, 2700];
const waveCache = new WeakMap();

// Precompute the Fourier coefficients of shaped reed, string and lip exciters.
// The browser supplies a band-limited wavetable at every pitch.
function exciter(ctx, role, drive, bright) {
    if (!waveCache.has(ctx)) waveCache.set(ctx, new Map());
    const cache = waveCache.get(ctx);
    const key = [role, drive, bright].join('/');
    if (cache.has(key)) return cache.get(key);
    const real = new Float32Array(65),
        imag = new Float32Array(65);
    for (let j = 0; j < 256; j++) {
        const phase = (2 * Math.PI * j) / 256;
        const x = role === 'brass' ? Math.sin(phase + 0.85 * Math.sin(phase)) + 0.42 * (j / 128 - 1) : j / 128 - 1;
        const asym = role === 'brass' ? 0.085 : role === 'pluck' ? 0.06 : 0.035;
        let sample = Math.tanh(drive * (x + asym * x * x));
        if (bright) sample = 0.95 * sample + ((0.05 * 2) / Math.PI) * Math.asin(Math.sin(1.9 * x));
        for (let h = 1; h < 65; h++) {
            real[h] += (sample * Math.cos(phase * h)) / 128;
            imag[h] += (sample * Math.sin(phase * h)) / 128;
        }
    }
    const wave = ctx.createPeriodicWave(real, imag);
    cache.set(key, wave);
    return wave;
}

export class BgmVoiceFactory {
    constructor(ctx, { buses, quality = 'high', seed = 12086, offline = false }) {
        this.ctx = ctx;
        this.mix = buses;
        this.quality = quality;
        this.budget = BUDGETS[quality] ?? BUDGETS.high;
        this.seed = seed;
        this.offline = offline;
        this.active = new Set();
        this.allocator = new BgmVoiceBudget({
            limits: TEXTURE_LIMITS[quality] ?? TEXTURE_LIMITS.high,
            getUsage: at => this._usage(at),
        });
        this.peakNodes = this.peakOsc = this.peakBuffers = 0;
        this.counts = {};
        this.bells = new Map();
        this.noise = ctx.createBuffer(2, ctx.sampleRate, ctx.sampleRate);
        const white = this.noise.getChannelData(0),
            pink = this.noise.getChannelData(1);
        const rand = randomStream(seed, 'bow');
        let slow = 0;
        for (let i = 0; i < white.length; i++) {
            white[i] = rand() * 2 - 1;
            slow = slow * 0.87 + 0.13 * white[i];
            pink[i] = slow * 2;
        }
    }

    _usage(at) {
        const engine = this.mix.engine;
        let nodes = engine.fixedNodes.size + this.mix.nodes.size + (engine.stemNodes?.() ?? 0);
        let osc = 0,
            buffers = engine.stemSources?.() ?? 0;
        for (const group of engine._activeVoices) {
            nodes += group.nodes.length;
            osc += group.oscCount;
            buffers += group.sources.length - group.oscCount;
        }
        for (const voice of this.active) {
            if (this.offline && voice.stopAt <= at) continue;
            nodes += voice.nodes.length;
            osc += voice.osc;
            buffers += voice.buffers;
        }
        return { nodes, osc, buffers };
    }

    scheduleNote(note, { when, durationSec, profile = this.mix.profile, destination, seed = this.seed } = {}) {
        const ctx = this.ctx;
        if (this.disposed || (!this.offline && ctx.state !== 'running')) return null;
        if (note.velocity === 0) {
            this.releaseNote(note.id, when);
            return null;
        }
        const { role } = note;
        const r = resolveVoiceRecipe(role, profile, note.velocity, ctx.sampleRate, note);
        if (
            !r.gain ||
            !Number.isFinite(when) ||
            !Number.isFinite(note.midi) ||
            note.midi < 0 ||
            note.midi > 127 ||
            !Number.isFinite(durationSec ?? 0.3)
        )
            return null;
        const rand = randomStream(note.seed ?? seed, note.id);
        let midi = note.midi;
        while (midi < r.range[0]) midi += 12;
        while (midi > r.range[1]) midi -= 12;
        const hz = 440 * 2 ** ((midi - 69) / 12);
        const bass = role === 'bass',
            perc = role === 'perc',
            kick = perc && midi <= 45;
        const mono = kick || bass;
        const bell = role === 'bell',
            short = note.articulation === 'shortBow';
        const high = role === 'strings' || role === 'choir';
        const fixed = note.fixed ?? high;
        const used = this._usage(when);
        const compact = this.quality === 'low' && note.textureId && !note.bow && !note.theme;
        const naturalRelease = short ? 0.065 : r.adsr[3] *
            (profile.scene === 'boss_rage' && !note.bow ? 0.7 : 1);
        const release = note.releaseSec ?? (compact ? Math.min(0.055, naturalRelease) : naturalRelease);
        const bed = note.textureId && fixed && high;
        // A detached articulation preserves the next attack in a small pool.
        const detached = compact && !fixed && note.priority < 85 && !mono;
        const duration = Math.max(0.025, Math.min((durationSec ?? 0.3) * (detached ? 0.66 : 1),
            bed ? 240/profile.bpm - release - 0.15 : Infinity));
        const stopAt = when + duration + release;
        const decoration = ['grace','ghost'].includes(note.articulation);
        const guard = this.mix.guardLevel ?? 0;
        if ((decoration && guard >= 2) || (note.textureId === 'microPulse' && guard >= 3)) return null;
        let partialScale = 1;
        if (bell) {
            const previous = this.bells.get(midi);
            if (previous && when - previous.when < 45 / profile.bpm) return null;
            const repeats = (previous?.repeats ?? 0) + 1;
            if (repeats >= 3) partialScale = 0.631;
        }

        const inner = ['violaInner','counterA','counterB','microPulse'].includes(note.textureId);
        const request = this.allocator.reserve({
            ...note, role: perc ? (kick ? 'kick' : 'rim') : role, recipe: r,
            bucket: inner && !note.theme ? 'inner' : perc ? (kick ? 'kick' : 'rim') : role,
            level: note.level ?? 5, at: when, until: stopAt, offline: this.offline,
            decoration, quality: this.quality, noPan: !ctx.createStereoPanner,
            excitation: !bass && !decoration && guard < 3 && (kick || !note.textureId || note.velocity >= 72),
        });
        if (!request.accepted) return null;
        const { ticket, cost } = request;
        const nodes = [],
            sources = [];
        try {
            const voice = this._create(note, { ctx, role, fixed, profile, destination, r, rand, when,
                duration, stopAt, release, mono, high, bell, bass, perc, kick, short, hz,
                partialScale, nodes, sources, cost, ticket });
            this.allocator.commit(ticket, { nodes: nodes.length, osc: voice.osc, buffers: voice.buffers });
            voice.renderMode = request.renderMode;
            if (bell) this.bells.set(midi, { when, repeats: (this.bells.get(midi)?.repeats ?? 0) + 1 });
            this.active.add(voice);
            this.counts[role] = (this.counts[role] ?? 0) + 1;
            this.peakNodes = Math.max(this.peakNodes, used.nodes + nodes.length);
            this.peakOsc = Math.max(this.peakOsc, used.osc + voice.osc);
            this.peakBuffers = Math.max(this.peakBuffers, used.buffers + voice.buffers);
            return voice;
        } catch (error) {
            this.allocator.release(ticket);
            for (const node of nodes) {
                node.onended = null;
                try { node.stop?.(); } catch { /* source not started */ }
                node.disconnect();
            }
            throw error;
        }
    }

    _create(note, { ctx, role, fixed, profile, destination, r, rand, when, duration, stopAt, release,
        mono, high, bell, bass, perc, kick, short, hz, partialScale, nodes, sources, cost, ticket }) {
        const count = cost.osc;
        const route = this.mix.depth.routeFor({ ...note, fixed });
        const make = (node) => {
            nodes.push(node);
            return node;
        };
        const gain = (value) => {
            const g = make(ctx.createGain());
            g.gain.value = value;
            return g;
        };
        const gentle = profile.scene === 'sanctuary' || profile.scene === 'combat';
        // The sanctuary has no kick. Let the plectrum carry the initial
        // transient, without adding a sustained high-frequency noise bed.
        const pluckAttack = profile.scene === 'combat' ? 0.031 : 0.012;
        let playedAttack = r.attack;
        if (note.articulation === 'pluck') playedAttack = pluckAttack;
        if (short) playedAttack = gentle ? 0.026 : 0.017;
        const attack = Math.min(
            duration * 0.4,
            playedAttack * (!note.bow && role === 'strings' && profile.scene === 'sanctuary' ? 1.5 : 1)
        );
        const peak =
            r.gain * (mono || destination ? 1 : route.dry) *
            (note.gain ?? 1) *
            (note.articulation === 'ghost' ? 0.55 : note.articulation === 'accent' ? 1.12 : 1);
        const amplitude = peak / (cost.weights ? 1 : count);
        const env = gain(0);
        const sustain = amplitude * r.adsr[2];
        env.gain.setValueAtTime(0, when);
        env.gain.linearRampToValueAtTime(amplitude, when + attack);
        env.gain.exponentialRampToValueAtTime(
            Math.max(0.00001, sustain),
            when + Math.min(duration, attack + r.adsr[1])
        );
        if (note.bow) {
            const { pulse, pressure } = note.bow;
            for (let t = pulse; t < duration; t += pulse)
                env.gain.linearRampToValueAtTime(sustain * 10 ** (pressure / 20), when + t);
            env.gain.linearRampToValueAtTime(sustain, when + duration);
        } else env.gain.setValueAtTime(sustain, when + duration);
        env.gain.exponentialRampToValueAtTime(0.00001, stopAt);
        if (mono) {
            env.channelCount = 1;
            env.channelCountMode = 'explicit';
        }
        const out = destination ?? route.out;
        env.connect(out);
        if (!mono && !destination && r.send) {
            env.connect(route.input);
            if (route.echo) env.connect(route.echo);
        }
        const lowpass = make(ctx.createBiquadFilter());
        lowpass.type = 'lowpass';
        lowpass.Q.value = role === 'pluck' ? 1.7 : 0.9;
        const cutoff = Math.min(route.cutoff, role === 'pluck' ? Math.min(9 * hz, r.cutoff) : r.cutoff);
        lowpass.frequency.setValueAtTime(Math.max(100, cutoff * 0.32), when);
        lowpass.frequency.linearRampToValueAtTime(cutoff, when + attack);
        lowpass.frequency.setTargetAtTime(
            cutoff * (role === 'pluck' ? 0.18 : perc ? 0.3 : 0.66),
            when + attack,
            perc ? 0.025 : 0.14
        );
        let tail = lowpass;
        if (cost.body)
            for (const [i, [freq, q, boost]] of r.body.slice(0, cost.body).entries()) {
                const body = make(ctx.createBiquadFilter());
                body.type = 'peaking';
                body.Q.value = q;
                body.gain.value = boost;
                body.frequency.setValueAtTime(freq, when);
                if (role === 'choir' && !note.theme)
                    body.frequency.linearRampToValueAtTime(freq + (vowel[i] - freq) * profile.vowel, when + 0.38);
                tail.connect(body);
                tail = body;
            }
        tail.connect(env);
        const ensembleWidth = profile.scene === 'sanctuary' ? 0.68 : profile.sideBody === 5 ? 0.76 : 0.83;
        const width = high ? ensembleWidth : role === 'brass' ? 0.4 : role === 'cello' ? 0.7 : bell ? 0.62 : 0.7;
        for (let i = 0; i < count; i++) {
            const osc = make(ctx.createOscillator());
            const side = i % 2 ? 1 : -1;
            const start = when + (i === 0 ? 0 : high ? 0.009 + rand() * 0.004 : role === 'cello' ? 0.007 : 0.0018);
            const weight = cost.weights ? gain(bell ? gains[i] * (i > 1 ? partialScale : 1) :
                mono ? (i ? 0.24 : 0.76) : [0.42, 0.34, 0.24][i]) : null;
            if (bell) {
                osc.type = 'sine';
                osc.frequency.value = hz * glass[i];
                weight?.gain.setTargetAtTime(0.00001, start, [1.35, 1.35, 0.72, 0.28, 0.14][i] / 5);
            } else if (perc) {
                osc.type = kick && i ? 'triangle' : 'sine';
                const rimHz = note.textureId === 'microPulse' ? 6600 + i * 650 : [690, 1140, 1990][i];
                if (!kick) weight?.gain.setTargetAtTime(0, start + 0.01, [0.085, 0.055, 0.032][i]);
                osc.frequency.setValueAtTime(kick ? (i ? 195 : 125) : rimHz, start);
                if (kick) osc.frequency.exponentialRampToValueAtTime(i ? 82 : 43, start + (i ? 0.075 : 0.12));
            } else if (bass) {
                osc.type = i ? 'triangle' : 'sine';
                osc.frequency.value = hz * (i ? 2 : 1);
            } else {
                if (ctx.createPeriodicWave)
                    osc.setPeriodicWave(
                        exciter(
                            ctx,
                            role,
                            r.drive,
                            role === 'brass' && note.velocity >= 100 && profile.scene === 'boss_rage'
                        )
                    );
                else osc.type = 'sawtooth';
                osc.frequency.value = hz;
            }
            const cents = mono ? 0 : side * r.detune + (rand() - 0.5) * 1.3;
            const bend =
                role === 'brass' ? -14 : role === 'pluck' ? 6 : high || role === 'cello' ? rand() * 8 - 4 : 0;
            osc.detune.setValueAtTime(cents + bend, start);
            osc.detune.linearRampToValueAtTime(cents, start + r.glide);
            if (!short && (high || role === 'cello' || role === 'brass')) {
                const speed = 4.4 + rand() * 1.2;
                for (let t = 0.2; t < duration; t += 0.04) {
                    osc.detune.linearRampToValueAtTime(cents + 5 * Math.sin(t * speed * 2 * Math.PI), start + t);
                }
            }
            if (weight) osc.connect(weight);
            const signal = weight ?? osc;
            if (i < cost.pans) {
                const pan = make(ctx.createStereoPanner());
                const spread = note.textureId ? route.width : width;
                const maxPan = note.textureId ? 0.65 : 0.8;
                pan.pan.value = Math.max(-maxPan, Math.min(maxPan,
                    (note.panCenter ?? 0) + (count > 1 ? side * spread : 0)));
                signal.connect(pan);
                pan.connect(lowpass);
            } else signal.connect(lowpass);
            sources.push(osc);
            osc.start(start);
            osc.stop(stopAt);
        }

        if (cost.buffers) {
            const noise = make(ctx.createBufferSource());
            const bp = make(ctx.createBiquadFilter());
            const amount = gain(0);
            const [center, seconds, mix] =
                perc && !kick ? [6300, profile.scene === 'combat' ? 0.085 : 0.044, 0.14] : r.noise;
            bp.type = 'bandpass';
            bp.frequency.value = center;
            bp.Q.value = 1.25;
            noise.buffer = this.noise;
            const bow = role === 'cello' || role === 'strings';
            const noiseEnd = Math.min(stopAt, when + (bow ? 0.78 : seconds * 2));
            const edge = profile.scene === 'combat' ? 7.8 : profile.scene === 'boss_rage' ? 3.1 : 1;
            const strength =
                peak * mix * r.excitation * (profile.scene === 'sanctuary' ? 0.25 : perc && !kick ? edge : 1);
            amount.gain.setValueAtTime(0, when);
            amount.gain.linearRampToValueAtTime(strength, when + 0.002);
            amount.gain.setTargetAtTime(bow ? strength * 0.22 : 0, when + 0.003, seconds * 0.32);
            amount.gain.setTargetAtTime(0, noiseEnd - 0.014, 0.003);
            noise.connect(bp);
            bp.connect(amount);
            amount.connect(out);
            sources.push(noise);
            noise.start(when, rand() * 0.12);
            noise.stop(noiseEnd);
        }
        let ended = 0;
        const cleanup = () => {
            if (!this.active.delete(voice)) return;
            for (const src of sources) src.onended = null;
            for (const node of nodes) node.disconnect();
            this.allocator.release(ticket);
        };
        const part = perc ? (kick ? 'kick' : 'rim') : note.articulation === 'accent' ? 'lead' : null;
        const voice = {
            id: note.id,
            role,
            part: note.part ?? part,
            textureId: note.textureId,
            fixed, releaseSec: release, env,
            nodes,
            startedAt: when,
            stopAt,
            osc: count,
            buffers: sources.length - count,
            release: (time = ctx.currentTime, fade = 0.04) => {
                if (time >= voice.stopAt) return;
                if (env.gain.cancelAndHoldAtTime) env.gain.cancelAndHoldAtTime(time);
                else env.gain.cancelScheduledValues(time);
                env.gain.setTargetAtTime(0, time, Math.max(0.001, fade / 4));
                voice.stopAt = Math.min(voice.stopAt, time + fade);
                ticket.until = voice.stopAt;
                for (const src of sources) src.stop(voice.stopAt);
            },
            dispose: () => {
                for (const src of sources) src.stop();
                cleanup();
            },
        };
        for (const src of sources)
            src.onended = () => {
                if (++ended === sources.length) cleanup();
            };
        return voice;
    }

    releaseNote(id, when) {
        const voice = [...this.active].find((v) => v.id === id);
        voice?.release(when);
        return !!voice;
    }
    releaseAll(when, immediate = false) {
        for (const voice of this.active) immediate ? voice.dispose() : voice.release(when);
        this.bells.clear();
    }
    getDiagnostics() {
        const roles = {};
        for (const v of this.active) {
            roles[v.role] = (roles[v.role] ?? 0) + 1;
            if (v.part) roles[v.part] = (roles[v.part] ?? 0) + 1;
        }
        const { nodes, osc, buffers } = this._usage(this.ctx.currentTime);
        return {
            roles,
            activeOscillators: osc,
            activeBufferSources: buffers,
            activeVoiceGroups: this.active.size,
            peakActiveOscillators: this.peakOsc,
            peakNodes: this.peakNodes,
            peakBuffers: this.peakBuffers,
            ownedNodes: nodes,
            connectedNodes: nodes,
        };
    }
    dispose() {
        this.disposed = true;
        this.releaseAll(this.ctx.currentTime, true);
        this.allocator.dispose();
        this.noise = null;
    }
}
