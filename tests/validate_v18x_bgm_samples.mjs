import assert from 'node:assert/strict';
import { normalizeAudioPackManifest } from '../src/audio/audio_pack_manifest.js';
import { pack, boundRig, fixture, index } from './bgm_sample_fixture.mjs';
import { rig } from './bgm_node_rig.mjs';
import { VOICE_RECIPES } from '../src/audio/bgm_voice_recipes.js';
import { resolveBgmProfile } from '../src/audio/bgm_profiles.js';
import { BgmPhrasePlanner } from '../src/audio/bgm_phrase.js';

assert.deepEqual(normalizeAudioPackManifest(pack).instruments,pack.instruments);
assert.deepEqual([pack.instruments.version,pack.instruments.fileCount,pack.instruments.roles.perc],[2,144,36]);
const v1 = {...pack.instruments,version:1,fileCount:124,roles:{...pack.instruments.roles,perc:16}};
assert.deepEqual(normalizeAudioPackManifest({instruments:v1}).instruments,v1);
for (const bad of [{version:1},{version:3},{fileCount:124},{roles:v1.roles},
    {roles:{...pack.instruments.roles,perc:35,bass:13}},{roles:{...pack.instruments.roles,extra:1}}]) {
    assert.equal(normalizeAudioPackManifest({instruments:{...pack.instruments,...bad}}).instruments,null);
}
for (const key of ['version','totalBytes','manifestSha256','packHash','fileCount','audioBytes','entry','roles']) {
    for (const bad of [null,[],{toString:null},Infinity,NaN,Symbol('n'),'../dir']) {
        const test = normalizeAudioPackManifest({...pack,instruments:{...pack.instruments,[key]:bad}});
        assert.equal(test.instruments,null,key);
        assert.equal(Object.keys(test.sfx).length,40);
    }
}
const {music,synth,sm,cleanup} = await boundRig('high');
const bank = synth.sampler;
assert.equal(bank.getDiagnostics().loaded,144);
const warningPitch = 69+12*Math.log2(87.307/440)+19;
const choir = bank.getVoiceBuffer('choir',warningPitch,undefined,{note:{critical:true}});
console.log('P1-D choir',warningPitch,choir?.id);
assert.equal(choir?.id,'choir_organ_060_v1');
assert.ok(Math.abs(choir.playbackRate-2**((warningPitch-60+choir.tuneCents/100)/12))<1e-12);
for (const [role,recipe] of Object.entries(VOICE_RECIPES)) {
    for (let midi=recipe.range[0];midi<=recipe.range[1];midi++) {
        const voice = bank.getVoiceBuffer(role,midi,'legato');
        assert.ok(voice,role+' hole at MIDI '+midi);
        if (role!=='perc') assert.ok(Math.abs(voice.rootMidi-midi)<=3);
    }
}
for (const [role,midi,expected,kind] of [
    ['bass',16,28,'sustain'], ['strings',93,81,'sustain'], ['choir',47,59,'vowel'],
    ['choir',59,59,'vowel'],['choir',60,60,'organ'],['choir',91,79,'organ'],
]) {
    const z = bank.getVoiceBuffer(role,midi,'legato');
    assert.equal(z.midi,expected);
    assert.equal(z.articulation,kind);
    const ref = index.zones.find(row => row.id===z.id);
    assert.ok(Math.abs(expected-ref.rootMidi)<=ref.maxTranspose);
    const rate = 2**((expected-ref.rootMidi+ref.tuneCents/100)/12);
    assert.ok(Math.abs(z.playbackRate-rate)<1e-12);
    const v = synth.voices.scheduleNote({role,midi,id:role+midi,velocity:95,articulation:'legato',fixed:false},
        {when:1,durationSec:1});
    assert.equal(v.voiceSource,'sample');
    const source = v.nodes[0];
    assert.equal(source.loop,true);
    assert.equal(source.loopStart,ref.loopStart);
    assert.equal(source.loopEnd,ref.loopEnd);
    assert.equal(source.playbackRate.value,z.playbackRate);
    assert.ok(Math.abs(1-source.startAt-ref.leadMs/1000/rate)<1e-9);
    console.log(role,midi,'=>',expected,z.id,z.tuneCents,z.playbackRate);
}
assert.equal(bank.getVoiceBuffer('choir',54,'legato',{note:{fixed:true}}).articulation,'organ');
for (const mode of ['synth','hybrid']) {
    music.setAudioMode(mode,{persist:false});
    assert.equal(music.getVoiceEngine(),'sample');
    for (const strategy of ['auto','layered']) {
        music.setArrangement(strategy);
        const foley = sm.audioPackMode;
        for (const engine of ['synth','sample']) {
            assert.equal(music.setVoiceEngine(engine),engine);
            const v = synth.voices.scheduleNote({role:'pluck',midi:60,id:mode+strategy+engine},{when:2});
            assert.equal(v.voiceSource,engine);
            assert.equal(music.arrangement,strategy);
            assert.equal(music.mode,mode);
            assert.equal(sm.audioPackMode,foley);
            v.dispose();
        }
    }
}
await cleanup();
// Production ordering: raw PCM still comes from the checked fixture rather
// than the network. No sampler or engine is exchanged on this controller.
const production = rig();
const {bank:io,manifest} = fixture();
production.synth.sampler.fetchImpl = io.fetchImpl;
production.ctx.decodeAudioData = io.ctx.decodeAudioData;
await production.music.loadManifest(manifest);
assert.equal(production.synth.sampler.getDiagnostics().requested,0);
await production.sm.applyProductionAudioPack(manifest);
await production.music.loadManifest(manifest);
assert.equal((await production.music.samplesReady).loaded,144);
assert.equal(production.synth.mix.sampleBalance,true);
await production.cleanup();
io.dispose();
console.log('PASS 3 axes, 144 zones, folds, choir, pitch, loops, malformed inputs');

