import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {boundRig,pack,index as bank,sha} from './bgm_sample_fixture.mjs';
import {verifyV2Identity} from './bgm_v2_identity.mjs';
import {planLeitmotifBar} from '../src/audio/bgm_leitmotif.js';
import {BGM_PROFILES} from '../src/audio/bgm_profiles.js';
import {installPeakLimiter,createBgmImpulse} from '../src/audio/bgm_mix.js';
import {SAMPLE_LIMITS,TRANSITION_RESERVE,ROOM_RESERVE} from '../src/audio/bgm_voice_budget.js';
import {MODERN_ATTACKS,MODERN_INTENSITY,MODERN_MOTIF_BALANCE,MODERN_LEAD_PRESETS,ORCHESTRAL_STAGE,
    STAGE_LANES,resolveMixProfile,resolveMixTargets,resolveStageAnchor,resolveModernVoice,
    applyModernPerformance,planModernExtensions} from '../src/audio/bgm_modern_mix.js';

const sceneNames=Object.keys(MODERN_MOTIF_BALANCE);
const presets=Object.keys(MODERN_LEAD_PRESETS);
const names=['high','medium','low'];
const before=JSON.stringify(BGM_PROFILES);
const options={scoreMode:'leitmotif',voiceEngine:'sample',sampleReady:true,arrangement:'layered'};
assert.equal(resolveMixProfile(options),'modern');
for (const override of [{voiceEngine:'synth'},{scoreMode:'legacy'},{sampleReady:false},{stemActive:true},
    {hybridSafe:true},{mixProfile:'classic'}]) assert.equal(resolveMixProfile({...options,...override}),'classic');
assert.equal(presets.length,6);
assert.equal(MODERN_INTENSITY.length,6);
assert.equal(ROOM_RESERVE,2);
assert.equal(TRANSITION_RESERVE,6);
const original=Object.freeze({role:'strings',velocity:80,midi:68,id:'probe',motifLead:true});
assert.deepEqual(applyModernPerformance(original,options),original);
assert.notEqual(applyModernPerformance(original,options),original);
assert.deepEqual(planModernExtensions([],options),[]);
const zones=new Map(bank.zones.map(z=>[z.id,z]));
assert.equal(bank.version,2);
assert.equal(zones.size,144);
verifyV2Identity();
for (const zone of zones.values()) {
    const bytes=readFileSync(new URL('../'+zone.url,import.meta.url));
    assert.equal(sha(bytes),zone.sha256);
    assert.equal(bytes.length,zone.bytes);
}

function dynamics(notes) {
    const result={};
    for (const [key,lo,hi,minStd,minimum] of [
        ['bass',64,94,3.5,6],['choir',58,86,3,6],['strings',60,91,3.5,8],
        ['cello',57,98,4.5,10],['frameDrum',54,98,6,10],['timpani',68,108,4,5],
        ['counterB',48,102,5,10],
    ]) {
        const v=notes.filter(n=>!n.motifLead && !n.theme &&
            (key==='counterB' ? n.textureId===key : (n.role==='perc' ? n.articulation : n.role)===key) &&
            (!['strings','choir'].includes(key) || n.fixed)).map(n=>n.velocity);
        const mean=v.reduce((a,b)=>a+b,0)/v.length;
        const std=Math.sqrt(v.reduce((a,b)=>a+(b-mean)**2,0)/v.length);
        const unique=new Set(v).size;
        assert(v.every(x=>Number.isInteger(x)&&x>=lo&&x<=hi) && std>=minStd && unique>=minimum,
            key+' std='+std+' unique='+unique);
        result[key]=[+std.toFixed(3),unique];
    }
    return result;
}

