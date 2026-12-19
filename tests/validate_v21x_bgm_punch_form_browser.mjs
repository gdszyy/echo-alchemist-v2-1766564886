import {runProbe} from './bgm_sample_probe.mjs';
import {verifyV2Identity} from './bgm_v2_identity.mjs';

verifyV2Identity();
async function probe() {
    const lab=window.bgmLab;
    const check=(ok,msg)=>{if (!ok) throw Error('PF10 '+msg);};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const log=(label,data)=>console.info('SM13 '+label+' '+JSON.stringify(data));
    const click=sel=>{
        const node=document.querySelector(sel);
        check(node && !node.matches(':disabled') && node.getClientRects().length,sel+' inaccessible');
        node.click();
    };
    async function until(condition,label,ms=6000) {
        const deadline=performance.now()+ms;
        while (!condition()) {
            check(performance.now()<deadline,label+' '+JSON.stringify(lab.getMacroFormState()));
            await sleep(25);
        }
    }
    const results={seeks:[],modes:{},fills:{},presets:{},sources:{},scenarios:{}};
    const events=[], hooks=new AbortController();
    for (const name of ['formChanged','formSeekRequested','formSeekLanded','drumMonitorChanged',
        'drumFill','drumHit','hatChoke','formBudget']) {
        addEventListener('bgm:'+name,e=>events.push({name,...e.detail}),{signal:hooks.signal});
    }
    click('[data-action="start"]');
    await until(()=>lab.getLeitmotifDiagnostics().running,'start',30000);
    const {music,sm,synth}=lab;
    const ctx=sm.ctx;
    const {transport}=music;
    const generation=transport.generation;
    const bank=lab.getSampleDiagnostics();
    check(bank.loaded===144 && bank.fullScanVerified && bank.readyRoles.length===8,'sample bank');
    const newTap=()=>{
        const tap=ctx.createAnalyser();
        tap.fftSize=2048;
        return tap;
    };
    // The bus measures what the listener hears. Dry taps independently
    // distinguish a real mute from a button which merely changes its label.
    const taps=[newTap(),newTap(),newTap(),newTap()];
    sm.bgmToneBus.connect(taps[0]);
    const original=synth.voices.scheduleNote;
    const played=[];
    synth.voices.scheduleNote=function(note,options) {
        const voice=original.call(this,note,options);
        if (voice) {
            voice.env.connect(taps[note.role==='perc'?1:2]);
            if (note.fill) voice.env.connect(taps[3]);
            played.push({role:note.role,fill:note.fillId,preview:!!note.preview,beat:note.startBeat,lead:!!note.motifLead,
                zone:voice.zoneId,start:voice.startedAt,source:voice.voiceSource});
        }
        return voice;
    };
    async function listen(ms) {
        const power=[0,0,0,0],buf=new Float32Array(taps[0].fftSize);
        const start=ctx.currentTime;
        let count=0;
        do {
            await sleep(28);
            taps.forEach((tap,i)=>{
                tap.getFloatTimeDomainData(buf);
                for (const x of buf) power[i]+=x*x;
            });
            count+=buf.length;
        } while (ctx.currentTime-start<ms/1000 && count<buf.length*150);
        const rms=power.map(x=>Math.sqrt(x/count));
        check(rms[0]>1e-6 && ctx.currentTime>start,'silent or stopped bus');
        return rms;
    }
    function validMonitor(mode,[mix,drum,other]) {
        return mix>1e-6 && (mode==='mute'?drum<1e-6:drum>1e-5) &&
            (mode==='solo'?other<1e-6:other>1e-5);
    }
    try {
        await lab.selectScene('combat');
        lab.setIntensityLevel(5);
        await until(()=>lab.getMacroFormState().scene==='combat','Combat');
        for (const [section,target] of Object.entries({Exposition:1,Drive:17,Climax:33,Breakdown:49,Build:57,Drop:61})) {
            const before=transport.getPosition().beat;
            const index=events.length;
            click('[data-macro="'+section+'"]');
            await until(()=>events.slice(index).some(e=>e.name==='formSeekLanded' && e.targetBar===target) &&
                document.getElementById('macroPosition').textContent.includes(section+' · Bar '+target+'/64'),section);
            const state=lab.getMacroFormState();
            const event=events.slice(index).find(e=>e.name==='formSeekRequested');
            const landed=events.slice(index).find(e=>e.name==='formSeekLanded');
            check(state.barInForm===target && state.section===section && music.transport===transport &&
                state.generation===generation && transport.getPosition().beat>before &&
                event?.landingBeat===landed?.actualBeat && event.generation===landed.generation &&
                events.slice(index).some(e=>e.name==='formChanged' && e.barInForm===target &&
                    e.effectiveBeat===landed.actualBeat),'seek '+section);
            results.seeks.push([section,state.barInForm,(await listen(300))[0]]);
        }
        for (const mode of ['normal','solo','mute']) {
            click('[data-monitor="'+mode+'"]');
            check(lab.getDrumMonitorMode()===mode,'monitor '+mode);
            await sleep(340);
            const pcm=results.modes[mode]=await listen(1450);
            check(validMonitor(mode,pcm) && transport.generation===generation,'monitor '+mode+' '+pcm);
        }
        check(!validMonitor('solo',results.modes.normal),'PF12 fake Solo accepted');
        log('PF12 fake Solo FAIL (expected)',results.modes);
        click('[data-monitor="normal"]');
        for (const id of ['F16','F64']) {
            const index=events.length, start=played.length;
            click('[data-fill="'+id+'"]');
            const forms=()=>events.slice(index).filter(e=>e.name==='formChanged' && e.previewId===id);
            const b=Number(id.slice(1));
            await until(()=>forms().length && lab.getMacroFormState().barInForm===b-1,'pickup '+id);
            await until(()=>events.slice(index).some(e=>e.name==='drumFill' && e.templateId===id &&
                e.barInForm===b && !e.suppressedReason),'plan '+id);
            await until(()=>played.slice(start).some(n=>n.preview && n.fill===id && n.start<=ctx.currentTime),'audible '+id);
            const rms=await listen(1350);
            const actual=played.slice(start).filter(n=>n.preview && n.fill===id);
            check(rms[3]>1e-5 && actual.length===(id==='F16'?7:8) &&
                actual.every(n=>n.source==='sample' && n.zone) && generation===transport.generation,'preview '+id);
            const seq=forms();
            const bars=seq.map(e=>e.barInForm);
            check(bars.join('/')===[b-1,b,b%64+1].join('/') && seq[0].effectiveBeat%4===2 &&
                seq[1].effectiveBeat===seq[0].effectiveBeat+2 && seq[2].effectiveBeat===seq[0].effectiveBeat+6 &&
                actual.every(n=>Math.floor(n.beat/4)*4===seq[1].effectiveBeat),'excerpt '+id+' '+bars);
            await until(()=>!lab.getMacroFormState().preview,'resume '+id);
            check(transport.getPosition().beat>=seq[0].effectiveBeat+8 && music.transport===transport &&
                sm.ctx===ctx && transport.generation===generation,'clock '+id);
            results.fills[id]={rms,voices:actual.length,bars};
        }
        const mark=events.length;
        check(lab.previewDrumFill(64,{repeat:2}),'repeat');
        await until(()=>events.slice(mark).some(e=>e.name==='formChanged' && e.previewPart===-1),'repeat pickup');
        check(lab.cancelDrumPreview() && !lab.getMacroFormState().preview,'cancel preview');
        const cancelled=played.length;
        await listen(2600);
        check(!played.slice(cancelled).some(n=>n.preview) && generation===transport.generation,'cancelled fill');
        check(events.some(e=>e.name==='formBudget') && events.some(e=>e.name==='drumHit') &&
            lab.getDrumHits().length>0 && lab.getDrumHits().length<=128,'event ledger');
        const select=document.querySelector('[data-control="lead-timbre"]');
        for (const option of select.options) {
            const edge=played.length;
            select.value=option.value;
            select.dispatchEvent(new Event('change',{bubbles:true}));
            await until(()=>played.slice(edge).some(n=>n.lead && n.source==='sample'),'preset '+option.value);
            check(lab.getLeadTimbre()===option.value,'preset mismatch');
            results.presets[option.value]=(await listen(420))[0];
        }
        check(Object.keys(results.presets).length===6,'presets');
        for (const [slot,mode] of [['b','classic'],['a','modern']]) {
            click('[data-action="mix-'+slot+'"]');
            await until(()=>lab.getMixProfile()===mode,'mix '+mode);
            await listen(240);
            check(transport.generation===generation,'mix restarted transport');
        }
        check(!music.director.drops && !synth.voices.fallbacks && !transport.lateSlots &&
            !transport.duplicateSlots,'macro runtime failures');
        log('PF10 macro',results);
        lab.stop();
        for (const key of ['A','B','C']) {
            await lab.selectSampleSource(key);
            const before=played.length;
            await lab.start();
            await sleep(350);
            results.sources[key]=(await listen(600))[0];
            const seq=played.slice(before);
            check(key==='A'? !music.stems.isStemActive() :
                seq.some(n=>n.source===(key==='B'?'sample':'synth')),'source '+key);
            lab.stop();
        }
        // S5: render all real buffers independently, including non-folded vowels.
        const scan=new OfflineAudioContext(1,144*12000,48000);
        synth.sampler.zones.forEach((zone,i)=>{
            const src=scan.createBufferSource();
            src.buffer=synth.sampler.cache.get(zone.id).buffer;
            src.connect(scan.destination);
            src.start(i/4,0,.24);
        });
        const pcm=(await scan.startRendering()).getChannelData(0);
        for (let i=0;i<144;i++) check(pcm.subarray(12000*i,12000*(i+1)).some(v=>Math.abs(v)>1e-5),'S5 '+i);
        results.scenarios.S5=144;
        // S6: fail in the fetch adapter, not on the network.
        const {createBgmSampler}=await import('/src/audio/bgm_sampler.js');
        const pack=await (await fetch('/assets/audio/manifest.json')).json();
        const damaged=createBgmSampler(ctx,{fetchImpl:(url,options)=>url.includes('/bass/')?
            Promise.reject(Error('injected')):fetch('/'+url,options)});
        try {
            const partial=await damaged.load(pack);
            check(partial.readyRoles.length===7 && partial.invalidRoles[0]==='bass','S6');
            results.scenarios.S6=partial.readyRoles.length;
        } finally { damaged.dispose(); }
        await lab.selectSampleSource('B');
        // S7: dense score plus rapid intensity changes at the live transport.
        await lab.selectScene('boss_rage');
        await lab.start();
        for (let i=0;i<32;i++) {
            lab.setIntensityLevel(4+i%2);
            await sleep(75);
        }
        results.scenarios.S7=(await listen(700))[0];
        check(!transport.lateSlots && !transport.duplicateSlots && !synth.voices.fallbacks,'S7');
        lab.stop();
        for (const key of ['S1','S2','S3','S4']) {
            const from=played.length;
            const result=await lab.runScenario(key);
            const d=lab.getDiagnostics();
            check(result.completed && played.length>from && !d.sampleFallbacks && !d.lateSlots &&
                !d.duplicateSlots,'scenario '+key);
            results.scenarios[key]=played.length-from;
            lab.stop();
        }
        // L1 runs the production bridge; the v19 suite owns the full 40-bar L5.
        click('[data-rehearsal="L1"]');
        const run=await lab.rehearsalPromise;
        check(run.status==='completed' && run.id==='L1','transition rehearsal');
        results.rehearsal=run;
    } finally {
        hooks.abort();
        synth.voices.scheduleNote=original;
        sm.bgmToneBus.disconnect(taps[0]);
        for (const tap of taps) tap.disconnect();
        await lab.dispose();
    }
    const d=lab.getDiagnostics();
    for (const key of ['ownedNodes','connectedNodes','activeOscillators','activeBufferSources','activeVoiceGroups',
        'sampleSources','sampleTickets','pendingTimers','scheduledEvents','activeTransitions','pendingLoads'])
        check(d[key]===0,'leak '+key);
    check(d.sampleBank.loaded===0 && d.sampleBank.pcmBytes===0 && ctx.state==='closed','dispose');
    return results;
}
runProbe('browser',probe);