// TX15: the final two automation events, not the score alone, define the tail.
for (const quality of ['high','medium','low']) {
    const {synth,cleanup} = await boundRig(quality);
    const planner = new BgmPhrasePlanner();
    for (const [bossId,expected] of [['boss.abyssRite',.56],['boss.crucible',.24],['boss.venom',.12]]) {
        const profile = resolveBgmProfile('boss',{bossId,rage:true});
        const plan = planner.planBar({absoluteBar:0,profile,level:5});
        const leads = plan.notesBySlot.flat().filter(n=>n.theme && n.motifIndex===0);
        assert.deepEqual(leads.map(n=>n.role).sort(),[...profile.theme.instruments].sort());
        for (const note of leads) {
            const durationSec = note.durationBeats*60/profile.bpm;
            const voice = synth.voices.scheduleNote(note,{profile,when:1,durationSec});
            assert.equal(voice?.voiceSource,'sample');
            const events = voice.env.gain.events;
            const delta = events.at(-1)[1]-events.at(-2)[1];
            const detail = [quality,bossId,note.role,'release',voice.releaseSec,'lastDelta',delta].join(' ');
            assert.ok(Math.abs(voice.releaseSec-expected)<1e-6 && Math.abs(delta-expected)<1e-6 &&
                Math.abs(voice.stopAt-1-durationSec-expected)<1e-6 && events.at(-1)[1]===voice.stopAt,detail);
            console.log('PASS TX15 sample',detail);
            voice.dispose();
        }
    }
    const abyss = resolveBgmProfile('boss',{bossId:'boss.abyssRite',rage:true});
    for (const bpm of [165,180,200]) {
        const profile = {...abyss,bpm};
        const rows = [];
        for (let bar=0;bar<2;bar++) {
            const plan = planner.planBar({absoluteBar:bar,profile,level:5});
            for (const note of plan.notesBySlot.flat().filter(n=>n.theme)) {
                const when = bpm + (bar*16+note.slot)*15/bpm;
                const durationSec = note.durationBeats*60/bpm;
                const voice = synth.voices.scheduleNote(note,{profile,when,durationSec});
                assert.equal(voice?.voiceSource,'sample',note.id);
                const src = voice.nodes[0], events = voice.env.gain.events;
                const zone = index.zones.find(z=>z.id===voice.zoneId);
                const natural = src.startAt+src.buffer.duration/src.playbackRate.value;
                const delta = events.at(-1)[1]-events.at(-2)[1];
                const stop = when+durationSec+.56;
                const detail = {quality,bpm,midi:note.midi,zone:zone.id,loop:src.loop,natural,stop,delta};
                assert.equal(src.loop,zone.loop);
                assert.ok(src.loop || natural>=stop-1e-6,JSON.stringify(detail));
                assert.ok(Math.abs(delta-.56)<1e-6 && Math.abs(voice.releaseSec-.56)<1e-6 &&
                    Math.abs(voice.stopAt-stop)<1e-6 && Math.abs(src.end-stop)<1e-6,JSON.stringify(detail));
                rows.push(detail);
                voice.dispose();
            }
        }
        assert.equal(rows.length,24);
        const highString = rows.find(r=>r.midi===75 && r.zone.startsWith('strings_'));
        assert.equal(highString?.zone,'strings_sustain_076_v1');
        console.log('TX15 edge',quality,bpm,'voices',rows.length,'loops',rows.filter(r=>r.loop).length,
            'minOneShotMargin',Math.min(...rows.filter(r=>!r.loop).map(r=>r.natural-r.stop)),
            'midi75',highString.zone,'lastDelta',highString.delta);
        console.log('TX15 evidence',JSON.stringify(rows));
    }
    // Force a decoded duration shorter than the catalog predicted. Selection
    // alone cannot catch this; the factory must reselect before source.start.
    const note = {role:'strings',midi:75,theme:true,releaseSec:.24,fixed:false};
    const short = synth.sampler.getVoiceBuffer('strings',75,'theme',{note,durationSec:.20});
    assert.equal(short.articulation,'spiccato');
    const original = short.buffer.duration;
    try {
        short.buffer.duration = .30;
        const voice = synth.voices.scheduleNote(note,{profile:abyss,when:210,durationSec:.20});
        assert.equal(voice.zoneId,'strings_sustain_076_v1');
        assert.equal(voice.nodes[0].loop,true);
        voice.dispose();
    } finally {
        short.buffer.duration = original;
    }
    // The start already compensates for lead. A second subtraction would
    // turn a real 0.54 ms surplus into a spurious fallback to sustain.
    const edge = {role:'cello',midi:43,articulation:'spiccato',releaseSec:.12};
    const z = synth.sampler.getVoiceBuffer(edge.role,edge.midi,edge.articulation);
    const lead = z.leadMs/1000/z.playbackRate;
    const durationSec = z.buffer.duration/z.playbackRate-lead-edge.releaseSec-.00054;
    const exact = synth.voices.scheduleNote(edge,{profile:abyss,when:211,durationSec});
    assert.equal(exact.zoneId,z.id);
    const margin = exact.startedAt+z.buffer.duration/z.playbackRate-exact.stopAt;
    assert.ok(margin<lead && Math.abs(margin-.00054)<1e-8);
    exact.dispose();
    const tooLong = synth.voices.scheduleNote({role:'pluck',midi:60,releaseSec:.56},
        {profile:abyss,when:211,durationSec:1.4});
    assert.equal(tooLong.voiceSource,'synth');
    assert.equal(tooLong.fallbackReason,'length underrun');
    console.log('P2-1 lead compensation',quality,z.id,margin,'fallback',tooLong.fallbackReason);
    tooLong.dispose();
    console.log('TX15 edge',quality,'decoded underrun -> sustain, no legal loop -> synth');
    planner.dispose();
    await cleanup();
}

