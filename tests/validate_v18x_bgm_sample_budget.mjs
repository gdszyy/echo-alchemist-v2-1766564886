import assert from 'node:assert/strict';
import { boundRig, pack } from './bgm_sample_fixture.mjs';
import { SAMPLE_LIMITS, ROOM_RESERVE, TRANSITION_RESERVE } from '../src/audio/bgm_voice_budget.js';

assert.deepEqual([ROOM_RESERVE,TRANSITION_RESERVE],[2,6]);

// Compare the independent context ledger against the public event stream.
// Run every scenario even when one fails so a bad role cannot hide a full pool.
const failures = [];
async function checkLive(tier, label, probe) {
    const rig = await boundRig(tier);
    try {
        rig.music.setArrangement('layered');
        await probe(rig,SAMPLE_LIMITS[tier]);
    } catch (error) {
        console.error('REGRESSION',tier,label,error.message);
        failures.push(error);
    } finally {
        await rig.cleanup();
    }
}

function checkReserve({ctx,base,music,synth},cap,regular) {
    const factory=synth.voices;
    let count=0;
    const play = (priority,critical=false) => factory.scheduleNote(
        {id:'pool-'+count++,role:'strings',midi:60,priority,critical},
        {when:.06,durationSec:1});
    for (let i=0;i<regular;i++) assert.equal(play(60)?.voiceSource,'sample');
    let core=0;
    while (core<cap.buffers && play(90)) core++;
    const fx=Array.from({length:6},()=>play(100,true));
    const made=fx.filter(v=>v?.voiceSource==='sample' && v.nodes[0].kind==='BufferSource'
        && ctx.sources.has(v.nodes[0])).length;
    const d=music.getMusicDiagnostics();
    console.log('P1-A reserve',factory.quality,{regular,core,made,held:ctx.sources.size,nodes:d.ownedNodes});
    assert.equal(made,6);
    assert.equal(regular+core,cap.buffers-6);
    assert.equal(ctx.sources.size,cap.buffers);
    assert.equal(d.sampleTickets,ctx.sources.size);
    assert.ok(d.ownedNodes===ctx.live.size-base.size && d.ownedNodes<=cap.nodes-2);
    assert.equal(play(100,true),null);
}

function checkRoom({ctx,base,music,synth,advance},cap,withFx) {
    let observed=0;
    const add=ctx.live.add.bind(ctx.live);
    ctx.live.add=node=>{
        const result=add(node);
        observed=Math.max(observed,ctx.live.size-base.size);
        return result;
    };
    music.setIntensityLevel(0,{immediate:true});
    music.start();
    advance(2.44);
    music.setSceneMode('combat');
    const play = (i,critical) => synth.voices.scheduleNote(
        {role:'strings',midi:60,priority:85,critical,id:'room-'+i},
        {when:2.45,durationSec:1});
    for (let i=0;i<cap.buffers-1;i++) play(i,false);
    // Repeat with all six FX tickets held. The room needs two nodes in either case.
    if (withFx) for (let i=0;i<TRANSITION_RESERVE;i++) assert.ok(play(cap.buffers+i,true));
    const before=ctx.live.size-base.size;
    advance(.025);
    const live=ctx.live.size-base.size;
    const d=music.getMusicDiagnostics();
    console.log('P1-B room',synth.voices.quality,withFx?'with FX':'score',
        JSON.stringify({before,live,observed,owned:d.ownedNodes,peak:d.peakNodes}));
    assert.equal(d.effectiveProfile,'combat');
    assert.equal(live,before+2);
    assert.equal(observed,live);
    assert.ok(live<=cap.nodes && d.peakNodes===live && d.ownedNodes===live);
    assert.equal(music.getTextureDiagnostics().peakOwnedNodes,live);
}

