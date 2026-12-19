import { runProbe } from './bgm_sample_probe.mjs';

// New-score captures use the v18 measurement and hybrid/IR contracts without
// importing its legacy result or changing the default game score.
async function render() {
    const { SoundManager } = await import('/src/audio.js');
    const { MusicEngine } = await import('/src/music_engine.js');
    const { HybridMusicController } = await import('/src/audio/stem_bgm_player.js');
    const { createBgmSampler } = await import('/src/audio/bgm_sampler.js');
    const manifest = await (await fetch('/assets/audio/manifest.json')).json();
    const origin = 0.08, rate = 48000;
    const decoder = new OfflineAudioContext(2,128,rate);
    const bank = createBgmSampler(decoder);
    const loaded = await bank.load(manifest,{full:true});
    if (loaded.loaded!==(manifest.instruments.version===1 ? 124 : 144) ||
        loaded.packVersion!==manifest.instruments.version || !loaded.fullScanVerified) throw Error(JSON.stringify(loaded));
    const stats = {loaded,scoreMode:'leitmotif',transitionMode:'seamless',scenes:{},solos:{},frames:{},skipped:0};
    const save = async (id,buffer,offset=0) => {
        const interleaved = new Float32Array(2*buffer.length);
        const left = buffer.getChannelData(offset), right = buffer.getChannelData(offset+1);
        for (let i=0;i<buffer.length;i++) {
            interleaved[2*i]=left[i];
            interleaved[2*i+1]=right[i];
        }
        const response = await fetch('/pcm/'+id,{method:'POST',body:interleaved});
        if (!response.ok || Object.hasOwn(stats.frames,id)) throw Error('Missing/duplicate PCM '+id);
        stats.frames[id]=buffer.length;
    };
    function setup(seconds,engine,captureOverlay=false) {
        let state=12086;
        Math.random = () => (state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296;
        const ctx = new OfflineAudioContext(captureOverlay ? 4 : 2,Math.ceil(seconds*rate),rate);
        const sm = new SoundManager({ctx,offline:true,autoLoadManifest:false});
        sm.masterGain.disconnect();
        sm.bgmGain.disconnect();
        const synth = new MusicEngine(sm,{offline:true,sampler:bank,voiceEngine:engine});
        if (captureOverlay) {
            // Two independent stereo pairs from one render. Do not disconnect
            // overlay -> busSum or infer its level by subtracting Stem mixes.
            const capture = ctx.createChannelMerger(4);
            for (const [bus,offset] of [[sm.bgmGain,0],[synth.mix.overlay,2]]) {
                const pair = ctx.createChannelSplitter(2);
                bus.connect(pair);
                pair.connect(capture,0,offset);
                pair.connect(capture,1,offset+1);
            }
            capture.connect(ctx.destination);
        } else sm.bgmGain.connect(ctx.destination);
        const music = new HybridMusicController(sm,synth,{initialMode:'hybrid',scoreMode:'leitmotif',transitionMode:'seamless'});
        return {ctx,sm,synth,music};
    }
    async function stress(name) {
        const ctx = new OfflineAudioContext(2,4*rate,rate);
        const sm = new SoundManager({ctx,autoLoadManifest:false,offline:true});
        const engine = new MusicEngine(sm, { offline:true,sampler:bank,voiceEngine:"sample" });
        const music = new HybridMusicController(sm, engine, { initialMode:'synth',scoreMode:'leitmotif',transitionMode:'seamless' });
        await music.ready;
        if (!music.getMusicDiagnostics().truePeakProtection) throw Error('Both limiters required');
        if (name === 'P4_max') sm.masterGain.gain.value = 1;
        if (name.startsWith('stress')) {
            sm.masterGain.disconnect();
            sm.dcBlocker.connect(ctx.destination);
            if (name === 'stress_sfx') sm.bgmGain.disconnect();
            else sm.sfxGlueComp.disconnect();
        }
        music.setSceneMode('boss');
        music.setRage(true);
        engine.syncProfile();
        music.setIntensityLevel(5, { immediate: true });
        engine.setBpm(144);
        engine.transport.start({ manual: true, atTime: origin });
        engine.emitMusicEvent('dropTrigger');
        while (engine.transport.nextSlot < 36) engine.transport.dispatch();
        const suspended = ctx.suspend(1);
        const result = ctx.startRendering();
        await suspended;
        // Pause only the offline renderer so the unmodified SFX entry can use currentTime.
        sm._ensureContextActive = () => {};
        for (let i = 0; i < 12; i++) music.guard.observe({ id: i, when: ctx.currentTime });
        sm.playBossTelegraphCue('ignis', 'volley');
        if (name.startsWith('P4')) for (let i = 0; i < 12; i++) sm.playEnemyHit('pyro', { isCrit: true });
        const resume = ctx.suspend(1.5);
        await ctx.resume();
        await resume;
        music.guard.update(ctx.currentTime);
        await ctx.resume();
        await save(name, await result);
        await music.dispose();
    }
    for (const name of ['P4_max','P4_default','stress_sfx','stress_bgm']) await stress(name);
    const fixtures = {bass:38,cello:47,strings:67,pluck:64,bell:72,brass:53,choir:54,perc:36};
    for (const [role,midi] of Object.entries(fixtures)) {
        const short = role==='perc' || role==='pluck';
        const {ctx,synth,music} = setup(short?24:12,'sample');
        await music.ready;
        synth.director.setScene(role==='pluck'?'sanctuary':'combat',{},0);
        for (let i=0;i<(short?48:24);i++) {
            const v = synth.voices.scheduleNote({role,midi,id:role+i,velocity:100},
                {when:origin+i*0.48,durationSec:0.26});
            if (v?.voiceSource!=='sample' || v.nodes.some(n=>n instanceof OscillatorNode) ||
                v.nodes.filter(n=>n instanceof AudioBufferSourceNode).length!==1) throw Error('solo '+role);
        }
        stats.solos[role]=synth.voices.sampleHits;
        await save(role,await ctx.startRendering());
        await music.dispose();
    }
    const scenes = ['sanctuary','combat','boss_calm','boss_rage'];
    const stems = await Promise.all(scenes.map(async scene =>
        decoder.decodeAudioData(await (await fetch('/'+manifest.stems[scene].url)).arrayBuffer())));
    // Never share an engine switch with a render in flight. Different scenes
    // within a single backend can use the same immutable decoded samples.
    for (const take of ['P1','H','S','M','M2','M3']) {
        const source = take.startsWith('M') ? 'M' : take;
        await Promise.all(scenes.map(async (scene,i) => {
            const {bpm,gain} = manifest.stems[scene];
            const bar = 240/bpm;
            const stem = stems[i];
            const record = stats.scenes[scene] ??= {bpm};
            const {ctx,music,synth} = setup(origin+18*bar+3,source==='S'?'synth':'sample',source==='H');
            await music.ready;
            if (!synth.mix.truePeakProtection) throw Error('Missing limiter');
            if (source==='S'||source==='M') music.setArrangement('layered');
            music.setSceneMode(scene.startsWith('boss')?'boss':scene);
            music.setRage(scene==='boss_rage');
            synth.setBpm(bpm);
            synth.setIntensity([0.3,0.58,0.85,1][i]);
            music.setIntensityLevel([1,3,4,5][i],{immediate:true});
            synth.syncProfile({stem:source==='H',manifest},0);
            if (source==='P1' || source==='H') {
                const player = ctx.createBufferSource();
                player.buffer = stem;
                const fader = ctx.createGain();
                fader.gain.value = gain;
                player.connect(fader).connect(music.stems.subHpf);
                player.start(origin);
                player.stop(origin+18*bar);
            }
            if (source==='H') music.applyBedMix(scene,true,1.25,origin);
            if (take==='M') await save(scene+'_IR',synth.mix.impulse);
            const scheduled = [];
            const unsubscribe = music.subscribeTexture(event => {
                if (event.type==='bgm:note') scheduled.push(event);
            });
            let oscillators = 0, buffers = 0;
            for (const kind of ['Oscillator','BufferSource']) {
                const method = 'create'+kind;
                const create = ctx[method].bind(ctx);
                ctx[method]=()=>{
                    if (kind==='Oscillator') oscillators++;
                    else buffers++;
                    return create();
                };
            }
            if (source!=='P1') synth.scheduleRange({atTime:origin,endBeat:72});
            const d = music.getMusicDiagnostics();
            const leads=scheduled.filter(n=>n.motifLead && n.motifId==='alchemy.echo.v1' && n.played).length;
            if (source==='M' || source==='S') {
                const state=music.getTransitionDiagnostics();
                if (state.scoreMode!=='leitmotif'||state.transitionMode!=='seamless'||leads<72||
                    synth.director.profile.scene!==scene || synth.director.profile.bpm!==bpm)
                    throw Error('TR08 wrong score '+scene+' '+take+' leads='+leads);
            }
            if (source==='M' || source==='H') {
                if (!d.sampleHits || d.synthHits || oscillators || d.sampleHits!==buffers)
                    throw Error(scene+' '+source+' voice ledger '+JSON.stringify({oscillators,buffers,d}));
                const core = scheduled.filter(n => n.priority>=85 || n.theme || n.critical);
                if (!core.length || core.some(n => n.voiceSource!=='sample'))
                    throw Error(scene+' core misses '+JSON.stringify(core.filter(n=>!n.voiceSource).slice(0,3)));
                const formMode=music.getMacroFormState().effectiveMode;
                if (formMode==='macro64' && !scheduled.some(n=>n.macro && n.played))
                    throw Error('TR08 missing macro performance '+scene+' '+take);
                record[take]={leads,hits:d.sampleHits,core:core.length,oscillators,buffers,
                    fallbacks:d.sampleFallbacks,formMode};
            } else if (source==='S' && (!oscillators || d.sampleHits)) throw Error('missing oscillator baseline');
            const data = await ctx.startRendering();
            if (source==='H') {
                // Channels 0/1 must remain the unmodified final output for
                // the H-P1 comparison. The tap is never summed into them.
                if (data.numberOfChannels!==4 || data.sampleRate!==rate)
                    throw Error(scene+' invalid paired PCM capture');
                record.overlay=synth.mix.overlay.gain.value;
                await save(scene+'_overlay',data,2);
            }
            await save(scene+'_'+take,data);
            unsubscribe();
            await music.dispose();
        }));
    }
    // Close the matrix over successful PCM uploads, not over the list of
    // scenes the renderer happens to return. No old file is a valid substitute.
    const required = ['P4_max','P4_default','stress_sfx','stress_bgm',...Object.keys(fixtures)];
    for (const scene of ['sanctuary','combat','boss_calm','boss_rage']) {
        for (const take of ['P1','H','S','M','M2','M3','IR','overlay']) required.push(scene+'_'+take);
    }
    function complete(result) {
        if (result.skipped!==0 || Object.keys(result.scenes).length!==4 ||
            Object.keys(result.frames).length!==required.length ||
            required.some(id=>!Number.isFinite(result.frames[id]) || !(result.frames[id]>0)))
            throw Error('TR08 skipped or missing PCM');
        for (const scene of scenes) {
            const row=result.scenes[scene];
            for (const take of ['M','M2','M3']) {
                const ledger=row?.[take];
                if (!ledger || ![ledger.leads,ledger.core,ledger.hits,ledger.buffers,
                    ledger.fallbacks,ledger.oscillators].every(Number.isFinite) ||
                    ledger.leads<72 || ledger.fallbacks!==0 || ledger.core<72 || ledger.oscillators!==0)
                    throw Error('TR08 invalid score or voice ledger '+scene+' '+take);
            }
        }
    }
    complete(stats);
    for (const field of ['leads','core']) {
        const copy=structuredClone(stats);
        copy.scenes.boss_rage.M2[field]=undefined;
        try { complete(copy); }
        catch (error) {
            if (error.message!=='TR08 invalid score or voice ledger boss_rage M2') throw error;
            console.info('SM13 TR08 undefined '+field+' => FAIL (expected)');
            continue;
        }
        throw Error('TR08 accepted undefined '+field);
    }
    for (const fault of ['skipped','missing','missing scene']) {
        const copy=structuredClone(stats);
        if (fault==='skipped') copy.skipped++;
        else if (fault==='missing') delete copy.frames.boss_rage_M2;
        else delete copy.scenes.combat;
        try { complete(copy); }
        catch (error) {
            if (error.message!=='TR08 skipped or missing PCM') throw error;
            console.info('SM13 TR08 '+fault+' => FAIL (expected)');
            continue;
        }
        throw Error('TR08 accepted '+fault);
    }
    console.info('SM13 TR08 '+required.length+' PCM uploads, skipped=0, leitmotif/seamless Sample x3');
    bank.dispose();
    return stats;
}
runProbe('dsp',render);
