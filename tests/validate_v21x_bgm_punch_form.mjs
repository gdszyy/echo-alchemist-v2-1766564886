import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { boundRig, index } from './bgm_sample_fixture.mjs';
import { installPeakLimiter } from '../src/audio/bgm_mix.js';
import { BGM_PROFILES } from '../src/audio/bgm_profiles.js';
import { getMacroPosition, MACRO_SECTIONS } from '../src/audio/bgm_macro_form.js';
import { MODERN_LEAD_PRESETS, PUNCH_GLUE, resolveModernVoice, STAGE_LANES } from '../src/audio/bgm_modern_mix.js';
import { LEITMOTIF_BARS, LEAD_TIMBRE_PRESETS } from '../src/audio/bgm_leitmotif.js';
import { getDrumKit, getSampleLoadPlan } from '../src/audio/bgm_drum_kit.js';

const zones=new Map(index.zones.map(z=>[z.id,z]));
const caps={high:[360,36,13],medium:[260,34,12],low:[180,28,11]};
const bar=n=>Math.floor(n.startBeat/4)+1;
const range=(notes,a,b)=>notes.filter(n=>bar(n)>=a && bar(n)<=b);
const drum=n=>n.role==='perc';
const low=n=>drum(n) && getDrumKit(2)[n.articulation]?.category==='low';
const expectedFills={
    4:'12S86 14H96 15L108',8:'10S78 11S86 12H94 13M100 14L108 15K114',
    12:'12H91 13M99 14S107 15L114',16:'8S76 9S84 10H91 11H97 12M104 13L110 14T119',
    60:'0S106 1S107 2S108 3H109 4S110 5S111 6H112 7M113 8S114 9S115 10H116 11M117 12M118 13L119 14T120',
    64:'8S88 9H95 10H99 11M104 12M108 13L114 14T120 14K112',
};
const code={snare:'S',tomHigh:'H',tomMid:'M',tomLow:'L',kick:'K',taiko:'T'};
function checkFills(notes) {
    for (const [b,expected] of Object.entries(expectedFills)) {
        const hits=range(notes,+b,+b).filter(drum);
        const fill=hits.filter(n=>n.fill);
        assert.equal(fill.map(n=>n.slot+code[zones.get(n.zoneId).articulation]+n.velocity).join(' '),expected,'F'+b);
        assert(hits.every(n=>n.fill || n.slot<fill[0].slot));
        if (+b>=60) assert(!hits.some(n=>n.slot===15));
    }
    for (const b of [61,65]) assert(notes.some(n=>bar(n)===b && n.slot===0 && n.zoneId?.includes('perc_crash_')));
}

function std(values) {
    const mean=values.reduce((s,v)=>s+v,0)/values.length;
    return Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/values.length);
}
function checkBassBed(notes) {
    const middle=range(notes,17,48).filter(n=>n.role==='bass' && !n.motifLead && !n.theme);
    for (let b=17;b<=48;b++) {
        const roots=range(middle,b,b).filter(n=>n.slot===0);
        const bed=roots.filter(n=>n.lane==='rootBed');
        assert.equal(bed.length,1,'missing or doubled root in bar '+b);
        assert.equal(bed[0].durationBeats,4);
        assert.equal(zones.get(bed[0].zoneId)?.articulation,'sustain');
        assert(roots.some(n=>n.midi===bed[0].midi && zones.get(n.zoneId)?.articulation==='spiccato'),
            'missing pulse over root in bar '+b);
    }
    assert(!range(notes,49,60).some(n=>n.lane==='rootBed'));
    return middle.filter(n=>zones.get(n.zoneId)?.articulation==='spiccato').length/middle.length;
}
function checkAction(notes) {
    const middle=range(notes,17,48).filter(n=>!n.motifLead && !n.theme);
    const brass=middle.filter(n=>n.articulationIntent==='marcato');
    assert(brass.length>0 && brass.every(n=>zones.get(n.zoneId)?.articulation==='staccato'));
    const bows=middle.filter(n=>n.role==='strings');
    const strings=bows.filter(n=>zones.get(n.zoneId)?.articulation==='spiccato').length/bows.length;
    const bass=checkBassBed(notes);
    assert(strings>=.8 && bass>=.75,JSON.stringify({strings,bass}));
    const spread=['pluck','strings','bass','lead'].map(key=>std(notes.filter(n=>key==='lead' ?
        n.motifLead : n.role===key && !n.motifLead).map(n=>n.velocity)));
    assert(spread.every((v,i)=>v>=(i===3?10:8)),spread.join('/'));
    for (const [predicate,min,max] of [[n=>n.accent && drum(n) && !n.fill && !n.build,105,122],
        [n=>n.articulation==='snareGhost',38,52]]) {
        const hits=notes.filter(predicate);
        assert(hits.length>0 && hits.every(n=>n.velocity>=min && n.velocity<=max));
    }
    console.log('PF07 strings/bass',strings.toFixed(4),bass.toFixed(4),'marcato',brass.length,
        'std pluck/strings/bass/lead',spread.map(v=>v.toFixed(2)).join('/'));
}