function checkWarning({ctx,base,music,synth,advance,transport},cap,scene) {
    if (scene.startsWith('boss.')) music.setBossProfile(scene,{section:'rage'});
    else {
        music.setSceneMode(scene);
        if (scene==='boss') music.setRage(true);
    }
    music.setIntensityLevel(5,{immediate:true});
    const factory=synth.voices;
    const schedule=factory.scheduleNote.bind(factory);
    const attempts=[], events=[], sources=new Set();
    let held=0,peak=0,nodes=0;
    factory.scheduleNote=(note,options)=>{
        const voice=schedule(note,options);
        if (note.critical) {
            const source=voice?.nodes[0];
            const sample=voice?.voiceSource==='sample' && source.kind==='BufferSource' && ctx.sources.has(source);
            if (sample) sources.add(source);
            attempts.push({id:note.id,sample,zone:voice?.zoneId,reason:voice?.fallbackReason});
            held=Math.max(held,[...sources].filter(s=>ctx.sources.has(s)).length);
        }
        peak=Math.max(peak,ctx.sources.size);
        nodes=Math.max(nodes,ctx.live.size-base.size);
        return voice;
    };
    music.subscribeTexture(e=>{if (e.type==='bgm:note' && e.critical) events.push(e);});
    music.start();
    const warning=music.emitMusicEvent('bossWarning',{targetBossProfile:'boss.abyssRite'});
    assert.equal(warning.beat,32);
    advance(transport.timeAtBeat(warning.beat)+.2);
    const d=music.getMusicDiagnostics();
    const hits=attempts.filter(n=>n.sample).length;
    const overlap=Math.max(...[...sources].map(s=>[...sources].filter(v=>v.startAt<=s.startAt && s.startAt<v.end).length));
    const failed=attempts.filter(n=>!n.sample).map(n=>n.id+':'+(n.reason??'denied'));
    console.log('P1-A warning',factory.quality,scene,JSON.stringify({hits,events:events.length,
        held,overlap,peak,nodes,late:d.lateSlots,dup:d.duplicateSlots,core:d.core,drops:d.drops,failed}));
    assert.equal(attempts.length,33);
    assert.equal(hits,33);
    assert.equal(attempts.at(-1).id,'transition-32perc');
    assert.equal(sources.size,33);
    assert.deepEqual(events.map(e=>e.id),attempts.map(n=>n.id));
    assert.ok(events.every(e=>e.played && e.voiceSource==='sample'));
    assert.deepEqual([d.transitionNotes,d.transitionHits,d.transitionDrops],[33,33,0]);
    assert.ok(d.core>=33 && d.drops===0);
    assert.ok(peak<=cap.buffers && nodes<=cap.nodes && d.peakNodes<=cap.nodes && held<=6);
    assert.deepEqual([d.sampleFallbacks,d.lateSlots,d.duplicateSlots],[0,0,0]);
    if (scene==='boss.crucible') {
        const choir=attempts.filter(n=>n.id.endsWith('choir'));
        assert.deepEqual(choir.map(n=>n.id),[16,20,24,28].map(beat=>'transition-'+beat+'choir'));
        assert.ok(choir.every(n=>n.zone==='choir_organ_060_v1'));
        console.log('P1-D',factory.quality,'4/4 choir_organ_060_v1');
    }
}

function startWarning({music},scene,bpm,bars,events) {
    if (scene.startsWith('boss.')) music.setBossProfile(scene,{section:'rage'});
    else {
        music.setSceneMode(scene);
        if (scene==='boss') music.setRage(true);
    }
    music.setIntensityLevel(5,{immediate:true});
    music.subscribeTexture(e=>{ if(e.type==='bgm:note') events.push(e); });
    music.start();
    if (music.transport.getPosition().bpm!==bpm) music.setBpm(bpm);
    const targetBossProfile='boss.abyssRite';
    const warning=music.emitMusicEvent('bossWarning',{targetBossProfile,preRollBars:bars});
    assert.equal(warning.beat,bars===4?32:48);
    return warning.beat;
}

