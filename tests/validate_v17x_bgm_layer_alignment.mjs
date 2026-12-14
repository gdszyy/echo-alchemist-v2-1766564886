import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { rig } from './bgm_node_rig.mjs';
import { buildEqualPowerCurve } from '../src/music_engine.js';
import { MIN_CROSSFADE_SEC } from '../src/audio/stem_bgm_player.js';
import { normalizeAudioPackManifest } from '../src/audio/audio_pack_manifest.js';
import { BGM_PROFILES, BIOMES } from '../src/audio/bgm_profiles.js';
import { BGM_TRANSITIONS } from '../src/audio/bgm_transitions.js';
import { VOICE_RECIPES, resolveVoiceRecipe } from '../src/audio/bgm_voice_recipes.js';
import { normalizeMidiEvents, resolveClipNotes, randomStream } from '../src/audio/bgm_midi_adapter.js';


const raw = JSON.parse(readFileSync(new URL('../assets/audio/manifest.json', import.meta.url)));
const pack = normalizeAudioPackManifest(raw, true);

// Cross a real Hybrid switch with and without a stalled scheduler. The stem
// has already been scheduled in WebAudio when the JS commit becomes due.
for (const gap of [false, true]) {
    const { music, synth, director, ctx, advance, transport, cleanup } = rig();
    try {
        await music.loadManifest(pack);
        music.setSceneMode('combat');
        music.start();
        advance(0.3);
        music.setSceneMode('sanctuary');
        const beat = transport.queue.get('profile').slot / 4;
        const landing = transport.timeAtBeat(beat);
        const stem = music.stems.activeVoice;
        const commits = [];
        const sync = synth.syncProfile.bind(synth);
        synth.syncProfile = (...args) => {
            commits.push(ctx.currentTime);
            return sync(...args);
        };
        let ornaments = 0;
        assert.ok(transport.schedule({ id: 'ornament', callback: () => ornaments++ }, { beat }));
        advance(landing - 0.15 - ctx.currentTime);
        if (gap) {
            ctx.advance(landing + 0.275);
            transport.pump();
        } else advance(0.425);
        const assertLanded = () => {
            assert.equal(music.stems.activeVoice, stem);
            assert.equal(music.stems.getStatus().activeScene, 'sanctuary');
            assert.equal(music.effectiveProfile, 'sanctuary');
            assert.equal(director.profile.scene, 'sanctuary');
            assert.equal(transport.getPosition().bpm, pack.stems.sanctuary.bpm);
            assert.equal(synth.bpm, director.profile.bpm);
            assert.equal(transport.queue.has('profile'), false);
            assert.deepEqual([...transport.queue.keys()], []);
            assert.equal(commits.length, 1);
            assert.equal(ornaments, gap ? 0 : 1);
        };
        assertLanded();
        for (let i = 0; i < 920; i++) {
            advance(0.025);
            assertLanded();
        }
        assert.equal(transport.lateSlots > 0, gap);
        assert.equal(transport.duplicateSlots, 0);
        console.log('[PASS] Hybrid profile landing', JSON.stringify({ gap, lateSlots: transport.lateSlots,
            stemScene: music.stems.getStatus().activeScene, effectiveProfile: music.effectiveProfile,
            director: director.profile.scene, bpm: synth.bpm, pendingProfile: transport.queue.has('profile'),
            queueIds: [...transport.queue.keys()], commits: commits.length, followSeconds: 23 }));
    } finally {
        await cleanup();
    }
}

