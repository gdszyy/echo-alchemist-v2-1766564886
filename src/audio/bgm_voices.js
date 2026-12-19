import { resolveVoiceRecipe } from './bgm_voice_recipes.js';
import { foldVoiceMidi, sampleTailSec } from './bgm_sampler.js';
import {getDrumKit, resolveOneShotLifetime} from './bgm_drum_kit.js';
import { randomStream } from './bgm_midi_adapter.js';
import { MODERN_ATTACKS, resolveModernVoice } from './bgm_modern_mix.js';
import { smooth } from './bgm_depth.js';
import { BgmVoiceBudget, TEXTURE_LIMITS, ROOM_RESERVE, TRANSITION_RESERVE, sampleHeadroom } from './bgm_voice_budget.js';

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

// Relative only to the Stem overlay, never to the full arrangement.
export const HYBRID_SAFE = {
    bass:0.08, warDrum:0.05, brass:0.12, strings:0.20, choir:0.28,
    pluck:0.45, bell:0.60, microPulse:0.20,
};
function overlayFactor(note, fixed) {
    if (note.critical) return 1;
    if (HYBRID_SAFE[note.textureId]) return HYBRID_SAFE[note.textureId];
    if (!fixed && ['strings','choir'].includes(note.role)) return 1;
    return HYBRID_SAFE[note.role] ?? 1;
}

const attacks = { bass:0.009, cello:0.015, strings:0.022, choir:0.027, brass:0.009 };
const sampleLevel = {bass:4, cello:5, strings:5, choir:5, brass:5, pluck:4, bell:4, perc:4};
const calmLowDrums = new Set(['taiko','timpani','kick','tomLow']);

function calmHandoffGain(note, intent, morph) {
    const drum = note.role==='perc' && calmLowDrums.has(note.articulation);
    const root = note.lane==='rootBed';
    if (!drum && !root && note.lane!=='pulse') return 1;

    // The outgoing bar binds before the mix morph exists. Its final two beats
    // have no drums, so let the existing pedal carry the last short bow.
    const beat = note.startBeat;
    if (intent?.seamless && intent.commit && !intent.committed &&
        intent.from.scene==='boss_calm' && intent.profile.scene==='sanctuary' &&
        beat>=intent.bridgeStartBeat && beat<intent.landingBeat) {
        const left = (intent.landingBeat-beat)/(intent.landingBeat-intent.bridgeStartBeat);
        if (root) return 2.2;
        return drum ? .32+.68*left**4 : .48+.52*left**2;
    }

    // Reverse the handoff over the actual mix ramp. Keep the first fill
    // behind the root and let each one-shot ring out at its own strike level.
    if (morph?.from==='sanctuary' && morph.to==='boss_calm' &&
        beat>=morph.startBeat && beat<morph.endBeat) {
        const progress = (beat-morph.startBeat)/(morph.endBeat-morph.startBeat);
        const rise = .5-.5*Math.cos(Math.PI*progress);
        if (root) return 1+.7*(1-rise);
        return drum ? .30+.70*rise**2 : .60+.40*rise;
    }
    return 1;
}

// Leave an audible bow/breath through the first half of note-off. Reach
// silence at the original ticket deadline, including after a tempo retime.
function fadeLead(param,level,end,release) {
    param.exponentialRampToValueAtTime(Math.max(.00001,level*.14),end-release*.5);
    param.linearRampToValueAtTime(.00001,end);
}

export class BgmVoiceFactory {
    constructor(ctx, { buses, quality = 'high', seed = 12086, offline = false, sampler = null, voiceEngine }) {
        this.sampler = sampler;
        this.voiceEngine = voiceEngine ?? sampler?.getEngine() ?? 'sample';
        this.sampleHits = this.fallbacks = this.synthHits = 0;
        this.activeSamples = 0;
        this.rollStrokes = this.hatChokes = 0;
        this.sampleRoles = {};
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
        return { nodes, osc, buffers, roomReserve:this.mix.retiring ? 0 : ROOM_RESERVE };
    }

    observeGraph(when) {
        const { nodes, buffers } = this._usage(when);
        this.peakNodes = Math.max(this.peakNodes,nodes);
        this.peakBuffers = Math.max(this.peakBuffers,buffers);
        this.allocator.peak.nodes = Math.max(this.allocator.peak.nodes,nodes);
        this.allocator.peak.buffers = Math.max(this.allocator.peak.buffers,buffers);
    }