function combinedWarning(rig,cap,scene,bpm,bars) {
    const {music,advance,transport,synth,ctx}=rig;
    const events=[], sources=new Set();
    const factory=synth.voices;
    const schedule=factory.scheduleNote.bind(factory);
    factory.scheduleNote=(note,options)=>{
        const v=schedule(note,options);
        if (note.critical && v?.voiceSource==='sample' && ctx.sources.has(v.nodes[0])) {
            sources.add(v.nodes[0]);
            assert.ok(v.startedAt<=options.when+.002 && v.startedAt<v.stopAt,note.id);
        }
        return v;
    };
    const end=startWarning(rig,scene,bpm,bars,events);
    advance(transport.timeAtBeat(end)-.25);
    assert.equal(transport.getPosition().bpm,bpm);
    // Include the first full bar of the destination, including its lead accents.
    advance(transport.timeAtBeat(end+4)-ctx.currentTime);
    const d=music.getMusicDiagnostics();
    const fx=events.filter(e=>e.critical);
    const expected=bars===4?33:53;
    const failed=events.filter(e=>(e.critical||e.theme||e.priority>=85) &&
        (!e.played||e.voiceSource!=='sample')).map(e=>e.id);
    console.log('T12d warning',factory.quality,scene,bpm,bars,JSON.stringify({
        notes:d.transitionNotes,hits:d.transitionHits,real:sources.size,events:fx.length,
        fxDrops:d.transitionDrops,drops:d.drops,late:d.lateSlots,dup:d.duplicateSlots,failed}));
    assert.deepEqual([fx.length,d.transitionNotes,d.transitionHits,sources.size],[expected,expected,expected,expected]);
    assert.deepEqual([d.transitionDrops,d.drops,d.sampleFallbacks,d.lateSlots,d.duplicateSlots],[0,0,0,0,0]);
    assert.equal(new Set(fx.map(e=>e.id)).size,expected);
    assert.equal(fx.at(-1).id,'transition-'+end+'perc');
    assert.deepEqual(failed,[]);
    assert.ok(d.peakBuffers<=cap.buffers && d.peakNodes<=cap.nodes);
    if (scene==='boss.abyssRite' && bpm===165 && bars===4) {
        const accent=events.find(e=>e.id==="boss.abyssRite:0:A':8:11:leadAccent:3");
        console.log('T12d accent',factory.quality,accent?.id,accent?.priority,accent?.voiceSource,accent?.played);
        assert.ok(accent?.played && accent.priority===94 && accent.voiceSource==='sample');
    }
}

async function replaceStem(rig,cap) {
    const {music,ctx,synth,advance,base}=rig;
    // Exercise the player load path with decoded PCM in the test context.
    ctx.decodeAudioData=async()=>ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    await music.loadManifest(pack,{samples:false});
    assert.ok(music.stems.buffers.size>=4);
    startWarning(rig,'boss.abyssRite',150,4,[]);
    advance(12.075);
    music.setArrangement('auto');
    const pending=music.stems.activeVoice;
    assert.ok(pending && pending.startedAt>ctx.currentTime && ctx.sources.has(pending.source));
    music.setSceneMode('combat');
    const snapshot=()=>{
        const d=music.getMusicDiagnostics();
        return {live:ctx.sources.size,active:d.activeBufferSources,peak:d.peakBuffers,
            nodes:ctx.live.size-base.size,owned:d.ownedNodes,peakNodes:d.peakNodes,stems:synth.stemSources()};
    };
    const before=snapshot();
    console.log('T12d future stem',JSON.stringify(before));
    assert.ok(before.live<=cap.buffers && before.nodes<=cap.nodes);
    assert.equal(before.live,before.active);
    assert.equal(before.nodes,before.owned);
    assert.equal(before.peak,before.live);
    assert.equal(before.peakNodes,before.nodes);
    assert.equal(before.stems,1);
    assert.ok(music.stems.fadingVoices.has(pending));
    assert.equal(typeof pending.source.onended,'function');
    advance(.025);
    assert.ok(!ctx.sources.has(pending.source) && !music.stems.fadingVoices.has(pending));
    const released=snapshot();
    console.log('T12d ended stem',JSON.stringify(released));
    assert.equal(released.live,released.active);
    assert.equal(released.nodes,released.owned);
    assert.equal(released.stems,0);
}