function checkForm(notes) {
    const cycles=Array.from({length:4},(_,i)=>range(notes,1+16*i,16+16*i));
    const hits=cycles.map(part=>new Set(part.filter(drum).map(n=>n.articulation+'@'+n.startBeat%64)));
    const jaccard=hits.slice(1).map((b,i)=>[...b].filter(k=>hits[i].has(k)).length/new Set([...hits[i],...b]).size);
    assert(jaccard.every(j=>j<.85),jaccard.join('/'));
    const density=cycles.map(part=>new Set(part.filter(drum).map(n=>n.startBeat)).size);
    assert(density[2]>=density[0]*1.25);
    const lanes=part=>new Set(part.map(n=>n.lane ?? n.textureId));
    const extra=[...lanes(cycles[2])].filter(k=>!lanes(cycles[0]).has(k));
    assert(extra.length>=2);
    const heavy=range(notes,41,48).filter(low).length, reduced=range(notes,49,56).filter(low).length;
    assert(heavy>0 && reduced<=heavy*.4 && range(notes,61,64).some(low));
    const build=[57,58,59,60].map(b=>range(notes,b,b).filter(drum));
    assert.equal(build[0][0].velocity,55);
    assert.equal(build[3].at(-1).velocity,120);
    assert(build[3].length>=1.5*build[0].length);
    console.log('PF05 J',jaccard.map(j=>j.toFixed(3)).join('/'),'grids',density.join('/'),
        'low',heavy,'->',reduced,'build',build.map(b=>b.length).join('/'),'lanes',extra.join('/'));
}

