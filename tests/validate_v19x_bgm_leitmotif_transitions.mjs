import assert from 'node:assert/strict';
import { boundRig, index, sha, pack } from './bgm_sample_fixture.mjs';
import { rig } from './bgm_node_rig.mjs';
import { readFileSync } from 'node:fs';
import { BgmTransport } from '../src/audio/bgm_transport.js';
import { BGM_PROFILES, BIOMES, resolveBgmProfile, resolveScoreContext } from '../src/audio/bgm_profiles.js';
import { LEAD_TIMBRE_PRESETS, arrangeLead, LEITMOTIF_RANGES, DRUM_KEYS, gateLimit, getSharedHarmony, planLeitmotifBar,
    planBossCountermotif, validateScoreNote } from '../src/audio/bgm_leitmotif.js';

const tiers = ['high','medium','low'];
const scenes = Object.keys(BGM_PROFILES);
const pairs = scenes.flatMap(a=>scenes.filter(b=>b!==a).map(b=>[a,b]));
const expected = [
    [62,63,62,57],[57,58,57,62],[67,69,67,65],[64,62,61,57],
    [62,63,62,57],[65,67,65,62],[67,65,64,62],[64,67,58,61],
    [62,61,62,67],[67,65,63,58],[58,62,67,69],[67,62,61,57],
    [62,63,62,57],[63,65,67,58],[58,61,64,61],[62,57,61,62],
];
function reject(name,fn) {
    assert.throws(fn,assert.AssertionError);
    console.log('FAIL (expected)',name);
}
function verifyLead(n,bar) {
    assert.equal(n.barInPhrase,bar+1);
    assert.equal(n.midi-n.octaveShift,expected[bar][n.motifIndex]);
    assert.equal(n.structuralMidi,expected[bar][n.motifIndex]);
}
function verifyHarmony(h,next) {
    if (h.id.startsWith('D')) assert(!h.tones.some(m=>m%12===6));
    assert(h.pivot.length>0,'missing common tone');
    for (const m of h.pivot) assert([h,next].every(c=>c.tones.some(t=>t%12===m%12)));
}

function checkScore(bank) {
    let checked=0,pivots=0,main=0;
    const counts=scenes.map(()=>({cell:0,inversion:0}));
    const check = n => {
        const result = validateScoreNote(n,bank);
        assert(result.ok,JSON.stringify([n,result]));
        checked++;
    };
    for (let bar=0;bar<16;bar++) {
        const h = getSharedHarmony(bar,8);
        verifyHarmony(h,getSharedHarmony(bar+1));
        pivots+=h.pivot.length;
        check({role:'bass',midi:h.bass,articulation:'legato'});
        for (const slot of [4,12].includes(bar+1)?[0,8]:[0]) {
            for (const midi of getSharedHarmony(bar,slot).tones) {
                check({role:'strings',midi,articulation:'legato'});
                check({role:'choir',midi,articulation:'organ'});
            }
        }
        for (const [,to] of pairs) {
            for (const midi of h.pivot) check({midi,role:'strings',articulation:'legato'});
            for (const midi of h.pickup) check({midi,role:to.startsWith('boss')?'brass':'pluck'});
        }
        for (const scene of scenes) {
            const plan = planLeitmotifBar({scene,absoluteBar:bar,level:5});
            assert.equal(plan.structuralNotes.length,scene==='boss_rage' && (bar+1)%4 ? 8 : 4);
            const pitches=plan.structuralNotes.filter(n=>n.motifCycle===0).map(n=>n.midi-n.octaveShift);
            assert.deepEqual(pitches,expected[bar]);
            const profile=counts[scenes.indexOf(scene)];
            if (pitches.join()==='62,63,62,57') profile.cell++;
            if (pitches.join()==='62,61,62,67') profile.inversion++;
            for (const n of plan.structuralNotes) {
                verifyLead(n,bar);
                main++;
            }
            plan.doublings.forEach(check);
            for (const n of plan.notesBySlot.flat()) {
                assert(validateScoreNote(n,bank).ok);
                if (n.motifLead) check(n);
            }
        }
    }
    for (const bossId of Object.keys(BIOMES)) for (const absoluteBar of [0,1]) {
        const profile = resolveBgmProfile('boss',{bossId});
        planBossCountermotif({profile,absoluteBar,level:5}).forEach(check);
    }
    assert.deepEqual([pivots,main,checked],[26,304,1400]);
    for (const count of counts) assert(count.cell>=3 && count.inversion>=1);
    const first = planLeitmotifBar({absoluteBar:0,scene:'combat',level:1}).structuralNotes[1];
    reject('E natural',()=>verifyLead({...first,midi:64},0));
    reject('phase reset',()=>verifyLead(first,1));
    reject('D major',()=>verifyHarmony({...getSharedHarmony(0),tones:[50,54,57]},getSharedHarmony(1)));
    reject('implicit cello fold',()=>check({role:'cello',midi:67}));
    console.log('TR02 score PASS: 4x64 + %d repetitions, cell=%d inversion=%d pivot=16/16 tones=%d D major=0',
        main-4*64,Math.min(...counts.map(c=>c.cell)),Math.min(...counts.map(c=>c.inversion)),pivots);
}

