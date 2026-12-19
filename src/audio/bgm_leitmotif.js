import { planCounterpoint } from './bgm_counterpoint.js';
import { planGroove, planPhraseFill } from './bgm_groove.js';
import { BGM_PROFILES } from './bgm_profiles.js';
import { VOICE_RECIPES } from './bgm_voice_recipes.js';
import { getDrumKit } from './bgm_drum_kit.js';

export const LEITMOTIF_ID = 'alchemy.echo.v1';
export const LEITMOTIF_RANGES = {
    bass:[32,46], cello:[45,60], strings:[50,81], pluck:[52,86], bell:[60,84],
    brass:[50,72], choir:[48,76], perc:[36,72],
};
export const DRUM_KEYS = Object.fromEntries(Object.entries(getDrumKit(2)).map(([key,drum])=>[key,drum.midi]));
export const GATE_LIMITS = {spiccato:{bass:.32,cello:.30,strings:.20},staccato:{brass:.30},
    pluck:{pluck:.85},hand:{bell:1.3},tubular:{bell:1.3}};

export function gateLimit(note) {
    return note.role === 'perc' ? .24 : GATE_LIMITS[note.articulation]?.[note.role] ?? Infinity;
}

// Sounding pitches, not transpositions of the previous scene's root.
// Each row holds the four structural notes, sixteenths, velocity and exit harmony.
export const LEITMOTIF_BARS = [
    [[62,63,62,57],[6,2,2,4],[84,72,88,76],'D5',38,[50,57,62],[62,57],[52,55]],
    [[57,58,57,62],[4,2,2,6],[73,65,76,82],'Dsus4',38,[50,55,57],[62,55],[62,65]],
    [[67,69,67,65],[4,4,2,4],[82,87,76,72],'Gm7/Bb',34,[55,58,62,65],[55,62],[58,62]],
    [[64,62,61,57],[4,4,2,2],[78,74,83,67],'A7sus4',33,[57,62,64,67],[57],[57,61]],
    [[62,63,62,57],[6,2,2,4],[87,75,91,80],'Dm/F',41,[50,53,57],[62,65],[62,64]],
    [[65,67,65,62],[4,4,2,4],[81,86,76,75],'Bbmaj7',34,[58,62,65,69],[62,65],[62,65]],
    [[67,65,64,62],[4,2,2,6],[86,78,74,82],'G7/B',35,[55,59,62,65],[55],[59,62]],
    [[64,67,58,61],[4,4,2,2],[82,89,76,92],'A7b9',33,[57,61,64,67,70],[57],[57,61]],
    [[62,61,62,67],[6,2,2,4],[86,71,89,91],'Dm(add11)',38,[50,53,57,67],[55],[62,65]],
    [[67,65,63,58],[4,2,2,6],[89,80,83,74],'Eb/G',43,[51,55,58],[55,58],[53,55]],
    [[58,62,67,69],[4,4,2,4],[78,83,91,96],'Gm(add9)',43,[55,58,62,69],[55,62],[62,65]],
    [[67,62,61,57],[4,4,2,2],[87,76,91,72],'A7sus4',33,[57,62,64,67],[57,55],[57,61]],
    [[62,63,62,57],[6,2,2,4],[93,80,96,83],'Dm(add11)/A',33,[50,53,57,67],[55],[58,62]],
    [[63,65,67,58],[4,4,2,4],[86,90,95,82],'Eb/G',43,[51,55,58],[55,58],[53,55]],
    [[58,61,64,61],[4,2,2,6],[89,97,102,94],'A7b9',33,[57,61,64,67,70],[57],[57,61]],
    [[62,57,61,62],[4,4,2,2],[97,78,88,92],'Dm',38,[50,53,57],[62,57],[57,61]],
].map(([midi,durations16,velocity,id,bass,tones,pivot,pickup]) =>
    ({midi,durations16,velocity,id,bass,tones,pivot,pickup,rest16:16-durations16.reduce((a,b)=>a+b)}));

export function getLeitmotifPosition(absoluteBar) {
    const sectionIndex = Math.floor(absoluteBar%16/4);
    return {absoluteBar,phraseIndex:Math.floor(absoluteBar/16),barInPhrase:absoluteBar%16+1,
        sectionIndex,section:['A',"A'",'B','Turn'][sectionIndex]};
}

const scales = {minor:[0,2,3,5,7,8,10],phrygian:[0,1,3,5,7,8,10],
    dorian:[0,2,3,5,7,9,10],harmonic:[0,2,3,5,7,8,11]};
