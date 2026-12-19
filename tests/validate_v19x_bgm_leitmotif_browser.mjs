import { runProbe } from './bgm_sample_probe.mjs';

// This runs inside the real lab page. The Python host owns the isolated
// loopback server, port exclusions, hardware check and browser error gates.
async function tr07() {
    const lab = window.bgmLab;
    const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
    const log = (label,data) => console.info('SM13 TR07 '+label+' '+JSON.stringify(data));
    const check = (ok,detail) => { if (!ok) throw Error('TR07 '+detail); };
    const click = selector => {
        const button = document.querySelector(selector);
        check(button && !button.disabled && button.getClientRects().length,selector+' unavailable');
        button.click();
    };
    const until = async (fn,label,limit=12000) => {
        const deadline = performance.now()+limit;
        while (!fn()) {
            check(performance.now()<deadline,label+' timeout: '+document.querySelector('#errorText').textContent);
            await wait(35);
        }
    };
    const scenes = ['sanctuary','combat','boss_calm','boss_rage'];
    const bpm = [96,118,132,144];
    const at = scene => bpm[scenes.indexOf(scene)];
    const ui = id => document.getElementById(id).textContent;
    const modes = () => lab.getLeitmotifDiagnostics();
    const defaultMix = d => d.scoreMode==='leitmotif' && d.transitionMode==='seamless' &&
        d.voiceEngine==='sample' && d.arrangement==='layered';
    check(defaultMix(modes()),'default settings');
    check(document.querySelector('[data-preset="sample"][aria-pressed="true"]'),'highlight');
    check(document.querySelectorAll('#scoreBars span').length===16 &&
        document.querySelectorAll('#scoreRoles span').length===8,'score strips');
    for (const [width,height,query] of [[375,667,''],[390,844,'?bgmScore=legacy&bgmTransition=barCut&voiceEngine=synth']]) {
        const frame = document.createElement('iframe');
        frame.width=width;
        frame.height=height;
        frame.src=location.pathname+query;
        document.body.append(frame);
        await until(()=>frame.contentWindow.bgmLab,'mobile lab');
        const mobile = frame.contentWindow.bgmLab;
        const mode = mobile.getLeitmotifDiagnostics();
        check(query ? mode.voiceEngine==='synth' && mode.scoreMode==='legacy' && mode.transitionMode==='barCut'
            : defaultMix(mode),'URL settings');
        const root = frame.contentDocument.documentElement;
        check(root.scrollWidth<=root.clientWidth,'overflow '+width+' '+root.scrollWidth);
        try {
            frame.scrollIntoView({block:'center'});
            await mobile.preloadSamples();
            await mobile.start();
            if (!query) {
                check(mobile.requestScene('combat').accepted,'mobile request');
                await until(()=>mobile.getTransitionDiagnostics().currentBpm>97,'mobile ramp');
            }
            await wait(220);
            const currentBpm = mobile.getTransitionDiagnostics().currentBpm;
            const overflow = root.scrollWidth-root.clientWidth;
            check((query || currentBpm<118) && !overflow &&
                frame.contentDocument.querySelector('#scorePanel').getBoundingClientRect().right<=root.clientWidth,
                'live overflow '+width+' '+overflow+' BPM '+currentBpm);
            log('viewport',{width,height,overflow,score:mode.scoreMode,currentBpm});
        } finally {
            await mobile.dispose();
            frame.remove();
        }
    }
    window.scrollTo(0,0);
    // First-slot notes are scheduled synchronously in start(). Observe them
    // before the gesture, including during meter setup and the mute control.
    let leads = [], maxOsc = 0, leadCount = 0;
    const failed = [];
    function recordLead({detail:e}) {
        if (!e.motifLead) return;
        leads.push(e);
        leadCount++;
        if (!e.played || e.voiceSource!=='sample' || !e.zoneId) failed.push(e.id);
    }
    window.addEventListener('bgm:note',recordLead);
    click('[data-action="start"]');
    await until(()=>modes().running,'default start',30000);
    const {music,sm} = lab;
    const ctx = sm.ctx;
    const bank = lab.getSampleDiagnostics();
    check(bank.packVersion===2 && bank.declaredCount===144 && bank.loaded===bank.residentTarget &&
        bank.readyForPerformance && bank.failed===0 && bank.readyRoles.length===8,'sample bank '+JSON.stringify(bank));
    check(defaultMix(modes()),'live settings');
    log('bank',{loaded:bank.loaded,bytes:bank.bytes,roles:bank.readyRoles.length,sampleRate:ctx.sampleRate});

    // Accumulate every PCM sample on both channels. The metering side chain
    // has a silent destination and does not add its input to the music again.
    const code = `class Meter extends AudioWorkletProcessor {
        constructor() {
            super();
            this.sum = this.count = 0;
        }
        process(inputs) {
            for (const channel of inputs[0]) {
                for (let i=0;i<channel.length;i++) this.sum += channel[i]*channel[i];
                this.count += channel.length;
            }
            if (this.count>=4096) {
                this.port.postMessage([this.sum,this.count]);
                this.sum = this.count = 0;
            }
            return true;
        }
    }
    registerProcessor('tr07-meter',Meter);`;
    const url = URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const tap = ctx.createGain();
    const meter = new AudioWorkletNode(ctx,'tr07-meter');
    sm.bgmToneBus.connect(tap).connect(meter).connect(ctx.destination);
    let squares = 0, count = 0;
    meter.port.onmessage = ({data:[sum,n]}) => { squares+=sum; count+=n; };
    const snapshot = () => ({squares,count});
    function db(begin,minimum,label) {
        const n = count-begin.count;
        const value = 10*Math.log10((squares-begin.squares)/n);
        check(n>=ctx.sampleRate*.12 && Number.isFinite(value) && value>minimum,
            label+' '+value+' dBFS; samples='+n);
        return +value.toFixed(2);
    }
    const listen = async (ms,threshold,label) => {
        const begin = snapshot();
        await wait(ms);
        return db(begin,threshold,label);
    };
    await wait(480);
    check(ui('motifValue').includes('alchemy.echo.v1') && ui('harmonyValue').includes('D minor'),'live monitor');
    check(document.documentElement.scrollWidth<=innerWidth,'desktop overflow');
    tap.gain.value = 0;
    await wait(180);
    const silent = snapshot();
    await wait(320);
    check(count>silent.count && music.isPlaying() && lab.getDiagnostics().sampleHits>0,'mute fixture');
    let rejected = false;
    try { db(silent,-40,'muted tap'); } catch (error) { rejected=true; log('FAIL (expected)',error.message); }
    check(rejected,'silent PCM accepted');
    tap.gain.value = 1;

    const transitions = new Map();
    const record = ({detail:e}) => {
        const tr = transitions.get(e.generation);
        if (e.type==='bgm:transitionRequested') {
            transitions.set(e.generation,{from:e.fromScene,to:e.targetScene,states:[],curve:[],
                phases:new Set(),landing:e.landingBeat,pcm:snapshot()});
        } else if (tr && e.type==='bgm:transitionLanded') {
            tr.landed=e.scene;
        } else if (tr && e.type==='bgm:transitionSettled') {
            tr.settled=e.scene;
            tr.db=db(tr.pcm,-55,'transition '+tr.to);
        }
    };
    const events=['bgm:transitionRequested','bgm:transitionLanded','bgm:transitionSettled'];
    for (const event of events) window.addEventListener(event,record);
    let monitorFailure;
    function observe() {
        const d = lab.getTransitionDiagnostics();
        maxOsc = Math.max(maxOsc,lab.getDiagnostics().activeOscillators);
        const tr = transitions.get(d.generation);
        if (!tr || tr.states.at(-1)==='idle') return;
        tr.phases.add(d.phase);
        if (tr.states.at(-1)!==d.state) tr.states.push(d.state);
        if (ui('bridgeState').includes(d.state)) (tr.visible ??= new Set()).add(d.state);
        const displayed = parseFloat(ui('tempoValue'));
        if ((displayed-at(tr.from))*(displayed-at(tr.to))<0 &&
            document.querySelector('#scoreBars .lit') && document.querySelector('#scoreRoles .lit')) tr.shown = true;
        tr.curve.push(d.currentBpm);
    }
    const tracking = setInterval(()=>{
        try { observe(); } catch(error) { monitorFailure=error; }
    },50);
    async function verifyBridge(generation,from,to) {
        await wait(160);
        observe();
        if (monitorFailure) throw monitorFailure;
        const tr = transitions.get(generation);
        check(tr && tr.from===from && tr.to===to && tr.landed===to && tr.settled===to &&
            tr.states.join('/')==='bridging/landed/idle' && tr.visible?.has('bridging') && tr.visible.has('landed') &&
            tr.phases.has('pivot') && tr.phases.has('pickup') && tr.phases.has('handoff') && tr.db>-55,
            'bridge '+generation+' '+from+' -> '+to+' '+JSON.stringify(tr));
        const dir = Math.sign(at(to)-at(from));
        const middle = new Set(tr.curve.filter(x=>(x-at(from))*dir>.01 && (at(to)-x)*dir>.01));
        const maxStep = Math.max(...tr.curve.slice(1).map((v,i)=>Math.abs(v-tr.curve[i])));
        check(tr.shown && middle.size>5 && maxStep<Math.abs(at(to)-at(from))*.5 &&
            tr.curve.every((v,i)=>!i || (v-tr.curve[i-1])*dir>=-1e-6) &&
            Math.abs(tr.curve.at(-1)-at(to))<1e-5,'tempo '+JSON.stringify(tr.curve));
        if (lab.getTransitionDiagnostics().generation === generation) check(modes().scene===to && ui('bridgeState')==='idle' && document.querySelector('#scoreRelay .lit')===
            document.querySelectorAll('#scoreRelay span')[scenes.indexOf(to)],'landing UI '+to);
        log('bridge',{generation,from,to,states:tr.states,intermediate:middle.size,
            bpm:tr.curve.at(-1),maxStep:+maxStep.toFixed(3),dBFS:tr.db});
    }
    function verifyScore(bars,label) {
        const d=lab.getDiagnostics();
        check(!failed.length && !maxOsc && d.sampleFallbacks===0 && d.synthHits===0 && d.drops===0,
            label+' failed notes '+JSON.stringify({failed,maxOsc,fallbacks:d.sampleFallbacks,synth:d.synthHits,drops:d.drops}));
        const ids = new Set(leads.map(n=>[Math.floor(n.startBeat/4),n.motifCycle,n.motifIndex].join('/')));
        for (let bar=0;bar<bars;bar++) for(let i=0;i<4;i++) {
            check(ids.has(bar+'/0/'+i),label+' missing lead bar '+bar+' motif '+i+
                ' late='+d.lateSlots+' drops='+d.drops+' failed='+failed.length);
        }
    }
    const levels = {sanctuary:await listen(1150,-40,'sanctuary')};
    // Switch during real sanctuary playback, without a new transport or a
    // phrase reset. Count the actual lead zone, not just the preset name.
    const select = document.querySelector('[data-control="lead-timbre"]');
    const engineGeneration = music.transport.generation;
    const expected = {relay:'cello',harpsichord_bell:'pluck',glass_bell:'bell',
        organ_choir:'choir',warm_cello:'cello',dark_brass:'brass'};
    check(select.options.length===6 && lab.getLeadTimbre()==='relay','lead menu');
    for (const [preset,role] of Object.entries(expected)) {
        const before = music.transport.getPosition().beat;
        const first = leads.length;
        select.value = preset;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        check(lab.getLeadTimbre()===preset && lab.getTransitionDiagnostics().leadTimbre===preset,preset);
        await until(()=>leads.length>first,preset+' next attack');
        const event = leads[first];
        check(event.played && event.role===role && event.zoneId?.startsWith(role+'_') &&
            event.voiceSource==='sample',preset+' wrong attack '+JSON.stringify(event));
        await wait(Math.max(0,(event.when-ctx.currentTime)*1000)+40);
        const dBFS = await listen(560,-40,preset);
        const after = music.transport.getPosition().beat;
        const status = lab.getDiagnostics();
        check(music.transport.generation===engineGeneration && before<after &&
            event.startBeat>=before-.01 && !failed.length && status.activeOscillators===0 &&
            status.sampleFallbacks===0 && status.drops===0 && status.lateSlots===0 &&
            status.duplicateSlots===0,preset+' transport or sample regression');
        log('lead',{preset,zone:event.zoneId,dBFS,beat:event.startBeat,generation:engineGeneration,
            osc:status.activeOscillators,fallbacks:status.sampleFallbacks,drops:status.drops});
    }
    check(lab.setLeadTimbre('relay') && select.value==='relay','restore relay');
    const directions = new Set();
    // Euler circuit of the directed graph, each ordered pair exactly once.
    const tour=[0,1,2,3,0,2,0,3,1,3,2,1,0];
    for (let i=1;i<tour.length;i++) {
        const from=scenes[tour[i-1]], to=scenes[tour[i]];
        check(modes().scene===from,'source '+from);
        const handle=lab.requestMusicalScene({scene:to});
        check(handle.accepted && handle.generation,'rejected '+to);
        observe();
        let result;
        handle.finished.then(value=>{result=value;});
        await until(()=>result,'bridge '+to,14000);
        check(result.status==='completed',result.status);
        await verifyBridge(handle.generation,from,to);
        directions.add(from+'>'+to);
        if (!(to in levels)) levels[to]=await listen(1150,-40,to);
    }
    check(directions.size===12 && Object.keys(levels).length===4,'directions');
    verifyScore(music.transport.getPosition().bar,'tour');
    log('tour',{directions:directions.size,levels,leads:leads.length});

    for (const id of ['L1','L2','L3','L4','L5']) {
        lab.stop();
        const interactiveAhead=music.transport.scheduleAheadSec;
        const lateBefore=music.transport.lateSlots;
        await wait(230);
        leads=[];
        const before=transitions.size;
        const path=id==='L5' ? [0,1,2,3,0] : [Number(id[1])-1,Number(id[1])%4];
        const history=music.director.transitions.history;
        const marker=history.at(-1);
        click('[data-rehearsal="'+id+'"]');
        let result;
        lab.rehearsalPromise.then(value=>{ result=value; },error=>{ result={error:error.message}; });
        await until(()=>modes().running,'start '+id);
        const generation=music.transport.generation;
        await until(()=>result,id,id==='L5'?106000:32000);
        check(result.status==='completed' && result.transport===generation && music.transport.generation===generation &&
            modes().pendingSteps===0 && ui('rehearsalStatus').includes('完成'),
            JSON.stringify({result,generation,current:music.transport.generation,
                pending:modes().pendingSteps,status:ui('rehearsalStatus')}));
        const requests=[...transitions.keys()].slice(before);
        check(requests.length===path.length-1,id+' transition count '+requests.length);
        for (const [i,g] of requests.entries()) {
            await verifyBridge(g,scenes[path[i]],scenes[path[i+1]]);
        }
        const bars = Math.round(result.endBeat/4);
        check(music.transport.getPosition().beat>=result.endBeat-.01 && (id!=='L5' || bars===40) &&
            result.endBeat>=transitions.get(requests.at(-1)).landing+16,id+' end '+bars);
        if (id==='L3' || id==='L5') {
            const landing=id==='L3'?32:112;
            const recent=history.slice(history.indexOf(marker)+1);
            check(recent.some(t=>t.id==='fx.4barRiser' && t.beat===landing-16 && t.end===landing) &&
                recent.some(t=>t.id==='fx.dropTrigger' && t.beat===landing),id+' riser '+JSON.stringify(recent));
        }
        verifyScore(bars,id);
        check(music.transport.scheduleAheadSec===interactiveAhead,id+' rehearsal lookahead leaked');
        check(music.transport.lateSlots===lateBefore,id+' late slots '+(music.transport.lateSlots-lateBefore));
        log(id,{bars,transport:generation,leadNotes:leads.length,landings:requests.map(g=>transitions.get(g).landing)});
    }
    clearInterval(tracking);
    window.removeEventListener('bgm:note',recordLead);
    for (const event of events) window.removeEventListener(event,record);
    const live=lab.getDiagnostics();
    log('mainline',{leadCount,missing:failed.length,osc:maxOsc,sampleHits:live.sampleHits,
        fallbacks:live.sampleFallbacks,drops:live.drops,late:live.lateSlots,duplicate:live.duplicateSlots});
    const solos={};
    lab.stop();
    await wait(550);
    for (const role of ['bass','cello','strings','pluck','bell','brass','choir','perc']) {
        const voice=await lab.auditionRole(role,{engine:'sample',velocity:100,dry:true});
        check(voice?.voiceSource==='sample' && voice.zoneId && lab.getDiagnostics().activeOscillators===0,role+' sample');
        await wait(65);
        solos[role]=await listen(420,-55,role);
        lab.stopAudition();
        await wait(240);
    }
    check(Object.keys(solos).length===8,'solo count');
    log('solo dBFS',solos);
    for (const preset of ['legacy','sample','synth','master','sample']) {
        click('[data-preset="'+preset+'"]');
        await until(()=>modes().running && document.querySelector('[data-preset="'+preset+'"]').ariaPressed==='true',preset);
        if (preset==='legacy') check(modes().scoreMode==='legacy' && modes().transitionMode==='barCut','old preset');
        if (preset==='sample') check(defaultMix(modes()),'sample restore');
        if (preset==='synth') check(modes().voiceEngine==='synth','synth preset');
        if (preset==='master') await until(()=>ui('sourceDetail').includes('.mp3') && sm.bgmGain.gain.value===0,'stem');
        await wait(500);
        log('preset '+preset,await listen(550,-55,preset));
    }
    // Rapid UI supersession, followed by a separate in-transport retarget.
    const runs=[];
    for (const id of ['L1','L2','L3','L4']) {
        click('[data-rehearsal="'+id+'"]');
        runs.push(lab.rehearsalPromise);
        await wait(95);
    }
    click('[data-action="score-stop"]');
    check((await Promise.all(runs)).every(r=>r.status==='cancelled'),'stale rehearsal');
    await wait(420);
    check(!modes().running && !modes().rehearsal && music.transport.queue.size===0,'stop leak');
    click('[data-rehearsal="rapid"]');
    let rapid;
    lab.rehearsalPromise.then(r=>{rapid=r;});
    await until(()=>rapid,'rapid',18000);
    check(rapid.status==='completed' && modes().scene==='combat' && modes().state==='idle','last intent');
    log('rapid',{cancelled:runs.length,scene:modes().scene,status:rapid.status});
    // Hold the score still, let the outgoing room decay, then replay the
    // same isolated sample. Meter the bus after the dry envelope has ended.
    lab.stop();
    const {synth}=lab;
    const depth=synth.mix.depth;
    const recommended=lab.getLeadFx();
    const slider=document.querySelector('[data-control="lead-delay"]');
    slider.value='150';
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    check(lab.getLeadFx().delay===1.5 && ui('leadDelayValue')==='150%' &&
        lab.getLeadFx().reverb===recommended.reverb,'partial slider update');
    async function isolatedLead(setting) {
        if (typeof setting==='string') click('[data-action="lead-'+setting+'"]');
        else lab.setLeadFx(setting);
        await wait(2550);
        const when=ctx.currentTime+.07;
        const note={id:'tr07-lead',midi:50,role:'cello',articulation:'legato',textureId:'celloBow',
            motifLead:true,strictSample:true,depth:'front',velocity:102,fixed:false,releaseSec:.26};
        const voice=synth.voices.scheduleNote(note,{when,durationSec:.32});
        check(voice?.voiceSource==='sample' && voice.zoneId,'isolated lead');
        await wait(115);
        const body=await listen(310,-55,'lead body');
        await until(()=>ctx.currentTime>=voice.stopAt+.12,'voice tail');
        const begin=snapshot();
        await wait(420);
        check(count-begin.count>ctx.sampleRate*.3,'missing tail PCM');
        const tail=Math.sqrt((squares-begin.squares)/(count-begin.count));
        return {body,tail,zone:voice.zoneId,fx:lab.getTransitionDiagnostics().leadFx};
    }
    const dry=await isolatedLead('dry');
    const wet=await isolatedLead('cathedral');
    check(dry.fx.delay===0 && dry.fx.reverb===0 && wet.fx.reverb===recommended.reverb &&
        wet.fx.delay===recommended.delay && dry.zone===wet.zone,'dry/wet settings');
    const hasTail=(a,b)=>Number.isFinite(b.tail) && b.tail>a.tail*2 && b.tail>a.tail+1e-5;
    check(!hasTail(dry,dry),'unchanged send accepted');
    log('FAIL (expected)','dry vs dry has no extra tail');
    log('lead PCM',{dry,wet});
    check(hasTail(dry,wet),'no independent wet tail');
    for (const fx of [{reverb:1.2,delay:0},{reverb:0,delay:1.2}]) {
        const route=fx.reverb ? 'reverb' : 'delay';
        const solo=await isolatedLead(fx);
        log('lead '+route+' only PCM',solo);
        check(solo.zone===dry.zone && solo.fx.reverb===fx.reverb && solo.fx.delay===fx.delay,
            route+' isolation settings');
        check(hasTail(dry,solo),route+' alone has no extra tail');
    }
    lab.setLeadFx(recommended);
    sm.bgmToneBus.disconnect(tap);
    tap.disconnect();
    meter.disconnect();
    meter.port.close();
    await lab.dispose();
    await lab.dispose();
    const end=lab.getDiagnostics();
    const keys=['ownedNodes','connectedNodes','activeOscillators','activeBufferSources','activeVoiceGroups',
        'sampleSources','sampleTickets','pendingTimers','scheduledEvents','activeTransitions','pendingLoads'];
    for (const key of keys) check(end[key]===0,'leaked '+key+' '+end[key]);
    for (const key of ['loaded','inFlight','pcmBytes']) check(end.sampleBank[key]===0,'leaked bank '+key);
    check(depth.disposed && !depth.leadReverb && !depth.leadDelay,'lead send leak');
    check(ctx.state==='closed' && !modes().running && !modes().rehearsal,'dispose');
    log('PASS',{directions:directions.size,programs:5,roles:Object.keys(solos).length,
        dispose:Object.fromEntries(keys.map(k=>[k,end[k]]))});
}

runProbe('transition',tr07);
