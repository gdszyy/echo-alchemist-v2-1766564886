import { MACRO_LEVELS } from './bgm_profiles.js';
import { keepMacroPart } from './bgm_counterpoint.js';
import { gateLimit } from './bgm_leitmotif.js';
import { getDrumKit } from './bgm_drum_kit.js';
import { planDrumGroove, planDrumFill, mergeDrumEvents } from './bgm_drum_grooves.js';
import { planStringDrive, planBassPulse, planBrassMarcato, applyPhraseDynamics } from './bgm_action_ostinato.js';
import { SAMPLE_LIMITS, TRANSITION_RESERVE } from './bgm_voice_budget.js';

export const MACRO_SECTIONS=Object.freeze({Exposition:1, Drive:17, Climax:33, Breakdown:49, Build:57, Drop:61});
const names=Object.keys(MACRO_SECTIONS);
const DRUM_LIMITS={high:[10,13],medium:[9,12],low:[7,11]};

export function getMacroPosition(absoluteBar) {
    if (!Number.isSafeInteger(absoluteBar)) throw new RangeError('Invalid macro bar');
    const barInForm=((absoluteBar%64)+64)%64+1;
    const cycle=Math.floor((barInForm-1)/16);
    const sectionIndex=cycle<3 ? cycle : barInForm<=56 ? 3 : barInForm<=60 ? 4 : 5;
    return {absoluteBar,formIndex:Math.floor(absoluteBar/64),cycle,barInCycle:(barInForm-1)%16+1,
        barInForm,sectionIndex,section:names[sectionIndex]};
}

export function resolveMacroForm(context) {
    const pos=getMacroPosition(context.absoluteBar);
    const {section,barInForm:b}=pos;
    const {profile,scene=profile.scene,level=3}=context;
    const quiet=scene==='sanctuary';
    const calm=scene==='boss_calm';
    const action=!quiet && level>=2 && section!=='Breakdown';
    const dense=section==='Climax' || section==='Drop';
    const thin=b>=9 && b<=12;
    let strikes=action ? (calm || b<=4 || thin ? 4 : b<=24 ? 6 : 8) : 0;
    if (section==='Build' && action && !calm) strikes=[4,4,6,8][b-57];
    if (level===2) strikes=Math.min(4,strikes);
    const pedal=profile?.id==='boss.abyssRite' || thin || !strikes;
    const pulses=pedal ? 0 : b===57 ? 2 : (strikes<=4 || b<=8) && !calm ? 4 : 6;
    const marcato=action && level===5 && (dense || section==='Drive');
    let trimDb=MACRO_LEVELS[scene][pos.sectionIndex];
    if (scene==='combat' && b<=16) trimDb=[-.8,-.3,-1.5,0][Math.floor((b-1)/4)];
    if (section==='Drive' && b>24) trimDb+=.3;
    if (scene==='combat' && section==='Climax') trimDb=b<=40?.6:.8;
    if (scene==='combat' && section==='Breakdown') trimDb=b<=52?-4.3:-3.9;
    // Lift the return without boosting the final fill across the 64 → 1 seam.
    if (scene==='combat' && section==='Drop' && b<64) trimDb+=.5;
    if (section==='Build') trimDb+=(b-57)*.5;
    if (b===64) trimDb=.4;
    return {...context,...pos,scene,level,bpm:context.bpm ?? profile?.bpm ?? 120,trimDb,
        strikes,pulses,marcato,octaveAnswer:dense && (level>=3 || quiet && level>0),drumDensity:quiet?.15:
            section==='Breakdown'?.12:Math.min(1,level/5+(dense?.15:0))};
}

function rank(n) {
    if (n.transition || n.pivot || n.textureId==='pickup') return 1;
    if (n.theme || n.motifLead || n.fixed) return 2;
    if (n.fill || n.build) return 4;
    if (n.accent || n.landing || (n.role==='bass' && n.slot%4===0)) return 3;
    if (n.motifDoubling) return 6;
    if (n.role==='cello' || n.role==='bass') return 7;
    if (n.articulation==='hatClosed' || n.articulation==='hatOpen') return 8;
    if (['shaker','snareGhost','anvil','frameDrum'].includes(n.articulation)) return 9;
    return 5;
}

