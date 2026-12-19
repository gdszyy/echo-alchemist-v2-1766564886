import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyV2Identity } from './bgm_v2_identity.mjs';

// Browser-side acquisition. The entire kit uses one graph and one clock.
// Additional monitor taps are observation-only and never feed the product bus.
async function render() {
    const {SoundManager}=await import('/src/audio.js');
    const {MusicEngine}=await import('/src/music_engine.js');
    const {HybridMusicController}=await import('/src/audio/stem_bgm_player.js');
    const {createBgmSampler}=await import('/src/audio/bgm_sampler.js');
    const {MODERN_LEAD_PRESETS}=await import('/src/audio/bgm_modern_mix.js');
    const {getDrumKit}=await import('/src/audio/bgm_drum_kit.js');
    const rate=48000, origin=.08, kit=getDrumKit(2);
    const json=async path=>(await fetch('/'+path)).json();
    const manifest=await json('assets/audio/manifest.json');
    const v1=await json('assets/audio/bgm_samples/packs/98f28fdbed0e369570c264b5794e77ca93357e13cf231a36d5a5c8d124639551/bgm_samples_manifest.json');
    const decoder=new OfflineAudioContext(2,128,rate);
    const bank=createBgmSampler(decoder);
    const status=await bank.load(manifest,{full:true});
    const check=(ok,msg)=>{ if (!ok) throw Error(msg); };
    const ids=bank.zones.filter(z=>bank.cache.get(z.id)?.buffer instanceof AudioBuffer).map(z=>z.id);
    check(status.fullScanVerified && status.packVersion===2 && status.loaded===144 && ids.length===144,'PF01 incomplete');
    const result={ids,hash:manifest.instruments.packHash,pcmBytes:status.pcmBytes,
        pick:MODERN_LEAD_PRESETS.harpsichord_bell,pairs:[],drums:[],takes:{}};
    async function upload(name,buffer,channel=0,first=0,count=buffer.length) {
        const x=buffer.getChannelData(channel);
        const y=buffer.getChannelData(Math.min(channel+1,buffer.numberOfChannels-1));
        check(first>=0 && first+count<=x.length,name+' truncated');
        const data=new Float32Array(2*count);
        for (let i=0;i<count;i++) {
            data[2*i]=x[first+i];
            data[2*i+1]=y[first+i];
        }
        check((await fetch('/pcm/'+name,{method:'POST',body:data})).ok,'upload '+name);
    }
    for (const z of bank.zones.filter(z=>z.role==='pluck')) {
        const old=v1.zones.find(other=>other.id===z.id);
        check(old && old.rootMidi===z.rootMidi,'PF02 root '+z.id);
        for (const [version,zone] of [[1,old],[2,z]]) {
            const buf=await decoder.decodeAudioData(await (await fetch('/'+zone.url)).arrayBuffer());
            await upload('pick'+version+'_'+z.rootMidi,buf,0,Math.round(zone.leadMs*48),16800);
        }
        result.pairs.push(z.rootMidi);
    }

    async function graph(seconds,scene,level,preset) {
        const ctx=new OfflineAudioContext(4,Math.ceil(seconds*rate),rate);
        const sm=new SoundManager({ctx,offline:true,autoLoadManifest:false});
        const synth=new MusicEngine(sm,{offline:true,sampler:bank,voiceEngine:'sample'});
        const music=new HybridMusicController(sm,synth,{initialMode:'synth',arrangement:'layered',
            scoreMode:'leitmotif',transitionMode:'seamless',mixProfile:'modern'});
        await music.ready;
        music.requestMusicalScene({scene,level});
        music.setIntensityLevel(level,{immediate:true});
        music.setLeadTimbre(preset);
        check(music.getMacroFormState().effectiveMode==='macro64' && synth.mix.depth.stage &&
            synth.mix.truePeakProtection && synth.mix.modern,'PF04 missing graph');
        sm.masterLimiter.disconnect(ctx.destination);
        const merger=ctx.createChannelMerger(4);
        merger.connect(ctx.destination);
        function tap(node,port) {
            const split=ctx.createChannelSplitter(2);
            node.connect(split);
            split.connect(merger,0,port);
            split.connect(merger,1,port+1);
        }
        const stem=ctx.createGain();
        stem.channelCountMode='explicit';
        tap(sm.bgmGain,0);
        tap(stem,2);
        return {ctx,synth,music,stem};
    }
    function physical(voice) {
        const src=voice?.nodes.find(n=>n instanceof AudioBufferSourceNode);
        check(src && voice.voiceSource==='sample' && !voice.osc &&
            src.buffer===bank.cache.get(voice.zoneId)?.buffer,'PF07 non-native, missing or unbound voice '+voice?.zoneId);
        return src;
    }
    async function kitTake() {
        const kinds=new Set(['kick','snare','snareGhost','hatClosed','hatOpen','shaker','tomHigh',
            'tomMid','tomLow','taiko','crash','gong']);
        const zones=bank.zones.filter(z=>z.role==='perc' && kinds.has(z.articulation));
        const {ctx,synth,music,stem}=await graph(zones.reduce((t,z)=>t+kit[z.articulation].maxSec+.15,3),'combat',5,'relay');
        function play(z,when,listen=true) {
            const voice=synth.voices.scheduleNote({role:'perc',strictSample:true,id:z.id,articulation:z.articulation,
                midi:z.keyLo,variant:z.variant,generation:1,velocity:96},{when,durationSec:.125});
            const src=physical(voice);
            check(voice.zoneId===z.id && !src.loop && voice.playbackMode==='oneShot','PF03 '+z.id);
            if (listen) voice.env.connect(stem);
            return {voice,src};
        }
        let cursor=origin;
        for (const z of zones) {
            const {voice,src}=play(z,cursor);
            result.drums.push({id:z.id,kind:z.articulation,when:voice.startedAt,end:voice.stopAt,
                duration:src.buffer.duration/src.playbackRate.value});
            cursor=voice.stopAt+.15;
        }
        const open=play(zones.find(z=>z.articulation==='hatOpen'),cursor).voice;
        // Only the open mic goes to the stem. The closed hit still feeds the main bus.
        const closed=play(zones.find(z=>z.articulation==='hatClosed'),cursor+.25,false).voice;
        result.choke={at:closed.startedAt,openEnd:open.stopAt,closed:closed.zoneId};
        const audio=await ctx.startRendering();
        await upload('kit',audio,2);
        await music.dispose();
    }
    async function take(scene,level,preset='relay',bars=66) {
        const key=bars===66 ? scene+'_'+level : preset;
        const bpm=manifest.stems[scene].bpm;
        const end=origin+bars*240/bpm;
        const {ctx,music,synth,stem}=await graph(end+3,scene,level,preset);
        const meta=result.takes[key]={scene,bpm,level,bars,voices:[],form:[],gr:[]};
        const scheduled=[];
        const unsub=music.subscribeTexture(e=>{
            if (e.type==='bgm:formChanged') meta.form.push([e.barInForm,e.section,e.effectiveBeat]);
        });
        const schedule=synth.voices.scheduleNote.bind(synth.voices);
        synth.voices.scheduleNote=(n,options)=>{
            const v=schedule(n,options);
            physical(v);
            if (bars===66 ? n.role==='perc' : n.motifLead) v.env.connect(stem);
            scheduled.push(v);
            meta.voices.push({id:n.id,variant:v.variant,beat:n.startBeat,slot:n.slot,role:n.role,lane:n.lane ?? n.textureId,
                midi:n.midi,structural:n.structuralMidi,velocity:n.velocity,zone:v.zoneId,kind:n.articulation,
                intent:n.articulationIntent,lead:!!n.motifLead,theme:!!n.theme,accent:!!n.accent,
                build:!!n.build,fill:n.fillId,start:v.startedAt,end:v.stopAt});
            return v;
        };
        synth.scheduleRange({atTime:origin,endBeat:bars*4});
        scheduled.forEach((v,i)=>{meta.voices[i].end=v.stopAt;});
        unsub();
        const d=music.getMusicDiagnostics();
        check(meta.form.length===bars && !synth.director.drops && !d.sampleFallbacks &&
            !d.synthHits && d.sampleHits===meta.voices.length && d.peakActiveOscillators===0,'PF07 schedule '+key);
        let suspension=ctx.suspend(origin+.05);
        const rendering=ctx.startRendering();
        for (let t=origin+.05;suspension;t+=.05) {
            await suspension;
            meta.gr.push(-synth.musicComp.reduction);
            suspension=t+.05<end && ctx.suspend(t+.05);
            await ctx.resume();
        }
        const audio=await rendering;
        await upload(key,audio);
        await upload(key+'_stem',audio,2);
        console.info('SM13 PF '+key+' '+meta.voices.length+' sources, '+audio.length+' frames');
        await music.dispose();
    }
    try {
        await kitTake();
        // Bound simultaneous memory. The action windows and the 64→1 seam
        // come from these same uninterrupted takes, not separate restarts.
        await take('sanctuary',1);
        await take('combat',3);
        await take('combat',5);
        await take('boss_calm',4);
        await take('boss_rage',5);
        for (const preset of Object.keys(MODERN_LEAD_PRESETS)) await take('combat',3,preset,10);
        return result;
    } finally { bank.dispose(); }
}

const {drums,plucks}=verifyV2Identity();
if (drums.length!==24 || plucks.length!==11) throw Error('PF01 new sources');
const probe=spawnSync('python',['-B','-X','utf8','-u','tests/bgm_punch_form_metrics.py'],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),input:'('+render.toString()+'\n)()',
    encoding:'utf8',stdio:['pipe','inherit','inherit'],env:{...process.env,OPENBLAS_NUM_THREADS:'1'}
});
if (probe.error) throw probe.error;
if (probe.status!==0) process.exitCode=probe.status ?? 1;
else {
    await import('./validate_v21x_bgm_v2_pack.mjs');
    await import('./validate_v21x_bgm_punch_form.mjs');
    await import('./validate_v21x_bgm_transition_dsp.mjs');
}
