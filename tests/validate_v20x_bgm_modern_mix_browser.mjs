import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {verifyV2Identity} from './bgm_v2_identity.mjs';

// The long soak uses exactly the same controls and gates as the short run.
async function compare(endurance) {
    const lab=window.bgmLab;
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const check=(condition,why)=>{ if (!condition) throw Error('MM10/12 '+why); };
    const log=(label,value)=>console.info('SM13 '+label+' '+JSON.stringify(value));
    const action=name=>document.querySelector('[data-action="'+name+'"]');
    const control=name=>document.querySelector('[data-control="'+name+'"]');
    const key=target=>target.dispatchEvent(new KeyboardEvent('keydown',{key:'m',bubbles:true,cancelable:true}));
    const scenes=['sanctuary','combat','boss_calm','boss_rage'];
    const levels=[1,3,4,5];
    const counts={};
    let lastReading=-Infinity, telemetryTooFast=false, blindLeak=false;
    const zero=['ownedNodes','connectedNodes','activeOscillators','activeBufferSources','activeVoiceGroups',
        'sampleSources','sampleTickets','pendingTimers','scheduledEvents','activeTransitions','pendingLoads'];
    for (const name of ['setMixProfile','getMixProfile','getMixDiagnostics','toggleMixProfile',
        'setMixLoudnessMatch','setMixBlindMode','getMixBlindState','revealMixBlind']) {
        check(typeof lab[name]==='function','API '+name);
    }
    function released(d) {
        for (const k of zero) check(d[k]===0,'leak '+k+'='+d[k]);
    }
    for (const name of ['mixProfileRequested','mixProfileChanged','mixDiagnostics','mixCalibration','mixFallback']) {
        counts[name]=0;
        window.addEventListener('bgm:'+name,event=>{
            counts[name]++;
            if (name==='mixDiagnostics') {
                const now=performance.now();
                if (now-lastReading<124) telemetryTooFast=true;
                lastReading=now;
            }
            const blind=lab.getMixBlindState();
            if (blind.enabled && !blind.revealed && /modern|classic/i.test(JSON.stringify(event.detail)))
                blindLeak=true;
        });
    }
    const started=performance.now();
    await lab.start();
    const {music,synth,sm}=lab;
    await music.ready;
    const bankStatus=lab.getSampleDiagnostics();
    check(bankStatus.packVersion===2 && bankStatus.loaded===144 && bankStatus.failed===0 && bankStatus.readyRoles.length===8 &&
        lab.getMixDiagnostics().stageReady,'bank/Stage');
    check(lab.getMixProfile()==='modern' && music.getMixProfile()==='modern','initial profile');
    await sleep(450);
    const ctx=sm.ctx;
    // Side tap: no analyser polling gaps, including across render quanta.
    const code=`class Monitor extends AudioWorkletProcessor {
        previous=[];
        frames=0;
        max=0;
        peak=0;
        process(inputs) {
            for (let c=0;c<inputs[0].length;c++) {
                const block=inputs[0][c];
                for (let i=0;i<block.length;i++) {
                    this.peak=Math.max(this.peak,Math.abs(block[i]));
                    if (this.previous[c]!==undefined) this.max=Math.max(this.max,Math.abs(block[i]-this.previous[c]));
                    this.previous[c]=block[i];
                }
            }
            this.frames+=inputs[0][0]?.length ?? 0;
            if (this.frames>=4096) {
                this.port.postMessage([this.peak,this.max,this.frames]);
                this.frames=this.peak=this.max=0;
            }
            return true;
        }
    }
    registerProcessor('mm-monitor',Monitor);`;
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const tap=new AudioWorkletNode(ctx,'mm-monitor');
    sm.bgmToneBus.connect(tap).connect(ctx.destination);
    let step=0,frames=0,peak=0;
    tap.port.onmessage=({data:[p,s,n]})=>{
        step=Math.max(s,step);
        peak=Math.max(peak,p);
        frames+=n;
    };
    const transport=music.transport;
    const generation=transport.generation;
    const initial=music.getMusicDiagnostics();
    const gains={};
    const clicks=[];
    let interruptions=0,restarts=0;
    const startTransport=transport.start;
    transport.start=function(...args) {
        restarts++;
        return startTransport.apply(this,args);
    };
    let notes=0;
    const unsubscribe=music.subscribeTexture(event=>{
        if (event.type==='bgm:note' && event.played && event.voiceSource==='sample') notes++;
    });
    const originalStop=AudioBufferSourceNode.prototype.stop;
    // Only scheduled stops earlier than the voice's committed end are unexpected.
    AudioBufferSourceNode.prototype.stop=function(when=0) {
        for (const v of synth.voices.active) {
            if (v.nodes.includes(this) && when<v.stopAt-1e-6) interruptions++;
        }
        return originalStop.call(this,when);
    };
    try {
        for (const input of [control('intensity'),document.querySelector('#scorePanel select')]) {
            input.focus();
            key(input);
            check(lab.getMixProfile()==='modern','M intercepted inside field');
            input.blur();
        }
        control('mix-match').click();
        check(lab.getMixDiagnostics().matched,'match checkbox');
        for (const [i,scene] of scenes.entries()) {
            if (i) {
                const handle=lab.requestScene({scene,level:levels[i]});
                check(handle.accepted,'request '+scene);
                await handle.finished;
            }
            check(music.director.profile.scene===scene,'scene '+scene);
            await sleep(430);
            const first=music.getMusicDiagnostics();
            const begin=frames,firstNote=notes;
            const startBeat=transport.getPosition().beat;
            gains[scene]={};
            for (let j=0;j<20;j++) {
                const mode=j%2 ? 'modern':'classic';
                const voices=new Map([...synth.voices.active].map(v=>[v,v.stopAt]));
                const serial=synth.mix.mixGeneration;
                if (j%4===0) action('mix-b').click();
                else if (j%4===1) action('mix-a').click();
                else if (j%4===2) key(document.body);
                else check(lab.toggleMixProfile(),'toggle');
                for (const [v,until] of voices)
                    check(synth.voices.active.has(v) && v.stopAt===until,'interrupted '+v.id);
                check(lab.getMixProfile()===mode && music.getMixProfile()===mode &&
                    action(mode==='modern' ? 'mix-a':'mix-b').getAttribute('aria-pressed')==='true' &&
                    synth.mix.mixGeneration===serial+1 && music.isPlaying() &&
                    transport.generation===generation,'switch '+scene+'/'+j);
                await sleep(330);
                gains[scene][mode]=sm.bgmGain.gain.value;
                check(gains[scene][mode]>0 && lab.getMixDiagnostics().transitionProgress===1,'settle '+scene);
            }
            const d=music.getMusicDiagnostics();
            check(d.sampleHits>first.sampleHits && notes>firstNote && frames-begin>=ctx.sampleRate*5 &&
                transport.getPosition().beat>startBeat && !d.sampleFallbacks,'no PCM/voice progress '+scene);
            clicks.push({scene,switches:20,gains:gains[scene],played:d.sampleHits-first.sampleHits});
        }
        const d=music.getMusicDiagnostics();
        check(d.lateSlots===initial.lateSlots && d.duplicateSlots===initial.duplicateSlots &&
            d.duplicateSlots===0 && d.lateSlots===0 && interruptions===0 && restarts===0,'timing '+JSON.stringify(d));
        check(peak>.001 && step<=.35 && counts.mixProfileChanged===80 && counts.mixProfileRequested===80,
            'click/step '+JSON.stringify({step,peak,counts}));
        const meters=lab.getMixDiagnostics();
        check([meters.leadPocketDb,meters.compressorReductionDb,meters.limiterDb,meters.peakDb]
            .every(Number.isFinite),'missing meters '+JSON.stringify(meters));
        log('MM10 live',{clicks,frames,step,peak,notes,interruptions,restarts,generationDelta:transport.generation-generation,
            late:d.lateSlots,dup:d.duplicateSlots});
    } finally {
        unsubscribe();
        transport.start=startTransport;
        AudioBufferSourceNode.prototype.stop=originalStop;
        sm.bgmToneBus.disconnect(tap);
        tap.disconnect();
        tap.port.close();
    }
    control('mix-blind').click();
    const hidden=lab.getMixBlindState();
    const actualX=music.getMixProfile();
    check(hidden.enabled && !hidden.revealed && hidden.profile===null && lab.getMixProfile()==='X','blind X');
    action('mix-b').click();
    check(lab.getMixProfile()==='Y' && music.getMixProfile()!==actualX &&
        !/modern|classic|现代混音|上一版/i.test(document.querySelector('#mixControls').innerText) &&
        !lab.getMixDiagnostics().effectiveMixProfile && !lab.getDiagnostics().mixProfile && !blindLeak,'profile exposed');
    action('mix-reveal').click();
    check(lab.getMixBlindState().revealed && lab.getMixProfile()===music.getMixProfile(),'reveal');
    check(lab.setMixBlindMode(false) && lab.setMixLoudnessMatch(false) &&
        lab.setMixProfile('classic'),'restore');
    for (const [preset,expected] of [['synth','classic'],['master','master'],['sample','classic']]) {
        document.querySelector('[data-preset="'+preset+'"]').click();
        const deadline=performance.now()+15000;
        while ((!music.isPlaying() || lab.getMixProfile()!==expected) && performance.now()<deadline) await sleep(50);
        check(music.isPlaying() && lab.getMixProfile()===expected &&
            document.querySelector('#mixControls').disabled===(preset!=='sample'),'source '+preset);
        await sleep(350);
        if (preset==='sample') check(music.getMixProfile()==='classic','lost profile');
        else check(!lab.toggleMixProfile() && document.getElementById('mixStatus').textContent.includes(
            preset==='master'?'母带直通':'Classic 原始引擎'),'fallback '+preset);
    }
    check(Object.values(counts).every(n=>n>0) && counts.mixDiagnostics>10,'events '+JSON.stringify(counts));
    check(!telemetryTooFast,'telemetry >8Hz');
    log('MM10 events',counts);
    const presets=['relay','glass_bell','harpsichord_bell','dark_brass','organ_choir','warm_cello'];
    const rapidGeneration=transport.generation;
    const pending=[];
    for (let i=0;i<100;i++) {
        check(lab.toggleMixProfile() && lab.setLeadTimbre(presets[i%6]),'rapid '+i);
        pending.push(lab.requestScene(scenes[i%4]).finished);
        await sleep(36);
    }
    await Promise.all(pending);
    check(transport.generation===rapidGeneration && music.isPlaying() && music.getMusicDiagnostics().sampleFallbacks===0 &&
        music.director.bridge.intent==null && music.getMixProfile()===lab.getMixProfile(),
        'rapid restart');
    if (endurance) {
        const soakStart=performance.now();
        let ops=0;
        while (performance.now()-soakStart<1800000 || ops<240) {
            check(lab.toggleMixProfile() && lab.setLeadTimbre(presets[ops%6]),'soak');
            lab.requestScene(scenes[ops++%4]);
            await sleep(6000);
            const d=music.getMusicDiagnostics();
            check(music.isPlaying() && transport.generation===rapidGeneration &&
                d.sampleFallbacks===0 && d.lateSlots===0 && d.duplicateSlots===0,'soak '+ops);
        }
        log('MM12 endurance',{ops,seconds:(performance.now()-soakStart)/1000});
    }
    lab.stop();
    // Reuse the bank, not the player, so each iteration exercises real
    // registration, audio scheduling, profile replacement and disposal.
    for (let n=0;n<100;n++) {
        const engine=new synth.constructor(sm,{sampler:synth.sampler,voiceEngine:'sample'});
        const player=new music.constructor(sm,engine,{initialMode:'synth',arrangement:'layered',
            scoreMode:'leitmotif',mixProfile:'modern'});
        try {
            await player.ready;
            player.start();
            await sleep(115);
            check(engine.voices.sampleHits>0 && player.getMixProfile()==='modern' &&
                player.setMixProfile('classic') && player.getMixProfile()==='classic','cycle '+n);
        } finally { await player.dispose(); }
        released(player.getMusicDiagnostics());
    }
    await lab.dispose();
    const final=lab.getDiagnostics();
    released(final);
    check(ctx.state==='closed' && final.sampleBank.loaded===0 && final.sampleBank.inFlight===0 &&
        final.sampleBank.pcmBytes===0 && !synth.mix.depth.stage,'bank cleanup');
    log('MM12',{rapid:100,cycles:100,endurance:!!endurance,disposed:true,liveSeconds:(performance.now()-started)/1000});

    // Render time-aligned copies of the same score, through the actual gain
    // observed after each UI fade. Comparing adjacent unrelated bars would
    // measure composition changes rather than profile differences.
    const {SoundManager}=await import('/src/audio.js');
    const {createBgmSampler}=await import('/src/audio/bgm_sampler.js');
    const manifest=await (await fetch('/assets/audio/manifest.json')).json();
    const bank=createBgmSampler(new OfflineAudioContext(2,128,48000));
    const scan = await bank.load(manifest,{full:true});
    check(scan.packVersion===2 && scan.loaded===144 && scan.fullScanVerified,'decoder bank');
    const original=Math.random;
    try {
        for (const [i,scene] of scenes.entries()) for (const mode of ['modern','classic']) {
            let seed=12086;
            Math.random=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
            const bpm=manifest.stems[scene].bpm;
            const start=Math.round((.08+480/bpm)*48000);
            const frames=Math.round(1920/bpm*48000);
            const offline=new OfflineAudioContext(2,start+frames,48000);
            const sound=new SoundManager({ctx:offline,offline:true,autoLoadManifest:false});
            const engine=new synth.constructor(sound,{offline:true,sampler:bank,voiceEngine:'sample'});
            const player=new music.constructor(sound,engine,{initialMode:'synth',arrangement:'layered',
                scoreMode:'leitmotif',mixProfile:mode});
            await player.ready;
            player.setArrangement('layered');
            player.setSceneMode(i<2 ? scene:'boss');
            player.setRage(i===3);
            engine.setBpm(bpm);
            engine.setIntensity([.3,.58,.85,1][i]);
            player.setIntensityLevel(levels[i],{immediate:true});
            engine.syncProfile({stem:false,manifest},0);
            sound.masterGain.disconnect();
            sound.bgmGain.disconnect();
            sound.bgmGain.gain.value=gains[scene][mode];
            sound.bgmGain.connect(offline.destination);
            engine.scheduleRange({atTime:.08,endBeat:40});
            check(player.getMixProfile()===mode && engine.mix.depth.stage &&
                player.director.profile.scene===scene && engine.voices.sampleHits>0 &&
                player.getMusicDiagnostics().sampleFallbacks===0,
                'pair '+scene+'/'+mode);
            const pcm=await offline.startRendering();
            const audio=new Float32Array(2*frames);
            for (let c=0;c<2;c++) {
                const x=pcm.getChannelData(c);
                for (let j=0;j<frames;j++) audio[2*j+c]=x[start+j];
            }
            check((await fetch('/pcm/'+scene+'_'+mode,{method:'POST',body:audio})).ok,'upload');
            await player.dispose();
        }
    } finally {
        Math.random=original;
        bank.dispose();
    }
    return scenes;
}