function checkZones(bank) {
    const ids = new Set();
    const arts = {bass:['sustain','spiccato'],cello:['sustain','spiccato'],strings:['sustain','spiccato'],
        brass:['sustain','staccato'],pluck:['pluck'],choir:['organ','vowel'],bell:['hand','tubular']};
    let count=0;
    function check(role,midi,articulation,gateSec,releaseSec,variant) {
        const note = {role,midi,articulation,releaseSec,variant};
        const z = bank.inspectVoiceZone(role,midi,articulation,{note,gateSec,durationSec:gateSec});
        assert(z.valid && z.resident && z.articulation===articulation,JSON.stringify([note,z]));
        ids.add(z.zoneId);
        count++;
    }
    for (const [role,kinds] of Object.entries(arts)) for (const kind of kinds) {
        const [low,high] = LEITMOTIF_RANGES[role];
        for (let m=low;m<=high;m++) {
            if ((kind==='vowel' && m>59) || (kind==='tubular' && m>78) || (kind==='hand' && m<79)) continue;
            const limit = Math.min(2,gateLimit({role,articulation:kind}));
            for (const duration of [.05,limit]) for (const release of [undefined,
                {strings:.12,pluck:.12,bell:.56,brass:.16}[role] ?? .15])
                check(role,m,kind,duration,release);
        }
    }
    for (const [kind,key] of Object.entries(DRUM_KEYS)) for (const v of [1,2])
        for (const duration of [.05,.24]) for (const release of [undefined,.13]) check('perc',key,kind,duration,release,v);
    assert.equal(count,289*4);
    assert.equal(ids.size,102);
    reject('overlong short bow',()=>check('strings',62,'spiccato',10,.5));
    return count;
}
for (const zone of index.zones) assert.equal(zone.sha256,sha(readFileSync(zone.url)));
assert.equal(new Set(index.zones.map(z=>z.id)).size,124);
let conditions=0;
for (const tier of tiers) {
    const r=await boundRig(tier);
    if (tier==='high') checkScore(r.synth.sampler);
    conditions+=checkZones(r.synth.sampler);
    await r.cleanup();
}
console.log('TR04 preflight PASS: identity=124 static=1400 keys=289 conditions='+conditions);

const maxima = {step:0,second:0,slope:0,jump:0,roundtrip:0,tick:0};
function checkTempo(t,end,target) {
    let previous, before, lastTime=-Infinity;
    for (let b=0;b<=end+.5;b+=.25) {
        const bpm=t.tempoAtBeat(b), time=t.timeAtBeat(b);
        assert(time>lastTime);
        lastTime=time;
        const tick=t.getPosition(time+.025).bpm;
        const values = {step:b ? Math.abs(bpm-previous):0,second:b>=.5?Math.abs(bpm-2*previous+before):0,
            slope:Math.abs(t.slopeAtBeat(b)),jump:b?Math.abs(t.tempoAtBeat(b-1e-10)-bpm):0,
            roundtrip:Math.max(Math.abs(t.beatAtTime(time)-b),Math.abs(t.timeAtBeat(t.beatAtTime(time+.025))-time-.025)),
            tick:Math.abs(tick-bpm)};
        const limits={step:2.36,second:.31,slope:9.43,jump:1e-7,roundtrip:1e-8,tick:.57};
        for (const [k,v] of Object.entries(values)) {
            assert(v<=limits[k],k+' '+v+' @'+b);
            maxima[k]=Math.max(maxima[k],v);
        }
        before=previous;
        previous=bpm;
    }
    assert(Math.abs(t.tempoAtBeat(end)-target)<1e-7);
}
function verifyTempo() {
    const map = bpm=>new BgmTransport({currentTime:0},{bpm});
    let turns=0;
    for (const [a,b] of pairs) {
        const from=BGM_PROFILES[a].bpm,to=BGM_PROFILES[b].bpm;
        const t=map(from);
        const plan=t.retargetTempo(to,{startBeat:1});
        assert(Math.abs(t.durationBetweenBeats(1,plan.endBeat)-60*(plan.endBeat-1)/Math.sqrt(from*to))<1e-9);
        checkTempo(t,plan.endBeat,to);
        for (let beat=1.25;beat<plan.endBeat;beat+=.25) for (const scene of scenes) {
            const u=map(from), target=BGM_PROFILES[scene].bpm;
            u.retargetTempo(to,{startBeat:1});
            const v=u.slopeAtBeat(beat);
            const redirect=u.retargetTempo(target,{startBeat:beat});
            assert(Math.abs(u.slopeAtBeat(beat)-v)<1e-7);
            checkTempo(u,redirect.endBeat,target);
            turns++;
        }
    }
    assert.equal(turns,1104);
    const step=map(96);
    step.setTempoAtBeat(144,1);
    reject('tempo jump',()=>checkTempo(step,1,144));
    const stairs=map(96);
    stairs.glideTempo(144,8);
    reject('tempo staircase',()=>checkTempo(stairs,8,144));
    console.log('TR01 PASS directions=12 redirects='+turns, maxima);
}
verifyTempo();