{
    const { music, synth, director, ctx, advance, transport, cleanup } = rig();
    const depth = synth.mix.depth;
    try {
        music.start();
        advance(0.3);
        const warning = music.emitMusicEvent('bossWarning', { targetBossProfile: 'boss.abyssRite' });
        const at = transport.timeAtBeat(warning.beat);
        advance(at - 0.15 - ctx.currentTime);
        ctx.advance(at + 0.275);
        transport.pump();
        assert.equal(music.effectiveProfile, 'boss.abyssRite');
        assert.equal(director.transitions.pending.size, 0);
        assert.equal(director.transitions.history.length, 0);
        music.setRage(true);
        const rage = transport.timeAtBeat(music.rageBuild.beat);
        advance(rage - 0.15 - ctx.currentTime);
        ctx.advance(rage + 0.275);
        transport.pump();
        assert.equal(director.profile.scene, 'boss_rage');
        assert.equal(music.rageBuild, null);
        assert.equal(director.transitions.pending.size, 0);
        assert.equal(transport.queue.size, 0);
        assert.equal(director.level, 5);
        assert.equal(director.transitions.history.some(t => t.id === 'fx.dropTrigger'), false);
        music.pauseVeil(true);
        assert.equal(depth.echo.gain.value, 0);
        music.pauseVeil(false);
        assert.equal(depth.echo.gain.value, 0.15);
    } finally {
        await cleanup();
    }
    depth.setProfile(null, ctx.currentTime);
    depth.setVeil(true, ctx.currentTime);
    assert.equal(depth.routeFor({role:'cello'}), null);
    assert.deepEqual(depth.getDiagnostics().sends, {});
    console.log('[PASS] Missed boss and rage commits without stale attacks; depth release');
}

// Interpolate as AudioParam does, holding the initial/final values outside the ramp.
function gainAt({ values, start, duration }, time) {
    const index = Math.max(0, Math.min(1, (time - start) / duration)) * (values.length - 1);
    const left = Math.floor(index);
    return values[left] + (values[Math.ceil(index)] - values[left]) * (index - left);
}