// Load real processor descriptors, count every graph node independently of the allocator.
async function stage({ctx,synth}) {
    const processors=new Map();
    for (const name of ['stage','peak_limiter']) {
        runInNewContext(readFileSync(new URL('../src/audio/bgm_'+name+'.worklet.js',import.meta.url),'utf8'),{
            AudioWorkletProcessor:class {},sampleRate:ctx.sampleRate,registerProcessor:(id,type)=>processors.set(id,type)});
    }
    ctx.audioWorklet={async addModule(){}};
    globalThis.AudioWorkletNode=class {
        constructor(ctx,name,opts) {
            if (name==='ea-bgm-stage-v1') assert.equal(opts.numberOfInputs,STAGE_LANES.length+2);
            const node=ctx.createGain();
            node.parameters=new Map(processors.get(name).parameterDescriptors.map(p=>[p.name,new node.gain.constructor()]));
            node.port={postMessage(){},close(){}};
            return node;
        }
    };
    try {
        const mix=synth.mix;
        await mix.depth.installStage();
        mix.limiter=mix.own(await installPeakLimiter(ctx,mix.userGain,mix.output));
        assert(mix.depth.stage && mix.limiter);
    } finally { delete globalThis.AudioWorkletNode; }
}
function ledger(r,quality) {
    const d=r.music.getMusicDiagnostics();
    const [nodes,sources,drums]=caps[quality];
    assert.equal(d.ownedNodes,r.ctx.live.size-r.base.size);
    assert.equal(d.activeBufferSources,r.ctx.sources.size);
    assert.equal(d.activeOscillators,0);
    assert(d.ownedNodes<=nodes && d.activeBufferSources<=sources);
    assert([...r.synth.voices.active].filter(v=>!v.critical && drum(v)).length<=drums);
    return d;
}
async function setup(quality,scene,level=5,bossId) {
    const r=await boundRig(quality);
    const m=r.music;
    m.setArrangement('layered');
    m.setScoreMode('leitmotif');
    await stage(r);
    assert.equal(r.ctx.live.size-r.base.size,99);
    m.requestMusicalScene({scene,level,bossId});
    assert.equal(m.getMacroFormState().effectiveMode,'macro64');
    return r;
}
async function verifyLeadUnisons() {
    let leads=0,shared=0,missing=0;
    let reproduced=false;
    for (const scene of ['boss_calm','boss_rage','combat','sanctuary']) {
        for (const preset of Object.keys(LEAD_TIMBRE_PRESETS)) {
            const boss=scene.startsWith('boss') ? 'boss.crucible' : undefined;
            const r=await setup('low',scene,5,boss);
            const {music,synth,transport}=r;
            try {
                music.setLeadTimbre(preset);
                music.setLeadFx({reverb:1.5,delay:1.5});
                const themes=new Map();
                const grid=[];
                music.subscribeTexture(n=>{
                    if (n.type!=='bgm:note' || n.startBeat>=64) return;
                    if (n.theme) themes.set(n.id,n);
                    if (!n.motifLead) return;
                    leads++;
                    if (!n.motifCycle) grid.push(n.structuralMidi);
                    const theme=themes.get(n.sharedVoiceId);
                    if (n.sharedVoiceId) {
                        shared++;
                        assert(theme?.played && n.when===theme.when && n.zoneId===theme.zoneId);
                        assert.equal(theme.offset,0);
                        assert.equal(n.offset,0);
                        assert.equal(n.performanceOffsetSec,0);
                    }
                    const voice=[...synth.voices.active].find(v=>v.id===(n.sharedVoiceId ?? n.id));
                    const source=voice?.nodes.find(node=>node.kind==='BufferSource');
                    const end=n.when+Math.max(n.duration,theme?.duration ?? 0)+Math.max(n.releaseSec,theme?.releaseSec ?? 0);
                    if (!source || !n.played || !(source.end>=end-.001 && voice.stopAt>=end-.001) ||
                        (!source.loop && source.startAt+source.buffer.duration/source.playbackRate.value<end-.001)) {
                        missing++;
                        console.log('short',scene,preset,n.startBeat,n.zoneId,source?.end,end);
                    }
                    if (scene==='boss_calm' && preset==='warm_cello' && n.startBeat===9) {
                        assert(theme && n.zoneId==='cello_sustain_057_v1');
                        reproduced=true;
                        console.log('PF09 shared beat 9',n.when,source.end,end);
                    }
                });
                music.start();
                r.advance(transport.timeAtBeat(64));
                assert.deepEqual(grid,LEITMOTIF_BARS.flatMap(row=>row.midi));
            } finally { await r.cleanup(); }
        }
    }
    console.log('PF09 macro64 4x6 leads',leads,'shared',shared,'missing',missing);
    assert(shared>0 && reproduced);
    assert.equal(missing,0);
}