const audit=String.raw`
import sys, runpy, numpy as np
sys.path.insert(0,'tests')
import bgm_offline_dsp as dsp
sys.argv=['tests/bgm_sample_chrome.py','modern-browser']
run=runpy.run_path(sys.argv[0],run_name='__main__')
scenes=run['result']
if len(scenes)!=4 or set(scenes)!={'sanctuary','combat','boss_calm','boss_rage'}:
    raise ValueError('missing scenes')

# The monitor correction alone must not make an otherwise identical pair pass.
def difference(a,b):
    if a.shape!=b.shape or not (np.isfinite(a).all() and np.isfinite(b).all()):
        raise ValueError('invalid PCM pair')
    power=np.mean(b*b)
    if power<=1e-12 or np.mean(a*a)<=1e-12:
        raise ValueError('silent PCM pair')
    residual=a-b*(np.mean(a*b)/power)
    return dsp.db20(np.sqrt(np.mean((a-b)**2))),dsp.db20(np.sqrt(np.mean(residual**2)))

for scene in scenes:
    a,b=[run['DATA'][scene+'_'+mode].astype(float) for mode in ('modern','classic')]
    lu=[dsp.loudness(x)['lufs'] for x in (a,b)]
    diff,residual=difference(a,b)
    print('MM10',scene,'LUFS',lu,'delta',abs(lu[0]-lu[1]),'difference dBFS',diff,'gain-removed',residual)
    if not (np.isfinite(lu).all() and abs(lu[0]-lu[1])<=.5 and diff>-45 and residual>-45):
        raise ValueError('matched A/B '+scene)
if difference(a,.96*a)[1]>-45:
    raise ValueError('gain-only negative control')
print('MM10 gain-only difference FAIL (expected)')
`;
const root=new URL('../',import.meta.url);
verifyV2Identity();
const probe=spawnSync('python',['-B','-X','utf8','-u','-c',audit],{
    cwd:fileURLToPath(root),input:'('+compare.toString()+')('+process.argv.includes('--endurance')+')',
    encoding:'utf8',stdio:['pipe','inherit','inherit'],env:{...process.env,OPENBLAS_NUM_THREADS:'1'}
});
if (probe.error) throw probe.error;
process.exitCode=probe.status ?? 1;