function stalledWarning(rig,phase) {
    const {music,ctx,advance,transport,director,synth}=rig;
    const events=[], starts=[];
    const schedule=synth.voices.scheduleNote.bind(synth.voices);
    synth.voices.scheduleNote=(note,opt)=>{
        const v=schedule(note,opt);
        if(note.id.startsWith('transition-30.5')) starts.push(v?.startedAt);
        return v;
    };
    startWarning(rig,'boss.abyssRite',150,4,events);
    advance(phase);
    const waiting=director.pendingVoices.find(batch=>Math.abs(batch.when-12.28)<1e-6);
    assert.equal(waiting?.effects?.length,2);
    ctx.advance(phase+.080);
    transport.pump();
    advance(1);
    const d=music.getMusicDiagnostics();
    const fx=events.filter(e=>e.critical);
    const missed=fx.filter(e=>!e.played).map(e=>e.id);
    const expired=phase>12.202;
    console.log('T12d stalled',phase,JSON.stringify({starts,notes:d.transitionNotes,hits:d.transitionHits,
        fxDrops:d.transitionDrops,drops:d.drops,events:fx.length,late:d.lateSlots,missed}));
    assert.deepEqual([d.transitionNotes,fx.length,d.transitionHits+d.transitionDrops],[33,33,33]);
    assert.equal(d.lateSlots,Number(expired));
    assert.equal(d.transitionDrops,expired?2:0);
    assert.equal(d.drops,d.transitionDrops);
    assert.equal(starts.length,expired?0:2);
    assert.ok(starts.every(t=>t<=12.282));
    assert.deepEqual(missed,expired?['transition-30.5perc','transition-30.5bass']:[]);
}

function missedPickup(rig,resume) {
    const {ctx,music,transport,advance}=rig;
    const events=[];
    startWarning(rig,'boss.abyssRite',150,4,events);
    advance(6.25);
    // No pump has dispatched the first brass/choir pickup at 6.480 yet.
    assert.equal(transport.nextSlot,63);
    ctx.advance(resume);
    transport.pump();
    advance(7);
    const fx=events.filter(e=>e.critical);
    const d=music.getMusicDiagnostics();
    const missed=fx.filter(e=>!e.played).map(e=>e.id);
    console.log('T12d missed pickup',resume,JSON.stringify({missed,notes:d.transitionNotes,
        hits:d.transitionHits,drops:d.transitionDrops,late:d.lateSlots}));
    if (resume===6.481) {
        // The previous slot is late, but this chord is only 1 ms behind.
        assert.deepEqual(missed,[]);
        assert.deepEqual([fx.length,d.transitionNotes,d.transitionHits,d.transitionDrops,d.lateSlots],[33,33,33,0,1]);
        return;
    }
    assert.deepEqual(missed,['transition-16brass','transition-16choir']);
    assert.deepEqual([fx.length,d.transitionNotes,d.transitionHits,d.transitionDrops,d.lateSlots],[33,33,31,2,2]);
}

function checkSlow({music,synth,ctx,director,advance,transport},resume) {
    music.setBossProfile('boss.abyssRite',{section:'rage'});
    music.setIntensityLevel(5,{immediate:true});
    const schedule=synth.voices.scheduleNote.bind(synth.voices);
    const late=[], expired=[], first=[];
    synth.voices.scheduleNote=(note,opt)=>{
        const v=schedule(note,opt);
        if (note.theme && Math.abs(opt.when-.48)<.01 && v?.voiceSource==='sample') first.push(v);
        if (v && v.startedAt>opt.when+.002) late.push(note.id);
        if (v && v.startedAt>=v.stopAt) expired.push(note.id);
        return v;
    };
    music.start();
    advance(.425);
    const pending=director.pendingVoices.length;
    const next=transport.nextSlot;
    ctx.advance(resume);
    transport.pump();
    console.log('P1-C slow',resume,{pending,first:first.length,late:late.length,expired:expired.length,lateSlots:transport.lateSlots});
    assert.deepEqual([first.length,late.length,expired.length],[3,0,0]);
    assert.equal(pending,0);
    assert.equal(transport.lateSlots,resume===.505 ? 0 : transport.nextSlot-next-1);
}

function checkQueue({ctx,music,director,transport},stale) {
    music.start();
    const notes=[{id:'queued',role:'perc',midi:68,textureId:'metalSync',durationBeats:.15,
        gain:.3,velocity:80,priority:70,performanceOffsetSec:0}];
    director.pendingVoices.push({notes,profile:director.profile,when:.1,period:.4,phase:0,guardLevel:0});
    const attempts=[];
    music.subscribeTexture(e=>{if (e.id==='queued') attempts.push(e);});
    if (!stale) for (let i=0;i<12;i++) director.guard.observe({id:i});
    const now=stale ? 1.6 : .075;
    ctx.advance(now);
    transport.onTick(now);
    transport.onTick(now);
    console.log('P1-C queue',stale?'expired':'guard',director.guard.current,'played',attempts.length,'lateSlots',transport.lateSlots);
    assert.equal(director.pendingVoices.length,0);
    assert.equal(attempts.length,0);
    assert.equal(transport.lateSlots,stale?1:0);
}