function checkRetainedStrokes(notes,quality) {
    const variants=getSampleLoadPlan({quality}).variantsByArticulation;
    const streams=new Map();
    for (const n of range(notes,1,64).filter(drum)) {
        const key=n.articulation;
        const stream=streams.get(key) ?? [];
        const actual=zones.get(n.zoneId).variant;
        assert.equal(n.strokeIndex,stream.length,key+' skipped index at '+n.startBeat);
        assert.equal(n.variant,actual);
        assert(variants[key].includes(actual));
        if (variants[key].length===2) {
            if (key==='shaker') assert.notEqual(stream.at(-1),actual,'shaker direction');
            assert(!(stream.at(-1)===actual && stream.at(-2)===actual),
                key+' triple '+n.zoneId+' at '+n.startBeat);
        }
        stream.push(actual);
        streams.set(key,stream);
    }
    assert(streams.size>0);
    return streams.size;
}

async function stress(quality,scene,level=5,bossId) {
    const r=await setup(quality,scene,level,bossId);
    const notes=[],bars=[];
    let peak=0,buffers=0;
    r.music.subscribeTexture(e=>{
        if (e.type==='bgm:formChanged') bars.push(e);
        if (e.type!=='bgm:note') return;
        assert(e.played && e.voiceSource==='sample' && !e.fallbackReason,e.id+' '+e.scoreFailure);
        const zone=zones.get(e.zoneId);
        assert(zone && zone.role===e.role && e.midi>=zone.keyLo && e.midi<=zone.keyHi,e.id+' '+e.zoneId);
        const d=ledger(r,quality);
        peak=Math.max(peak,d.ownedNodes);
        buffers=Math.max(buffers,d.activeBufferSources);
        notes.push(e);
    });
    try {
        r.music.start();
        r.advance(64*240/BGM_PROFILES[scene].bpm+.14);
        assert.equal(bars.length,65);
        for (const [i,event] of bars.entries()) {
            assert.equal(event.barInForm,i%64+1);
            assert.equal(event.section,getMacroPosition(i).section);
            const lead=range(notes,i+1,i+1).filter(n=>n.motifLead && !n.motifCycle);
            assert.deepEqual(lead.map(n=>n.structuralMidi),LEITMOTIF_BARS[i%16].midi.slice(0,i===64?1:4));
        }
        const diag=r.music.getMacroDiagnostics();
        assert.equal(diag.drops,0);
        assert.equal(r.transport.lateSlots+r.transport.duplicateSlots,0);
        assert.equal(r.synth.voices.fallbacks,0);
        if (quality!=='low') console.log('PF07 RR',quality,scene,level,
            'streams',checkRetainedStrokes(notes,quality),'triples=0');
        console.log('PF08',quality,scene,bossId??'',level,'hits',notes.length,'peak',peak,buffers,
            'qualityOmissions',diag.qualityOmissions,'drops',diag.drops);
        if (level===5 && !bossId && ['combat','boss_rage'].includes(scene)) checkAction(notes);
        if (scene==='combat' && level===5) { checkForm(notes); checkFills(notes); }
        return notes;
    } finally { await r.cleanup(); }
}

