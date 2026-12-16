import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {boundRig} from './bgm_sample_fixture.mjs';
import {BGM_PROFILES} from '../src/audio/bgm_profiles.js';
import {installPeakLimiter,createBgmImpulse} from '../src/audio/bgm_mix.js';
import {SAMPLE_LIMITS,TRANSITION_RESERVE,ROOM_RESERVE} from '../src/audio/bgm_voice_budget.js';
import {MODERN_INTENSITY,MODERN_MOTIF_BALANCE,MODERN_LEAD_PRESETS,ORCHESTRAL_STAGE,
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