export function getSharedHarmony(absoluteBar, slot16 = 0) {
    const bar = absoluteBar%16+1;
    const row = LEITMOTIF_BARS[bar-1];
    const resolve = row.id==='A7sus4' && slot16>=8;
    const tones = resolve ? [57,61,64,67] : row.tones;
    const id = resolve ? 'A7' : row.id;
    const color = bar===7 ? 'dorian' : [4,8,9,12,15,16].includes(bar) ? 'harmonic'
        : [1,5,10,13,14].includes(bar) ? 'phrygian' : 'minor';
    return {id,name:id,tonic:38,bass:row.bass,tones,pitchClasses:tones.map(x=>x%12),color,
        allowedPitchClasses:scales[color].map(x=>(x+2)%12),pivot:row.pivot,pickup:row.pickup,
        rootSemis:tones[0]-50};
}

const lanes = {brass:'brassCall',cello:'celloBow',strings:'stringBed',choir:'choirBed',
    bass:'pedal',bell:'bellAnchor',pluck:'ostinato'};
const themeBases = {brass:50,cello:50,pluck:69,strings:62,choir:50,bell:62};

export function planBossCountermotif({profile, absoluteBar, level}) {
    const theme = profile.theme;
    if (!theme || level<4) return [];
    const notes = [];
    for (const [i,position] of theme.slots.entries()) {
        const slot = position-(absoluteBar%2)*16;
        if (slot<0 || slot>=16) continue;
        for (const role of theme.instruments) {
            const midi = themeBases[role]+theme.motif[i];
            notes.push({role,slot,midi,textureId:lanes[role],theme:true,motifIndex:i,
                velocity:profile.scene==='boss_rage'?102:92,durationBeats:role==='pluck' ? .36 : .74,
                gain:.55,releaseSec:theme.release,depth:theme.depth,priority:99,fixed:false,
                articulation:'theme',articulationIntent:role==='choir'?'vowel':'legato'});
        }
    }
    return notes;
}

const leads = {
    sanctuary:['cello',-12,-12,.78],combat:['strings',0,2,.82],
    boss_calm:['brass',0,7,.84],boss_rage:['strings',12,13,.86],
};
// Move the whole phrase by a single octave, never individual notes. The
// written 57–69 contour therefore survives a change of instrument mid-bar.
export const LEAD_TIMBRE_PRESETS = Object.freeze({
    relay: {label:'交响接力'},
    harpsichord_bell: {label:'羽管键琴 + 钟',role:'pluck',shift:0,level:1.65},
    glass_bell: {label:'大教堂管钟',role:'bell',shift:12,level:1.48},
    organ_choir: {label:'圣咏管风琴',role:'choir',shift:0,level:1.06},
    warm_cello: {label:'温润大提琴',role:'cello',shift:-12,level:1},
    dark_brass: {label:'暗黑圆号',role:'brass',shift:0,level:.93},
});