async function controls() {
    const r=await setup('low','combat');
    const {music,advance,transport,synth,ctx}=r;
    const notes=[],forms=[];
    music.subscribeTexture(e=>{
        if (e.type==='bgm:note') notes.push(e);
        if (e.type==='bgm:formChanged') forms.push(e);
    });
    try {
        music.start();
        advance(.35);
        const generation=transport.generation;
        const waitBar=bar=>advance(transport.timeAtBeat(4*bar)+.03-ctx.currentTime);
        assert(!music.seekMacroBar(65));
        assert(music.seekMacroBar(16,null));
        waitBar(1);
        assert.equal(music.getMacroFormState().barInForm,16);
        for (const [section,b] of Object.entries(MACRO_SECTIONS)) {
            assert(music.jumpToMacroSection('Drive'));
            assert(music.jumpToMacroSection(section));
            const bar=transport.getPosition().bar;
            waitBar(bar+1);
            assert.equal(music.getMacroFormState().barInForm,b);
            assert.equal(transport.generation,generation);
        }
        for (const mode of ['solo','mute']) {
            assert(music.setDrumMonitorMode(mode));
            notes.length=0;
            advance(1.1);
            assert(notes.length && notes.every(n=>drum(n)===(mode==='solo')));
            const live=[...synth.voices.active];
            assert(live.length && live.every(v=>drum(v)===(mode==='solo')));
        }
        music.setDrumMonitor('full');
        for (const id of Object.keys(expectedFills)) {
            const contextual=id==='16' || id==='64';
            forms.length=0;
            if (contextual) assert(music.previewDrumFill(+id,id==='64' ? null : {repeat:1}));
            else assert(music.triggerDrumFillPreview('F'+id));
            notes.length=0;
            const b=transport.getPosition().bar;
            waitBar(b+2);
            const hits=notes.filter(n=>n.preview);
            assert.equal(hits.map(n=>n.slot+code[n.articulation]+n.velocity).join(' '),expectedFills[id]);
            if (contextual) {
                const seq=forms.filter(e=>e.previewId==='F'+id);
                assert.deepEqual(seq.map(e=>e.barInForm),[+id-1,+id,+id%64+1]);
                assert.deepEqual(seq.map(e=>e.effectiveBeat),[b*4+2,b*4+4,b*4+8]);
                assert.equal(music.getMacroFormState().barInForm,+id%64+1);
                assert(hits.every(n=>n.played && n.voiceSource==='sample'));
                waitBar(b+2.5);
                assert.equal(music.getMacroFormState().preview,null);
                assert.equal(forms.at(-1).effectiveBeat,b*4+10);
                const contour=notes.filter(n=>n.motifLead && n.played && n.startBeat>=b*4+2 && n.startBeat<b*4+10);
                // Combat's outer sections attack on slots 0/3/6/10.
                assert.deepEqual(contour.map(n=>n.structuralMidi),[
                    LEITMOTIF_BARS[14].midi[3],...LEITMOTIF_BARS[15].midi,...LEITMOTIF_BARS[0].midi.slice(0,3)]);
                assert.equal(transport.generation,generation);
                // Start the following test at a downbeat, outside the lookahead.
                waitBar(b+3);
            }
        }
        forms.length=notes.length=0;
        const start=transport.getPosition().bar;
        assert(music.previewDrumFill(64,{repeat:3}));
        waitBar(start+4);
        assert.deepEqual(forms.filter(e=>e.previewId).map(e=>e.barInForm),[63,64,1,63,64,1]);
        assert.equal(notes.filter(n=>n.preview && n.played).length,16);
        assert(music.cancelDrumPreview());
        notes.length=0;
        waitBar(start+6);
        assert(!notes.some(n=>n.preview || n.previewLanding));
        assert.equal(music.getMacroFormState().preview,null);
        console.log('PF10 preview 15/16/17 and 63/64/1 repeat=3 cancelled after 2 generationDelta=0');
        assert(music.triggerDrumFillPreview('F8'));
        waitBar(transport.getPosition().bar+1);
        assert(music.cancelDrumPreview());
        notes.length=0;
        waitBar(transport.getPosition().bar+1);
        assert(!notes.some(n=>n.preview || n.previewLanding));
        assert(music.seekMacroBar(4));
        waitBar(transport.getPosition().bar+1);
        notes.length=0;
        const change=music.requestMusicalScene({scene:'boss_rage',level:5});
        assert(change.accepted);
        const landing=r.director.bridge.intent.landingBeat;
        advance(transport.timeAtBeat(landing)+.4-ctx.currentTime);
        assert(notes.some(n=>n.textureId==='pickup'));
        assert(!notes.some(n=>n.startBeat<landing && (n.fill || (n.macro && drum(n) && n.startBeat>=landing-2))));
        assert.equal(music.getMacroFormState().barInForm,5);
        assert.equal(transport.generation,generation);
        assert.equal(music.getMacroDiagnostics().drops,0);
        assert.equal(transport.lateSlots+transport.duplicateSlots,0);
        console.log('PF06 previews=6 seek=6 monitor=solo/mute bridge fill overlap=0');
    } finally { await r.cleanup(); }
}
async function saturated() {
    const r=await setup('low','sanctuary',0);
    const {ctx,music,synth}=r;
    try {
        music.start();
        const strike=critical=>synth.voices.scheduleNote({id:'stress'+ctx.sources.size,role:'strings',
            midi:60,priority:90,critical},{when:.1,durationSec:1});
        while (ctx.sources.size<22) assert(strike(false));
        for (let i=0;i<6;i++) assert(strike(true));
        assert.equal(strike(true),null);
        const before=ledger(r,'low').ownedNodes;
        synth.mix.setScene(BGM_PROFILES.combat,.1);
        const d=ledger(r,'low');
        assert.equal(d.peakNodes,d.ownedNodes);
        assert.equal(d.ownedNodes,before+2);
        assert.equal(ctx.sources.size,28);
        assert(d.ownedNodes<=176);
        console.log('PF08 shared=99 Low 22+6 FX room',before,'->',d.ownedNodes,'/180');
    } finally { await r.cleanup(); }
}