async function performanceLedger() {
    const rig=await boundRig('high');
    const {synth,music,transport}=rig;
    music.setArrangement('layered');
    music.setScoreMode('leitmotif');
    // Retain the full 16-bar control. PF05–07 independently check the macro64 score.
    assert(music.setFormMode('phrase16'));
    synth.offline=synth.voices.offline=true;
    const ledger=[];
    const envelopes=new Set();
    const schedule=synth.voices.scheduleNote.bind(synth.voices);
    synth.voices.scheduleNote=(note,options)=>{
        const voice=schedule(note,options);
        if (note.modernExtension && note.role==='perc') {
            const [attack,boost,settle]=note.articulation==='timpani' && rig.synth.sampler.packVersion===2
                ? [.001,1.8,.048] : MODERN_ATTACKS[note.articulation];
            const [start,peak,body]=voice.env.gain.events;
            assert.equal(start[0],0);
            assert(Math.abs(peak[1]-options.when-attack)<1e-8);
            assert(Math.abs(body[1]-options.when-settle)<1e-8);
            assert(Math.abs(20*Math.log10(peak[0]/body[0])-boost)<1e-6);
            envelopes.add(note.articulation);
        }
        return voice;
    };
    for (const level of MODERN_INTENSITY.keys()) {
        const notes=[],plans=[];
        music.requestMusicalScene({scene:'combat',level});
        music.setIntensityLevel(level,{immediate:true});
        const db=MODERN_MOTIF_BALANCE.combat.sum+MODERN_INTENSITY[level].trimDb;
        assert(Math.abs(synth.mix.trim.gain.value-synth.mix.profile.trim*10**(db/20))<1e-6);
        const remove=music.subscribeTexture(e=>{
            if (e.type==='bgm:note') notes.push(e);
            if (e.type==='bgm:texture') plans.push(e.plannedCount);
        });
        synth.scheduleRange({endBeat:64});
        remove();
        const ten=notes.filter(n=>n.startBeat<40);
        const planned=plans.slice(0,10).reduce((a,b)=>a+b,0);
        const drums=ten.filter(n=>n.role==='perc');
        const low=drums.filter(n=>n.midi===36);
        ledger.push([planned,ten.length,new Set(ten.map(n=>n.role)).size,drums.length,low.length]);
        assert.equal(planned,[105,165,184,233,263,283][level]);
        assert.equal(ten.length,planned);
        assert.equal(drums.length,[0,20,25,50,60,75][level]);
        if (level===3) assert.equal(low.length,10);
        let previousVoiceState={};
        const raw=Array.from({length:16},(_,absoluteBar)=>{
            const plan=planLeitmotifBar({absoluteBar,scene:'combat',level,previousVoiceState});
            previousVoiceState=plan.voiceState;
            return plan.notesBySlot.flat();
        }).flat();
        const identity=n=>[n.id,n.role,n.midi];
        assert.deepEqual(notes.filter(n=>!n.modernExtension).map(identity),raw.map(identity));
        assert(notes.some(n=>n.offset!==0));
        for (const n of notes) {
            const z=zones.get(n.zoneId);
            assert(n.played && n.voiceSource==='sample' && !n.fallbackReason && z?.role===n.role,n.id);
            assert(n.midi>=z.keyLo && n.midi<=z.keyHi,n.id);
            if (n.modernExtension) assert.equal(z.articulation,n.articulation);
            assert(Math.abs(n.offset)<=60/118/64);
            if (!n.slot || n.theme || n.fill || n.role==='bass' || n.midi===36) assert.equal(n.offset,0);
            assert(Math.abs(n.when-transport.timeAtBeat(n.startBeat)-n.offset)<1e-8);
        }
        if (level===5) {
            assert.deepEqual(notes.filter(n=>n.modernExtension && n.role==='brass').map(n=>n.midi),
                [50,57,58,57,51,57,51,50]);
            console.log('MM06 velocity [sigma,distinct]',dynamics(notes));
            assert.throws(()=>dynamics(notes.map(n=>({...n,velocity:75}))));
        }
        transport.stop();
        synth.voices.releaseAll(0,true);
    }
    assert(ledger[5][1]>ledger[4][1] && ledger[5][2]>ledger[4][2]);
    assert.deepEqual([...envelopes].sort(),['bassDrum','rim','timpani']);
    assert.equal(synth.voices.peakOsc,0);
    console.log('MM07 L0..5 [planned,played,roles,drums,low]',JSON.stringify(ledger));
    await rig.cleanup();
}
await performanceLedger();
for (const scene of sceneNames) {
    const bpm=BGM_PROFILES[scene].bpm;
    const ctx={scene,bpm,absoluteBar:3,seed:12086};
    for (const slot of [0,3,6,11,14]) {
        const hit=Object.freeze({slot,id:'test'+slot,role:'pluck',velocity:80,articulation:'pluck'});
        const played=applyModernPerformance(hit,ctx);
        assert.deepEqual(played,applyModernPerformance(hit,ctx));
        assert(Math.abs(played.performanceOffsetSec)<=Math.min(.008,60/bpm/64));
        if (slot%2) assert(played.performanceOffsetSec>0);
        for (const locked of [{theme:true},{pivot:true},{role:'bass'},{articulation:'kick'},
            {articulation:'timpani'},{textureId:'pickup'},{handoffSec:.1}])
            assert.equal(applyModernPerformance({...hit,performanceOffsetSec:0,...locked},ctx).performanceOffsetSec,0);
    }
}
const target=resolveMixTargets({profile:BGM_PROFILES.combat,mode:'modern'});
assert.deepEqual(target.target.bands,[4,1.8,-1,-3,8]);
assert.throws(()=>{target.target.bands[4]=26.3;});
function checkSeating(resolve) {
    const pan=(role,midi,more={})=>resolve({role,midi,...more});
    assert.equal(pan('bass',38),0);
    assert.equal(pan('perc',36),0);
    assert(Math.abs(pan('strings',70,{motifLead:true}))<=.05);
    assert(pan('cello',48)-pan('strings',64)>=.46);
    assert(pan('choir',65,{startBeat:4})-pan('choir',65,{startBeat:0})>=.75);
    assert(pan('pluck',62)<=-.15 && pan('bell',72)>=.18 && pan('brass',62)>=.20);
}
checkSeating(resolveStageAnchor);
assert.throws(()=>checkSeating(()=>0));
const lowRate=resolveModernVoice(original,{}, {zone:{buffer:{sampleRate:22050},playbackRate:.5}});
assert(lowRate.cutoff<=22050*.45*.5 && lowRate.sustain<=22050*.45*.5);
assert.equal(resolveModernVoice({role:'perc',midi:67,articulation:'cymbal'},{}).cutoff,16800);

