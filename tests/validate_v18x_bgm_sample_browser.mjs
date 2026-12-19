import { runProbe } from './bgm_sample_probe.mjs';

async function probe() {
    const lab = window.bgmLab;
    const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
    const check = (condition,detail) => { if (!condition) throw Error(detail); };
    const status = await lab.preloadSamples();
    check(status.packVersion===2 && status.loaded===144 && status.fullScanVerified && !status.failed,JSON.stringify(status));
    const {sm,music,synth} = lab;
    const analyser = sm.ctx.createAnalyser();
    analyser.fftSize = 4096;
    sm.bgmToneBus.connect(analyser);
    const values = new Float32Array(analyser.fftSize);
    async function listen(ms, tap=analyser) {
        let peak = 0;
        const until = performance.now()+ms;
        while (performance.now()<until) {
            await wait(36);
            tap.getFloatTimeDomainData(values);
            const power = values.reduce((sum,x)=>sum+x*x,0)/values.length;
            peak = Math.max(peak,Math.sqrt(power));
        }
        return +peak.toFixed(7);
    }
    const result = {loaded:status.loaded,bytes:status.bytes,pcm:status.pcmBytes,scenes:{},solos:{}};
    // S4: exercise the production score and native Web Audio automation for
    // two full bars per section. Keep each instrument on a separate PCM tap.
    const {BIOMES} = await import('/src/audio/bgm_profiles.js');
    const profiles = {...synth._bossProfiles(),...BIOMES};
    const signatures = {
        'boss.crucible': {roles:['brass','cello'], hz:760, tail:.24, pedal:.375,
            motif:[0,7,3,0,7,5,3,0], slots:[0,4,8,12,16,20,24,28]},
        'boss.venom': {roles:['pluck'], hz:1650, tail:.12, pedal:.125,
            motif:[0,1,0,4,5,4,1,0], slots:[1,3,6,10,15,18,23,29]},
        'boss.abyssRite': {roles:['choir','strings','bell'], hz:420, tail:.56, pedal:.8,
            motif:[0,3,2,0,-1,0,7,0], slots:[0,4,7,12,16,21,24,27]},
    };
    async function measureBoss(id,section,tempo) {
        const label = id+'/'+section+(tempo ? '@'+tempo : '');
        const spec = signatures[id];
        const roles = spec?.roles ?? ['pluck'];
        const ctx = new OfflineAudioContext(roles.length+1,6*48000,48000);
        const manager = new sm.constructor({ctx,offline:true,autoLoadManifest:false});
        manager.masterGain.disconnect();
        const engine = new synth.constructor(manager,{offline:true,sampler:synth.sampler,voiceEngine:'sample'});
        const player = new music.constructor(manager,engine,{initialMode:'synth'});
        const bus = ctx.createChannelMerger(roles.length+1);
        bus.connect(ctx.destination);
        const events = new WeakMap(), starts = new WeakMap(), stops = new WeakMap();
        const sources = [];
        const gain = ctx.createGain.bind(ctx), source = ctx.createBufferSource.bind(ctx);
        ctx.createGain = () => {
            const node = gain(), times = [];
            events.set(node,times);
            for (const method of ['setValueAtTime','linearRampToValueAtTime','exponentialRampToValueAtTime']) {
                const original = node.gain[method].bind(node.gain);
                node.gain[method] = (v,t) => { times.push(t); return original(v,t); };
            }
            return node;
        };
        ctx.createBufferSource = () => {
            const node = source(), start = node.start.bind(node);
            const stop = node.stop.bind(node);
            node.start = (...args) => { starts.set(node,args[0]); return start(...args); };
            node.stop = (...args) => { stops.set(node,args[0] ?? 0); return stop(...args); };
            return node;
        };
        try {
            await player.ready;
            check(player.setBossProfile(id,{section}),label);
            const p = engine.syncProfile({stem:false},0);
            check(p.id===id && p.scene==='boss_'+section,label+' profile');
            const bpm = tempo ?? profiles[id][section]?.bpm ?? profiles[id].bpm;
            engine.setBpm(bpm);
            player.setIntensityLevel(5,{immediate:true});
            const beat = 60/bpm, origin = .08;
            const root = Math.round(69+12*Math.log2(profiles[id].rootHz/440))+
                (profiles[id][section]?.sig?.keyShiftSemis ?? 0);
            const rows = [];
            let pedal = 0;
            const schedule = engine.voices.scheduleNote.bind(engine.voices);
            engine.voices.scheduleNote = (note,options) => {
                const voice = schedule(note,options);
                if (voice?.voiceSource==='sample') {
                    const src = voice.nodes[0];
                    const zone = zones.find(z=>synth.sampler.cache.get(z.id)?.buffer===src.buffer);
                    check(zone && zone.role===note.role,label+' wrong source '+note.id);
                    const expected = note.theme ? options.when+options.durationSec+spec.tail :
                        events.get(voice.env).at(-1);
                    sources.push({src,zone,expected,noteId:note.id,theme:!!note.theme});
                }
                const bass = note.textureId==='pedal';
                if (!bass && !(spec ? note.theme : note.textureId==='leadAccent')) return voice;
                check(voice?.voiceSource==='sample',label+' missing '+note.id);
                const src = voice.nodes[0], times = events.get(voice.env);
                const zone = zones.find(z=>synth.sampler.cache.get(z.id)?.buffer===src.buffer);
                check(zone && zone.role===note.role,label+' incorrect buffer '+note.id);
                const rate = src.playbackRate.value;
                const midi = zone.rootMidi+12*Math.log2(rate)-zone.tuneCents/100;
                const when = starts.get(src)+zone.leadMs/1000/rate;
                const grid = (when-origin-note.performanceOffsetSec)*4/beat;
                const slot = Math.round(grid);
                const tail = times.at(-1)-times.at(-2);
                check(Math.abs(slot-grid)<1e-5 && Math.abs(midi-Math.round(midi))<1e-4,label+' pitch/slot');
                if (bass) {
                    pedal += (times.at(-2)-when)/(8*beat);
                    voice.env.connect(bus,0,roles.length);
                    return voice;
                }
                const channel = roles.indexOf(zone.role);
                check(channel>=0,label+' wrong solo '+zone.id);
                voice.env.connect(bus,0,channel);
                const resonance = voice.nodes.find(n=>n.type==='peaking');
                const hz = resonance?.frequency.value ?? null;
                const expected = spec?.tail ?? Math.min(zone.releaseMs/1000,(voice.stopAt-when)*.45);
                const octave = ['choir','brass','cello'].includes(zone.role) ? 12 : 24;
                const pitch = spec ? Math.round(midi)-root-octave : (Math.round(midi)-root+120)%12;
                const row = {role:zone.role,slot,pitch,hz,
                    release:voice.releaseSec,tail:+tail.toFixed(8)};
                check(Math.abs(tail-expected)<1e-6 && Math.abs(voice.releaseSec-expected)<1e-6 &&
                    Math.abs(voice.stopAt-times.at(-1))<1e-6 && hz===(spec?.hz ?? null) &&
                    (!spec || resonance.gain.value===6),label+' expected '+expected+' '+JSON.stringify(row));
                rows.push(row);
                return voice;
            };
            engine.scheduleRange({atTime:origin,endBeat:8});
            // Read back the last native stop scheduled before rendering, not
            // just the nominal voice lifetime or the aggregate signal level.
            const lifetimes = sources.map(({src,zone,expected,noteId,theme})=>{
                const startAt = starts.get(src), stopAt = stops.get(src);
                const duration = src.buffer.duration, rate = src.playbackRate.value;
                const leadSec = zone.leadMs/1000;
                const end = startAt+duration/rate;
                const row = {noteId,theme,zone:zone.id,startAt,stopAt,duration,rate,leadSec,
                    loop:src.loop,end,expected};
                check(Number.isFinite(startAt) && Number.isFinite(stopAt) && stopAt>=expected-1e-3 &&
                    src.loop===zone.loop && (src.loop || end>=expected-1e-6),
                    label+' premature source end '+JSON.stringify(row));
                return row;
            });
            check(lifetimes.length>=rows.length,label+' missing source timings');
            const pcm = await ctx.startRendering();
            const levels = [...roles,'pedal'].map((_,i)=>{
                const x = pcm.getChannelData(i);
                return Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
            });
            check(levels.every(r=>r>1e-6),label+' silent lead or pedal '+levels);
            // The ten original bosses use the common V2 lead accent, not
            // the three biome resonators. Seed 12086 starts on degree 3.
            const calm = section==='calm';
            const motif = spec?.motif ?? (calm ? [7,0,4,7,8,1,5,8] : [7,0,3,7,15,8,12,15]);
            const slots = spec?.slots ?? [3,7,11,15,19,23,27,31];
            for (const role of roles) {
                const notes = rows.filter(r=>r.role===role);
                check(notes.length===8 && notes.every((r,i)=>r.slot===slots[i] && r.pitch===(spec ? motif[i] : motif[i]%12)),
                    label+' '+role+' motif/slots '+JSON.stringify(notes));
            }
            check(Math.abs(pedal-(spec?.pedal ?? (calm ? 7.95/8 : 7.9/8)))<1e-6,label+' pedal '+pedal);
            const lead = rows.filter(r=>r.role===roles[0]);
            const measured = {motif:lead.map(r=>r.pitch),slots:lead.map(r=>r.slot),
                instruments:[...new Set(rows.map(r=>r.role))],formant:lead[0].hz,pedal:+pedal.toFixed(6),
                release:[...new Set(rows.map(r=>r.release))],tail:[...new Set(rows.map(r=>r.tail))],
                voices:rows.length,minRms:Math.min(...levels),checkedSources:lifetimes.length};
            console.info('SM13 S4 '+label+' '+JSON.stringify(measured));
            if (tempo) {
                const leads = lifetimes.filter(s=>s.theme);
                check(leads.length===24,label+' incomplete boundary phrase');
                console.info('SM13 boundary '+label+' '+JSON.stringify({voices:leads.length,
                    loops:leads.filter(s=>s.loop).length,minStopMargin:Math.min(...leads.map(s=>s.stopAt-s.expected)),
                    minOneShotMargin:Math.min(...leads.filter(s=>!s.loop).map(s=>s.end-s.expected)),
                    tail:measured.tail}));
                measured.lifetimes = lifetimes;
            }
            return measured;
        } finally {
            await player.dispose();
            bus.disconnect();
        }
    }
    const verify = x => check(x>1e-6,'silent comparison');
    let rejected = false;
    try { verify(0); } catch { rejected=true; }
    check(rejected,'zero PCM accepted');
    // S5 includes the archival vowel zones below the production octave fold.
    // Probe each actual decoded buffer, in isolation, before testing the factory.
    const zones = synth.sampler.zones;
    result.fingerprints = {};
    for (const id of Object.keys(profiles)) {
        for (const section of ['calm','rage']) result.fingerprints[id+'/'+section] = await measureBoss(id,section);
    }
    check(Object.keys(result.fingerprints).length===26,'incomplete two-section S4');
    result.boundaries = {};
    for (const bpm of [165,180]) result.boundaries[bpm] = await measureBoss('boss.abyssRite','rage',bpm);
    const scan = new OfflineAudioContext(1, zones.length*12000, 48000);
    zones.forEach((z,i)=>{
        const src=scan.createBufferSource();
        src.buffer=synth.sampler.cache.get(z.id).buffer;
        src.connect(scan.destination);
        src.start(i/4,0,.24);
    });
    const pcm=(await scan.startRendering()).getChannelData(0);
    result.zones=0;
    for (let i=0;i<zones.length;i++) {
        const block=pcm.subarray(i*12000,(i+1)*12000);
        check(Math.sqrt(block.reduce((sum,x)=>sum+x*x,0)/block.length)>1e-6,zones[i].id);
        result.zones++;
    }
    check(result.zones===144 && new Set(zones.map(z=>z.id)).size===144,'incomplete zone scan');
    // S6: invalidate an actual pending native decode, then make one role
    // fail without issuing a deliberately invalid network request.
    const {createBgmSampler}=await import('/src/audio/bgm_sampler.js');
    const pack=await (await fetch('/assets/audio/manifest.json')).json();
    let started,finish,received=0;
    const entered=new Promise(resolve=>{started=resolve;});
    const hold=new Promise(resolve=>{finish=resolve;});
    const lagged=createBgmSampler({
        async decodeAudioData(bytes) {
            const buffer=await sm.ctx.decodeAudioData(bytes);
            started();
            await hold;
            return buffer;
        }
    },{fetchImpl:async (url,opts)=>{
        const response=await fetch('/'+url,opts);
        const bytes=await response.arrayBuffer();
        if (url.endsWith('.ogg')) received++;
        return new Response(bytes,{status:response.status});
    }});
    const pending=lagged.load(pack);
    await entered;
    // Isolate decode cancellation from HTTP aborts. The queue is blocked
    // by the first two decodes while the rest of P0 finishes transferring.
    const deadline=performance.now()+15000;
    while (received<lagged.requested && performance.now()<deadline) await wait(20);
    check(received===lagged.requested,'P0 network still in flight');
    await lagged.load(null);
    lagged.dispose();
    finish();
    check((await pending).stale && lagged.getDiagnostics().loaded===0,'stale browser decode');
    const damaged=createBgmSampler(sm.ctx,{fetchImpl: (url,opts) =>
        url.includes('/bass/') ? Promise.reject(Error('isolated fault')) : fetch('/'+url,opts)});
    const partial=await damaged.load(pack);
    check(partial.readyRoles.length===7 && partial.invalidRoles[0]==='bass','fault isolation');
    result.isolation={stale:lagged.getDiagnostics().loaded,unaffected:partial.readyRoles.length};
    damaged.dispose();
    await lab.setLoudnessMatch(true);
    for (const scene of ['sanctuary','combat','boss_calm','boss_rage']) {
        const rms = result.scenes[scene] = {};
        await lab.selectScene(scene);
        for (const source of ['A','B','C']) {
            await lab.selectSampleSource(source);
            const before = lab.getDiagnostics();
            await lab.start();
            await wait(350);
            rms[source] = await listen(930);
            verify(rms[source]);
            const d = lab.getDiagnostics();
            if (source==='B') check(d.sampleHits>before.sampleHits && d.sampleFallbacks===before.sampleFallbacks &&
                d.activeOscillators===0 && d.sampleSources>0,'sample source '+scene);
            if (source==='C') check(d.synthHits>before.synthHits && d.activeOscillators>0,'synth source '+scene);
            if (source==='A') check(!music.stems.isStemActive(),'hidden stem');
            lab.stop();
            await wait(210);
        }
    }
    await lab.setLoudnessMatch(false);
    for (const role of Object.keys(status.byRole)) {
        result.solos[role]={};
        for (const engine of ['sample','synth']) {
            const started = await lab.auditionRole(role,{engine,velocity:100,dry:true});
            check(started.voiceSource===engine,role+' wrong backend');
            const rms = await listen(520);
            verify(rms);
            result.solos[role][engine] = rms;
            lab.stopAudition();
            await wait(135);
        }
    }
    await lab.auditionRole('choir',{phrase:true,engine:'sample'});
    await wait(350);
    lab.stopAudition();
    await lab.selectScene('combat');
    await lab.selectSampleSource('B');
    await lab.start();
    lab.setIntensityLevel(5);
    const generation = music.transport.generation;
    for (const source of ['C','B','X']) {
        await lab.selectSampleSource(source);
        await wait(900);
        check(music.transport.generation===generation,'transport restarted');
        if (source!=='X') check(music.getVoiceEngine()===(source==='B'?'sample':'synth'),'backend commit');
    }
    check(document.getElementById('samplePanel').hidden,'blind identity leaked');
    check(!document.querySelector('[data-action="reveal"]').hidden,'blind reveal missing');
    await lab.setBlindMode(false);
    await lab.selectSampleSource('B');
    await wait(950);
    lab.pauseVeil(true);
    const beat = music.transport.getPosition().beat;
    await wait(500);
    check(music.transport.getPosition().beat>beat,'stopped during Veil');
    lab.pauseVeil(false);
    lab.emitMusicEvent('roomClear');
    lab.emitMusicEvent('dropTrigger');
    await wait(750);
    const d=lab.getDiagnostics();
    Object.assign(result,{hits:d.sampleHits,fallbacks:d.sampleFallbacks,late:d.lateSlots,duplicates:d.duplicateSlots,
        peakBuffers:d.peakBuffers,peakNodes:d.peakNodes});
    check(!result.fallbacks && !result.late && !result.duplicates,JSON.stringify(result));
    lab.stop();
    await wait(350);
    result.scenarios = {};
    const progress = (name,data) => console.info('SM13 '+name+' '+JSON.stringify(data));
    const overlay = sm.ctx.createAnalyser();
    overlay.fftSize = analyser.fftSize;
    synth.mix.overlay.connect(overlay);
    result.overlay = {};
    music.setArrangement('auto');
    for (const scene of Object.keys(result.scenes)) {
        await lab.selectScene(scene);
        music.start();
        await wait(1400);
        const level = await listen(1000,overlay);
        check(music.stems.isStemActive() && synth.mix.profile.hybridSafe,scene+' missing Stem');
        check(synth.mix.overlay.gain.value>0,scene+' closed overlay');
        if (scene==='combat') {
            const status = music.getStatus();
            const value = synth.mix.overlay.gain.value;
            check(status.stems?.isStemActive && status.stems.activeScene==='combat' &&
                music.getMusicDiagnostics().profileId==='combat' && Math.abs(value-.035)<=.001,
                'combat takeover wait '+value);
            progress('combatWait',{value,rms:level});
        }
        verify(level);
        result.overlay[scene] = level;
        music.stop();
        await wait(420);
    }
    synth.mix.overlay.disconnect(overlay);
    progress('overlay',result.overlay);
    await lab.selectScene('combat');
    await lab.selectSampleSource('B');
    const levels = [], veils = [];
    const levelEvent = e => levels.push(e.detail.level);
    const veilEvent = e => veils.push({active:e.detail.active,beat:music.transport.getPosition().beat,
        cutoff:synth.mix.cutoff,generation:music.transport.generation});
    window.addEventListener('bgm:levelChanged',levelEvent);
    window.addEventListener('bgm:veilChanged',veilEvent);
    for (const key of ['S1','S2','S3','S4']) {
        const before = lab.getDiagnostics();
        const history = music.director.transitions.history;
        const seen = new Set(history);
        let core=0, misses=0;
        const seenProfiles = new Set();
        const off = music.subscribeTexture(event=>{
            if (event.type!=='bgm:note') return;
            seenProfiles.add(music.director.profile.id);
            if (event.priority>=85 || event.theme || event.critical) {
                core++;
                if (event.voiceSource!=='sample') misses++;
            }
        });
        const finished = await lab.runScenario(key);
        off();
        const after = lab.getDiagnostics();
        const transitions = history.filter(t=>!seen.has(t)).map(t=>t.id);
        const trace = result.scenarios[key] = {hits:after.sampleHits-before.sampleHits,core,misses,
            fallbacks:after.sampleFallbacks-before.sampleFallbacks,late:after.lateSlots,
            dup:after.duplicateSlots,transitions,profiles:[...seenProfiles]};
        progress(key,trace);
        check(finished.completed && trace.hits>0 && trace.fallbacks===0 && trace.late===0 &&
            trace.dup===0 && core>0 && misses===0, key+' '+JSON.stringify(trace));
        if (key==='S1') {
            check(levels.join(',')==='0,1,2,3,4,5,4,3,2,1,0','levels '+levels);
            trace.levels = levels.slice();
        } else if (key==='S2') {
            check(veils.length===12 && veils.every((v,i)=>v.active===(i%2===0) &&
                v.generation===veils[0].generation && (v.active ? v.cutoff===680 : v.cutoff===18000) &&
                (!i || v.beat>veils[i-1].beat)),JSON.stringify(veils));
            trace.cycles = veils.length/2;
        } else if (key==='S3') {
            check(transitions.includes('fx.roomClearTail') && transitions.includes('fx.dropTrigger'),'room/drop');
        } else {
            check(transitions.includes('fx.4barRiser') && transitions.includes('fx.dropTrigger'),'rage landing');
            for (const id of ['boss.crucible','boss.venom','boss.abyssRite']) check(seenProfiles.has(id),id);
        }
        lab.stop();
        await wait(300);
    }
    window.removeEventListener('bgm:levelChanged',levelEvent);
    window.removeEventListener('bgm:veilChanged',veilEvent);
    result.bosses = [];
    for (const [id,profile] of Object.entries(profiles)) {
        check(music.setBossProfile(id,{section:'calm'}),id);
        const hits = synth.voices.sampleHits;
        music.start();
        await wait(380);
        const p = music.director.profile;
        check(p.id===id && p.rootHz===profile.rootHz && synth.voices.sampleHits>hits,'profile '+id);
        if (profile.theme) {
            for (const field of ['motif','slots','instruments','formant','pedal','release']) {
                check(JSON.stringify(p.theme[field])===JSON.stringify(profile.theme[field]),id+' '+field);
            }
        }
        result.bosses.push(id);
        music.stop();
        await wait(100);
    }
    check(result.bosses.length===13 && synth.voices.fallbacks===0,'boss sample coverage');
    progress('profiles',result.bosses);
    // Warning effects and score themes are distinct even when both count 33 notes.
    result.warnings=[];
    for (const [scene,bpm,bars,expected] of [['combat',200,4,33],['sanctuary',96,8,53]]) {
        const engine = new synth.constructor(sm,{quality:'low',voiceEngine:'sample'});
        const player = new music.constructor(sm,engine,{initialMode:'hybrid'});
        try {
            await player.ready;
            const bank = await player.loadSamples(pack);
            check(bank.readyRoles.length===8 && !engine.voices.offline,'warning bank');
            player.setArrangement('layered');
            player.setSceneMode(scene);
            player.setIntensityLevel(5,{immediate:true});
            const events=[];
            player.subscribeTexture(e=>{
                if (e.type==='bgm:note' && e.critical) events.push(e);
            });
            player.start();
            player.setBpm(bpm);
            const {beat}=player.emitMusicEvent('bossWarning',{targetBossProfile:'boss.abyssRite',preRollBars:bars});
            const end=player.transport.timeAtBeat(beat);
            while (sm.ctx.currentTime<end+.5) await wait(25);
            const d=player.getMusicDiagnostics();
            const failed=events.filter(e=>!e.played || e.voiceSource!=='sample').map(e=>e.id);
            const row={scene,bpm,bars,events:events.length,notes:d.transitionNotes,hits:d.transitionHits,
                failed,drops:d.drops,fxDrops:d.transitionDrops,late:d.lateSlots,dup:d.duplicateSlots,
                peak:d.peakBuffers,nodes:d.peakNodes};
            progress('warning',row);
            check(events.length===expected && d.transitionNotes===expected && d.transitionHits===expected &&
                !failed.length && d.transitionDrops===0 && d.drops===0 && d.sampleFallbacks===0 &&
                d.lateSlots===0 && d.duplicateSlots===0 && d.peakBuffers<=28 && d.peakNodes<=180,JSON.stringify(row));
            result.warnings.push(row);
        } finally {
            await player.dispose();
            checkZero(player.getMusicDiagnostics());
        }
    }
    // Each real-time workload constructs its own production bank. Only the
    // device and output meter are shared; no decoded cache crosses a tier.
    result.tiers={};
    result.abyssLive={};
    const tiers = [['high',360,36],['medium',260,34],['low',180,28]];
    for (const [quality,nodeLimit,sourceLimit] of tiers)
        await pressure(quality,nodeLimit,sourceLimit,'boss.abyssRite');
    for (const [quality,nodeLimit,sourceLimit] of tiers) {
        result.tiers[quality] = {};
        for (const scene of ['boss_rage','boss_calm','combat','sanctuary']) {
            await pressure(quality,nodeLimit,sourceLimit,scene);
        }
    }
    async function pressure(quality,nodeLimit,sourceLimit,scene) {
        const engine = new synth.constructor(sm,{quality,voiceEngine:'sample'});
        const player = new music.constructor(sm,engine,{initialMode:'hybrid'});
        await player.ready;
        const bank = await player.loadSamples(pack);
        const cap = {high:72,medium:48,low:28}[quality]*2**20;
        check(engine.sampler!==synth.sampler && bank.maxDecodedBytes===cap && bank.pcmBytes<=cap &&
            bank.readyRoles.length===8 && !bank.failed,JSON.stringify(bank));
        player.setArrangement('layered');
        const abyss = scene==='boss.abyssRite';
        const seconds = abyss ? 4.2 : 28;
        if (abyss) {
            check(player.setBossProfile(scene,{section:'rage'}) && !engine.voices.offline,'live Abyss profile');
        } else {
            player.setSceneMode(scene.startsWith('boss')?'boss':scene);
            player.setRage(scene==='boss_rage');
        }
        player.setIntensityLevel(5,{immediate:true});
        const physical = new Set();
        const create = sm.ctx.createBufferSource;
        let peak=0, total=0, core=0, drops=0, otherDrops=0;
        const first = new Set();
        let themes=0, played=0, ticketPeak=0;
        sm.ctx.createBufferSource=function() {
            const node=create.call(this);
            physical.add(node);
            node.addEventListener('ended',()=>physical.delete(node),{once:true});
            peak=Math.max(peak,physical.size);
            return node;
        };
        player.subscribeTexture(e=>{
            if (e.type!=='bgm:note') return;
            total++;
            if (abyss) {
                const held=engine.voices.allocator.tickets.size;
                ticketPeak=Math.max(ticketPeak,held);
                check(held===physical.size,'live source/ticket mismatch '+e.id);
                if (e.theme) {
                    themes++;
                    if (e.played && e.voiceSource==='sample') {
                        played++;
                        if (e.startBeat<8) first.add(e.id);
                    }
                }
            }
            if (e.priority>=85 || e.theme || e.critical) {
                core++;
                if (e.voiceSource!=='sample') drops++;
            } else if (e.voiceSource!=='sample') otherDrops++;
        });
        try {
            player.start();
            const start=sm.ctx.currentTime;
            const power=await listen(seconds*1000);
            while (sm.ctx.currentTime-start<seconds) await wait(20);
            verify(power);
            const diag=player.getMusicDiagnostics();
            const {loaded,requested,evictions,pcmBytes,maxDecodedBytes} = diag.sampleBank;
            const tier={peak,nodes:diag.peakNodes,osc:diag.peakActiveOscillators,
                maxDecodedBytes,pcmBytes,loaded,requested,evictions,seconds:sm.ctx.currentTime-start,
                fallbacks:diag.sampleFallbacks,otherDrops,
                tickets:diag.sampleTickets,active:diag.sampleSources,core,drops,total,hits:diag.sampleHits,
                late:diag.lateSlots,dup:diag.duplicateSlots,rms:power};
            if (abyss) {
                result.abyssLive[quality]={...tier,first:first.size,themes,played,ticketPeak};
                progress('live '+quality,result.abyssLive[quality]);
                check(first.size===24 && played===themes && themes===33 && peak===ticketPeak &&
                    player.transport.getPosition().bpm===150 && player.director.profile.id===scene,
                    'Abyss '+JSON.stringify(result.abyssLive[quality]));
            } else {
                result.tiers[quality][scene]=tier;
                progress(quality+' '+scene,tier);
            }
            check(loaded===requested && evictions===0 && pcmBytes<=cap && maxDecodedBytes===cap &&
                total>core && otherDrops/(total-core)<={high:.005,medium:.02,low:.05}[quality],JSON.stringify(tier));
            check(peak>0 && peak<=sourceLimit && tier.nodes<=nodeLimit && tier.osc===0 &&
                tier.active===tier.tickets && tier.active===physical.size &&
                core>0 && drops===0 && (total-tier.hits)/(total-core)<={high:.005,medium:.02,low:.05}[quality] && !tier.late && !tier.dup && !diag.sampleFallbacks,JSON.stringify(tier));
        } finally {
            sm.ctx.createBufferSource=create;
            await player.dispose();
        }
        await wait(120);
        check(!physical.size,'physical source leak '+quality);
        checkZero(player.getMusicDiagnostics());
    }
    function checkZero(end) {
        for (const key of ['ownedNodes','connectedNodes','activeOscillators','activeBufferSources','activeVoiceGroups',
            'sampleSources','sampleTickets','pendingTimers','scheduledEvents','activeTransitions','pendingLoads'])
            check(end[key]===0,key+' leaked or missing: '+end[key]);
        for (const key of ['loaded','inFlight','pcmBytes']) check(end.sampleBank[key]===0,'bank '+key);
    }
    sm.bgmToneBus.disconnect(analyser);
    for (let i=0;i<3;i++) await lab.dispose();
    const end = lab.getDiagnostics();
    checkZero(end);
    for (const value of [undefined,NaN,-1]) {
        let caught = false;
        try { checkZero({...end,sampleTickets:value}); } catch { caught=true; }
        check(caught,'invalid release counter accepted');
    }
    result.dispose = 3;
    return result;
}
runProbe('browser',probe);