// Also drive a real full score pool. Use the same queued chord for the
// control, collision burst and stalled pump, without injecting a batch.
function pressureQueue({ctx,music,director,transport,advance,synth},mode) {
    music.setBossProfile('boss.abyssRite',{section:'rage'});
    music.setIntensityLevel(5,{immediate:true});
    music.start();
    music.setBpm(200);
    let batch;
    for (let i=0;i<160 && !batch;i++) {
        advance(.025);
        batch=director.pendingVoices.find(b=>b.notes?.some(n=>n.textureId==='metalSync'));
    }
    assert.ok(batch && batch.when>ctx.currentTime);
    const ids=new Set(batch.notes.map(n=>n.id));
    const attempts=[];
    const schedule=synth.voices.scheduleNote.bind(synth.voices);
    synth.voices.scheduleNote=(note,opt)=>{
        const voice=schedule(note,opt);
        if (ids.has(note.id)) attempts.push({texture:note.textureId,hit:voice?.voiceSource==='sample'});
        if (voice) assert.ok(voice.startedAt<voice.stopAt,note.id);
        return voice;
    };
    if (mode==='guard') for(let i=0;i<12;i++) director.guard.observe({id:i});
    const stalled=mode==='expired';
    ctx.advance(stalled?1.6:batch.when-.035);
    let missed=0;
    if (stalled) {
        missed=1; // the pending chord is already behind nextSlot
        for(let slot=transport.nextSlot;transport.timeAtBeat(slot/4)<ctx.currentTime+.008;slot++) missed++;
    }
    transport.pump();
    const metal=attempts.filter(n=>n.texture==='metalSync');
    console.log('P1-C pressure',mode,{when:batch.when,attempts:attempts.length,
        metal:metal.length,lateSlots:transport.lateSlots,expected:missed});
    assert.equal(transport.lateSlots,missed);
    assert.equal(transport.duplicateSlots,0);
    assert.equal(attempts.length===0,stalled);
    assert.equal(metal.length,Number(mode==='control'));
    if (mode==='control') assert.ok(metal[0].hit);
}
for (const phase of [12.201,12.203]) await checkLive('low','stall '+phase,rig=>stalledWarning(rig,phase));
for (const resume of [6.481,6.483]) await checkLive('low','missed pickup '+resume,rig=>missedPickup(rig,resume));
await checkLive('low','future Stem',replaceStem);
for (const tier of ['low','medium','high']) {
    for (const bars of [4,8]) {
        const scenes=['combat','boss.abyssRite','boss.venom','boss.crucible','boss','sanctuary'];
        for (const scene of scenes) {
            const tempos=scene==='sanctuary'?[96]:[150,165,180,195,200];
            for (const bpm of tempos) await checkLive(tier,[scene,bpm,bars].join(' '),
                (rig,cap)=>combinedWarning(rig,cap,scene,bpm,bars));
        }
    }
    for (const withFx of [false,true]) await checkLive(tier,'room',(rig,cap)=>checkRoom(rig,cap,withFx));
    for (const regular of [0,SAMPLE_LIMITS[tier].regular])
        await checkLive(tier,'reserve',(rig,cap)=>checkReserve(rig,cap,regular));
    for (const scene of ['combat','boss.venom','boss.crucible','boss.abyssRite','boss'])
        await checkLive(tier,scene,(rig,cap)=>checkWarning(rig,cap,scene));
}
for (const now of [.505,1.6]) await checkLive('low','slow',rig=>checkSlow(rig,now));
for (const stale of [false,true]) await checkLive('low','queue',rig=>checkQueue(rig,stale));
for (const mode of ['control','guard','expired']) await checkLive('low','pressure queue',rig=>pressureQueue(rig,mode));
if (failures.length) throw new AggregateError(failures,'real-time sample regressions');