// Exercise the actual planner in every incoming bar, including the pickup into bar 1.
function planMatrix(r) {
    const {director,transport,synth}=r;
    const bridge=director.bridge;
    let count=0;
    for (const [from,to] of pairs) for (let bar=0;bar<16;bar++) for (let level=0;level<=5;level++) {
        const old=director.setScene(from);
        director.setIntensityLevel(level,{immediate:true});
        transport.setTempoAtBeat(old.bpm,0);
        transport.start({manual:true,startBeat:bar*4});
        const handle=bridge.request({scene:to,level});
        assert(handle.accepted && handle.landingBeat===4*(bar+1));
        const source=director.planner.planBar({absoluteBar:bar,profile:old,level});
        const warm=bridge.prepareBar(bar,source).notesBySlot.flat();
        const arrivals=planLeitmotifBar({absoluteBar:bar+1,scene:to,level});
        for (const n of [...warm,...arrivals.notesBySlot.flat()]) {
            const gateSec=Math.min(gateLimit(n),transport.durationBetweenBeats(n.startBeat,n.startBeat+n.durationBeats));
            const z=synth.sampler.inspectVoiceZone(n.role,n.midi,n.articulation,{note:n,gateSec,durationSec:gateSec});
            assert(z.valid && z.resident,JSON.stringify([from,to,bar,n,z]));
            if (n.motifLead) verifyLead(n,n.startBeat<handle.landingBeat?bar:(bar+1)%16);
        }
        assert(warm.some(n=>n.pivot || n.textureId==='pivot'));
        assert(warm.some(n=>n.textureId==='pickup'));
        handle.cancel();
        transport.stop();
        count++;
    }
    return count;
}

const peaks=tiers.map(()=>({nodes:0,buffers:0,osc:0,regular:0,fx:0,rooms:0}));
function physical(r,i) {
    const d=r.music.getMusicDiagnostics();
    const charged=[...r.synth.voices.allocator.tickets];
    const nodes=r.ctx.live.size-r.base.size;
    const buffers=[...r.ctx.sources].filter(n=>n.kind==='BufferSource').length;
    const osc=r.ctx.sources.size-buffers;
    assert.equal(buffers,d.activeBufferSources);
    assert.equal(osc,d.activeOscillators);
    assert.equal(nodes,d.ownedNodes);
    const sample={nodes,buffers,osc,regular:charged.filter(t=>t.bucket==='sample').length,
        fx:charged.filter(t=>t.bucket==='transition').length,
        // Scene IRs only. The independent MP3 and SFX sends are not scene rooms.
        rooms:[...r.ctx.live].filter(n=>n.kind==='Convolver' && r.synth.mix.nodes.has(n)).length};
    const cap={nodes:[360,260,180][i],buffers:[36,34,28][i],osc:[84,64,44][i],regular:[26,24,18][i],fx:6,rooms:2};
    for (const [k,v] of Object.entries(sample)) {
        assert(v<=cap[k],k+' '+v);
        peaks[i][k]=Math.max(peaks[i][k],v);
    }
    assert.equal(osc,0);
    assert(r.synth.sampler.pcmBytes<=[72,48,28][i]*2**20);
    assert(d.peakNodes<=cap.nodes && d.peakBuffers<=cap.buffers);
}
function advance(r,i,sec) {
    const end=r.ctx.currentTime+sec;
    while (r.ctx.currentTime<end) {
        r.advance(Math.min(.025,end-r.ctx.currentTime));
        physical(r,i);
    }
}
function open(r,scene,level=5) {
    const m=r.music;
    m.setArrangement('layered');
    assert(m.setScoreMode('leitmotif'));
    m.requestMusicalScene({scene,level});
    m.start();
    assert.equal(r.director.profile.scene,scene);
}
function watch(r) {
    const events=[];
    r.music.subscribeTexture(e=>{
        if (e.type!=='bgm:note') return;
        events.push(e);
        if (!e.played) return;
        assert.equal(e.voiceSource,'sample');
        assert(e.zoneId && !e.fallbackReason);
        if (e.motifLead) {
            const bar=Math.floor(e.startBeat/4)%16;
            verifyLead(e,bar);
            const zone=index.zones.find(z=>z.id===e.zoneId);
            const voice=[...r.synth.voices.active].find(v=>v.id===(e.sharedVoiceId ?? e.id));
            const source=voice.nodes[0];
            const sounding=zone.rootMidi+12*Math.log2(source.playbackRate.value)-zone.tuneCents/100;
            assert(Math.abs(sounding-e.octaveShift-expected[bar][e.motifIndex])<1e-6,'actual pitch '+e.id);
            assert(source.loop || source.startAt+source.buffer.duration/source.playbackRate.value>=voice.stopAt);
        }
    });
    return events;
}

async function exercise(tier,i) {
    const matrix=await boundRig(tier);
    matrix.music.setScoreMode('leitmotif');
    const count=planMatrix(matrix);
    await matrix.cleanup();
    let total=0,extra=0,refused=0;
    for (const scene of scenes) {
        const r=await boundRig(tier);
        const notes=watch(r);
        open(r,scene);
        advance(r,i,64*60/BGM_PROFILES[scene].bpm-.1);
        const leads=notes.filter(n=>n.played && n.motifLead);
        assert.equal(leads.length,scene==='boss_rage'?112:64);
        assert.equal(leads.filter(n=>n.motifCycle===0).map(n=>n.structuralMidi).join(),expected.flat().join());
        assert.equal(notes.filter(n=>n.role==='perc' && scene==='sanctuary' && n.part==='kick').length,0);
        if (i===0 && scene==='combat') {
            const extra=r.ctx.createBufferSource();
            extra.start(r.ctx.currentTime);
            reject('uncharged source',()=>physical(r,i));
            extra.stop();
            r.ctx.advance(r.ctx.currentTime+.001);
        }
        for (const [,to] of pairs.filter(([s])=>s===scene)) {
            for (const dest of [to,scene]) {
                const handle=r.music.requestMusicalScene({scene:dest,level:5});
                assert(handle.accepted);
                advance(r,i,r.transport.timeAtBeat(Math.max(handle.mixEndBeat,handle.tempoEndBeat)+.25)-r.ctx.currentTime);
                assert.equal((await handle.finished).status,'completed');
                assert.equal(r.director.profile.scene,dest);
            }
        }
        if (scene==='combat') {
            r.music.emitMusicEvent('bossWarning',{targetBossProfile:'boss.abyssRite'});
            advance(r,i,22);
            assert.equal(r.director.transitionHits,33);
        }
        assert.equal(r.director.drops,0,JSON.stringify(notes.filter(n=>!n.played).map(n=>n.id)));
        assert.equal(r.transport.lateSlots+r.transport.duplicateSlots,0);
        total+=notes.length;
        extra+=notes.filter(n=>!n.theme && !n.critical && n.priority<85).length;
        refused+=notes.filter(n=>!n.played).length;
        await r.cleanup();
    }
    console.log('TR04/TR06',tier,{count,total,extra,refused,...peaks[i]});
    assert(refused/extra<=[.005,.02,.05][i]);
    return count;
}
let planned=0;
for (const [i,tier] of tiers.entries()) planned+=await exercise(tier,i);
assert.equal(planned,3456);
console.log('TR04/TR06 PASS plans='+planned);