// Exercise the actual registered DSP in a synchronous render quantum. The
// mock graph below tests ownership separately and never claims Chrome PCM.
const processors=new Map();
for (const file of ['stage','peak_limiter']) {
    runInNewContext(readFileSync(new URL('../src/audio/bgm_'+file+'.worklet.js',import.meta.url),'utf8'),{
        AudioWorkletProcessor:class {port={};},sampleRate:48000,
        registerProcessor:(name,Processor)=>processors.set(name,Processor),
    });
}
// The shared limiter must leave the same PCM as the base true-peak/deClick
// path when the extra music processing is off. Excite both Side and slew.
function limiterPcm(music,phase) {
    const Limiter=processors.get('ea-bgm-true-peak');
    const limiter=new Limiter({processorOptions:{music,ceiling:.7,deClick:true}});
    const pcm=[];
    for (let block=0;block<12;block++) {
        const l=Float32Array.from({length:128},(_,i)=>i%2 ? .31 : -.25);
        const r=Float32Array.from(l,x=>.08-.7*x);
        const out=[new Float32Array(128),new Float32Array(128)];
        assert(limiter.process([[l,r]],[out],{phaseMix:[phase],sideFloor:[-6],impulseFloor:[.16]}));
        pcm.push(...out[0],...out[1]);
    }
    return pcm;
}
const bypass=limiterPcm(true,0);
assert.deepEqual(bypass,limiterPcm(false,0));
assert.notDeepEqual(bypass,limiterPcm(true,1));
const Stage=processors.get('ea-bgm-stage-v1');
const stageOptions={lanes:STAGE_LANES,low:true,scenes:Object.values(MODERN_MOTIF_BALANCE),
    presets:Object.values(MODERN_LEAD_PRESETS)};