for (const [tier,nodes,osc,buffers,regular] of [
    ['high',360,84,36,26],['medium',260,64,34,24],['low',180,44,28,18],
]) {
    assert.deepEqual(SAMPLE_LIMITS[tier],{nodes,osc,buffers,regular});
    const {ctx,music,synth,cleanup,base} = await boundRig(tier);
    const factory = synth.voices;
    let seq = 0;
    const play = critical => factory.scheduleNote({role:'pluck',midi:60,critical,id:'budget'+seq++},
        {when:ctx.currentTime+0.05,durationSec:0.25});
    const old = ctx.createStereoPanner;
    const filter = ctx.createBiquadFilter;
    let injected = false;
    const fail = () => {
        ctx.createStereoPanner=old;
        ctx.createBiquadFilter=filter;
        injected = true;
        throw Error('second node');
    };
    ctx.createStereoPanner = ctx.createBiquadFilter = fail;
    const fallback = play(false);
    assert.ok(injected);
    assert.equal(fallback.voiceSource,'synth');
    assert.equal(music.getMusicDiagnostics().sampleTickets,0);
    const requireReal = () => assert.equal([...ctx.sources].filter(n => n.kind==='Oscillator').length,0);
    assert.throws(requireReal,assert.AssertionError);
    ctx.advance(2);
    const before = ctx.live.size;
    for (let i=0;i<regular;i++) assert.equal(play(false).voiceSource,'sample');
    assert.equal(play(false),null);
    for (let i=0;i<6;i++) assert.equal(play(true).voiceSource,'sample');
    assert.equal(play(true),null);
    requireReal();
    const d = music.getMusicDiagnostics();
    const checkSources = () => assert.equal(ctx.sources.size,d.activeBufferSources);
    checkSources();
    const fake = ctx.createBufferSource();
    fake.start();
    assert.throws(checkSources,assert.AssertionError);
    fake.stop();
    ctx.sources.delete(fake);
    assert.equal(d.sampleTickets,regular+6);
    assert.equal(d.sampleSources,d.sampleTickets);
    assert.equal(d.activeBufferSources,regular+6);
    assert.equal(d.activeOscillators,0);
    assert.ok(d.ownedNodes<=nodes && ctx.live.size-base.size<=nodes);
    assert.ok(d.activeBufferSources<=buffers);
    const reserve = factory.allocator.getUsage;
    factory.allocator.getUsage = () => ({nodes:20,osc:0,buffers});
    ctx.advance(4);
    assert.equal(play(false),null);
    factory.allocator.getUsage = reserve;
    assert.equal(ctx.live.size,before);
    assert.equal(factory.allocator.tickets.size,0);
    console.log('PASS',tier,'nodes',d.ownedNodes,'osc',d.activeOscillators,'sources',d.activeBufferSources,
        'tickets',d.sampleTickets,'cap',buffers,'overrun rejected');
    await cleanup();
}

// The lookahead also holds future notes. Exercise that real overlap with
// the same 25 ms pump as live playback instead of measuring only a chord.
async function pressure(tier,scene,limit,maxDecodedBytes) {
    const {music,synth,advance,cleanup} = await boundRig(tier,{maxDecodedBytes});
    const bank = synth.sampler;
    assert.equal(bank.maxBytes,maxDecodedBytes ?? {high:72,medium:48,low:28}[tier]*2**20);
    const missed = {core:0,other:0};
    const total = {core:0,other:0};
    music.subscribeTexture(event=>{
        if (event.type!=='bgm:note') return;
        const group = event.priority>=85 || event.theme || event.critical ? 'core' : 'other';
        total[group]++;
        if (event.voiceSource!=='sample') missed[group]++;
    });
    music.setArrangement('layered');
    music.setSceneMode(scene.startsWith('boss')?'boss':scene);
    if (scene==='boss_rage') music.setRage(true);
    music.setIntensityLevel(5,{immediate:true});
    music.start();
    advance(28);
    const d=music.getMusicDiagnostics();
    const {maxDecodedBytes:cap,pcmBytes,loaded,requested,evictions,readyRoles} = bank.getDiagnostics();
    const stats = {tier,scene,maxDecodedBytes:cap,pcmBytes,loaded,requested,evictions,total,missed,
        fallbacks:d.sampleFallbacks,osc:d.peakActiveOscillators,buffers:d.peakBuffers};
    console.log('28s',JSON.stringify(stats));
    await cleanup();
    assert.ok(total.core>0 && total.other>0);
    assert.equal(missed.core,0,'core misses');
    assert.ok(missed.other/total.other<=limit);
    assert.equal(d.sampleFallbacks,0);
    assert.equal(d.peakActiveOscillators,0);
    assert.equal(readyRoles.length,8);
    assert.ok(pcmBytes<=cap && loaded===requested && evictions===0);
    assert.ok(d.peakBuffers<=SAMPLE_LIMITS[tier].buffers && d.peakNodes<=SAMPLE_LIMITS[tier].nodes);
    assert.equal(d.duplicateSlots+d.lateSlots,0);
}
for (const [tier,limit] of [['high',0.005],['medium',0.02],['low',0.05]]) {
    for (const scene of ['boss_rage','boss_calm','combat','sanctuary']) await pressure(tier,scene,limit);
}
await assert.rejects(pressure('low','boss_rage',.05,128*1024),/core misses/);
console.log('PASS 12 production workloads; 128 KiB Low rejected for core misses');