async function leadMatrix(tier,i) {
    const r=await boundRig(tier);
    const {music,synth,transport,ctx}=r;
    const {depth}=synth.mix;
    const initial=synth.voices._usage(0).nodes;
    const notes=watch(r);
    const roles={harpsichord_bell:'pluck',glass_bell:'bell',organ_choir:'choir',warm_cello:'cello',dark_brass:'brass'};
    const defaults=music.getLeadFx();
    assert.deepEqual(defaults,{reverb:.65,delay:.42});
    assert.deepEqual(music.setLeadFx({reverb:-1,delay:2}),{reverb:0,delay:1.5});
    assert.deepEqual(music.setLeadFx({reverb:NaN,delay:Infinity}),{reverb:0,delay:1.5});
    assert.deepEqual(music.setLeadFx({delay:0}),{reverb:0,delay:0});
    music.setLeadFx(defaults);
    assert.equal(music.setLeadTimbre('constructor'),false);
    assert.equal(music.getLeadTimbre(),'relay');
    assert.equal(synth.voices._usage(0).nodes,initial);
    music.setArrangement('layered');
    music.setScoreMode('leitmotif');
    assert.equal(synth.voices._usage(0).nodes,initial+2);
    const ir=synth.bgmReverb.buffer;
    for (const side of [0,1]) {
        const first=ir.getChannelData(side).findIndex(x=>x!==0);
        assert.equal(first,Math.floor(ctx.sampleRate*.016),'cathedral pre-delay');
    }
    for (const on of [true,false]) {
        music.pauseVeil(on);
        assert.equal(depth.leadReverb.gain.value,on?0:defaults.reverb);
        assert.equal(depth.leadDelay.gain.value,on?0:defaults.delay);
    }
    let leads=0,checks=0;
    assert.equal(Object.keys(LEAD_TIMBRE_PRESETS).length,6);
    for (const preset of Object.keys(LEAD_TIMBRE_PRESETS)) for (const scene of scenes) {
        assert(music.setLeadTimbre(preset));
        assert.equal(music.getTransitionDiagnostics().leadTimbre,preset);
        for (let bar=0;bar<16;bar++) {
            const plan=planLeitmotifBar({scene,absoluteBar:bar,level:5});
            for (const lane of plan.notesBySlot) for (const n of arrangeLead(lane,preset,scene)) {
                if (!n.motifLead && !n.leadChime) continue;
                const durationSec=Math.min(gateLimit(n),n.durationBeats*60/96);
                const checked=validateScoreNote({...n,durationSec},synth.sampler);
                assert(checked.ok,JSON.stringify({preset,scene,n,checked}));
                checks++;
            }
        }
        notes.length=0;
        music.requestMusicalScene({scene,level:5});
        music.start();
        advance(r,i,transport.timeAtBeat(64)-ctx.currentTime-.14);
        const main=notes.filter(n=>n.motifLead);
        assert.deepEqual(main.filter(n=>!n.motifCycle).map(n=>n.structuralMidi),expected.flat());
        assert(main.every(n=>n.played && (!roles[preset] || n.role===roles[preset])));
        assert(main.every(n=>n.voiceSource==='sample' && n.zoneId && n.performedMidi===n.midi &&
            n.midi===n.structuralMidi+n.octaveShift && n.octaveShift%12===0));
        if (preset==='organ_choir') assert(main.every(n=>n.zoneId.startsWith(n.midi<60?'choir_vowel':'choir_organ')));
        if (preset==='harpsichord_bell') assert(notes.some(n=>n.leadChime && n.played && n.role==='bell'));
        assert.equal(notes.filter(n=>!n.played || n.fallbackReason || n.scoreFailure).length,0);
        leads+=main.length;
        music.stop();
        r.advance(.5);
    }
    assert.equal(leads,6*304);
    const d=music.getMusicDiagnostics();
    console.log('T14a',tier,{checks,leads,coreDrops:r.director.drops,peak:d.peakNodes,buffers:d.peakBuffers});
    assert.equal(r.director.drops+d.sampleFallbacks,0);
    await r.cleanup();
    assert(!depth.leadReverb && !depth.leadDelay);
}