function render(modernMix,pocketDepth,preset=0) {
    const stage=new Stage({processorOptions:stageOptions});
    const params=Object.fromEntries(Stage.parameterDescriptors.map(p=>[p.name,[p.defaultValue]]));
    Object.assign(params,{modernMix:[modernMix],pocketDepth:[pocketDepth],preset:[preset],scene:[1]});
    const inputs=Array.from({length:STAGE_LANES.length+2},()=>[]);
    const outputs=Array.from({length:9},()=>[new Float32Array(128),new Float32Array(128)]);
    const tone=Float32Array.from({length:128},(_,i)=>.16*Math.sin(2*Math.PI*i*6/128));
    inputs[0]=inputs[1]=[tone];
    inputs[2+STAGE_LANES.findIndex(l=>l.key==='lead')]=[tone];
    inputs[2+STAGE_LANES.findIndex(l=>l.key==='strings' && l.out===2)]=[tone];
    for (let block=0;block<80;block++) {
        for (const pair of outputs) for (const channel of pair) channel.fill(0);
        assert.equal(stage.process(inputs,outputs,params),true);
    }
    assert(Math.abs(outputs[0][0][5]-.15*tone[5])<1e-7);
    assert(Math.abs(outputs[8][0][5]-.65*modernMix*tone[5])<1e-7);
    if (!modernMix) assert.deepEqual(outputs[5][0],tone);
    const power=x=>x.reduce((sum,v)=>sum+v*v,0);
    if (modernMix) assert(power(outputs[6][0])>power(outputs[6][1]));
    stage.port.onmessage({data:'dispose'});
    assert.equal(stage.process(inputs,outputs,params),false);
    return {pcm:outputs[5][0],acc:power(outputs[6][0])};
}
const classic=render(0,1), modern=render(1,1);
assert.notDeepEqual(modern.pcm,classic.pcm);
assert(modern.acc<render(1,0).acc*.8);
for (let i=0;i<2;i++) assert.deepEqual(render(1,1),modern);
assert.equal(new Set(presets.map((_,i)=>render(1,1,i).pcm.join(','))).size,6);
console.log('Stage CPU 3 renders identical, 6 distinct presets, pocket',modern.acc,'classic',classic.acc);

async function wireWorklets(r) {
    const {ctx,synth}=r;
    const {mix}=synth;
    const base=ctx.live.size;
    ctx.audioWorklet={async addModule() {}};
    globalThis.AudioWorkletNode=class {
        constructor(ctx,name,config) {
            const node=ctx.createGain();
            const Processor=processors.get(name);
            node.parameters=new Map(Processor.parameterDescriptors.map(p=>[p.name,new node.gain.constructor()]));
            node.port={postMessage(){},close(){this.closed=true;}};
            if (name==='ea-bgm-stage-v1') assert.equal(config.numberOfInputs,STAGE_LANES.length+2);
            return node;
        }
    };
    try {
        await mix.depth.installStage();
        assert(mix.depth.stage,mix.depth.stageError);
        assert.equal(ctx.live.size,base);
        mix.limiter=mix.own(await installPeakLimiter(ctx,mix.userGain,mix.output));
        assert.equal(ctx.live.size,base+1);
    } finally { delete globalThis.AudioWorkletNode; }
}