    scoreSpace(when,notes = []) {
        if (this.voiceEngine==='synth' && notes.some(n=>n.strictSample)) {
            const used=this._usage(when);
            const freeFX=TRANSITION_RESERVE-this.allocator.transitionCount();
            const limits=this.allocator.limits;
            // Match reserve(): one protected core slot in addition to the six FX.
            return Math.min(limits.osc-used.osc,Math.floor((limits.levels.at(-1)-used.nodes)/3))-freeFX-1;
        }
        const {buffers,nodes} = sampleHeadroom(this.quality,this._usage(when),this.allocator.transitionCount());
        // At Low the lowpass can be omitted, but not the gain or theme formant.
        // Other tiers allow a panner and a lowpass for each scheduled note.
        const perVoice = this.quality === 'low' ? 2 : 4;
        const formants = this.mix.profile.theme?.formant ? notes.filter(n => n.theme).length : 0;
        return Math.max(0,Math.min(buffers,Math.floor((nodes-formants)/perVoice)));
    }

    needsSampleSpace(notes,when,ahead) {
        let shortage = notes.length - this.scoreSpace(when,notes);
        if (shortage<=0) return false;
        // The next chord may retrigger held backing parts before their long
        // natural tails finish. Crossfade just the outgoing repetitions needed.
        // Never reuse their tickets until the actual ended callback.
        const now = this.ctx.currentTime;
        for (const v of this.active) {
            if (v.voiceSource==='sample' && !v.critical && v.stopAt<=when-ahead) shortage--;
        }
        // Optional colour must never force a held chord to release early.
        for (const note of notes) if (note.modernExtension) shortage--;
        if (shortage>0) {
            for (const v of this.active) {
                if (!v.retriggerable || v.stopAt<=when-ahead ||
                    !notes.some(n=>n.fixed && n.textureId===v.textureId)) continue;
                v.release(now,Math.min(.035,when-ahead-now));
                if (--shortage===0) break;
            }
        }
        return true;
    }

