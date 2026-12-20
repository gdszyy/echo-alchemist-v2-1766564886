// Run inside Chrome. Exercise the production player, its real filter, drum
// pickup, send automation and normalized cathedral convolver, not a copy of the fades.
import { SoundManager } from '/src/audio.js';
import { StemBgmPlayer } from '/src/audio/stem_bgm_player.js';

const rate = 44100;
const lead = .4;
const tail = 3.30; // 1.42 s to send=0 plus the full 1.85 s impulse
const buffers = new Map();
let manifest;
let phases;

export async function load(kernels) {
    phases = kernels;
    manifest = await (await fetch('/assets/audio/astra_ost/manifest.json')).json();
    const decoder = new OfflineAudioContext(2, 1, rate);
    for (const [scene, track] of Object.entries(manifest.tracks)) {
        if (scene === 'sanctuary') continue;
        const group = {};
        for (const [name, stem] of Object.entries(track.stems)) {
            const data = await (await fetch('/' + stem.url)).arrayBuffer();
            group[name] = await decoder.decodeAudioData(data);
            if (group[name].length !== track.frames) throw Error('Decoded length: ' + stem.url);
        }
        buffers.set(scene, group);
    }
}

function truePeak(x, first, end) {
    // Same four phases as scipy.resample_poly(x, 4, 1), using real neighbouring
    // frames on both sides of the measurement window.
    let peak = 0;
    for (let i = first; i < end; ++i) peak = Math.max(peak, Math.abs(x[i]));
    peak *= phases[0][9];
    for (const coeff of phases.slice(1)) {
        const bound = coeff.reduce((s, v) => s + Math.abs(v), 0);
        for (let block = first; block < end; block += 32) {
            const stop = Math.min(end, block + 32);
            let max = 0;
            for (let i = block - 9; i < stop + 10; i++) max = Math.max(max, Math.abs(x[i]));
            // Triangle inequality: skip only blocks that cannot change the maximum.
            if (max * bound <= peak) continue;
            for (let i = block; i < stop; i++) {
                let sample = 0;
                for (let j = 0; j < 20; j++) sample += x[i+j-9] * coeff[j];
                peak = Math.max(peak, Math.abs(sample));
            }
        }
    }
    return peak;
}

function tap(ctx, output, pair, ...sources) {
    const splitter = ctx.createChannelSplitter(2);
    for (const source of sources) source.connect(splitter);
    splitter.connect(output, 0, pair*2);
    splitter.connect(output, 1, pair*2+1);
}

function startAtBeat(player, from, beat) {
    const engine = player.multiStem;
    const ctx = player.ctx;
    const track = manifest.tracks[from];
    const position = manifest.firstBeatSec + beat*60/track.bpm;
    // Seek the four OUTGOING sources for this isolated test, instead of
    // rendering up to 67 seconds before every switch. Incoming playback is native.
    const offset = (position-lead+track.durationSec)%track.durationSec;
    const makeSource = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
        const source = makeSource();
        const start = source.start.bind(source);
        source.start = time => start(time, offset);
        return source;
    };
    if (!engine.activateScene(from, {atTime:0})) throw Error('Outgoing group unavailable');
    ctx.createBufferSource = makeSource;
    engine.activeGroup.startedAt = -offset;
    engine.activeGroup.fadeEnd = .2;
    return engine.activeGroup;
}

async function render(from, to, level, beat) {
    const ctx = new OfflineAudioContext(6, Math.round((lead+tail)*rate)+32, rate);
    const output = ctx.createChannelMerger(6);
    output.connect(ctx.destination);
    // Reproducible, distinct room draws from the game's own impulse generator.
    let seed = 5041 + beat + 128*level;
    const random = Math.random;
    const sm = Object.create(SoundManager.prototype);
    sm.ctx = ctx;
    let player;
    try {
        Math.random = () => {
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
            return seed/4294967296;
        };
        player = new StemBgmPlayer(sm, {destination:ctx.createGain()});
    } finally {
        Math.random = random;
    }
    if (!player.reverbNode?.buffer) throw Error('Missing cathedral impulse');
    player.sceneFilter.frequency.value = 18000;
    const engine = player.multiStem;
    engine.manifest = manifest;
    engine.loaded = true;
    engine.trackBuffers = new Map(buffers);
    engine.setIntensityLevel(level);
    const old = startAtBeat(player, from, beat);
    if (!engine.activateScene(to, {atTime:lead, crossfadeSec:1.35})) throw Error('Transition failed');
    const next = engine.activeGroup;
    if (!next.cancelStrike || !engine.fadingGroups.has(old)) throw Error('Incomplete overlap');
    const dry = group => group.overlapGain ? [group.overlapGain] : [group.groupGain, group.rhythmGain];
    tap(ctx, output, 0, ...dry(old), ...dry(next));
    tap(ctx, output, 1, player.stemMasterGain);
    tap(ctx, output, 2, player.reverbNode);
    const rendered = await ctx.startRendering();
    const begin = Math.round(rate*lead);
    const end = begin + Math.round(rate*tail);
    function peak(pair, stop) {
        const value = Math.max(...[0, 1].map(ch => truePeak(rendered.getChannelData(2*pair+ch), begin, stop)));
        if (!(value > 1e-7 && Number.isFinite(value))) throw Error('Invalid channel pair ' + pair);
        return 20*Math.log10(value);
    }
    const result = {
        beat, dry:peak(0, begin + Math.round(1.35*rate)), dryWithTail:peak(0, end),
        output:peak(1, end), wet:peak(2, end),
    };
    result.sum = result.output - 20*Math.log10(player.stemMasterGain.gain.value);
    player.dispose();
    return result;
}

export async function run({from, to, level, beats}) {
    const results = [];
    for (const beat of beats) results.push(await render(from, to, level, beat));
    return results;
}