// Param.value reflects the last JS write, not the last event on the audio clock.
for (const transitionMode of ['seamless','barCut']) {
    for (const ms of [120,60,10]) {
        const r=await boundRig('low');
        const {music,ctx,synth,transport}=r;
        await wireWorklets(r);
        music.setArrangement('layered');
        music.setScoreMode('leitmotif',{transitionMode});
        music.requestMusicalScene({scene:'sanctuary',level:1});
        music.start();
        const handle=music.requestMusicalScene({scene:'combat',level:3});
        const land=transport.timeAtBeat(handle.landingBeat);
        r.advance(land-ctx.currentTime-ms/1000);
        const now=ctx.currentTime;
        const param=synth.mix.depth.stage.parameters.get('preset');
        const leads=[];
        music.subscribeTexture(e=>{
            if (e.type==='bgm:note' && e.motifLead) leads.push(e);
        });
        // Exercise cancellation even at the exact edge of the 120 ms lookahead.
        if (ms===120) param.setValueAtTime(0,land+.1);
        assert(music.setLeadTimbre('dark_brass'));
        r.advance(1.7);
        assert.equal(music.getLeadTimbre(),'dark_brass');
        assert.equal(r.director.profile.scene,'combat');
        assert(leads.length && leads.every(e=>e.played && e.role==='brass' &&
            e.voiceSource==='sample' && zones.get(e.zoneId)?.role==='brass'));
        const timeline=param.events.filter(([,time])=>time>=now);
        assert.deepEqual(timeline,[[presets.indexOf('dark_brass'),now]],transitionMode+' '+ms+'ms');
        console.log('Stage preset',transitionMode,ms,'ms',leads[0].zoneId,'events',timeline);
        await r.cleanup();
    }
}

function balance(mix) {
    return [...mix.eq.flatMap(eq=>[eq.frequency.value,eq.Q.value,eq.gain.value]),
        mix.trim.gain.value,mix.width.gain.value];
}

const cold={},hot={};
for (const mode of ['leitmotif','legacy']) {
    const r=await boundRig('low');
    const {music,synth:{mix}}=r;
    music.setArrangement('layered');
    music.setMixProfile('classic');
    music.setScoreMode(mode);
    music.setSceneMode('combat');
    music.setIntensityLevel(3,{immediate:true});
    music.start();
    r.advance(.25);
    cold[mode]=balance(mix);
    const next=mode==='legacy'?'leitmotif':'legacy';
    assert(music.setScoreMode(next));
    r.advance(.2);
    assert.equal(music.getMixProfile(),'classic');
    hot[next]=balance(mix);
    assert.equal(mix.eq[4].frequency.value,4350);
    assert(Math.abs(mix.eq[4].gain.value-(next==='legacy'?6.9:26.3))<1e-6);
    console.log('Classic Combat L3',mode,'->',next,mix.eq[4].gain.value.toFixed(1),'dB');
    await r.cleanup();
}
for (const mode of Object.keys(cold))
    assert(hot[mode].every((v,i)=>Math.abs(v-cold[mode][i])<1e-6),mode+' EQ / trim / width');

{
    const r=await boundRig('low');
    const {music,ctx,synth:{mix}}=r;
    music.setArrangement('layered');
    music.setScoreMode('leitmotif');
    music.setSceneMode('combat');
    music.setIntensityLevel(3,{immediate:true});
    music.start();
    r.advance(.25);
    const invalid=[{when:NaN},{when:Infinity},{when:-Infinity},{when:-1},{when:'1'},
        {when:{toString:null}},{rampSec:NaN},{durationSec:NaN},{durationSec:0},{rampSec:-1},null,42];
    for (const options of invalid) {
        assert.equal(music.setMixProfile('classic',options),true);
        assert.equal(music.getMixProfile(),'classic');
        assert.equal(mix.mixStart,ctx.currentTime);
        assert.equal(mix.mixDuration,.18);
        assert.equal(mix.eq[4].frequency.value,4350);
        assert(balance(mix).every((v,i)=>Math.abs(v-cold.leitmotif[i])<1e-6));
        assert(music.setMixProfile('classic'));
        assert(music.setMixProfile('modern'));
        assert.equal(music.getMixProfile(),'modern');
        assert.equal(mix.eq[4].frequency.value,8500);
        assert.equal(mix.eq[4].gain.value,18);
    }
    assert(music.setMixProfile('classic',{when:ctx.currentTime+.05,rampSec:.24}));
    assert.deepEqual(mix.trim.gain.events.at(-1),[mix.trim.gain.value,ctx.currentTime+.05+.24]);
    console.log('Mix timing',invalid.length,'invalid inputs, Classic 4350 -> Modern 8500, retry OK');
    await r.cleanup();
}