// Drive the production live pump with an advancing audio clock. The rig
// removes sources only when it actually delivers their ended callbacks.
async function abyss(tier,bpm,limit,pumpOffset=0) {
    const {ctx,base,music,synth,transport,advance,cleanup} = await boundRig(tier);
    const caps = SAMPLE_LIMITS[tier];
    const first = new Set();
    let theme=0, played=0, core=0, coreMiss=0, other=0, otherMiss=0, physical=0, tickets=0;
    assert.equal(synth.voices.offline,false);
    assert.equal(transport.scheduleAheadSec,.12);
    assert.equal(transport.schedulerIntervalMs,25);
    music.setArrangement('layered');
    assert.ok(music.setBossProfile('boss.abyssRite',{section:'rage'}));
    music.setIntensityLevel(5,{immediate:true});
    music.subscribeTexture(e=>{
        if (e.type!=='bgm:note') return;
        const hit=e.played && e.voiceSource==='sample';
        if (e.theme && e.startBeat<8) {
            theme++;
            first.add(e.id);
            if (hit) played++;
        }
        if (e.priority>=85 || e.theme || e.critical) {
            core++;
            if (!hit) coreMiss++;
        } else {
            other++;
            if (!hit) otherMiss++;
        }
        const held=synth.voices.allocator.tickets.size;
        assert.equal(ctx.sources.size,held,e.id);
        assert.ok(held<=caps.buffers && ctx.live.size-base.size<=caps.nodes,e.id);
        tickets=Math.max(tickets,held);
        physical=Math.max(physical,ctx.sources.size);
    });
    try {
        music.start();
        if (bpm!==150) music.setBpm(bpm);
        if (pumpOffset) ctx.advance(pumpOffset);
        if (tier==='medium' && bpm===150) {
            advance(3.21);
            console.log('P1-1 medium advance(3.21) total',theme,'played',played);
            assert.deepEqual([theme,played],[24,24]);
        }
        advance(28-ctx.currentTime);
        const d=music.getMusicDiagnostics();
        assert.equal(transport.getPosition().bpm,bpm);
        assert.ok(ctx.currentTime>=28 && transport.running);
        console.log('P1-1 28s',tier,bpm,{pumpOffset,theme,played,core,coreMiss,other,otherMiss,
            physical,tickets,nodes:d.peakNodes,osc:d.peakActiveOscillators,late:d.lateSlots,dup:d.duplicateSlots});
        assert.deepEqual([theme,played,first.size],[24,24,24]);
        assert.ok(core>24 && other>0 && otherMiss/other<=limit);
        assert.equal(coreMiss,0);
        assert.equal(physical,d.peakBuffers);
        assert.ok(d.peakNodes<=caps.nodes);
        assert.deepEqual([d.sampleFallbacks,d.peakActiveOscillators,d.lateSlots,d.duplicateSlots],[0,0,0,0]);
        assert.equal(ctx.sources.size,d.sampleTickets);
        assert.equal(ctx.sources.size,d.sampleSources);
    } finally {
        await cleanup();
        assert.equal(music.director.pendingVoices.length,0);
    }
}
// Moving the first wake by 6 ms puts the 200 BPM chord just inside the
// two-tick horizon while its previous three release tails are still live.
await abyss('low',200,.05,.006);
// At 12 ms a later upbeat enters the horizon before the older chord binds.
await abyss('low',200,.05,.012);
for (const [tier,limit] of [['high',.005],['medium',.02],['low',.05]]) {
    for (const bpm of [150,165,180,200]) await abyss(tier,bpm,limit);
}
