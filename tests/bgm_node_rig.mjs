import assert from 'node:assert/strict';
import { SoundManager } from '../src/audio.js';
import { MusicEngine } from '../src/music_engine.js';
import { HybridMusicController } from '../src/audio/stem_bgm_player.js';

// A separate connection ledger: a counter owned by the production code cannot prove cleanup.
class Param {
    constructor() {
        this.value = 1;
        this.events = [];
        this.curves = [];
    }
    setValueAtTime(value, time) {
        assert.ok(Number.isFinite(value) && Number.isFinite(time));
        this.events.push([value, time]);
        this.value = value;
    }
    setTargetAtTime(v, t, tau) {
        assert.ok(tau > 0);
        this.targets ??= [];
        this.targets.push({ initial:this.value, t, value:v, tau });
        this.setValueAtTime(v, t);
    }
    linearRampToValueAtTime(v, t) {
        this.setValueAtTime(v, t);
    }
    exponentialRampToValueAtTime(v, t) {
        assert.ok(v > 0);
        this.setValueAtTime(v, t);
    }
    setValueCurveAtTime(curve, t, d) {
        this.curves.push({ values: curve.slice(), start: t, duration: d });
        this.setValueAtTime(curve.at(-1), t + d);
    }
    cancelScheduledValues(t) {
        this.events = this.events.filter(([, time]) => time < t);
    }
}

function context() {
    const live = new Set();
    const sources = new Set();
    const ctx = {
        sampleRate: 48000,
        currentTime: 0,
        state: 'running',
        destination: {},
        live,
        sources,
        creations: 0,
        stops: 0,
        advance(time) {
            this.currentTime = time;
            for (const node of sources)
                if (node.end <= time) {
                    sources.delete(node);
                    node.onended?.();
                }
        },
        createBuffer(count, length, sampleRate) {
            const data = Array.from({ length: count }, () => new Float32Array(length));
            return {
                getChannelData: (i) => data[i],
                duration: length / sampleRate,
                length,
                numberOfChannels: count,
                sampleRate,
            };
        },
        decodeAudioData: async () => ({ duration: 30 }),
        resume: async () => {},
        suspend: () => assert.fail('Veil suspended the device'),
    };
    for (const kind of [
        'Gain',
        'BiquadFilter',
        'DynamicsCompressor',
        'StereoPanner',
        'Convolver',
        'Delay',
        'WaveShaper',
        'Oscillator',
        'BufferSource',
        'ChannelSplitter',
        'ChannelMerger',
    ]) {
        ctx['create' + kind] = () => {
            const node = {
                kind,
                edges: new Set(),
                channelCount: 2,
                channelCountMode: 'max',
                connect(other) {
                    this.edges.add(other);
                    live.add(this);
                    return other;
                },
                disconnect(other) {
                    if (other) this.edges.delete(other);
                    else this.edges.clear();
                    if (!this.edges.size) live.delete(this);
                },
            };
            for (const name of [
                'frequency',
                'gain',
                'Q',
                'threshold',
                'ratio',
                'attack',
                'release',
                'knee',
                'delayTime',
                'pan',
                'detune',
                'playbackRate',
            ])
                node[name] = new Param();
            if (kind === 'Oscillator' || kind === 'BufferSource') {
                ctx.creations++;
                node.start = (t, offset = 0) => {
                    node.startAt = t;
                    node.offset = offset;
                    sources.add(node);
                };
                node.stop = (time = ctx.currentTime) => {
                    node.end = time;
                    ctx.stops++;
                };
            }
            return node;
        };
    }
    return ctx;
}
export function rig(
    quality = 'high',
    fetchImpl = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }),
    seed = 12086,
    device = null
) {
    const ctx = device?.ctx ?? context();
    const sm = device?.sm ?? new SoundManager({ ctx, autoLoadManifest: false });
    const base = new Set(ctx.live);
    const synth = new MusicEngine(sm, { quality, seed });
    const music = new HybridMusicController(sm, synth, { initialMode: 'hybrid', fetchImpl });
    const { transport, director } = music;
    function advance(seconds) {
        const end = ctx.currentTime + seconds;
        while (ctx.currentTime < end) {
            ctx.advance(Math.min(end, ctx.currentTime + 0.025));
            transport.pump();
        }
    }
    async function cleanup() {
        await music.dispose();
        await music.dispose();
        ctx.advance(ctx.currentTime + 3);
        const diag = music.getMusicDiagnostics();
        for (const key of [
            'activeOscillators',
            'activeBufferSources',
            'activeVoiceGroups',
            'ownedNodes',
            'connectedNodes',
            'scheduledEvents',
            'pendingTimers',
            'pendingLoads',
            'activeTransitions',
        ]) {
            assert.equal(diag[key], 0, key);
        }
        assert.deepEqual(
            [...ctx.live].filter((n) => !base.has(n)).map((n) => n.kind),
            []
        );
        assert.equal(ctx.sources.size, 0);
        assert.equal(synth.voices.allocator.getDiagnostics().held, 0);
        assert.equal(director.listeners.size, 0);
        assert.equal(director.barPlan, null);
        assert.equal(sm._musicController, null);
        assert.equal(ctx.state, 'running');
        for (const v of Object.values(diag)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
    }
    return { ctx, sm, music, synth, transport, director, advance, cleanup, base };
}