{
    const r=await boundRig('high');
    const {ctx,music,synth}=r;
    synth.offline=synth.voices.offline=true;
    music.setScoreMode('leitmotif');
    await wireWorklets(r);
    const phase=synth.mix.limiter.parameters.get('phaseMix');
    synth.syncProfile({stem:false,manifest:pack},0);
    assert.equal(music.getMixProfile(),'modern');
    // P1 feeds the independent player directly to the Stem bus, without
    // starting the engine or registering a voice with StemBgmPlayer.
    const player=ctx.createBufferSource();
    player.connect(music.stems.subHpf);
    player.start(.08);
    assert.equal(phase.value,0,'P1: idle Modern bed must bypass phase protection');
    player.stop();
    ctx.advance(0);
    player.disconnect();
    const solo=()=>synth.voices.scheduleNote({id:'solo',role:'strings',midi:60,velocity:100},
        {when:.08,durationSec:.4});
    assert.equal(solo().voiceSource,'sample');
    assert.equal(phase.value,1,'first offline solo');
    assert.deepEqual(phase.events.at(-1),[1,0]);
    music.setMixProfile('classic');
    assert.equal(phase.value,0);
    music.setMixProfile('modern');
    assert.equal(phase.value,1);
    synth.syncProfile({stem:true,manifest:pack},0);
    assert.equal(solo().voiceSource,'sample');
    assert.equal(phase.value,0,'H: overlay must not process the master');
    synth.voices.releaseAll(0,true);
    synth.syncProfile({stem:false,manifest:pack},0);
    assert.equal(phase.value,0,'completed samples do not keep an idle bed armed');
    synth.scheduleRange({endBeat:4});
    assert(synth.voices.activeSamples>0);
    assert.deepEqual(phase.events.at(-1),[1,0]);
    await r.cleanup();
    console.log('Limiter P1=0 solo=1@0 classic=0 modern=1 H=0 range=1@0; bypass PCM identical, active PCM distinct');
}

{
    const r=await boundRig('medium');
    const {music,synth,ctx}=r;
    ctx.decodeAudioData=async()=>ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    await music.loadManifest(pack,{samples:false});
    music.setScoreMode('leitmotif');
    music.setArrangement('layered');
    await wireWorklets(r);
    const phase=synth.mix.limiter.parameters.get('phaseMix');
    music.start();
    assert.equal(phase.value,1);
    assert(music.stems.activateScene('sanctuary',{atTime:.2}));
    assert.equal(phase.value,0);
    assert(phase.events.at(-1)[1]<=.2);
    r.advance(.3);
    synth.syncProfile({stem:false,manifest:pack});
    assert.equal(music.getMixProfile(),'classic','active Stem overrides a stale bed profile');
    music.stems.stop(.1);
    assert.equal(phase.value,0,'fading Stem still shares the limiter');
    r.advance(.2);
    assert.equal(synth.stemSources(),0);
    assert.equal(music.getMixProfile(),'modern');
    assert.equal(phase.value,1);
    synth.stop({immediate:true});
    assert.equal(phase.value,0);
    await r.cleanup();
    console.log('Limiter live=1 Stem=0 fade=0 ended=1 stop=0');
}