for (const reason of ['missing-entry', 'failed-url', 'pending-decode']) {
    const { music, synth, ctx, advance, cleanup, transport } = rig();
    try {
        await music.loadManifest(pack);
        music.start();
        advance(2.8);
        const { stems } = music;
        const old = stems.activeVoice;
        const { url } = stems.manifest.stems.combat;
        if (reason === 'missing-entry') delete stems.manifest.stems.combat;
        if (reason === 'failed-url') stems.failedUrls.add(url);
        if (reason === 'pending-decode') stems.buffers.delete(url);
        const expected = transport.quantize('1bar').when;
        music.setSceneMode('combat');
        assert.equal(music.getStatus().activeSource, 'synth-fallback');
        assert.equal(stems.loadPromises.has(url), reason === 'pending-decode');
        const stem = old.gainNode.gain.curves.at(-1);
        const bed = synth.bedGain.gain.curves.at(-1);
        const deltaFrames = Math.abs(stem.start - bed.start) * ctx.sampleRate;
        const power = t => (gainAt(stem, t) / old.targetGain) ** 2 + gainAt(bed, t) ** 2;
        const end = Math.max(stem.start + stem.duration, bed.start + bed.duration);
        const midpoint = power(stem.start + stem.duration / 2);
        const grid = [midpoint, power(end)];
        for (let t = ctx.currentTime; t < end; t += 0.005) grid.push(power(t));
        const peak = Math.max(...grid);
        console.log('[G25]', reason, JSON.stringify({ stem: stem.start, bed: bed.start,
            deltaFrames, midpoint, min: Math.min(...grid), max: peak, samples: grid.length }));
        assert.equal(deltaFrames, 0, reason);
        assert.ok(Math.abs(stem.start - expected) * ctx.sampleRate <= 1);
        assert.equal(synth.mix.overlay.gain.events.at(-1)[1], stem.start);
        assert.ok(stem.duration >= 1.2 && bed.duration === stem.duration);
        assert.ok(peak <= 1.2 && Math.abs(midpoint - 1) < 0.08);
        assert.ok(grid.every(p => Math.abs(p - 1) <= 0.08));
    } finally {
        await cleanup();
    }
}
{
    const { music, synth, ctx, advance, cleanup } = rig();
    try {
        await music.loadManifest(pack);
        music.start();
        advance(2.8);
        const old = music.stems.activeVoice;
        music.setAudioMode('synth', { persist: false });
        const stem = old.gainNode.gain.curves.at(-1);
        const bed = synth.bedGain.gain.curves.at(-1);
        assert.equal(stem.start, ctx.currentTime);
        assert.equal(stem.start, bed.start);
        assert.equal(stem.duration, 1.4);
        assert.equal(stem.duration, bed.duration);
        advance(2);
        assert.ok(!ctx.live.has(old.source) && !ctx.live.has(old.gainNode));
        console.log('[PASS] manual source toggle aligned at request, duration=1.4s, outgoing voice disconnected');
    } finally {
        await cleanup();
    }
}
assert.deepEqual(
    Object.values(pack.stems).map((s) => s.bpm),
    [96, 118, 132, 144]
);
for (const bpm of [-1, 0, null, Infinity, 'invalid', 999]) {
    assert.equal(normalizeAudioPackManifest({ stems: { combat: { bpm } } }).stems.combat.bpm, 118);
}
{
    const { ctx, sm, music, synth, transport, director, advance, cleanup } = rig();
    assert.equal(transport.ctx, sm.ctx);
    assert.equal(synth.ctx, ctx);
    await music.loadManifest(pack);
    music.setSceneMode('combat');
    music.setIntensity(1);
    assert.equal(director.level, 5);
    music.setIntensityLevel(1);
    assert.equal(director.level, 1);
    music.setIntensity(0);
    music.start();
    const stem = music.stems.activeVoice.source;
    const generation = transport.generation;
    assert.equal(transport.scheduleAheadSec, 0.12);
    assert.equal(transport.schedulerIntervalMs, 25);
    const bar = 240 / 118;
    const parts = [];
    for (let level = 0; level <= 5; level++) {
        music.setIntensityLevel(level, { immediate: true });
        const measured = new Set();
        for (let i = 0; i < 48; i++) {
            advance(bar / 24);
            for (const v of synth.voices.active)
                if (v.startedAt <= ctx.currentTime && v.nodes.some((n) => ctx.live.has(n))) {
                    measured.add(v.part ?? v.role);
                }
        }
        if (level)
            assert.ok(
                [...measured].some((role) => !parts.at(-1).has(role)),
                'no new role at ' + level
            );
        parts.push(measured);
        assert.equal(music.stems.activeVoice.source, stem);
        assert.equal(transport.generation, generation);
        assert.ok(synth.isPlaying() && synth.mix.overlay.gain.value > 0 && synth.bedGain.gain.value < 0.001);
        assert.equal(director.profile.id, 'combat');
    }
    console.log(
        '[PASS] L01–05 hybrid',
        parts.map((x) => [...x].join('/'))
    );
    music.setIntensityLevel(0, { immediate: true });
    music.setIntensity(1);
    const trace = [];
    for (let i = 0; i < 6; i++) {
        advance(bar);
        trace.push(director.level);
    }
    assert.deepEqual(trace, [1, 2, 3, 4, 5, 5]);
    music.setIntensity(0);
    for (let i = 0; i < 11; i++) {
        advance(bar);
        trace.push(director.level);
    }
    assert.deepEqual(trace.slice(6), [5, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0]);
    music.setIntensityLevel(2, { immediate: true });
    for (let i = 0; i < 48; i++) {
        music.setIntensity(i % 2 ? 0.31 : 0.33);
        advance(0.15);
    }
    assert.equal(director.level, 2);
    music.setVolume(0);
    for (let i = 0; i < 6; i++) {
        const before = transport.getPosition();
        const stops = ctx.stops;
        music.pauseVeil(true);
        assert.equal(ctx.stops, stops);
        assert.equal(synth.mix.veilFilter.frequency.value, 680);
        assert.equal(synth.mix.veilSend.gain.value, 0.65);
        music.setPlayerDanger(0.91);
        music.triggerMicroDuck('test');
        music.acquireCeremonyDuck('pause');
        advance(bar * 2);
        assert.ok(Math.abs(transport.getPosition().beat - before.beat - 8) < 1e-7);
        music.pauseVeil(false);
        music.resetCeremonyDuck();
        music.setPlayerDanger(0);
        assert.equal(music.getVolume(), 0);
        assert.equal(music.stems.activeVoice.source, stem);
    }
    const at = ctx.currentTime;
    const sfx = sm.sfxGain.gain.value;
    const count = ctx.creations;
    for (let i = 1; i <= 12; i++) {
        const e = { id: 'impact' + i, when: at + i * 0.01 };
        const guard = music.guard.observe(e);
        music.guard.observe(e);
        assert.equal(guard.db, i >= 12 ? -4.5 : i >= 7 ? -3 : i >= 4 ? -1.5 : 0);
    }
    assert.equal(music.guard.events.length, 12);
    assert.equal(sm.sfxGain.gain.value, sfx);
    assert.equal(ctx.creations, count);
    assert.equal(music.guard.update(at + 0.6).db, 0);
    assert.equal(music.guard.observe({ priority: 100, when: at + 0.7 }).db, -4);
    assert.equal(music.guard.update(at + 1).db, 0);
    console.log('[PASS] L06–13', trace.join(','), '6 Veils, busy/dense/storm, silent user gain');
    const drop = music.emitMusicEvent('dropTrigger');
    assert.equal(drop.beat % 4, 0);
    assert.equal(music.emitMusicEvent('dropTrigger'), null);
    advance(bar * 1.6);
    const history = director.transitions.history;
    assert.equal(history.length, 1);
    assert.equal(history[0].end - drop.beat, 2);
    assert.equal(director.level, 5);
    const room = music.emitMusicEvent('roomClear');
    assert.equal(room.beat % 32, 0);
    advance(transport.timeAtBeat(room.beat + 4.5) - ctx.currentTime);
    assert.equal(history.length, 2);
    assert.equal(history[1].end - room.beat, 4);
    assert.equal(director.transitions.active, null);
    assert.equal(synth.mix.transitionReturn.gain.value, 0);
    assert.equal(Object.keys(BGM_TRANSITIONS).length, 7);
    for (const item of Object.values(BGM_TRANSITIONS)) assert.ok(!item.opensNewMelody && item.tailBudget.sendOnly);
    music.setAudioMode('synth', { persist: false });
    music.setBossProfile('mikro');
    music.setRage(true);
    advance(6);
    assert.equal(synth.bossId, 'mikro');
    assert.ok(synth.profile && director.counter > 0);
    assert.equal(music.getStatus().canonicalStemKey, 'boss_rage');
    assert.equal(director.profile.bpm, 146);
    music.setRage(false);
    advance(3);
    assert.equal(director.profile.bpm, 138);
    music.setRage(true);
    assert.equal(music.getStatus().canonicalStemKey, 'boss_rage');
    assert.equal(director.profile.bpm, 138);
    const landing = music.rageBuild.beat;
    assert.ok(landing - transport.getPosition().beat >= 16);
    advance(transport.timeAtBeat(landing) - ctx.currentTime + 0.2);
    assert.equal(history.at(-1).id, 'fx.dropTrigger');
    assert.equal(history.at(-1).beat, landing);
    assert.equal(director.profile.bpm, 146);
    assert.equal(music.setBossProfile('invalid'), false);
    assert.equal(synth.bossId, null);
    assert.equal(synth._bassPatterns, synth._defaultBassPatterns);
    assert.equal(synth._leadNotes, synth._defaultLeadNotes);
    for (const [id, profile] of Object.entries({ ...synth._bossProfiles(), ...BIOMES })) {
        assert.ok(music.setBossProfile(id));
        advance(3);
        assert.equal(director.profile.id, id);
        assert.equal(director.profile.bpm, profile.calm?.bpm ?? profile.bpm);
        assert.equal(director.profile.rootHz, profile.rootHz);
    }
    music.clearBossProfile();
    music.setSceneMode('combat');
    sm.music.setCampaignActTheme(5);
    assert.equal(synth._baseIntensity, 0.88);
    const warning = music.emitMusicEvent('bossWarning', { targetBossProfile: 'boss.abyssRite', preRollBars: 4 });
    assert.ok(warning.beat % 16 === 0);
    // Wait for the pending combat downbeat to establish its new tempo segment.
    advance(3);
    advance(transport.timeAtBeat(warning.beat) - ctx.currentTime + 0.2);
    assert.equal(music.getMusicDiagnostics().effectiveProfile, 'boss.abyssRite');
    assert.equal(history.at(-1).beat, warning.beat);
    assert.equal(transport.getPosition().bpm, 150);
    console.log('[PASS] L14–19, L29 single landing, 13 boss profiles, campaign');
    await cleanup();
}