for (const [i,tier] of tiers.entries()) await leadMatrix(tier,i);
{
    const r=await boundRig('low');
    const {music,synth,ctx,base}=r;
    open(r,'sanctuary',0);
    const play=(i,critical)=>synth.voices.scheduleNote(
        {role:'strings',midi:60,priority:90,critical,id:'lead-room'+i},{when:.1,durationSec:1});
    // start() has already bound the first chord; fill the remaining lanes.
    for (let i=ctx.sources.size;i<22;i++) assert(play(i,false));
    assert.equal(ctx.sources.size,22);
    for (let i=22;i<28;i++) assert(play(i,true));
    physical(r,2);
    const before=ctx.live.size-base.size;
    synth.mix.setScene(BGM_PROFILES.combat,.1);
    physical(r,2);
    const d=music.getMusicDiagnostics();
    assert.equal(d.activeBufferSources,28);
    assert.equal(d.ownedNodes,before+2);
    assert.equal(d.ownedNodes,d.peakNodes);
    console.log('T14a Low 22+6 FX room',before,'->',d.ownedNodes,'peak',d.peakNodes);
    await r.cleanup();
}

async function verifyInterruptions() {
    const r=await boundRig('high');
    const {music,transport,director,ctx}=r;
    open(r,'sanctuary',3);
    const all=watch(r);
    const landings=[];
    music.subscribeTransition(e=>{if(e.type==='bgm:transitionLanded') landings.push(e);});
    let seed=17,worst=0,promises=0;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
    function verifyLanding(last,arrivals) {
        assert.equal(arrivals.length,1);
        assert.equal(arrivals[0].generation,last.generation);
        assert.equal(arrivals[0].beat,last.landingBeat);
    }
    for (let group=0;group<100;group++) {
        const origin=scenes.indexOf(director.profile.scene);
        const requests=[];
        const begin=ctx.currentTime;
        landings.length=0;
        if (group%11===0) music.pauseVeil(true);
        if (group%7===0) music.emitMusicEvent('fx.dropTrigger');
        let previous=0;
        for (let i=0;i<4;i++) {
            const delta=group<50?[1,3,1,2][i]:1+Math.floor(random()*3);
            const offset=delta===previous?delta%3+1:delta;
            previous=offset;
            const scene=scenes[(origin+offset)%4];
            const h=music.requestMusicalScene({scene,level:3});
            assert(h.accepted && h.generation>0);
            requests.push(h);
            if (i===1 && group%10===0) {
                ctx.state='suspended';
                const slot=transport.nextSlot;
                transport.pump();
                assert.equal(slot,transport.nextSlot);
                ctx.state='running';
            }
            if (i<3) advance(r,0,group<50 ? .21 : .1+.2*random());
        }
        assert(ctx.currentTime-begin<1);
        if (group%11===0) music.pauseVeil(false);
        const start=transport.getPosition().beat;
        const last=requests.at(-1);
        assert(last.landingBeat>start);
        while (director.bridge.intent && transport.getPosition().beat-start<=16) advance(r,0,.025);
        const length=transport.getPosition().beat-start;
        worst=Math.max(worst,length);
        assert(length<=16 && !director.bridge.intent,'settle '+length);
        verifyLanding(last,landings);
        if (!group) reject('stale generation',()=>verifyLanding(last,[{...landings[0],generation:requests[0].generation}]));
        const expectedScene=scenes[(origin+previous)%4];
        assert.equal(director.profile.scene,expectedScene);
        assert.equal(transport.getPosition().bpm,BGM_PROFILES[expectedScene].bpm);
        assert.equal(transport.queue.size,0);
        const result=await Promise.all(requests.map(h=>h.finished));
        assert.deepEqual(result.map(p=>p.status),['superseded','superseded','superseded','completed']);
        promises+=result.length;
    }
    assert.equal(transport.lateSlots+transport.duplicateSlots,0);
    assert.equal(director.drops,0);
    assert(all.some(n=>n.textureId==='pickup' && n.played));
    assert(all.some(n=>n.motifLead && n.barInPhrase===16));
    const final=music.requestMusicalScene({scene:director.profile.scene==='combat'?'boss_calm':'combat'});
    await r.cleanup();
    assert.equal((await final.finished).status,'disposed');
    console.log('TR05 PASS groups=100 fixed=50 random=50 promises='+promises+
        ' stale=0 duplicate=0 late=0 leaks=0 maxBeats='+worst.toFixed(4));
}
await verifyInterruptions();

