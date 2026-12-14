import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAudioPackManifest } from '../src/audio/audio_pack_manifest.js';
import { rig } from './bgm_node_rig.mjs';
import { BgmPhrasePlanner } from '../src/audio/bgm_phrase.js';
import { BIOMES, resolveBgmProfile } from '../src/audio/bgm_profiles.js';
import { BgmVoiceBudget, estimateVoiceCost, TEXTURE_LIMITS } from '../src/audio/bgm_voice_budget.js';
import { VOICE_RECIPES } from '../src/audio/bgm_voice_recipes.js';

const scenes = ['sanctuary','combat','boss_calm','boss_rage'];
const rates = [[6,12,18,25,32,39],[6,14,22,32,42,52],[6,14,22,30,40,48],[6,14,22,32,42,50]];
const tiers = ['high','medium','low'];
const caps = [[344,60,10],[247,39,6],[174,24,4]];
const roles = ['pedal','stringBed','choirBed','bellAnchor','bassPulse','ostinato','warDrum',
    'celloBow','violaInner','counterA','metalSync','counterB','brassCall','leadAccent','microPulse'];
const minimum = {
    celloBow:[16,10,0.30], violaInner:[14,9,0.25], counterA:[16,7,0.12], counterB:[10,5,0.08],
    ostinato:[32,12,0.15], metalSync:[12,6,0], microPulse:[16,8,0],
};
const pairs = [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
const pitchLimits = [0.85,0.70,0.75,0.75,0.80,0.80];
const rhythmLimits = [0.80,0.65,0.70,0.70,0.75,0.75];
const failures = new Map();
const totals = new Map();
function check(id, condition, detail) {
    totals.set(id,(totals.get(id) ?? 0)+1);
    if (condition) return;
    if (!failures.has(id)) failures.set(id,[]);
    failures.get(id).push(detail);
}
function reject(name, result) {
    assert.equal(result,false,'undetected negative control: '+name);
    console.log('[REJECT]',name);
}

function expectedRoles(scene,level) {
    return roles.slice(0,[4,7,9,11,13,15][level]).filter(r =>
        scene !== 'sanctuary' || !['warDrum','brassCall'].includes(r));
}

// Independent Web Audio mock ledger, including scheduled starts and tails.
// The peak tracks live graph nodes, not a sum of per-event estimates.
function sample(rig, peak) {
    let nodes=0, osc=0, buffers=0;
    for (const node of rig.ctx.live) {
        if (rig.base.has(node)) continue;
        nodes++;
        if (node.kind === 'Oscillator') osc++;
        if (node.kind === 'BufferSource') buffers++;
    }
    peak[0]=Math.max(peak[0],nodes);
    peak[1]=Math.max(peak[1],osc);
    peak[2]=Math.max(peak[2],buffers);
    return nodes;
}

// Test signal at the dry envelope, before IR or noise. Exercise actual
// scheduled oscillators and their signal paths, rather than counting tags.
// This Node probe does not substitute for Chrome stem loudness or G08.
function dryProbe(voice, ctx, mix) {
    if (!voice || ![mix.fixed,mix.motion,mix.celloBodyBus,mix.depth.viola].some(out =>
        voice.env.edges.has(out) && ctx.live.has(out))) return 0;
    const [peak,at] = voice.env.gain.events[1];
    if (!(peak>0)) return 0;
    let power=0;
    for (const osc of voice.nodes) {
        if (osc.kind !== 'Oscillator' || !ctx.sources.has(osc) || !ctx.live.has(osc) ||
            !Number.isFinite(osc.startAt) || osc.end<=osc.startAt) continue;
        let weight=1, node=osc;
        while (node && node!==voice.env) {
            if (node.kind==='Gain') {
                const step=node.gain.targets?.[0];
                weight *= step ? step.value+(step.initial-step.value)*Math.exp(-Math.max(0,at-step.t)/step.tau)
                    : node.gain.value;
            }
            node=node.edges.values().next().value;
        }
        if (!node) continue;
        const hz=osc.frequency.events[0]?.[0] ?? osc.frequency.value;
        const start=Math.max(at,osc.startAt);
        for (let i=0;i<64 && start+i/ctx.sampleRate<osc.end;i++) {
            const phase=2*Math.PI*hz*(start+i/ctx.sampleRate-osc.startAt);
            power+=(peak*weight*Math.sin(phase))**2;
        }
    }
    return Math.sqrt(power/64);
}
const audible = n => n.played && n.rms>0 && n.durationBeats>0;
function validLane(notes, textureId, limits=[4,2,0]) {
    const line=notes.filter(n => n.textureId===textureId && audible(n));
    const bars=new Set(line.map(n => Math.floor(n.startBeat/4)));
    let end=0, span=0;
    for (const n of line) {
        const stop=Math.min(64,n.startBeat+n.durationBeats);
        span+=Math.max(0,stop-Math.max(end,n.startBeat));
        end=Math.max(end,stop);
    }
    return line.length>=limits[0] && bars.size>=limits[1] && span/64>=limits[2] &&
        line.some(n => n.rms>10**(-55/20));
}

function capture(r, scene, level, bossId, bars=16) {
    const {synth,director,transport,ctx}=r;
    const profile=director.setScene(scene,{bossId,rage:scene==='boss_rage'});
    const origin=ctx.currentTime+0.14;
    transport.setTempoAtBeat(profile.bpm,0);
    director.setIntensityLevel(level,{immediate:true});
    transport.start({atTime:origin,manual:true});
    const notes=[],peak=[0,0,0],usage=[];
    const schedule=synth.voices.scheduleNote;
    synth.voices.scheduleNote=(note,options)=>{
        const voice=schedule.call(synth.voices,note,options);
        sample(r,peak);
        const rms=dryProbe(voice,ctx,synth.mix);
        const resonance=voice?.nodes.find(n => n.type==='peaking');
        const first=voice?.nodes.find(n => n.kind==='Oscillator');
        const midi=first && note.role!=='perc' ? Math.round(69+12*Math.log2(first.frequency.value/440)) : note.midi;
        notes.push({...note,midi,rms,played:!!voice,renderedPart:voice?.part,when:options.when-origin,
            durationBeats:voice ? (voice.stopAt-voice.startedAt-voice.releaseSec)*profile.bpm/60 : 0,
            release:voice?.releaseSec, rate:profile.bpm, resonance:resonance && {
                frequency:resonance.frequency.events[0][0], q:resonance.Q.value, db:resonance.gain.value },
            detune:first?.detune.events[0]?.[0] });
        return voice;
    };
    const base=sample(r,peak);
    const end=origin+bars*240/profile.bpm;
    for (let t=ctx.currentTime;t<end-0.12-1e-8;t+=0.02) {
        ctx.advance(t);
        transport.pump();
        usage.push(sample(r,peak)-base);
    }
    assert.equal(transport.nextSlot,16*bars);
    synth.voices.scheduleNote=schedule;
    transport.stop();
    director.stop();
    synth.voices.releaseAll(end,true);
    ctx.advance(end+2);
    const mean=usage.reduce((s,x)=>s+x,0)/usage.length;
    usage.sort((a,b)=>a-b);
    return { notes, peak, mean, p95:usage[Math.floor(usage.length*0.95)], profile };
}

function similarity(a,b) {
    const x=new Set(a), y=new Set(b);
    if (!x.size || !y.size) return Infinity;
    return [...x].filter(v=>y.has(v)).length/new Set([...x,...y]).size;
}
function fingerprints(notes) {
    const sections=Array.from({length:4},()=>({pitch:[],rhythm:[],contour:[],total:0}));
    for (const n of notes.filter(audible)) {
        const part=sections[Math.floor(n.startBeat/16)];
        part.total++;
        if (n.role!=='perc' && !n.fixed) part.pitch.push(n.midi);
        if (n.melody && n.textureId==='bellAnchor') part.contour.push(n.midi);
        part.rhythm.push([n.startBeat*4%64,n.textureId,n.midi-38,Math.round(n.durationBeats*16)].join('/'));
    }
    const contour=({contour:c})=>c.slice(1).map((v,i)=>Math.sign(v-c[i]));
    const start=contour(sections[0]), reply=contour(sections[1]);
    const retained=start.filter((v,i)=>v===reply[i]).length/start.length;
    return { totals:sections.map(s=>s.total), retained,
        pitch:pairs.map(([a,b])=>similarity(sections[a].pitch,sections[b].pitch)),
        rhythm:pairs.map(([a,b])=>similarity(sections[a].rhythm,sections[b].rhythm)) };
}
function overlaps(a,b) {
    return a.filter(n=>b.some(x=>x.startBeat===n.startBeat)).length/Math.min(a.length,b.length);
}
function counterpoint(notes) {
    const lane=id=>notes.filter(n=>n.textureId===id);
    const cello=lane('celloBow'), viola=lane('violaInner'), bass=notes.filter(n=>n.role==='bass');
    const lead=notes.filter(n=>n.melody);
    const stats={
        together:overlaps(cello,viola),
        doubled:cello.filter(n=>bass.some(b=>n.startBeat===b.startBeat && n.midi===b.midi)).length/cello.length,
        answers:[],
    };
    for (const name of ['counterA','counterB']) {
        const line=lane(name);
        if (!line.length) continue;
        let unison=0, contrary=0, parallels=0;
        let previous, lastLead;
        for (const n of line) {
            const melody=lead.findLast(l=>l.startBeat<=n.startBeat) ?? lead[0];
            if (lead.some(l=>l.midi===n.midi && l.startBeat===n.startBeat)) unison++;
            if (previous) {
                const product=(n.midi-previous.midi)*(melody.midi-lastLead.midi);
                if (product<=0) contrary++;
                const perfect=(x,y)=>[0,7].includes(Math.abs(y.midi-x.midi)%12);
                if (product>0 && perfect(n,melody) && perfect(previous,lastLead)) parallels++;
            }
            previous=n;
            lastLead=melody;
        }
        stats.answers.push({name,unison:unison/line.length,contrary:contrary/(line.length-1),parallels});
    }
    return stats;
}
const validCounterpoint = stats => stats.together<=0.55 && stats.doubled<=0.15 &&
    stats.answers.every(a=>a.unison<=0.1 && a.contrary>=0.4 && a.parallels<=1);
const within = (data,limits) => data.every((x,i)=>Number.isFinite(x) && x<=limits[i]);
const scoreOf = notes => notes.map(({id,midi,velocity,articulation,startBeat,durationBeats,performanceOffsetSec})=>
    [id,midi,velocity,articulation,startBeat,durationBeats.toFixed(8),performanceOffsetSec]);
const sameScore = (a,b) => JSON.stringify(scoreOf(a))===JSON.stringify(scoreOf(b));

function review(scene,level,result,prior) {
    const ix=scenes.indexOf(scene);
    const key=scene+' L'+level;
    const expected=expectedRoles(scene,level);
    const notes=result.notes.filter(audible);
    const count=notes.length/16;
    const recipeCount=new Set(notes.map(n=>n.role)).size;
    const active=expected.filter(id=>validLane(notes,id));
    const fp=fingerprints(notes);
    check('TX01',Math.abs(count-rates[ix][level])<=1 && notes.every(n=>Number.isFinite(n.midi)),key);
    check('TX02',recipeCount>=(ix?[4,6,7,7,8,8]:[4,5,6,7,7,7])[level],key);
    check('TX03',active.length===expected.length,[key,expected.filter(id=>!active.includes(id))]);
    if (prior) {
        check('TX04',active.some(id=>!prior.active.includes(id)),key);
        check('TX05',count>=prior.count+4,[key,prior.count,count]);
    }
    check('TX06',pairs.every(([a,b])=>Math.abs(fp.totals[a]-fp.totals[b])>=(level<2?2:4)),[key,fp.totals]);
    check('TX07',within(fp.pitch,pitchLimits) && fp.retained>=0.5,[key,fp.pitch,fp.retained]);
    check('TX08',within(fp.rhythm,rhythmLimits),[key,fp.rhythm]);
    for (const id of expected.filter(id=>minimum[id]))
        check('TX10',validLane(notes,id,minimum[id]),[key,id,notes.filter(n=>n.textureId===id).length]);
    if (level>=2) {
        const stats=counterpoint(notes);
        check('TX11',validCounterpoint(stats),[key,stats]);
    }
    check('TX12',notes.every(n=>Math.abs(n.when-n.startBeat*60/n.rate)<=
        (n.slot===0 || n.role==='bass' || n.part==='kick' ? 1/48000 : Math.min(0.008,60/n.rate/64)+1e-8)),key);
    console.log(key,'roles',active.length,'recipes',recipeCount,'events',count,'segments',fp.totals.join('/'),
        'Jp',fp.pitch.map(v=>v.toFixed(2)).join('/'),'Je',fp.rhythm.map(v=>v.toFixed(2)).join('/'),
        'peak',result.peak.join('/'),'rejected',result.notes.length-notes.length,'mean',result.mean.toFixed(1),'p95',result.p95);
    return {active,count};
}
const matrix = {};
const peaks = {};
let device;
for (const [tier,quality] of tiers.entries()) {
    const r=rig(quality,undefined,12086,device);
    device={ctx:r.ctx,sm:r.sm};
    peaks[quality]=[0,0,0];
    let maxOptionalLoss=0, lostCore=0;
    let optionalCount=0, optionalPlayed=0, coreCount=0;
    const combatRoles=[];
    for (const scene of scenes) {
        let previous;
        let priorMean=0, priorP95=0;
        const averages=[];
        for (let level=0;level<=5;level++) {
            const result=capture(r,scene,level);
            const runs=[result,capture(r,scene,level),capture(r,scene,level)];
            const mean=runs.reduce((sum,x)=>sum+x.mean,0)/runs.length;
            const p95=runs.reduce((sum,x)=>sum+x.p95,0)/runs.length;
            averages.push(mean.toFixed(2));
            check('TX17',mean>=priorMean+1 && p95>=priorP95-2 &&
                runs.every(x=>within(x.peak,[TEXTURE_LIMITS[quality].levels[level],...caps[tier].slice(1)])),
                [quality,scene,level,priorMean,mean,priorP95,p95]);
            priorMean=mean;
            priorP95=p95;
            if (!tier) {
                previous=review(scene,level,result,previous);
                matrix[scene+level]=result;
            }
            const core=n=>n.melody || n.part==='kick' || n.theme;
            if (scene==='combat') combatRoles.push(new Set(result.notes.filter(audible).map(n=>n.textureId)).size);
            for (const run of runs) {
                const misses=run.notes.filter(n=>!audible(n));
                const optional=run.notes.filter(n=>!core(n));
                const accepted=optional.filter(audible).length;
                optionalCount+=optional.length;
                optionalPlayed+=accepted;
                coreCount+=run.notes.length-optional.length;
                if (accepted!==optional.length && quality==='medium')
                    console.log('medium optional',scene,level,accepted,'of',optional.length);
                const loss=misses.length/optional.length;
                lostCore+=misses.filter(core).length;
                maxOptionalLoss=Math.max(maxOptionalLoss,loss);
                check('TX17',loss<=[0.005,0.02,0.05][tier] && !misses.some(core),
                    [quality,scene,level,run.peak,loss,[...new Set(misses.map(n=>n.textureId))]]);
                peaks[quality]=run.peak.map((v,i)=>Math.max(v,peaks[quality][i]));
            }
        }
        console.log('mean x3',quality,scene,averages.join('/'));
    }
    console.log('peak',quality,peaks[quality],r.synth.voices.allocator.getDiagnostics());
    console.log('admission',quality,'max optional loss',maxOptionalLoss,'core misses',lostCore);
    console.log('accepted',quality,optionalPlayed,'of',optionalCount,'optional; core',coreCount-lostCore,'of',coreCount);
    // Exercise the actual version change on the same graph. Legacy parts
    // distinguish kick/rim and lead, but use one identity for both bass lines.
    r.director.setTextureVersion(1);
    const legacyRoles=[], legacyRates=[], legacyMeans=[];
    for (let level=0;level<=5;level++) {
        const runs=Array.from({length:3},()=>capture(r,'combat',level));
        const played=runs[0].notes.filter(audible);
        legacyRoles.push(new Set(played.map(n=>n.renderedPart || n.role)).size);
        legacyRates.push(runs[0].notes.length/16);
        legacyMeans.push((runs.reduce((sum,run)=>sum+run.mean,0)/3).toFixed(2));
    }
    console.log('combat comparison',quality,'roles v1',legacyRoles.join('/'),'v2',combatRoles.join('/'),
        'v1 events',legacyRates.join('/'),'v1 mean x3',legacyMeans.join('/'));
    r.director.setTextureVersion(2);
    assert.ok(capture(r,'combat',5).notes.some(n=>n.textureId==='counterB' && audible(n)));
    await r.cleanup();
}
// Compare the actual score, without absolute position, ID strings or random detune.
for (const scene of scenes) {
    const profile=resolveBgmProfile(scene);
    for (let level=0;level<6;level++) {
        const planner=new BgmPhrasePlanner();
        const prints=[];
        for (let p=0;p<4;p++) {
            const bars=[];
            for (let i=0;i<16;i++) {
                const bar=planner.planBar({absoluteBar:16*p+i,profile,level});
                bars.push(bar.notesBySlot.flat().map(n=>[n.textureId,n.slot,n.midi,n.durationBeats]));
            }
            prints.push(JSON.stringify(bars));
        }
        planner.dispose();
        check('TX09',new Set(prints).size>=3 && prints.slice(1).every((v,i)=>v!==prints[i]),[scene,level]);
    }
}

const guardRig=rig('high',undefined,12086,device);
const { music, director, ctx, synth, sm }=guardRig;
const profile=director.setScene('combat');
const guard=director.guard;
const sfx=sm.sfxGain.gain.value;
director.setIntensityLevel(5,{immediate:true});
for (const [burst,db] of [[0,0],[4,-1.5],[7,-3],[12,-4.5],[1,-4]]) {
    guard.reset();
    for (let i=0;i<burst;i++) guard.observe({ id:i, priority:burst===1 ? 100 : 0 });
    const notes=[];
    const scheduled=synth.voices.scheduleNote;
    synth.voices.scheduleNote=function(note,options) {
        const voice=scheduled.call(this,note,options);
        if (voice) notes.push(note);
        return voice;
    };
    director.barPlan=null;
    for (let slot=0;slot<16*16;slot++) {
        ctx.advance(ctx.currentTime+15/profile.bpm);
        director.slot(slot,ctx.currentTime+0.08);
    }
    synth.voices.scheduleNote=scheduled;
    const ornaments=notes.filter(n=>['ghost','grace'].includes(n.articulation)).length;
    console.log('guard',burst,guard.state.db,notes.length,'ghost/grace',ornaments);
    check('TX14',guard.state.db===db && notes.length>0 && (db<=-3 ? ornaments===0 : ornaments>0) &&
        sm.sfxGain.gain.value===sfx && (burst!==12 || notes.every(n=>n.textureId!=='microPulse')),burst);
    ctx.advance(ctx.currentTime+5);
}
await guardRig.cleanup();

// Transfer of the isolated lead peaking Biquad, sampled independently
// from the connected node's parameters, not the profile's target value.
function peakFrequency(filter) {
    if (!filter) return NaN;
    const w0=2*Math.PI*filter.frequency/48000;
    const alpha=Math.sin(w0)/(2*filter.q), amplitude=10**(filter.db/40);
    let best=1, peak=NaN;
    for (let f=300;f<=2000;f+=5) {
        const w=2*Math.PI*f/48000;
        const x=Math.cos(w)-Math.cos(w0), y=alpha*Math.sin(w);
        const response=Math.hypot(x,y*amplitude)/Math.hypot(x,y/amplitude);
        if (response>best) {
            best=response;
            peak=f;
        }
    }
    return peak;
}
const motifs=[[0,7,3,0,7,5,3,0],[0,1,0,4,5,4,1,0],[0,3,2,0,-1,0,7,0]];
function measureTheme(result,index) {
    const notes=result.notes.filter(audible);
    const lead=notes.filter(n=>n.theme);
    const releases=lead.map(n=>n.release*1000).sort((a,b)=>a-b);
    const formants=lead.filter(n=>n.resonance).map(n=>peakFrequency(n.resonance));
    const pedal=notes.filter(n=>n.textureId==='pedal').reduce((s,n)=>s+n.durationBeats,0)/16;
    const target=[760,1650,420][index];
    check('TX15',result.profile.theme.formant===target && formants.length>=2 &&
        formants.every(f=>f===target),[result.profile.id,formants]);
    let steps=0;
    for (let cycle=0;cycle<2;cycle++) {
        const group=lead.filter(n=>Math.floor(n.startBeat/8)===cycle);
        const contour=Array.from({length:8},(_,i)=>{
            const tone=group.find(n=>n.motifIndex===i);
            return tone ? ((tone.midi-group[0].midi+121)%12)-1 : null;
        });
        check('TX15',JSON.stringify(contour)===JSON.stringify(motifs[index]),[result.profile.id,cycle,contour]);
        steps+=contour.slice(1).filter((v,i)=>Math.abs(v-contour[i])===1).length;
    }
    const dimensions=[new Set(lead.map(n=>n.role)).size,steps/14,
        lead.filter(n=>n.startBeat%1!==0).length/lead.length,formants[0],
        releases[Math.floor(releases.length/2)],pedal];
    const expected=[[2,0,0,760,240,0.375],[1,5/7,1,1650,120,0.125],[3,3/7,0.375,420,560,0.8]];
    check('TX15',dimensions.every((v,i)=>Math.abs(v-expected[index][i])<1e-6),[result.profile.id,dimensions]);
    console.log('theme',result.profile.scene,result.profile.id,dimensions.join('/'),'filtered',formants.length);
    return dimensions;
}
const distance=(a,b)=>[1,0.2,0.25,250,90,0.2].filter((d,i)=>Math.abs(a[i]-b[i])+1e-9>=d).length;
const bossRig=rig('high',undefined,12086,device);
for (const scene of ['boss_calm','boss_rage']) {
    const dims=Object.keys(BIOMES).map((id,i)=>measureTheme(capture(bossRig,scene,5,id,4),i));
    for (const [a,b] of [[0,1],[0,2],[1,2]]) {
        const count=distance(dims[a],dims[b]);
        check('TX15',count>=4,[scene,a,b,count]);
        console.log('distance',scene,a,b,count+'/6');
    }
    reject('TX15 renamed profile',distance(dims[0],[...dims[0]])>=4);
}
await bossRig.cleanup();

async function trace(seed,scoreSeed=12086) {
    const r=rig('high',undefined,seed,device);
    r.music.setScoreSeed(scoreSeed);
    const {notes}=capture(r,'combat',5,undefined,4);
    await r.cleanup();
    return notes;
}
const replay=await trace(12086);
const alternate=await trace(97119);
const same=await trace(12086);
const performanceOf=notes=>JSON.stringify(notes.map(n=>[n.detune,n.when.toFixed(6)]));
check('TX18',sameScore(replay,same) && performanceOf(replay)===performanceOf(same) &&
    sameScore(replay,alternate) && performanceOf(replay)!==performanceOf(alternate) &&
    !sameScore(replay,await trace(12086,42)),'score/performance separation');
reject('L27 seed changed pitch',sameScore(replay,alternate.map((n,i)=>i?n:{...n,midi:n.midi+1})));


// Hold the reference load, two stems, a retiring room and all six protected
// transition voices at the same instant, before any onended is delivered.
const pack=normalizeAudioPackManifest(JSON.parse(readFileSync(
    new URL('../assets/audio/manifest.json',import.meta.url))),true);
const polyphony={
    bass:[4,3,2],kick:[2,1,1],strings:[4,4,3],choir:[1,1,1],cello:[2,2,1],
    pluck:[3,3,2],bell:[2,2,1],brass:[2,1,1],rim:[1,1,2],inner:[5,4,4],
};
for (const [tier,quality] of tiers.entries()) {
    const r=rig(quality,undefined,12086,device);
    const {stems}=r.music;
    await r.music.loadManifest(pack);
    assert.ok(stems.activateScene('sanctuary'));
    r.ctx.advance(r.ctx.currentTime+2);
    assert.ok(stems.activateScene('combat'));
    assert.equal(r.synth.stemSources(),2);
    r.synth.playing=true;
    const profile=r.director.setScene('boss_rage');
    assert.ok(r.synth.mix.retiring);
    const start=r.ctx.currentTime+0.08;
    const factory=r.synth.voices;
    const heldPeak=[0,0,0];
    const shared=sample(r,heldPeak);
    for (const [name,counts] of Object.entries(polyphony)) {
        const role=['kick','rim'].includes(name)?'perc':name==='inner'?'strings':name;
        for (let i=0;i<counts[tier];i++) {
            const voice=factory.scheduleNote({id:name+i,role,midi:name==='kick'?36:60+i,velocity:90,
                textureId:name==='inner'?'violaInner':name},{when:start,durationSec:1,profile});
            assert.ok(voice,quality+' '+name+' '+i);
            sample(r,heldPeak);
        }
    }
    const active=sample(r,heldPeak)-shared;
    assert.equal(active,[224,127,54][tier]);
    const transition=()=>factory.scheduleNote({role:'perc',midi:36,velocity:110,critical:true,
        id:'transition-'+factory.active.size},{when:start,durationSec:0.2,profile,destination:r.synth.mix.transition});
    for (let i=0;i<6;i++) assert.ok(transition());
    const creations=r.ctx.creations;
    assert.equal(transition(),null);
    assert.equal(r.ctx.creations,creations);
    sample(r,heldPeak);
    check('TX17',within(heldPeak,caps[tier]) && heldPeak[0]===shared+active+18,heldPeak);
    console.log('concurrent',quality,'shared',shared,'dynamic',active,'transition',18,'peak',heldPeak.join('/'));
    await r.cleanup();
}

const original=matrix.combat5.notes;
const control=rig('high',undefined,12086,device);
const events=[];
const off=control.music.subscribeTexture(event=>events.push(event));
assert.equal(control.music.setTextureVersion(1),true);
assert.equal(control.music.getTextureDiagnostics().textureVersion,1);
assert.equal(control.music.setTextureVersion(2),true);
assert.equal(control.music.setTextureVersion(3),false);
control.music.setTextureSolo(['counterA']);
const solo=capture(control,'combat',5,undefined,4);
assert.ok(solo.notes.length>0 && solo.notes.every(n=>audible(n) && n.textureId==='counterA'));
assert.ok(events.some(e=>e.type==='bgm:note' && e.played));
off();
const beforeMute=events.length;
control.music.setTextureSolo([]);
control.music.setTextureMuted(['counterA']);
const muted=capture(control,'combat',5,undefined,4);
assert.ok(muted.notes.some(audible) && !muted.notes.some(n=>n.textureId==='counterA'));
assert.equal(events.length,beforeMute);
await control.cleanup();
console.log('controls v1/v2, solo/mute, unsubscribe OK');
const aSection=original.filter(n=>n.startBeat<16);
const copies=fingerprints([0,1,2,3].flatMap(s=>aSection.map(n=>({...n,startBeat:n.startBeat+16*s}))));
reject('TX07 repeated pitches',within(copies.pitch,pitchLimits));
reject('TX08 repeated rhythms',within(copies.rhythm,rhythmLimits));
const silent=original.map(n=>n.textureId==='counterA'?{...n,rms:0}:n);
reject('TX03 silent Counter A',validLane(silent,'counterA'));
reject('TX10 silent Counter A',validLane(silent,'counterA',minimum.counterA));
reject('TX11 lockstep',validCounterpoint(counterpoint(original.map(n=>({...n,startBeat:0,midi:60})))));

const allocation=rig('low',undefined,12086,device);
const factory=allocation.synth.voices;
const oscillator=device.ctx.createOscillator;
const planned={id:'budget-probe',velocity:87,role:'strings',midi:60};
const when=device.ctx.currentTime+0.01;
const baseline=sample(allocation,[0,0,0]);
device.ctx.createOscillator=()=>{ throw Error('injected failure'); };
assert.throws(()=>factory.scheduleNote(planned,{when}),/injected failure/);
assert.equal(factory.allocator.getDiagnostics().held,0);
assert.equal(sample(allocation,[0,0,0]),baseline);
device.ctx.createOscillator=oscillator;
const held=factory.scheduleNote(planned,{when});
assert.ok(held);
assert.equal(factory.allocator.getDiagnostics().held,1,'scheduled stop still holds a ticket');
device.ctx.advance(held.stopAt+1);
assert.equal(factory.allocator.getDiagnostics().held,0);
const excessive=Array.from({length:181},()=>device.ctx.createGain());
for (const n of excessive) n.connect(device.ctx.destination);
const inflated=[0,0,0];
sample(allocation,inflated);
reject('TX17 excess nodes',within(inflated,caps[2]));
for (const n of excessive) n.disconnect();
const leak=allocation.synth.mix.motion;
const disconnect=leak.disconnect.bind(leak);
leak.disconnect=()=>{};
await assert.rejects(allocation.cleanup(),assert.AssertionError);
disconnect();
console.log('[REJECT] TX19 omitted disconnect');

let cost=0;
for (const [role,n] of Object.entries({bass:4,kick:2,strings:4,choir:1,cello:2,pluck:3,bell:2,brass:2,rim:1})) {
    const recipe=VOICE_RECIPES[role] ?? VOICE_RECIPES.perc;
    cost+=n*estimateVoiceCost({role,recipe,excitation:role==='kick'}).nodes;
}
assert.equal(cost+4*3,204);
console.log('High reference 282 ->',cost+4*3);
const budget=new BgmVoiceBudget({limits:TEXTURE_LIMITS.high,getUsage:()=>({nodes:96,osc:0,buffers:0})});
const reservation=budget.reserve({role:'bass',recipe:VOICE_RECIPES.bass});
assert.throws(()=>budget.commit(reservation.ticket,{...reservation.cost,nodes:100}),/does not match/);
assert.equal(budget.release(reservation.ticket),false);
budget.dispose();

for (let i=0;i<100;i++) {
    const life=rig(tiers[i%3],undefined,12086,device);
    const unsubscribe=life.music.subscribeTexture(()=>{});
    life.music.start();
    life.advance(0.17);
    assert.ok(life.ctx.sources.size>0);
    if (i%2===0) unsubscribe();
    await life.cleanup();
    check('TX19',life.ctx.sources.size===0 && life.ctx.live.size===life.base.size,i);
}
console.log('100 double dispose, 9 counters zero, independent sources/edges zero');
console.log('T9b pending: TX13 TX16 TX20. Node dry excitation only; no browser audio measurement.');

for (const [id,count] of [...totals].sort()) {
    console.log(failures.has(id)?'[FAIL]':'[PASS]',id,count,'checks',JSON.stringify(failures.get(id) ?? []));
}
assert.equal(totals.size,17);
console.log('Node scopes',totals.size,'failed',failures.size,'skipped=0');
if (failures.size) process.exitCode=1;
