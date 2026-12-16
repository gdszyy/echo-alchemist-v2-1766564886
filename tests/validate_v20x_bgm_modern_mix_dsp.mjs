import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Runs in Chrome. One graph per take, one render clock for all the observation
// pairs. The merger, splitters and metering sums never feed the product graph.
async function render() {
    const { SoundManager } = await import('/src/audio.js');
    const { MusicEngine } = await import('/src/music_engine.js');
    const { HybridMusicController } = await import('/src/audio/stem_bgm_player.js');
    const { createBgmSampler } = await import('/src/audio/bgm_sampler.js');
    const { MODERN_LEAD_PRESETS } = await import('/src/audio/bgm_modern_mix.js');
    const rate = 48000, origin = .08;
    const manifest = await (await fetch('/assets/audio/manifest.json')).json();
    const decoder = new OfflineAudioContext(2,128,rate);
    const bank = createBgmSampler(decoder);
    const loaded = await bank.load(manifest,{full:true});
    if (loaded.loaded !== 124) throw Error('Incomplete sample bank '+JSON.stringify(loaded));
    const scenes = ['sanctuary','combat','boss_calm','boss_rage'];
    const result = {loaded:loaded.loaded, skipped:0, rate, origin, takes:{}};
    const originalRandom = Math.random;
    async function post(key,buffer,pair=0) {
        const left = buffer.getChannelData(pair*2);
        const right = buffer.getChannelData(pair*2+1);
        const pcm = new Float32Array(2*left.length);
        for (let i=0;i<left.length;i++) {
            pcm[2*i]=left[i];
            pcm[2*i+1]=right[i];
        }
        const response = await fetch('/pcm/'+key,{method:'POST',body:pcm});
        if (!response.ok) throw Error('PCM upload '+key);
    }
    async function take(scene,mode,preset=null,stem=null) {
        const key = mode+'_'+(preset ?? scene);
        const { bpm,gain } = manifest.stems[scene];
        const index = scenes.indexOf(scene);
        const bars = preset ? 10 : 18;
        const end = origin+bars*240/bpm;
        const pairs = stem ? ['mix'] : ['mix','lead','acc','rawLead','rawAcc','hall','cathedral','delay','master'];
        if (!preset && !stem) pairs.push('strings','cello','choirL','choirR');
        let seed = 12086;
        Math.random = () => (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
        const ctx = new OfflineAudioContext(2*pairs.length,Math.ceil((end+3)*rate),rate);
        const sm = new SoundManager({ctx,offline:true,autoLoadManifest:false});
        const synth = new MusicEngine(sm,{offline:true,sampler:bank,voiceEngine:'sample'});
        const music = new HybridMusicController(sm,synth,{initialMode:stem?'hybrid':'synth',
            scoreMode:'leitmotif',transitionMode:'seamless',mixProfile:stem?'classic':mode});
        await music.ready;
        const mix = synth.mix;
        if (!mix.truePeakProtection || !sm.masterLimiter) throw Error('No real limiters');
        if (!stem) music.setArrangement('layered');
        music.setSceneMode(scene.startsWith('boss')?'boss':scene);
        music.setRage(scene==='boss_rage');
        synth.setBpm(bpm);
        synth.setIntensity([.3,.58,.85,1][index]);
        music.setIntensityLevel([1,3,4,5][index],{immediate:true});
        synth.syncProfile({stem:false,manifest},0);
        music.setLeadTimbre(preset ?? 'relay');
        const stats = result.takes[key] = {scene,mode,preset,bpm,bars,pairs,gr:[],voices:[]};
        sm.masterLimiter.disconnect(ctx.destination);
        const merger = ctx.createChannelMerger(2*pairs.length);
        merger.connect(ctx.destination);
        function tap(name,node,port=0) {
            const offset = pairs.indexOf(name)*2;
            const splitter = ctx.createChannelSplitter(2);
            node.connect(splitter,port);
            splitter.connect(merger,0,offset);
            splitter.connect(merger,1,offset+1);
        }
        tap('mix',sm.bgmGain);
        if (stem) {
            const player = ctx.createBufferSource();
            const fader = ctx.createGain();
            fader.gain.value = gain;
            player.buffer = stem;
            player.connect(fader).connect(music.stems.subHpf);
            player.start(origin);
            player.stop(end);
        } else {
            const info = mix.getMixDiagnostics();
            if (!info.stageReady || info.effectiveMixProfile!==mode || synth.director.profile.scene!==scene)
                throw Error('Wrong graph '+key+' '+JSON.stringify(info));
            const sums = {};
            for (const name of pairs.filter(p=>['rawLead','rawAcc','delay','strings','cello','choirL','choirR'].includes(p))) {
                sums[name]=ctx.createGain();
                sums[name].channelCountMode='explicit';
                tap(name,sums[name]);
            }
            for (const node of synth.delayReturns) node.connect(sums.delay);
            tap('lead',mix.leadPreBus.node,mix.leadPreBus.output);
            tap('acc',mix.accPreBus.node,mix.accPreBus.output);
            tap('hall',mix.wetReturn);
            tap('cathedral',synth.bgmReverb);
            tap('master',sm.masterLimiter);
            const schedule = synth.voices.scheduleNote.bind(synth.voices);
            synth.voices.scheduleNote = (note,options) => {
                const v = schedule(note,options);
                if (!v || v.voiceSource!=='sample') throw Error(key+' dropped/fallback '+note.id);
                const lead = !!(note.motifLead || note.leadChime);
                v.env.connect(lead?sums.rawLead:sums.rawAcc);
                const seat = v.stageGroup;
                const group = note.role==='strings' || note.role==='cello' ? note.role : seat;
                if (!lead && sums[group]) v.env.connect(sums[group]);
                stats.voices.push({id:note.id,role:note.role,seat,lead,port:v.stagePort,
                    pan:v.panParam?.value ?? 0,velocity:note.velocity,when:v.startedAt,until:v.stopAt});
                return v;
            };
            synth.scheduleRange({atTime:origin,endBeat:bars*4});
            const d = music.getMusicDiagnostics();
            if (!d.sampleHits || d.synthHits || d.sampleFallbacks || !stats.voices.some(v=>v.lead))
                throw Error('Invalid sample ledger '+key+' '+JSON.stringify(d));
            stats.hits=d.sampleHits;
            if (!preset) await post(key+'_ir',mix.impulse);
        }
        // Read the production compressor, not a reconstructed compressor.
        let suspended = !stem && ctx.suspend(origin+.05);
        const rendering = ctx.startRendering();
        for (let t=origin+.05; suspended; t+=.05) {
            await suspended;
            stats.gr.push(-synth.musicComp.reduction);
            suspended = t+.05<end && ctx.suspend(t+.05);
            await ctx.resume();
        }
        const buffer = await rendering;
        for (const [i,name] of pairs.entries()) await post(key+'_'+name,buffer,i);
        console.info('SM13 MM '+key+' frames='+buffer.length+' pairs='+pairs.length+' voices='+stats.voices.length);
        await music.dispose();
    }
    try {
        // The G12 reference is an isolated instrument, not an onset count
        // inferred from the score. Keep the v19 fixture and its exact timing.
        for (const [role,midi] of [['pluck',64],['perc',36]]) {
            const ctx = new OfflineAudioContext(2,24*rate,rate);
            const sm = new SoundManager({ctx,offline:true,autoLoadManifest:false});
            sm.masterGain.disconnect();
            sm.bgmGain.disconnect();
            sm.bgmGain.connect(ctx.destination);
            const synth = new MusicEngine(sm,{offline:true,sampler:bank,voiceEngine:'sample'});
            const music = new HybridMusicController(sm,synth,{initialMode:'synth',scoreMode:'leitmotif',
                transitionMode:'seamless',mixProfile:'modern'});
            await music.ready;
            synth.director.setScene(role==='pluck'?'sanctuary':'combat',{},0);
            for (let j=0;j<48;j++) {
                const v=synth.voices.scheduleNote({role,midi,id:role+j,velocity:100},
                    {when:origin+j*.48,durationSec:.26});
                if (v?.voiceSource!=='sample') throw Error('Missing G12 '+role);
            }
            await post(role,await ctx.startRendering());
            await music.dispose();
        }
        for (const scene of scenes) {
            const bytes = await (await fetch('/'+manifest.stems[scene].url)).arrayBuffer();
            await take(scene,'reference',null,await decoder.decodeAudioData(bytes));
            for (const mode of ['classic','modern']) await take(scene,mode);
        }
        for (const preset of Object.keys(MODERN_LEAD_PRESETS))
            for (const mode of ['classic','modern']) await take('combat',mode,preset);
        return result;
    } finally {
        Math.random = originalRandom;
        bank.dispose();
    }
}

const probe = spawnSync('python',['-B','-X','utf8','-u','tests/bgm_modern_mix_metrics.py','--strict'],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),input:'('+render.toString()+'\n)()',
    encoding:'utf8',stdio:['pipe','inherit','inherit'],env:{...process.env,OPENBLAS_NUM_THREADS:'1'}
});
if (probe.error) throw probe.error;
process.exitCode=probe.status ?? 1;