for (const [i,tier] of names.entries()) {
    const r=await boundRig(tier);
    const {ctx,base,music,synth,transport}=r;
    const mix=synth.mix;
    assert.equal(music.getMixProfile(),'classic');
    assert(!music.setMixProfile('auto'));
    assert.equal(music.getMixDiagnostics().processingMode,'native-limited');
    music.setArrangement('layered');
    music.setScoreMode('leitmotif');
    assert.equal(music.getMixProfile(),'modern');
    const live=()=>ctx.live.size-base.size;
    assert.equal(live(),98);
    await wireWorklets(r);
    const stage=mix.depth.stage;
    assert.equal(live(),99);
    assert.equal(music.getMixDiagnostics().stageReady,true);
    assert.notEqual(createBgmImpulse(ctx,BGM_PROFILES.combat),createBgmImpulse(ctx,BGM_PROFILES.combat,'modern'));
    const limits=SAMPLE_LIMITS[tier];
    assert.deepEqual([limits.nodes,limits.osc,limits.buffers,limits.regular],
        [[360,84,36,26],[260,64,34,24],[180,44,28,18]][i]);
    music.requestMusicalScene({scene:'sanctuary',level:0});
    music.start();
    assert.equal(mix.limiter.parameters.get('phaseMix').value,1);
    const play=critical=>synth.voices.scheduleNote({role:'strings',midi:60,priority:90,critical,
        id:'full'+ctx.sources.size},{when:.1,durationSec:1});
    while (ctx.sources.size<limits.buffers-6) assert(play(false));
    for (let fx=0;fx<6;fx++) assert(play(true));
    assert.equal(play(true),null);
    const verify=()=>{
        const d=music.getMusicDiagnostics();
        assert.equal(d.activeBufferSources,ctx.sources.size);
        assert.equal(d.activeOscillators,0);
        assert.equal(d.ownedNodes,live());
        assert.equal(d.peakNodes,live());
        assert(live()<=limits.nodes);
    };
    verify();
    const initial=live();
    mix.setScene(BGM_PROFILES.combat,.1);
    verify();
    assert.equal(live(),initial+2);
    assert(live()<=[239,231,176][i]);
    assert.equal(ctx.sources.size,limits.buffers);
    const ghost=ctx.createGain();
    ghost.connect(mix.fixed);
    assert.throws(verify);
    ghost.disconnect();
    console.log('MM09 rig + registered node doubles',tier,'base 99',initial,'->',live(),'buffers',ctx.sources.size);
    r.advance(2);
    for (const scene of sceneNames) {
        synth.director.setScene(scene);
        const slot=transport.nextSlot, generation=transport.generation, created=ctx.creations;
        const stops=ctx.stops;
        for (let j=0;j<20;j++) {
            const mode=j%2?'modern':'classic';
            assert(music.setMixProfile(mode));
            assert.equal(music.getTransitionDiagnostics().mixProfile,mode);
            assert.equal(mix.eq[4].frequency.value,mode==='classic'?4350:8500);
            assert.equal(stage.parameters.get('modernMix').value,j%2);
            assert.equal(mix.limiter.parameters.get('phaseMix').value,j%2);
            assert.equal(transport.nextSlot,slot);
            assert.equal(transport.generation,generation);
            assert.equal(ctx.creations,created);
            assert.equal(ctx.stops,stops);
            assert.equal([...mix.nodes].filter(n=>n.kind==='Convolver').length,2);
        }
        r.advance(.5);
        assert(!mix.retiring && !mix.waitingRoom);
    }
    assert.equal(transport.lateSlots+transport.duplicateSlots,0);
    music.setVoiceEngine('synth');
    assert.equal(music.getMixProfile(),'classic');
    music.setVoiceEngine('sample');
    assert.equal(music.getMixProfile(),'modern');
    synth.syncProfile({stem:true});
    assert.equal(music.getMixProfile(),'classic');
    music.setScoreMode('legacy');
    assert.equal(music.getMixProfile(),'classic');
    await r.cleanup();
    assert(stage.port.closed);
    console.log('MM10',tier,'80 switches, late=0 dup=0 dispose=0');
}
assert.equal(JSON.stringify(BGM_PROFILES),before);
console.log('PASS Modern Node contract, negative controls: centered stage, uncharged node, invalid profile, frozen EQ');