// Include the binding horizon and the asynchronous ended callback. Occupancy
// rows are read-only; only the actual allocator can release a physical ticket.
export function reserveBarVoices(plan,occupancy=[],limits={}) {
    const {quality='high',bpm,timeAtBeat}=plan.form;
    const caps=SAMPLE_LIMITS[quality];
    const [soft,hard]=DRUM_LIMITS[quality];
    const max=limits.buffers ?? caps.buffers-TRANSITION_RESERVE;
    const time=timeAtBeat ?? (beat=>beat*60/bpm);
    const kit=getDrumKit(2);
    const intervals=[];
    const notesBySlot=Array.from({length:16},()=>[]);
    const first=time(plan.absoluteBar*4)-.12;
    for (const v of occupancy) {
        if (v.stopAt+.035<=first) continue;
        if (!v.critical) intervals.push({start:v.startedAt,end:v.stopAt+.035,drum:v.role==='perc',
            regular:!v.fixed && !v.core});
    }
    const notes=plan.notesBySlot.flat().sort((a,b)=>rank(a)-rank(b) || b.priority-a.priority);
    const omissions=[];
    for (const note of notes) {
        const drum=note.role==='perc';
        const regular=note.priority<85 && !note.theme;
        const onset=time(note.startBeat);
        const start=onset-.12;
        const gate=Math.min(gateLimit(note),time(note.startBeat+note.durationBeats)-onset);
        const tail=drum && !note.rollStroke ? kit[note.articulation].maxSec :
            gate+(note.releaseSec ?? .20);
        const end=onset+tail+.035;
        const overlaps=intervals.filter(v=>v.start<end && v.end>start);
        const checkpoints=[start,...overlaps.filter(v=>v.start>start).map(v=>v.start)];
        const quota=note.fill || note.build || note.landing ? hard : soft;
        const tooMany=checkpoints.some(t=>{
            let all=0,ordinary=0,drums=0;
            for (const v of overlaps) if (v.start<=t && v.end>t) {
                all++;
                if (v.regular) ordinary++;
                if (v.drum) drums++;
            }
            return all>=max || (regular && ordinary>=caps.regular) || (drum && drums>=quota);
        });
        if (tooMany && rank(note)>2) {
            omissions.push(note.id);
            continue;
        }
        notesBySlot[note.slot].push(note);
        intervals.push({start,end,drum,regular});
    }
    return {...plan,notesBySlot,qualityOmissions:omissions.length,omittedIds:omissions,
        planned:notes.length,admitted:notes.length-omissions.length};
}

export function planPerformanceBar(basePlan,context) {
    const c=resolveMacroForm({...context,suspension:basePlan.chord.id==='A7sus4'});
    const bar=c.playbackBar ?? c.absoluteBar;
    const groove=planDrumGroove(c);
    const fill=planDrumFill(c);
    const drums=mergeDrumEvents(groove,fill,c);
    const score=basePlan.notesBySlot.flat().filter(n=>keepMacroPart(n,c));
    if (c.scene==='sanctuary' && fill.length && !c.preview && !c.bridgeOccupied)
        score.push({role:'bell',midi:basePlan.chord.tones[0]+12,slot:15,fill:true,fillId:fill[0].fillId,
            lane:'chime',textureId:'bellAnchor',durationBeats:.35,priority:70,velocity:53,gain:.12,articulation:'tubular'});
    if (c.scene==='combat' && c.level===5 && (c.section==='Drive' || c.section==='Climax')) {
        // Answer the bows in the holes between strokes, not on top of the brass.
        for (const slot of [1,9]) score.push({role:'pluck',slot,midi:basePlan.chord.tones[0]+12,
            lane:'pickReply',textureId:'ostinato',articulation:'pluck',velocity:80,gain:.24,
            durationBeats:.28,releaseSec:.07,priority:72});
    }
    if (c.octaveAnswer) {
        const midi=basePlan.structuralNotes[0].structuralMidi+12;
        score.push({role:'bell',midi,slot:6,motifDoubling:true,articulation:midi>=79?'hand':'tubular',
            lane:'octaveAnswer',textureId:'bellAnchor',durationBeats:.55,releaseSec:.10,
            priority:73,velocity:79,gain:.19});
    }
    const notesBySlot=Array.from({length:16},()=>[]);
    const events=[...score,...planStringDrive(c),...planBassPulse(c),...planBrassMarcato(c),...drums];
    let plannedOmissions=groove.filter(n=>n.slot>=(fill[0]?.slot ?? 16)).length;
    const guardOmissions=c.bridgeOccupied ? fill.length : 0;
    for (const n of events.sort((a,b)=>rank(a)-rank(b) || b.priority-a.priority)) {
        // A preview can enter or leave at beat 2. Do not reserve unheard slots.
        if (n.slot<(c.firstSlot ?? 0) || n.slot>=(c.endSlot ?? 16)) continue;
        if (c.barInForm===64 && n.action && n.slot>=8) { plannedOmissions++; continue; }
        const lane=notesBySlot[n.slot];
        // The sustained root and its short bow attack use distinct samples.
        if (!n.theme && !n.motifLead && lane.some(x=>x.role===n.role && x.midi===n.midi &&
            !(x.lane==='rootBed' && n.lane==='pulse' && n.articulation==='spiccato') &&
            (n.role!=='perc' || x.articulation===n.articulation))) {
            plannedOmissions++;
            continue;
        }
        const startBeat=bar*4+n.slot/4;
        const id=n.id ?? ['macro',bar,n.slot,n.lane,n.midi].join(':');
        const note=applyPhraseDynamics({depth:'mid',fixed:false,...n,id,macro:true,level:c.level,
            performedMidi:n.midi,startBeat,plannedBeat:startBeat,strictSample:true},c);
        if (c.barInForm===64) note.gain*=10**(-.7*n.slot/300);
        lane.push(note);
    }
    const plan={...basePlan,absoluteBar:bar,notesBySlot,form:c,plannedOmissions,guardOmissions,
        fillId:fill[0]?.fillId ?? null,structuralNotes:notesBySlot.flat().filter(n=>n.motifLead)};
    return reserveBarVoices(plan,context.occupancy);
}