{
    let finish;
    const { music, cleanup } = rig(
        'high',
        () =>
            new Promise((resolve) => {
                finish = resolve;
            })
    );
    music.start();
    const loading = music.loadManifest({ stems: { combat: { url: 'late' } } });
    await Promise.resolve();
    await cleanup();
    finish({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });
    await loading;
    assert.equal(music.stems.buffers.size, 0);
    assert.equal(music.stems.activeVoice, null);
    const failed = rig('high', async () => ({ ok: false, status: 503 }));
    await failed.music.loadManifest({ stems: { sanctuary: { url: 'missing' } } });
    failed.music.start();
    assert.equal(failed.music.getStatus().activeSource, 'synth-fallback');
    await failed.cleanup();
}

for (const role of Object.keys(VOICE_RECIPES)) {
    const layers = [32, 64, 96, 127].map((v) => resolveVoiceRecipe(role, BGM_PROFILES.combat, v));
    for (let i = 1; i < layers.length; i++) {
        const a = layers[i - 1],
            b = layers[i];
        assert.ok(b.gain > a.gain && b.cutoff > a.cutoff && b.attack < a.attack && b.detune >= a.detune);
    }
}
assert.equal(normalizeMidiEvents([[0, 62, 0.1, 0]])[0].noteOff, true);
assert.equal(resolveClipNotes({ events: [{ p: 3, s: 2 }] }, BGM_PROFILES.combat)[0].midi, 41);
const curveIn = buildEqualPowerCurve(0, 1, 33),
    curveOut = buildEqualPowerCurve(1, 0, 33);