async function verifyModes() {
    const locked=rig();
    await locked.music.loadManifest(pack,{samples:false});
    locked.music.setScoreMode('leitmotif');
    locked.music.start();
    for (const scene of ['combat','boss','sanctuary']) {
        locked.music.setSceneMode(scene);
        locked.advance(4);
        assert.equal(locked.music.getTransitionState().mode,'stemLocked');
        assert.equal(locked.music.stems.activeVoice.source.playbackRate.value,1);
        assert(!locked.transport.getTempoSegments().some(s=>s.curve));
    }
    await locked.cleanup();

    const r=await boundRig('high');
    const {music,synth,director}=r;
    const bank=synth.sampler;
    open(r,'sanctuary');
    assert(!music.setScoreMode('leitmotif',{modulationSemis:2}));
    assert.equal((await music.requestMusicalScene({scene:'combat',modulationSemis:2}).finished).status,'blocked');
    bank.failed.add('brass');
    const blocked=music.requestMusicalScene('boss_calm');
    assert(!blocked.accepted);
    assert.equal((await blocked.finished).status,'blocked');
    assert.equal(director.profile.scene,'sanctuary');
    bank.failed.clear();
    // An older pending load finishes after a newer musical intent.
    const missing=[...bank.cache].filter(([id])=>id.startsWith('brass_'));
    assert(missing.length);
    for (const [id] of missing) bank.cache.delete(id);
    const delayed=Promise.withResolvers();
    bank.binding.pending=delayed.promise;
    const stale=music.requestMusicalScene('boss_rage');
    assert.equal(stale.landingBeat,undefined);
    const current=music.requestMusicalScene('combat');
    for (const [id,entry] of missing) bank.cache.set(id,entry);
    bank.binding.pending=null;
    delayed.resolve();
    await delayed.promise;
    advance(r,0,9);
    assert.equal((await stale.finished).status,'superseded');
    assert.equal((await current.finished).status,'completed');
    assert.equal(director.profile.scene,'combat');
    assert.equal(synth.voices.fallbacks,0);
    await r.cleanup();

    const synthOnly=rig();
    synthOnly.music.setVoiceEngine('synth');
    open(synthOnly,'sanctuary');
    const h=synthOnly.music.requestMusicalScene('boss_rage');
    synthOnly.advance(12);
    assert.equal((await h.finished).status,'completed');
    assert(synthOnly.synth.voices.peakOsc>0);
    assert.equal(synthOnly.director.drops,0);
    assert(synthOnly.music.setScoreMode('leitmotif',{transitionMode:'barCut'}));
    const cut=synthOnly.music.requestMusicalScene('combat');
    assert.equal(cut.tempoEndBeat,cut.landingBeat);
    synthOnly.advance(4);
    assert.equal((await cut.finished).status,'completed');
    await synthOnly.cleanup();
    console.log('TR05 PASS stemLocked rate=1; synth, barCut, blocked sample, stale decode, modulation lock');
}

// Observe physical sources while the graph is connected, not just score events.
function traceLeads(r) {
    const leads=[], themes=[], duplicates=[];
    const attacks=new Map();
    const depth=r.synth.mix.depth;
    r.music.subscribeTexture(n=>{
        if (n.type!=='bgm:note' || !n.played) return;
        const voice=[...r.synth.voices.active].find(v=>v.id===(n.sharedVoiceId ?? n.id));
        const source=voice?.nodes.find(node=>node.kind==='BufferSource');
        if (!source) return;
        const key=[n.role,n.midi,source.startAt].join('/');
        if (attacks.has(key) && attacks.get(key)!==source) duplicates.push(key);
        attacks.set(key,source);
        if (n.theme) themes.push(n);
        if (!n.motifLead) return;
        const reachable=new Set([source]);
        for (const node of reachable) for (const next of node.edges ?? []) reachable.add(next);
        const owner=themes.find(t=>t.id===n.sharedVoiceId);
        const stop=n.when+Math.max(n.duration,owner?.duration ?? 0)+Math.max(n.releaseSec,owner?.releaseSec ?? 0);
        leads.push({id:n.id,beat:n.startBeat,zone:n.zoneId,stop,end:source.end,
            covered:source.end>=stop-.001 && (source.loop || source.startAt+source.buffer.duration/source.playbackRate.value>=source.end),
            taps:[reachable.has(depth.leadReverb),reachable.has(depth.leadDelay)],
            formant:!n.sharedVoiceId || !!owner && voice.nodes.some(node=>
                node.type==='peaking' && node.frequency.value===r.director.profile.theme.formant)});
    });
    return {leads,themes,duplicates};
}

async function verifyLeadUnisons() {
    for (const preset of ['warm_cello','relay']) {
        const r=await boundRig('low');
        const {music,transport,director}=r;
        music.setArrangement('layered');
        music.setScoreMode('leitmotif');
        music.setLeadTimbre(preset);
        music.setLeadFx({reverb:1.5,delay:1.5});
        const {leads,themes,duplicates}=traceLeads(r);
        music.requestMusicalScene({scene:'boss_calm',bossId:'boss.crucible',level:5});
        music.start();
        advance(r,2,transport.timeAtBeat(64)-.14);
        const missing=leads.filter(n=>!n.covered);
        const dim=leads.filter(n=>!n.taps.every(Boolean));
        const result={hits:leads.length,theme:themes.length,missing:missing.length,dim:dim.length,
            drops:director.drops,duplicates:duplicates.length};
        console.log('T14c unison',preset,JSON.stringify(result),JSON.stringify(dim[0] ?? leads[0]));
        await r.cleanup();
        assert.deepEqual(result,{hits:64,theme:128,missing:0,dim:0,drops:0,duplicates:0});
        assert(leads.every(n=>n.formant && n.zone));
    }
}

async function verifyRevoicedLanding() {
    for (const preset of Object.keys(LEAD_TIMBRE_PRESETS)) {
        const r=await boundRig('low');
        r.music.setLeadTimbre(preset);
        const {leads,duplicates}=traceLeads(r);
        open(r,'combat',3);
        r.advance(.2);
        const handle=r.music.requestMusicalScene({scene:'sanctuary',level:1});
        assert.equal(handle.landingBeat,4);
        advance(r,2,r.transport.timeAtBeat(12)-r.ctx.currentTime);
        const arrival=leads.find(n=>n.beat===4);
        console.log('T14c landing',preset,arrival?.zone,'duplicates',JSON.stringify(duplicates));
        await r.cleanup();
        assert(arrival && arrival.covered && arrival.taps.every(Boolean));
        if (preset==='harpsichord_bell') assert.equal(arrival.zone,'pluck_pluck_056_v1');
        assert.deepEqual(duplicates,[]);
    }
}