export function arrangeLead(lane,preset,scene) {
    const settings = LEAD_TIMBRE_PRESETS[preset];
    const note=lane.find(n=>n.motifLead);
    if (!note) return lane;
    let lead=note;
    if (settings?.role) {
        const {role,shift,level}=settings;
        const midi=note.structuralMidi+shift;
        const articulation=role==='bell' ? (midi>=79?'hand':'tubular') :
            role==='choir' ? (midi<60?'vowel':'organ') : role==='pluck' ? 'pluck' : 'legato';
        lead={...note,role,midi,performedMidi:midi,octaveShift:shift,articulation,
            textureId:lanes[role],gain:note.gain*level,
            profileSnapshot:role==='brass' && scene==='sanctuary' ? BGM_PROFILES.boss_calm : note.profileSnapshot};
    }
    // A slot has one lead. Recheck its sounding pitch after orchestration:
    // displace an ordinary doubling, but keep both identities for a Boss unison.
    const unison=n=>n.role===lead.role && n.midi===lead.midi;
    const theme=lane.find(n=>n.theme && unison(n));
    // Timbre mapping can create a unison after the groove was planned.
    // Both score identities must use the theme's grid-aligned envelope.
    lead={...lead,sharedVoiceId:theme?.id,performanceOffsetSec:theme ? 0 : lead.performanceOffsetSec};
    const result=lane.filter(n=>n===note || n.theme || !unison(n))
        .map(n=>n===note ? lead : n===theme ? {...n,performanceOffsetSec:0} : n);
    const first=result.find(n=>n.motifLead && n.slot===0);
    if (preset==='harpsichord_bell' && first && !lane.some(n=>n.role==='bell')) {
        const midi=first.structuralMidi+12;
        result.push({...first,id:first.id+':chime',sharedVoiceId:undefined,motifLead:false,
            melody:false,leadChime:true,role:'bell',midi,performedMidi:midi,octaveShift:12,
            textureId:lanes.bell,articulation:midi>=79?'hand':'tubular',durationBeats:.48,
            priority:74,gain:first.gain*.19});
    }
    return result;
}
export function planLeitmotifBar({absoluteBar,scene,level,scoreSeed=12086,profile=BGM_PROFILES[scene],
    transitionState={}, previousVoiceState={}}) {
    const pos = getLeitmotifPosition(absoluteBar);
    const bar = pos.barInPhrase;
    const row = LEITMOTIF_BARS[bar-1];
    const harmony = getSharedHarmony(absoluteBar);
    const nextHarmony = getSharedHarmony(absoluteBar+1);
    const variantId = (scoreSeed+pos.phraseIndex)%4;
    const [role,octaveShift,offset,weight] = leads[scene];
    const rage = scene==='boss_rage', calm = scene==='boss_calm', quiet = scene==='sanctuary';
    const cadence = bar%4===0;
    const grid = cadence || calm ? row.durations16 : quiet ? [8,2,2,4] : rage ? [2,1,2,2]
        : [0,3].includes(pos.sectionIndex) ? [3,3,4,4] : [2,3,4,5];
    const notes = planBossCountermotif({profile,absoluteBar,level,harmony});
    const doublings = [];
    const structuralNotes = [];
    const support = (slot,role,midi,velocity,gain,durationBeats,extra={}) => {
        const note = {slot,role,midi,velocity,gain,durationBeats,textureId:lanes[role],priority:72,...extra};
        if (!note.fixed) doublings.push(note);
        notes.push(note);
    };
    for (let cycle=0;cycle<(rage && !cadence && level>=4 ? 2 : 1);cycle++) {
        let slot = cycle*8;
        for (const [i,m] of row.midi.entries()) {
            const velocity = row.velocity[i]+offset-cycle*6;
            const midi = m+octaveShift;
            const note = {slot,role,midi,velocity,textureId:lanes[role],durationBeats:grid[i]/4,
                motifLead:true,melody:true,motifId:LEITMOTIF_ID,motifIndex:i,motifCycle:cycle,
                structuralMidi:m,performedMidi:midi,octaveShift,priority:98,depth:'front',
                gain:weight*[.54,.60,.66,.72,.78,.84][level],articulation:'legato',releaseSec:.26};
            notes.push(note);
            structuralNotes.push(note);
            const edge = i===0 || i===3;
            const touch = Math.round(velocity*.68);
            if (quiet && edge) support(slot,'pluck',m,touch,.16,.45);
            if (quiet && i===3) support(slot,'bell',m+12,touch,.12,1.2);
            if (scene==='combat' && !edge) support(slot,'pluck',m,velocity-12,.38,.4);
            if (calm && edge) support(slot,'choir',m,velocity-12,.42,.86,{articulation:'organ'});
            if (calm && i===3) support(slot,'bell',m+12>78 ? m : m+12,touch,.21,1);
            if (rage && edge) support(slot,'pluck',m+12,velocity-20,.29,.35);
            if (rage && !slot) support(slot,'brass',m,velocity-8,.4,1.3);
            slot += grid[i];
        }
    }
    const pedal = profile.theme?.pedal ?? 1;
    support(0,'bass',harmony.bass,78,.35,4*pedal,{priority:100,fixed:true,releaseSec:.30});
    for (const slot of harmony.id==='A7sus4' ? [0,8] : [0]) {
        const chord = getSharedHarmony(absoluteBar,slot);
        const beats = harmony.id==='A7sus4' ? 2 : 4;
        for (const [i,m] of chord.tones.slice(0,3).entries()) {
            // The fifth and root hold through the 4-3 suspension. Only
            // the moving voice rearticulates, not the entire chord.
            if (slot && i!==1) continue;
            support(slot,'strings',m,74,.52+level*.012,i===1?beats:4,{fixed:true,depth:'rear',
                priority:i===0?95:76,panCenter:(i-1)*.32,releaseSec:.32});
        }
        if (!slot) support(slot,'choir',chord.tones.at(-1),72,.42,4,{fixed:true,depth:'rear',articulation:'organ',releaseSec:.38});
    }
    const harmonicContext = {at:slot=>getSharedHarmony(absoluteBar,slot),previousVoiceState,variantId};
    const args = {bar,level,profile,lead:structuralNotes,harmonicContext,transitionState,
        section:pos.section,barInPhrase:bar,guardLevel:transitionState.guardLevel};
    const answers = planCounterpoint(args);
    notes.push(...answers,...planGroove(args),...planPhraseFill(args));
    // Keep the old per-boss orchestration gestures, never their key shifts.
    // They displace a weak answer, not the four owners of the global tune.
    if (profile.sig && !profile.theme && level>=2) {
        const sig=profile.sig;
        const gestures=notes.filter(n=>['counterA','counterB','violaInner'].includes(n.textureId));
        for (const [i,n] of gestures.entries()) {
            const tones=getSharedHarmony(absoluteBar,n.slot).tones;
            const top=tones.at(-1);
            if ((sig.churchBell || sig.glassBells) && !i) {
                Object.assign(n,{role:'bell',textureId:'bellAnchor',midi:top+12,
                    articulation:top+12>=79?'hand':'tubular'});
            } else if (sig.fullChoir || sig.vocalChop) {
                Object.assign(n,{role:'choir',textureId:'choirBed',midi:top,
                    articulation:'organ',durationBeats:sig.vocalChop ? .23 : 1.4});
            } else if (sig.harpsichordArp) {
                Object.assign(n,{role:'pluck',textureId:'ostinato',midi:tones[i%tones.length]+12,
                    articulation:'pluck',durationBeats:.42});
            } else if (sig.fifthStab || sig.buildSweep) {
                Object.assign(n,{role:'brass',textureId:'brassCall',midi:tones[i%tones.length],
                    velocity:sig.buildSweep?60+n.slot*2:82,articulation:'staccato'});
            }
        }
    }
    const notesBySlot = Array.from({length:16},()=>[]);
    for (const note of notes.sort((a,b)=>b.priority-a.priority)) {
        const lane = notesBySlot[note.slot];
        const unison=lane.find(n=>n.role===note.role && n.midi===note.midi);
        if (unison && !note.theme && !note.motifLead) continue;
        // The bridge may consult the original pairing. Do not stretch the
        // Boss gate here: a live timbre change may separate the two notes.
        if (unison?.theme && note.motifLead) note.sharedVoiceId=unison.id;
        if (!note.theme && !note.motifLead && lane.some(n=>n.theme && Math.abs(n.midi-note.midi)===1))
            note.gain*=10**(-4/20);
        const articulation = note.role==='bell' ? (note.midi>=79?'hand':'tubular')
            : note.role==='pluck' ? 'pluck' : 'legato';
        const startBeat = absoluteBar*4+note.slot/4;
        lane.push({articulation,fixed:false,depth:'mid',...note,level,startBeat,plannedBeat:startBeat,
            performedMidi:note.midi,performanceOffsetSec:0,section:pos.section,phraseIndex:pos.phraseIndex,
            barInPhrase:bar,scoreGeneration:transitionState.generation ?? 0,strictSample:true,
            id:[LEITMOTIF_ID,absoluteBar,note.slot,note.textureId,lane.length].join(':')});
    }
    return {...pos,notesBySlot,structuralNotes:notesBySlot.flat().filter(n=>n.motifLead),variantId,doublings,
        harmony,nextHarmony,chord:harmony,nextChord:nextHarmony,motifId:LEITMOTIF_ID,
        voiceState:answers.voiceState};
}

export function validateScoreNote(note,zoneIndex) {
    const {role,midi,articulation} = note;
    const range = LEITMOTIF_RANGES[role];
    const valid = range && Number.isInteger(midi) && midi>=range[0] && midi<=range[1] &&
        (role!=='perc' || DRUM_KEYS[articulation]===midi) && (articulation!=='vowel' || midi<=59);
    const zone = valid && zoneIndex?.inspectVoiceZone(role,midi,articulation,{note,gateSec:note.durationSec});
    const ok = !!valid && (!zoneIndex || zone?.valid);
    const register=VOICE_RECIPES[role]?.range;
    const fold=register && Number.isInteger(midi) && midi>=0 && midi<=127 &&
        (midi<register[0] || midi>register[1]);
    return {ok,role,midi,articulation,zoneId:zone?.zoneId,reason:ok?null:fold?'fold':valid?'zone':'range'};
}