assert.ok(MIN_CROSSFADE_SEC >= 1.2);
assert.ok(Math.max(...curveIn.map((v, i) => Math.abs(v * v + curveOut[i] ** 2 - 1))) < 0.02);
const stream = () => Array.from({ length: 64 }, randomStream(12086, 'fixed'));
assert.deepEqual(stream(), stream());

// Compare what actually reached the sources, including event and transition
// notes. A deterministic RNG alone does not imply deterministic performance.
async function performanceTrace(seed) {
    const { music, synth, advance, cleanup } = rig('high', undefined, seed);
    const notes = [], sources = [];
    const schedule = synth.voices.scheduleNote.bind(synth.voices);
    synth.voices.scheduleNote = (note, options) => {
        const voice = schedule(note, options);
        const { when, durationSec, profile } = options;
        notes.push({ ...note, when, durationSec, profile: profile.id, part: voice?.part, played: !!voice });
        for (const node of voice?.nodes ?? []) {
            if (node.kind !== 'Oscillator' && node.kind !== 'BufferSource') continue;
            sources.push({ id: note.id, kind: node.kind, start: node.startAt, offset: node.offset,
                frequency: node.frequency.events.slice(), detune: node.detune.events.slice(),
                playbackRate: node.playbackRate.events.slice() });
        }
        return voice;
    };
    try {
        music.setSceneMode('combat');
        music.setIntensityLevel(5, { immediate: true });
        music.start();
        advance(0.4);
        assert.ok(music.emitMusicEvent('brickBreak'));
        assert.ok(music.emitMusicEvent('dropTrigger'));
        advance(8);
        assert.ok(notes.some(n => n.played && n.id.startsWith('brickBreak')));
        assert.ok(notes.some(n => n.played && n.id.startsWith('transition-')));
        assert.ok(sources.some(s => s.detune.length) && sources.some(s => s.offset > 0));
        return { notes, sources };
    } finally {
        await cleanup();
    }
}
const fixed = await performanceTrace(12086);
assert.deepEqual(await performanceTrace(12086), fixed);
const alternate = await performanceTrace(12087);
assert.deepEqual(alternate.notes, fixed.notes);
assert.notDeepEqual(alternate.sources, fixed.sources);
console.log('[PASS] L27 same seed matches, other seed changes performance', fixed.notes.length, 'notes,',
    fixed.sources.length, 'sources, roles', [...new Set(fixed.notes.filter(n => n.played).map(n => n.part ?? n.role))]);