const preset=MODERN_LEAD_PRESETS.harpsichord_bell;
assert(preset.filters[2][1]>=3.5 && preset.filters[2][2]>=-4 && preset.filters[3][2]>=0);
assert.equal(PUNCH_GLUE.combat[3],.030);
assert.equal(PUNCH_GLUE.boss_rage[3],.030);
for (const scene of ['combat','boss_rage','boss_calm']) {
    const kick={role:'perc',articulation:'kick',stackedAttack:true};
    assert.equal(resolveModernVoice(kick,null,{scene}).shape[1],scene==='boss_calm' ? .85 : 0);
    assert.equal(resolveModernVoice({...kick,stackedAttack:false},null,{scene}).shape[1],2.5);
}
for (const velocity of [35,55,80,100,127]) {
    const plan=resolveModernVoice({role:'pluck',velocity,articulation:'pluck'},null);
    assert(plan.attack>=.0005 && plan.attack<=.00095 && plan.sustain>=7800);
    assert.equal(plan.time,.070);
    assert(plan.shape[2]>=.024 && plan.shape[2]<=.036);
}
assert.equal(index.zones.length,144);
for (const quality of Object.keys(caps)) {
    const combat=await stress(quality,'combat');
    await stress(quality,'boss_rage');
    const four=await stress(quality,'combat',4);
    if (quality!=='low') {
        await stress(quality,'combat',3);
        await stress(quality,'boss_calm',4);
    }
    const drive=n=>range(n,17,32);
    assert(drive(combat).length>=drive(four).length*1.08);
    assert(drive(combat).some(n=>n.role==='brass') && !drive(four).some(n=>n.role==='brass'));
    if (quality==='low') {
        assert.throws(()=>checkFills(combat.filter(n=>n.fillId!=='F64')));
        assert.throws(()=>checkAction(combat.map(n=>({...n,velocity:76}))));
        assert.throws(()=>checkAction(combat.map(n=>n.role==='strings'?{...n,zoneId:'sustain'}:n)));
        assert.throws(()=>checkForm(combat.filter(n=>!low(n))));
    }
}
const quiet=await stress('low','sanctuary',1);
assert(!quiet.some(low));
for (const level of [4,5]) {
    const bass=checkBassBed(await stress('low','boss_calm',level));
    assert(bass>=.80,'Calm short bass ratio '+bass);
    console.log('PF07 boss_calm L'+level,'bass',bass.toFixed(4),'sustained roots 32/32');
}
const abyss=await stress('low','boss_rage',5,'boss.abyssRite');
assert.equal(range(abyss,1,64).filter(n=>n.theme).length,24*32);
await verifyLeadUnisons();
await controls();
await saturated();
console.log('PF macro64 Node PASS');