for (const toggle of ['arrangement','mode']) {
    const {music,synth,ctx,director,advance,cleanup} = rig();
    await music.loadManifest(pack,{samples:false});
    const io = fixture();
    synth.sampler.fetchImpl = io.bank.fetchImpl;
    ctx.decodeAudioData = io.bank.ctx.decodeAudioData;
    await music.loadSamples(io.manifest);
    const peak = () => {
        const voice = synth.voices.scheduleNote({role:'bass',midi:36,id:'exit',velocity:92},
            {when:ctx.currentTime+.025,durationSec:.35});
        assert.equal(voice.voiceSource,'sample');
        const value = Math.max(...voice.env.gain.events.map(([gain]) => gain));
        voice.dispose();
        return value;
    };
    const full = peak();
    music.start();
    advance(2.8);
    assert.equal(director.profile.hybridSafe,true);
    const underStem = peak();
    if (toggle==='arrangement') music.setArrangement('layered');
    else music.setAudioMode('synth',{persist:false});
    const restored = peak();
    assert.equal(director.profile.hybridSafe,false);
    assert.ok(Math.abs(underStem/full-.08)<1e-8 && Math.abs(restored/full-1)<1e-8);
    console.log('PASS immediate',toggle,'hybridSafe='+director.profile.hybridSafe,
        {underStem,restored,full,ratio:restored/full});
    if (toggle==='arrangement') music.setArrangement('auto');
    else music.setAudioMode('hybrid',{persist:false});
    assert.equal(director.profile.hybridSafe,false);
    advance(4);
    assert.equal(director.profile.hybridSafe,true);
    io.bank.dispose();
    await cleanup();
}