{
    const { music, synth, ctx, advance, cleanup, transport, director } = rig();
    try {
        music.setSceneMode('boss');
        music.start();
        advance(3);
        music.setSceneMode('boss');
        music.setRage(true);
        const land = () => advance(transport.timeAtBeat(music.rageBuild.beat) - ctx.currentTime + 0.2);
        land();
        const history = director.transitions.history;
        assert.deepEqual(history.map(t => t.id), ['fx.4barRiser', 'fx.dropTrigger']);
        assert.equal(history[0].end - history[0].beat, 16);
        assert.equal(history[1].beat, history[0].end);
        assert.equal(director.profile.scene, 'boss_rage');
        assert.equal(director.profile.bpm, 144);
        console.log('[PASS] S4 history', JSON.stringify(history));
        assert.ok(synth.setBossProfile('mikro'));
        advance(3);
        assert.equal(director.profile.id, 'mikro');
        assert.equal(director.profile.scene, 'boss_rage');
        assert.equal(director.profile.bpm, 146);
        synth.setRage(false);
        advance(3);
        assert.equal(director.profile.bpm, 138);
        synth.setRage(true);
        land();
        assert.equal(director.profile.bpm, 146);
        assert.equal(music.getCanonicalStemKey(), 'boss_rage');
        console.log('[PASS] controlled boss swap and re-entry 144 → 146 → 138 → 146');
    } finally {
        await cleanup();
    }
}
console.log('[PASS] L20–21, L26–27 late load, eight velocity maps, equal power, repeatable seed');