    scheduleNote(note, { when, durationSec, profile = this.mix.profile, destination, seed = this.seed,
        strictSample=note.strictSample, failure={} } = {}) {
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
        const midi = foldVoiceMidi(role,note.midi);
        if (strictSample && midi!==note.midi) {
            failure.reason = 'implicit fold';
            return null;
        }
        const hz = 440 * 2 ** ((midi - 69) / 12);
        const bass = role === 'bass',
            perc = role === 'perc',
            kick = perc && Math.round(midi) <= 45;
        const mono = kick || bass;
        const bell = role === 'bell',
            short = note.articulation === 'shortBow';
        const high = role === 'strings' || role === 'choir';
        const fixed = note.fixed ?? high;
        const used = this._usage(when);
        const compact = this.quality === 'low' && note.textureId && !note.bow && !note.theme;
        const naturalRelease = short ? 0.065 : r.adsr[3] *
            (profile.scene === 'boss_rage' && !note.bow ? 0.7 : 1);
        const scoreSynth = strictSample && this.voiceEngine==='synth';
        const release = note.releaseSec ?? (compact ? Math.min(0.055, naturalRelease) :
            scoreSynth && !fixed ? Math.min(.12,naturalRelease) : naturalRelease);
        const bed = note.textureId && fixed && high;
        // A detached articulation preserves the next attack in a small pool.
        const detached = compact && !note.macro && !fixed && note.priority < 85 && !mono;
        // Let the outgoing fixed chord finish its release before the next
        // attack enters lookahead. A suspension resolves after two beats,
        // not four. Never shorten the theme or the melodic voice itself.
        const hold = scoreSynth && bed ? (durationSec ?? .3) :
            (bed && !strictSample) || (scoreSynth && fixed) ? 240/profile.bpm : Infinity;
        // On Low synth trade sustain for the softer release inside the former
        // gate + 120 ms footprint. Leave sampled leads and Boss themes intact.
        const leadOverlap = scoreSynth && compact && note.motifLead ? Math.max(0,release-.12) : 0;
        const duration = Math.max(0.025, Math.min((durationSec ?? 0.3) * (detached ? 0.66 : 1) - leadOverlap,
            hold - release - 0.15));
        const stopAt = when + duration + release;
        const decoration = ['grace','ghost'].includes(note.articulation);
        const guard = this.mix.guardLevel ?? 0;
        if ((decoration && guard >= 2) || (note.textureId === 'microPulse' && guard >= 3)) return null;
        let partialScale = 1;
        if (bell) {
            const previous = this.bells.get(midi);
            if (!strictSample && previous && when - previous.when < 45 / profile.bpm) return null;
            const repeats = (previous?.repeats ?? 0) + 1;
            if (repeats >= 3) partialScale = 0.631;
        }

        const inner = ['violaInner','counterA','counterB','microPulse'].includes(note.textureId);
        if (profile.hybridSafe) note = {...note, gain:(note.gain ?? 1)*overlayFactor(note,fixed)};
        const miss = {};
        const zone = this.voiceEngine === 'sample' && this.sampler?.getVoiceBuffer(role,midi,note.articulation,
            {note,profile,durationSec,gateSec:duration,quality:this.quality,seed,miss});
        if (zone) {
            const sample = this._sampleVoice(note,zone,{ctx,role,mono,kick,fixed,profile,when,duration,
                destination,r,rand,used,bell,midi,miss});
            if (sample !== undefined) return sample;
        }
        if (strictSample && this.voiceEngine==='sample') {
            failure.reason = miss.reason ?? 'not resident';
            return null;
        }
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
            voice.voiceSource = 'synth';
            this.synthHits++;
            if (this.voiceEngine === 'sample') {
                this.fallbacks++;
                voice.fallbackReason = miss.reason ?? (zone ? 'source creation' :
                    this.sampler?.failed?.has(role) ? 'invalid role' : 'not resident');
            }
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
        const amplitude = peak / (cost.weights || !count ? 1 : count);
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
        if (note.motifLead) fadeLead(env.gain,sustain,stopAt,release);
        else env.gain.exponentialRampToValueAtTime(0.00001, stopAt);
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
        const lowpass = cost.skipLowpass ? env : make(ctx.createBiquadFilter());
        if (!cost.skipLowpass) {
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
        }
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
        if (tail!==env) tail.connect(env);
        const ensembleWidth = profile.scene === 'sanctuary' ? 0.68 : profile.sideBody === 5 ? 0.76 : 0.83;
        const width = high ? ensembleWidth : role === 'brass' ? 0.4 : role === 'cello' ? 0.7 : bell ? 0.62 : 0.7;
        // Low-tier monophonic bells and drum partials are sine waves. Drive
        // the same pitch automation with a periodic table instead of dropping
        // the attack when the oscillator pool is needed by the countertheme.
        const table = count===0;
        if (table && !this.sineTable) {
            this.sineTable=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
            const pcm=this.sineTable.getChannelData(0);
            for (let j=0;j<pcm.length;j++) pcm[j]=Math.sin(2*Math.PI*440*j/ctx.sampleRate);
        }
        for (let i = 0; i < (table ? 1 : count); i++) {
            const osc = make(table ? ctx.createBufferSource() : ctx.createOscillator());
            if (table) {
                osc.buffer=this.sineTable;
                osc.loop=true;
            }
            const side = i % 2 ? 1 : -1;
            const start = when + (i === 0 ? 0 : high ? 0.009 + rand() * 0.004 : role === 'cello' ? 0.007 : 0.0018);
            const weight = cost.weights ? gain(bell ? gains[i] * (i > 1 ? partialScale : 1) :
                mono ? (i ? 0.24 : 0.76) : [0.42, 0.34, 0.24][i]) : null;
            if (table) {
                const pitch=bell ? hz*glass[0] : kick ? 125 : note.textureId==='microPulse' ? 6600 : 690;
                osc.playbackRate.setValueAtTime(pitch/440,start);
                if (kick) osc.playbackRate.exponentialRampToValueAtTime(43/440,start+.075);
            } else if (bell) {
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

        if (cost.buffers && !table) {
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
        return this._track(note,{ctx,role,perc,kick,fixed,release,env,nodes,when,stopAt,count,sources,ticket});
    }

    _sampleVoice(note, zone, {ctx,role,mono,kick,fixed,profile,when,duration,destination,r,rand,used,bell,midi,miss}) {
        // Legacy texture gestures (muted ticks and the gated key-36 pulse)
        // aren't kit strikes. Explicit kit articulations always ring out.
        const damped = note.textureId && (['metal','muted','ghost'].includes(note.articulation) ||
            (note.articulation==='kick' && note.midi===36 && note.textureId==='warDrum'));
        const oneShot = role==='perc' && !damped && zone.playbackMode==='oneShot' && !zone.loop;
        // The warning's subdivided pickup has an explicit release. Its
        // landing hit, unlike these individual roll strokes, rings freely.
        const rollStroke = oneShot && (note.rollStroke || note.textureId==='roll' ||
            (note.transition && note.releaseSec!=null));
        let tail = sampleTailSec(zone,note,this.quality);
        const lifetime = oneShot && resolveOneShotLifetime(zone,when,{
            currentTime:ctx.currentTime,rollStroke,gateSec:duration,releaseSec:tail});
        let start = lifetime ? lifetime.startAt : Math.max(ctx.currentTime,when-zone.leadMs/1000/zone.playbackRate);
        // Verify decoded length before reserving a ticket or creating a source.
        // start already includes the lead correction. The source plays from offset zero.
        if (!oneShot && !zone.loop && start+zone.buffer.duration/zone.playbackRate < when+duration+tail) {
            const sustain = this.sampler.getVoiceBuffer(role,midi,'legato',{note,profile,gateSec:duration,quality:this.quality});
            if (!sustain?.loop) {
                miss.reason = 'length underrun';
                return undefined;
            }
            zone = sustain;
            start = Math.max(ctx.currentTime,when-zone.leadMs/1000/zone.playbackRate);
            tail = sampleTailSec(zone,note,this.quality);
        }
        const stopAt = oneShot ? lifetime.stopAt : when + duration + tail;
        // The offline one-shot already has a natural decay and a zero tail.
        const release = oneShot && !rollStroke ? .002 : note.releaseSec ?? Math.min(tail,(stopAt-when)*0.45);
        const formant = note.theme && profile.theme?.formant;
        const modern=this.mix.modern;
        const stage=this.mix.depth.stage;
        const colorPlan=resolveModernVoice(note,r,{zone,fixed,scene:profile.scene,sampleRate:ctx.sampleRate,packVersion:this.sampler.packVersion,
            preset:this.mix.engine.director?.leadTimbre});
        const request = this.allocator.reserve({...note, voiceSource:'sample',role:kick?'kick':role,
            oneShot,modern,sharedLowpass:!!(modern && stage && fixed && !note.theme && note.priority<85 &&
                (role==='strings'||role==='choir')),
            quality:this.quality, at:start, until:stopAt, offline:this.offline, formant,
            noPan:!ctx.createStereoPanner});
        if (!request.accepted) return null;
        const {cost,ticket} = request;
        const nodes = [];
        const own = node => { nodes.push(node); return node; };
        let started = false;
        try {
            const route = this.mix.depth.routeFor({...note,fixed},colorPlan);
            const src = own(ctx.createBufferSource());
            src.buffer = zone.buffer;
            src.playbackRate.value = zone.playbackRate;
            src.loop = zone.loop;
            if (zone.loop) {
                src.loopStart = zone.loopStart;
                src.loopEnd = zone.loopEnd;
            }
            let last = src;
            let pan,lp,classicPan,classicSustain;
            if (cost.pans) {
                pan = own(ctx.createStereoPanner());
                classicPan=Math.max(-1,Math.min(1,note.pan ?? (rand()*2-1)*route.width));
                pan.pan.value = modern ? colorPlan.pan : classicPan;
                last.connect(pan);
                last = pan;
            }
            const picked = role === 'pluck' && profile.scene === 'sanctuary';
            const echoPick = picked && note.strictSample && !note.motifLead && note.textureId !== 'pickup';
            const morph = this.mix.morph;
            const entryBeat = modern && morph && note.startBeat>=morph.startBeat && profile.scene===morph.to
                ? note.startBeat-morph.startBeat : Infinity;
            const rageEntry = morph?.to==='boss_rage' ? entryBeat : Infinity;
            const leavingSanctuary = entryBeat<8 && morph.from==='sanctuary';
            const returningBed = entryBeat<8 && morph.to==='sanctuary' && fixed;
            // Follow the scored roll and crash chord, not the transport bar number.
            const rageHandoff = note.macro && rageEntry<8 && morph.from!==morph.to;
            const rageBar = rageHandoff ? this.mix.engine.director?.barPlan : null;
            const kickFill = rageHandoff && rageEntry<4 && (note.fillId ?? rageBar?.fillId)==='F8';
            const crashChord = rageHandoff && rageEntry>=4 && rageEntry<6 && note.textureId==='warDrum' &&
                rageBar?.notesBySlot[0].some(n=>n.landing && n.articulation==='crash');
            const crashWeight = crashChord ? .5+.5*Math.cos(Math.PI*(rageEntry-4)/2) : 0;
            const softenMetal = crashChord && (note.articulation==='crash' || note.articulation==='hatClosed');
            if (!cost.skipLowpass) {
                lp = own(ctx.createBiquadFilter());
                lp.type = 'lowpass';
                const transientCap = note.strictSample && role === 'perc' ? 1580 : route.cutoff;
                // The departing combat shelf still boosts the incoming
                // orchestra during the crossfade. Open new attacks gradually.
                const fromCombat = note.strictSample && morph?.from==='combat' && when<morph.end;
                let handoverCap = fromCombat ? 3150 * 2**(3*Math.max(0,when-morph.start)/(morph.end-morph.start)) : Infinity;
                // Pick and anvil attacks share the departing brass shelf.
                // Open their existing filters over the incoming phrase, not
                // the soloist's or the steady-state kit's filters.
                if (rageEntry<16 && !note.motifLead && !note.leadChime &&
                    (note.textureId==='metalSync' || role==='pluck')) {
                    const u=Math.max(0,(rageEntry-4)/12);
                    handoverCap=Math.min(handoverCap,3600*2**(1.1*(1-Math.cos(Math.PI*u))));
                }
                if (modern && note.textureId==='pickup' && role==='brass')
                    handoverCap=Math.min(handoverCap,3700);
                // The octave answer arrives under the previous scene's shelf.
                // Open the bow over the first three bars instead of on beat one.
                if (rageEntry<12 && note.motifLead && role==='strings') {
                    const u=Math.max(0,(rageEntry-6)/6);
                    handoverCap=Math.min(handoverCap,4400*2**(.7*(1-Math.cos(Math.PI*u))));
                }
                // Tame the solo before the score's 4350 Hz shelf; changing the
                // shelf itself would also dull the kit and the Boss countertheme.
                const solo = note.motifLead && zone.loop;
                const color = solo && role==='cello' ? 2600 :
                    r.cutoff*(0.72+0.42*(note.velocity ?? 85)/127);
                // The octave violin needs its upper harmonics in Rage, where
                // the presence shelf is only +3.4 dB, unlike Combat's +14.7.
                const soloCap = role==='strings' ? (profile.scene==='boss_rage' ? Infinity : 4600) : 3400;
                const cutoff = Math.min(handoverCap,transientCap,color,solo ? soloCap : Infinity);
                classicSustain=cutoff;
                lp.frequency.value = modern ? Math.min(handoverCap,colorPlan.cutoff) : cutoff;
                lp.Q.value = modern ? colorPlan.q : 0.6;
                if (modern) {
                    // Spread the metallic onset over the kick's decay, then
                    // return to the normal shelf cap on the same filter.
                    if (softenMetal)
                        lp.frequency.value=Math.min(lp.frequency.value,3800*2**(2*(1-crashWeight)));
                    lp.frequency.setValueAtTime(lp.frequency.value,when);
                    if (note.motifLead && this.mix.engine.director.leadTimbre==='warm_cello')
                        lp.frequency.setValueAtTime(lp.frequency.value,when+.065);
                    const settle=softenMetal ? (note.articulation==='crash' ? .30 : .12) : colorPlan.time;
                    lp.frequency.exponentialRampToValueAtTime(Math.min(handoverCap,colorPlan.sustain),when+settle);
                } else if (solo && role==='cello') {
                    lp.frequency.setValueAtTime(Math.min(3400,handoverCap),when+.024);
                    lp.frequency.exponentialRampToValueAtTime(cutoff,when+.060);
                    // Keep the bow attack, then warm the sustained note before
                    // it feeds both cathedral and echo. Leave the dry pick clear.
                    if (profile.scene==='sanctuary') {
                        lp.frequency.exponentialRampToValueAtTime(1200,when+.120);
                    }
                }
                if (!modern && !solo && note.strictSample && profile.scene==='sanctuary' && zone.loop &&
                    !(this.mix.morph && when < this.mix.morph.end)) {
                    // Keep the initial bow noise, then soften the sustained upper partials.
                    lp.frequency.setValueAtTime(cutoff,when+.023);
                    lp.frequency.exponentialRampToValueAtTime(Math.min(1050,cutoff),when+.060);
                }
                if (note.strictSample && profile.scene==='sanctuary' && zone.loop)
                    classicSustain=solo ? (role==='cello'?1200:cutoff) : Math.min(1050,cutoff);
                last.connect(lp);
                last = lp;
            }
            if (formant) {
                const peak = own(ctx.createBiquadFilter());
                peak.type = 'peaking';
                peak.frequency.value = formant;
                peak.Q.value = 3;
                peak.gain.value = 6;
                last.connect(peak);
                last = peak;
            }
            const env = own(ctx.createGain());
            last.connect(env);
            if (mono) {
                env.channelCount = 1;
                env.channelCountMode = 'explicit';
            }
            // The sanctuary echo is scored at 0.16 under the sustained
            // strings. Restore the pick transient here, not on the entire bus.
            let pickLevel = note.strictSample ? 1 : 5.5;
            if (echoPick) {
                // On return, let the cello speak above the outgoing room. Bring
                // the plucked response back over the following four-bar phrase.
                const end = this.mix.morph?.endBeat;
                const phase = end == null ? 1 : Math.min(1,Math.max(0,(note.startBeat-end)/16));
                const swell = (1-Math.cos(Math.PI*phase))/2;
                const response=modern ? (note.slot ? 4.4 : 8.5) : (note.slot ? 5 : 12.5);
                pickLevel = 1 + (response-1)*swell;
            }
            // Keep the approach roll below the incoming downbeat. The sustained
            // pedal and the four timpani strokes share the same low octave.
            const roll=modern && note.textureId==='roll' && note.articulation==='timpani';
            // The incoming kick overlaps both the outgoing pedal and the roll.
            // Keep the head under the sustained pedal for two bars, then
            // restore its full level over the next two. No hits are removed.
            let entryLevel=1;
            if (note.textureId==='warDrum' && rageEntry<16)
                entryLevel=.5+.5*Math.max(0,(rageEntry-8)/8);
            if (note.textureId==='metalSync' && rageEntry<8)
                entryLevel=.3+.7*Math.max(0,(rageEntry-4)/4);
            if (kickFill) {
                // Back the last short bows and drums off as the pedal takes over.
                const approach=Math.min(1,rageEntry/2);
                if (note.lane==='pulse' && !leavingSanctuary) entryLevel*=1-.24*approach;
                if (note.articulation==='kick') entryLevel*=note.fill ? .56 : 1-.30*approach;
                if (note.articulation==='taiko' || note.articulation==='tomLow') entryLevel*=.70;
            }
            if (softenMetal) entryLevel*=1-.40*crashWeight;
            if (crashChord && note.articulation==='kick') entryLevel*=1-.34*crashWeight;
            if (modern && note.macro && profile.scene==='boss_calm')
                entryLevel*=calmHandoffGain(note,this.mix.engine.director?.bridge?.intent,morph);
            if (note.macro && profile.scene==='combat' && entryBeat<8) {
                // Let the sustained root carry the change of bow across bar one.
                if (leavingSanctuary && note.lane==='pulse')
                    entryLevel*=1-.46*Math.sin(Math.PI*entryBeat/8)**2;
                if (note.fill && note.articulation==='snare' && note.startBeat<morph.endBeat) {
                    const progress=entryBeat/(morph.endBeat-morph.startBeat);
                    if (morph.from==='boss_rage') entryLevel*=1-.76*Math.sin(Math.PI*progress)**2;
                    // Calm has only four beats. Don't undo the dip at its last snare.
                    if (morph.from==='boss_calm' && note.fillId==='F12')
                        entryLevel*=1-.60*Math.sin(Math.PI*progress/2)**2;
                }
            }
            // The outgoing cello's gain and presence boost are still in force
            // when the new soloist arrives. Recover headroom over two bars.
            if (leavingSanctuary && note.motifLead && !note.theme) {
                const trim=profile.scene==='combat' ? -4 : -7;
                entryLevel*=10**(trim*(1-entryBeat/8)/20);
            }
            let gain = r.gain*sampleLevel[role]*(picked ? pickLevel : 1)*(note.gain ?? 1)*10**(zone.gainDb/20)*
                (mono || destination ? 1 : route.dry)*(modern ? colorPlan.gain : 1)*(roll ? .64 : entryLevel);
            // In the shared score an incoming chord grows through the previous
            // bow's release. An exponential ramp to -100 dB would kill it
            // almost immediately, leaving a hole before the new attack.
            const legatoBed = note.strictSample && fixed && zone.loop;
            // In Calm the old and new bowed chords share the downbeat.
            // Reach the new body before the previous chord recedes.
            const calmBed=modern && legatoBed && profile.scene==='boss_calm';
            const easePedal=role==='bass' && (returningBed || leavingSanctuary);
            const easeChord=returningBed || (rageEntry>=4 && rageEntry<12);
            const bedAttack=easePedal ? .32 : easeChord ? .17 : calmBed ? .030 : modern ? .075 : .04;
            const attack = legatoBed ? bedAttack : zone.loop ? attacks[role] : role === 'perc' ? 0.0007 : 0.0016;
            const fade = end => {
                if (note.motifLead) fadeLead(env.gain,gain,end,release);
                else if (legatoBed) {
                    env.gain.linearRampToValueAtTime(gain*Math.SQRT1_2,end-release/2);
                    env.gain.linearRampToValueAtTime(.00001,end);
                } else env.gain.exponentialRampToValueAtTime(.00001,end);
            };
            env.gain.setValueAtTime(0,start);
            // Bring out pick noise before the string settles, without a second source.
            const handoff=Math.min(note.handoffSec ?? 0,duration);
            const kind=role==='perc' ? zone.articulation :
                role==='cello' && !zone.loop ? 'spiccato' : role==='strings' && !zone.loop ? null : role;
            const shape=modern && note.strictSample && !note.theme && !note.critical &&
                !handoff && (colorPlan.shape ?? (!easeChord && !easePedal && MODERN_ATTACKS[kind]));
            // Soften only the stick impact on the Calm kit, not its resonant tail.
            const calmDrum=note.macro && profile.scene==='boss_calm' &&
                (kind==='taiko' || kind==='timpani' || kind==='tomLow');
            const transient=shape ? 10**((shape[1]-(calmDrum ? .9 : 0))/20) :
                calmBed ? 1.15 : echoPick && !modern ? 5 : picked && !note.strictSample ? 2.4 : 1;
            const attackSec=oneShot && !rollStroke && !shape ? .0001 :
                Math.min((modern && colorPlan.attack) || shape?.[0] || attack,duration/2);
            const settleSec=Math.min(shape?.[2] ?? (calmBed ? .10 : .043),duration);
            // Let the departing cello and pickup release before the incoming
            // tutti reaches full power. The bass pedal already has a slow bow.
            const bossEntry=leavingSanctuary && entryBeat<2 &&
                (profile.scene==='boss_calm' || profile.scene==='boss_rage');
            const entryTrim=bossEntry ? (role==='bass' ? 1.2 : 3.6) : 0;
            const elapsed=bossEntry ? when-morph.start : 0;
            const onset=entryTrim ? gain*10**(-entryTrim*Math.max(0,1-elapsed/.9)/20) : gain;
            if (handoff>attackSec) {
                // One incoming melodic owner. Fade up from equal power at T
                // without doubling a shared Boss/leitmotif source.
                for (let step=0;step<=8;step++) {
                    const t=attackSec+(handoff-attackSec)*step/8;
                    env.gain.linearRampToValueAtTime(onset*Math.sin(Math.PI/4*(1+t/handoff)),when+t);
                }
            } else env.gain.linearRampToValueAtTime(onset*transient,when+attackSec);
            if (transient > 1 && handoff<=attackSec) env.gain.linearRampToValueAtTime(onset,when+settleSec);
            const hold=stopAt-release;
            if (onset!==gain) {
                const riseStart=when+Math.max(attackSec,handoff,transient>1 ? .10 : 0);
                const riseEnd=morph.start+.9;
                if (riseStart>=Math.min(hold,riseEnd)) gain=onset;
                else {
                    gain=onset+(gain-onset)*Math.min(1,(hold-riseStart)/(riseEnd-riseStart));
                    env.gain.linearRampToValueAtTime(gain,Math.min(hold,riseEnd));
                }
            }
            if (kickFill && !leavingSanctuary && note.lane==='rootBed') {
                // Swell into the tom run without lifting either downbeat.
                env.gain.linearRampToValueAtTime(gain*1.60,when+duration*.625);
                env.gain.linearRampToValueAtTime(gain,hold);
            } else env.gain.setValueAtTime(gain,hold);
            fade(stopAt);
            const staged=stage && !destination && !note.critical && route.stageRoute!=null &&
                (modern || this.mix.engine.director.scoreMode==='leitmotif');
            if (staged) env.connect(stage,0,route.stageRoute);
            else env.connect(destination ?? route.out);
            if (!mono && !destination && r.send) {
                env.connect(route.input);
                if (route.echo) env.connect(route.echo);
            }
            this.allocator.commit(ticket,{nodes:nodes.length,osc:0,buffers:1});
            src.start(start);
            started = true;
            src.stop(stopAt);
            const voice = this._track(note,{ctx,role,perc:role==='perc',kick,fixed,release,env,nodes,
                when:start,stopAt,count:0,sources:[src],ticket,zone});
            zone.pin?.();
            voice.voiceSource = voice.renderMode = 'sample';
            voice.zoneId = zone.id;
            if (oneShot) {
                voice.articulation = zone.articulation;
                voice.variant = zone.variant;
                voice.qualityVariant = zone.qualityVariant;
                voice.playbackMode = rollStroke ? 'rollStroke' : 'oneShot';
                voice.audibleEnd = lifetime.audibleEnd;
                voice.generation = zone.generation;
                voice.transportGeneration = note.generation ?? this.mix.engine?.transport?.generation;
                voice.chokeGroup = zone.chokeGroup;
                voice.kit = this.sampler;
                if (rollStroke) this.rollStrokes++;
                if (zone.chokeGroup) this._chokeHats(voice);
            }
            voice.rootMidi = zone.rootMidi;
            voice.foldedMidi = zone.midi;
            voice.playbackRate = zone.playbackRate;
            voice.echo=route.echo;
            voice.stagePort=staged ? route.stageRoute : null;
            voice.stageGroup=route.roleGroup;
            voice.panParam=pan?.pan;
            voice.retargetMix=(enabled,time)=>{
                if (pan) smooth(pan.pan,enabled ? colorPlan.pan : classicPan,time,.018);
                if (lp) {
                    smooth(lp.frequency,enabled ? colorPlan.sustain : classicSustain,time,.018);
                    smooth(lp.Q,enabled ? colorPlan.q : .6,time,.018);
                }
            };
            if (zone.loop && note.strictSample) {
                voice.retime = end => {
                    const off = end-release;
                    if (off<=ctx.currentTime || voice.stopAt-release<=ctx.currentTime) return false;
                    env.gain.cancelScheduledValues(Math.min(off,voice.stopAt-release));
                    env.gain.setValueAtTime(gain,off);
                    fade(end);
                    ticket.until = voice.stopAt = end;
                    src.stop(end);
                    return true;
                };
            }
            if (bell) this.bells.set(midi,{when,repeats:(this.bells.get(midi)?.repeats ?? 0)+1});
            this.active.add(voice);
            this.sampleHits++;
            // Offline ranges and solo auditions can schedule without start().
            this.activeSamples++;
            if (this.activeSamples === 1 && !this.mix.engine.playing)
                this.mix.syncLimiterPhase(this.offline ? ctx.currentTime : start);
            this.sampleRoles[role] = (this.sampleRoles[role] ?? 0)+1;
            this.counts[role] = (this.counts[role] ?? 0)+1;
            this.peakNodes = Math.max(this.peakNodes,used.nodes+nodes.length);
            this.peakOsc = Math.max(this.peakOsc,used.osc);
            this.peakBuffers = Math.max(this.peakBuffers,used.buffers+1);
            return voice;
        } catch {
            this.allocator.release(ticket);
            if (started) {
                try { nodes[0].stop(); } catch { /* already stopped */ }
            }
            for (const node of nodes) node.disconnect();
            // undefined requests a fresh synth reservation. Never retrigger after start.
            return started ? null : undefined;
        }
    }

    _chokeHats(hit) {
        const kit = getDrumKit(this.sampler.packVersion);
        for (const other of this.active) {
            if (other.chokeGroup!==hit.chokeGroup || other.generation!==hit.generation ||
                other.transportGeneration!==hit.transportGeneration || other.kit!==hit.kit) continue;
            // Offline clients can bind out of order. Always compare audio times.
            const [open,closed] = other.startedAt < hit.startedAt ? [other,hit] : [hit,other];
            if (open.startedAt>=closed.startedAt || open.stopAt<=closed.startedAt ||
                !kit[closed.articulation].chokes.includes(open.articulation)) continue;
            open.release(closed.startedAt,.007);
            this.hatChokes++;
            this.mix.engine.director?._publish('bgm:hatChoke',{openVoiceId:open.id,closeVoiceId:closed.id,
                when:closed.startedAt,fadeMs:7,generation:closed.transportGeneration});
        }
    }

    _track(note,{ctx,role,perc,kick,fixed,release,env,nodes,when,stopAt,count,sources,ticket,zone}) {
        let ended = 0;
        const cleanup = () => {
            if (!this.active.delete(voice)) return;
            if (zone) {
                this.activeSamples--;
                if (!this.activeSamples && !this.mix.engine.playing && !this.offline)
                    this.mix.syncLimiterPhase();
            }
            zone?.unpin?.();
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
            critical: !!note.critical, core:!!note.theme || note.priority>=85,
            preview: !!(note.preview || note.previewLanding),
            retriggerable: !!zone && fixed && !note.theme && !note.critical && note.releaseSec == null,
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
                this.allocator.shorten(ticket,voice.stopAt);
                for (const src of sources) src.stop(voice.stopAt);
            },
            dispose: () => {
                for (const src of sources) src.stop();
                cleanup();
            },
        };
        for (const [index,src] of sources.entries())
            src.onended = () => {
                // Excitation can finish before the pitched tone. Keep the
                // graph ticket until every source ends, but report live sources.
                if (note.strictSample && !zone) {
                    if (index<count) voice.osc--;
                    else voice.buffers--;
                }
                if (++ended === sources.length) cleanup();
            };
        return voice;
    }

    retimeSustain(id,endBeat,transport) {
        const voice = [...this.active].find(v=>v.id===id);
        return voice?.retime?.(transport.timeAtBeat(endBeat)+voice.releaseSec) ?? false;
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
            voiceEngine:this.voiceEngine, sampleHits:this.sampleHits, synthHits:this.synthHits,
            sampleFallbacks:this.fallbacks, sampleRoles:{...this.sampleRoles},
            rollStrokes:this.rollStrokes,hatChokes:this.hatChokes,
            sampleTickets:[...this.allocator.tickets].filter(t => t.sample).length,
            sampleSources:[...this.active].filter(v => v.voiceSource === 'sample').length,
            sampleBank:this.sampler?.getDiagnostics(),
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
        this.sineTable = null;
    }
}