async function verifyCutDelay() {
    const r=await boundRig('low');
    const {music,transport,synth,ctx}=r;
    open(r,'sanctuary',1);
    music.setScoreMode('leitmotif',{transitionMode:'barCut'});
    const taps=[synth._delayA,synth._delayB,synth._delayRepeat].map(n=>n.delayTime);
    for (const scene of ['combat','boss_calm','boss_rage','sanctuary']) {
        const h=music.requestMusicalScene({scene,level:1});
        const at=transport.timeAtBeat(h.landingBeat);
        if (scene==='boss_calm') for (const tap of taps) tap.setTargetAtTime(.123,at+.5,.06);
        r.advance(at-ctx.currentTime+.2);
        const bpm=BGM_PROFILES[scene].bpm;
        const values=taps.map(p=>p.value);
        console.log('T14c barCut',scene,bpm,values.map(x=>(x*1000).toFixed(3)).join('/'),'ms');
        assert.equal(r.director.profile.scene,scene);
        taps.forEach((tap,i)=>{
            assert(Math.abs(tap.value-[30,45,75][i]/bpm)<1e-4);
            assert(Math.abs(tap.events.at(-1)[1]-at)<1e-6);
        });
    }
    await r.cleanup();
}

async function verifyCutSends() {
    for (const action of ['dry','veil']) {
        const r=await boundRig('low');
        const {music,transport,synth,ctx}=r;
        open(r,'sanctuary',1);
        music.setScoreMode('leitmotif',{transitionMode:'barCut'});
        const h=music.requestMusicalScene('combat');
        const at=transport.timeAtBeat(h.landingBeat);
        r.advance(at-ctx.currentTime-.060);
        assert.equal(r.director.profile.scene,'combat','landing must already be scheduled');
        const callTime=ctx.currentTime;
        if (action==='dry') music.setLeadFx({reverb:0,delay:0});
        else music.pauseVeil(true);
        r.advance(.3);
        const depth=synth.mix.depth;
        const params=[depth.leadReverb.gain,depth.leadDelay.gain];
        if (action==='veil') params.push(depth.echo.gain);
        const timeline=params.map(p=>p.events.filter(([,time])=>time>=callTime));
        console.log('T14c automation',action,'call',callTime,'landing',at,JSON.stringify(timeline));
        await r.cleanup();
        for (const events of timeline) assert(events.length && events.every(([target])=>target===0));
    }
}

async function verifyThemes() {
    for (const [bossId,count,release] of [
        ['boss.crucible',16,.24],['boss.venom',8,.12],['boss.abyssRite',24,.56],
    ]) {
        const r=await boundRig('low');
        const notes=watch(r);
        r.music.setArrangement('layered');
        r.music.setScoreMode('leitmotif');
        r.music.requestMusicalScene({scene:'boss_rage',bossId,level:5});
        r.music.start();
        advance(r,2,3.21);
        const played=notes.filter(n=>n.played);
        const theme=played.filter(n=>n.theme);
        assert.equal(theme.length,count);
        assert.equal(played.filter(n=>n.motifLead).length,16);
        assert(theme.every(n=>n.releaseSec===release));
        assert.equal(r.director.profile.bpm,144);
        assert.equal(r.director.drops,0);
        console.log('TR04',bossId,'Rage theme',theme.length,'release',release,'global=16',peaks[2]);
        await r.cleanup();
    }
}
function verifySynthRun(result,i) {
    const {scene,bossId,tier,first,expectedCount,theme,coreMiss,played,other,miss,peak} = result;
    assert.equal(first,expectedCount,bossId+' '+tier+' opening theme');
    assert.equal(theme,8*expectedCount);
    assert.equal(result.leads,scene==='boss_rage'?112:64);
    assert.equal(result.drops,0);
    assert.equal(coreMiss,0,'lost core or theme');
    assert(played>0 && other>0 && miss/other<=[.005,.02,.05][i],JSON.stringify(result));
    assert(peak.osc>0 && peak.osc<=[60,39,24][i] && peak.nodes<=[344,247,174][i] &&
        peak.buffers<=[10,6,4][i],'synth limits '+JSON.stringify(peak));
}