for (const [quality, cap, osc, buffer] of [
    ['high', 360, 84, 18],
    ['medium', 260, 64, 12],
    ['low', 180, 44, 8],
]) {
    const { music, synth, ctx, base, transport, advance, cleanup } = rig(quality);
    for (const bus of [synth.subBus, synth.drumBus, synth.bassBus]) {
        assert.equal(bus.channelCount, 1);
        assert.equal(bus.channelCountMode, 'explicit');
    }
    ctx.state = 'suspended';
    music.setSceneMode('boss');
    music.setRage(true);
    music.setIntensityLevel(5, { immediate: true });
    music.start();
    music.impact();
    advance(0.1);
    assert.equal(ctx.creations, 0);
    ctx.state = 'running';
    let calls = 0;
    const event = { id: 'one', callback: () => calls++ };
    assert.ok(transport.schedule(event, { beat: 4 }));
    assert.equal(transport.schedule(event, { beat: 4 }), null);
    let actualPeak = 0;
    for (let i = 0; i < 1200; i++) {
        advance(0.025);
        const nodes = [...ctx.live].filter((n) => !base.has(n));
        actualPeak = Math.max(actualPeak, nodes.length);
        assert.ok(nodes.length <= cap, quality + ' live nodes ' + nodes.length);
        const diag = music.getMusicDiagnostics();
        assert.equal(diag.textureVersion, 2);
        assert.ok(diag.ownedNodes <= cap && diag.activeOscillators <= osc && diag.activeBufferSources <= buffer);
        assert.ok(Math.abs(transport.timeAtBeat(transport.beatAtTime(ctx.currentTime)) - ctx.currentTime) < 1e-8);
    }
    assert.equal(calls, 1);
    assert.ok(
        synth.voices.counts.bass >= 16 && synth.voices.counts.perc >= 16 && synth.voices.counts.strings >= 16
    );
    assert.ok(synth.voices.peakOsc > 0 && synth.voices.peakOsc <= osc);
    const peak = synth.voices.peakNodes;
    assert.ok(peak <= cap);
    music.stop();
    advance(3);
    assert.equal(ctx.sources.size, 0);
    await cleanup();
    console.log('[PASS] L22–25, L28, L30', quality, {
        actualPeak,
        peak,
        osc: synth.voices.peakOsc,
        buffers: synth.voices.peakBuffers,
    });
}
// Reproduce a side-dominant crossfade with two independent, sub-ceiling tones.
// A silent or permanently mono limiter would also avoid negative correlation.
{
    const source = readFileSync(new URL('../src/audio/bgm_peak_limiter.worklet.js', import.meta.url), 'utf8');
    let PeakProcessor;
    runInNewContext(source, {
        sampleRate: 48000,
        AudioWorkletProcessor: class {
            port = {};
        },
        registerProcessor(name, Processor) {
            assert.equal(name, 'ea-bgm-true-peak');
            PeakProcessor = Processor;
        },
    });
    const limiter = new PeakProcessor();
    const tone = (i, hz) => Math.sin((2 * Math.PI * hz * i) / 48000);
    const mid = (i) => 0.1 * tone(i, 200);
    const side = (i) => (i < 14400 ? 0.3 : 0.05) * tone(i, 500);
    const channels = [1, -1].map((sign) => Float32Array.from({ length: 28800 }, (_, i) => mid(i) + sign * side(i)));
    const output = channels.map(() => new Float32Array(28800));
    limiter.process([channels], [output]);
    for (const start of [4000, 18400]) {
        let crossPower = 0;
        let sidePower = 0;
        for (let i = start; i < start + 9600; i++) {
            const left = output[0][i];
            const right = output[1][i];
            assert.ok(Math.abs((left + right) / 2 - mid(i - 240)) < 1e-6);
            crossPower += left * right;
            sidePower += ((left - right) / 2) ** 2;
        }
        assert.ok(crossPower > -0.001);
        assert.ok(sidePower > 10);
        if (start === 18400) assert.ok(Math.abs(sidePower - 12) < 0.02);
    }
    limiter.port.onmessage();
    assert.equal(limiter.process([channels], [output]), false);
    console.log('[PASS] G09 phase safety, mono sum, stereo recovery, processor disposal');

    const input = Float32Array.from({ length: 4096 }, (_, i) => mid(i));
    input[1023] += 0.52;
    input[1024] += 0.21;
    for (let i = 2048; i < 3500; i++) input[i] += 0.32 * tone(i, 6300);
    for (const deClick of [false, true]) {
        const processor = new PeakProcessor({ processorOptions: { deClick } });
        const result = new Float32Array(input.length);
        for (let i = 0; i < input.length; i += 128) {
            const block = input.subarray(i, i + 128);
            processor.process([[block, block]], [[result.subarray(i, i + 128), new Float32Array(128)]]);
        }
        const error = Math.abs(result[1023 + 240] - mid(1023));
        assert.ok(deClick ? error < 0.01 : error > 0.5);
        assert.deepEqual(result.slice(2160 + 240, 3400 + 240), input.slice(2160, 3400));
    }
    console.log('[PASS] G35 isolated impulse across render quanta, unaffected bright sustain');
}
console.log('PASS L01–L30, skipped=0; dispose nodes/edges/sources/timers/events=0');