async function synthPressure() {
    const runs=[];
    for (const [i,tier] of tiers.entries()) for (const [bossId,expectedCount,scene='boss_rage'] of [
        ['boss.crucible',16],['boss.venom',8],['boss.abyssRite',24],['boss.abyssRite',24,'boss_calm'],
    ]) {
        const r=rig(tier), notes=[];
        const {music,transport}=r;
        music.subscribeTexture(e=>{ if (e.type==='bgm:note' && e.startBeat<64) notes.push(e); });
        music.setArrangement('layered');
        music.setVoiceEngine('synth');
        music.setScoreMode('leitmotif');
        music.requestMusicalScene({scene,bossId,level:5});
        music.start();
        r.advance(scene==='boss_rage'?3.21:transport.timeAtBeat(8)-.14);
        const first=notes.filter(n=>n.theme && n.played).length;
        if (bossId==='boss.abyssRite') console.log('PROBE_BOSS',scene,tier,first,expectedCount,r.director.drops);
        const end=transport.timeAtBeat(64)-.14;
        while (r.ctx.currentTime<end) {
            r.advance(Math.min(.025,end-r.ctx.currentTime));
            const d=music.getMusicDiagnostics();
            const buffers=[...r.ctx.sources].filter(n=>n.kind==='BufferSource').length;
            assert.equal(d.activeBufferSources,buffers);
            assert.equal(d.activeOscillators,r.ctx.sources.size-buffers);
            assert.equal(d.ownedNodes,r.ctx.live.size-r.base.size);
        }
        const core=n=>n.theme || n.motifLead || n.priority>=85 || n.critical;
        const other=notes.filter(n=>!core(n));
        const result={scene,bossId,tier,first,expectedCount,theme:notes.filter(n=>n.theme).length,
            leads:notes.filter(n=>n.motifLead).length,drops:r.director.drops,
            coreMiss:notes.filter(n=>core(n) && !n.played).length,
            played:notes.filter(n=>n.played && n.voiceSource==='synth').length,
            other:other.length,miss:other.filter(n=>!n.played).length,
            peak:r.synth.voices.allocator.peak};
        console.log('TR06 SYNTH',JSON.stringify(result));
        runs.push([result,i]);
        assert.equal(transport.lateSlots+transport.duplicateSlots,0);
        await r.cleanup();
    }
    for (const [row,i] of runs) verifySynthRun(row,i);
    reject('dropped synth core',()=>verifySynthRun({...runs[0][0],coreMiss:1},0));
    reject('ordinary synth saturation',()=>verifySynthRun({...runs[0][0],miss:runs[0][0].other},0));
}

async function stemWithdrawals() {
    const results=[];
    for (const started of [false,true]) for (const redirect of [false,true]) {
        const r=rig(), {music,transport:t}=r;
        await music.loadManifest(pack,{samples:false});
        music.setVoiceEngine('synth');
        open(r,'sanctuary');
        r.advance(.5);
        music.requestMusicalScene('boss_rage');
        r.advance(1.1);
        music.setArrangement('auto');
        const start=music.stems.activeVoice.source.startAt;
        r.advance(started ? start-r.ctx.currentTime+.25 : .15);
        assert.equal(r.ctx.currentTime>=start,started);
        if (started || !redirect) music.setArrangement('layered');
        if (redirect) music.requestMusicalScene('combat');
        r.advance(12);
        const beat=4;
        console.log('TR01 STEM',started?'started':'future',redirect?'combat':'layered',
            t.tempoAtBeat(beat-1e-10),t.tempoAtBeat(beat),'end',t.tempoAtBeat(32));
        results.push([t,redirect?118:96]);
        await r.cleanup();
    }
    for (const [t,bpm] of results) checkTempo(t,32,bpm);
    const interrupted=new BgmTransport({currentTime:0},{bpm:96});
    interrupted.retargetTempo(144,{startBeat:1});
    interrupted.setTempoAtBeat(96,4);
    reject('withdrawal hard cut',()=>checkTempo(interrupted,16,96));
}

async function warningIsolation() {
    for (const variant of ['normal','404','superseded']) {
        let injected=0;
        const r=await boundRig('high',{badFetch:url=>{
            if (variant!=='404' || !url.endsWith('/brass_sustain_063_v1.ogg')) return false;
            injected++;
            return true;
        }});
        const {music,director}=r;
        const blocked=[];
        music.subscribeTransition(e=>{if (e.type==='bgm:transitionBlocked') blocked.push(e.reason);});
        open(r,'combat',3);
        r.advance(.25);
        music.emitMusicEvent('bossWarning',{targetBossProfile:'boss.crucible'});
        if (variant==='superseded') music.requestMusicalScene('sanctuary');
        r.advance(18.4);
        const {transitionHits,transitionNotes,drops,profile}=director;
        console.log('TR05 WARNING',variant,blocked,profile.scene,transitionHits+'/'+transitionNotes,'drops',drops);
        assert.equal(injected,Number(variant==='404'));
        assert.equal(profile.scene,variant==='normal'?'boss_calm':variant==='404'?'combat':'sanctuary');
        assert.deepEqual(blocked,variant==='404'?['score_invalid']:[]);
        assert.equal(drops,0);
        assert.equal(transitionHits,variant==='normal'?33:0);
        assert.equal(transitionNotes,transitionHits);
        assert.equal(director.transitions.pending.size,0);
        await r.cleanup();
    }
}
async function verifyHarmonyReadout() {
    const r=rig();
    let last;
    r.music.setVoiceEngine('synth');
    r.music.subscribeTexture(e=>{if (e.type==='bgm:harmony') last=e.chordId;});
    open(r,'combat',3);
    r.advance(r.transport.timeAtBeat(14.25));
    const current=r.music.getTransitionDiagnostics().harmony.id;
    const folded=validateScoreNote({role:'cello',midi:67,articulation:'legato'});
    console.log('TR02 diagnostic event',last,'readout',current,'out-of-register',folded.reason);
    assert.equal(last,'A7');
    assert.equal(current,last);
    assert.equal(folded.reason,'fold');
    await r.cleanup();
}
await synthPressure();
await stemWithdrawals();
await warningIsolation();
await verifyHarmonyReadout();

await verifyModes();
await verifyThemes();
await verifyLeadUnisons();
await verifyRevoicedLanding();
await verifyCutDelay();
await verifyCutSends();

// This part must render the production graph. A rig-only pass isn't TR03.
await import('./validate_v19x_bgm_transition_dsp.mjs');
