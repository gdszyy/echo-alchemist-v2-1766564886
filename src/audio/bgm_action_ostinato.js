import { getSharedHarmony } from './bgm_leitmotif.js';
import { macroOffset } from './bgm_groove.js';

const ACCENTS=[12,-10,2,-6,5,-12,4,-8,10,-9,1,-5,6,-11,3,-7];
const ranges={bass:[58,116,14],strings:[52,118,16],cello:[52,112,15],choir:[50,100,10],
    pluck:[48,112,16],brass:[66,122,16],bell:[52,106,12]};

const phrases={
    combat:{strings:[104,76,91,99,73,87],fast:[108,70,89,65,101,74,86,62],
        cello:[85,95,79,99],bass:[108,78,94,103,88,81],brass:[110,102,91]},
    boss_calm:{strings:[94,72,97,81],bass:[108,93,82,104,90,84],brass:[112,93,105]},
    boss_rage:{strings:[115,77,89,98,108,72,93,100],cello:[88,96,87,104],
        bass:[115,88,97,111,85,100],brass:[118,91,113,87,105]},
};
const weights={bass:1,strings:.9,cello:.75,pluck:.95,choir:.2,brass:.8,shaker:.75,hatClosed:1.1,hatOpen:1.1};

function stroke(role,slot,midi,seconds,gain,velocity,context) {
    const brass=role==='brass', bass=role==='bass';
    return {role,slot,midi,velocity,gain,
        textureId:{bass:'bassPulse',cello:'celloBow',strings:'stringBed',brass:'brassCall'}[role],
        articulation:brass?'staccato':'spiccato',articulationIntent:brass?'marcato':'spiccato',
        lane:brass?'marcato':bass?'pulse':role+'Drive',depth:'mid',action:true,
        priority:bass && slot%4===0 ? 93 : brass ? 81 : 78,
        durationBeats:seconds*context.bpm/60,releaseSec:brass?.07:role==='cello'?.06:.05};
}

export function planStringDrive(c) {
    if (!c.strikes) return [];
    const slots=c.scene==='boss_rage' ? [0,2,3,6,8,10,11,14] :
        c.scene==='boss_calm' ? [0,6,8,14] : c.strikes>=8 ? [0,2,5,7,8,10,13,15] :
        c.strikes>=6 ? [0,3,6,8,11,14] : [0,4,8,12];
    const phrase=phrases[c.scene];
    const velocity=c.scene==='combat' && c.strikes>=8 ? phrase.fast : phrase.strings;
    const gate=c.scene==='boss_rage' ? .095 : c.scene==='boss_calm' ? .16 : .118;
    // Voice the upper chord above the held root; no unison re-attack.
    const out=slots.slice(0,c.strikes).map((slot,i)=>{
        const tones=getSharedHarmony(c.absoluteBar,slot).tones;
        const upper=tones[0]+12;
        const midi=slot%8===0 ? upper : tones[Math.min(tones.length-1,1+(i+c.cycle)%3)];
        return stroke('strings',slot,midi,gate,.34,velocity[i],c);
    });
    if (phrase.cello && c.level>=4 && c.strikes>=6) {
        const rage=c.scene==='boss_rage';
        for (const [i,slot] of (rage?[1,5,9,13]:[2,6,10,14]).entries()) {
            const tones=getSharedHarmony(c.absoluteBar,slot).tones;
            const midi=tones[1];
            out.push(stroke('cello',slot,midi>60?midi-12:midi,rage?.11:.14,.29,phrase.cello[i],c));
        }
    }
    return out;
}

export function planBassPulse(c) {
    if (!c.pulses) return [];
    const slots=c.scene==='boss_rage'?[0,2,6,8,10,14]:c.scene==='boss_calm'?[0,4,6,8,12,14]:
        c.pulses>=6?[0,3,6,8,12,14]:[0,4,8,12];
    const notes=slots.slice(0,c.pulses).map((slot,i)=>{
        const root=getSharedHarmony(c.absoluteBar,slot).bass;
        const fifth=root+7>46 ? root-5 : root+7;
        return stroke('bass',slot,i===1 || i===4 ? fifth : root,c.scene==='boss_rage'?.125:.15,
            slot%4?.43:.59,phrases[c.scene].bass[i],c);
    });
    // Bars without pulses already keep the score's pedal. Leave the build
    // clear for the roll, and let the sustained root decay across the barline.
    if (c.section!=='Build' && c.section!=='Breakdown') {
        // The sparse Combat opening needs more support between short bows.
        const combatGain=c.section==='Exposition' ? .19 : .11;
        const gain=c.scene==='combat' ? combatGain : c.scene==='boss_calm' ? .13 : .14;
        notes.push({role:'bass',slot:0,midi:getSharedHarmony(c.absoluteBar,0).bass,
            textureId:'pedal',lane:'rootBed',fixed:true,articulation:'sustain',
            durationBeats:4,releaseSec:.14,velocity:62,gain,priority:90});
    }
    return notes;
}

export function planBrassMarcato(c) {
    if (!c.marcato) return [];
    const slots=c.scene==='boss_rage'?[0,3,8,11,12]:c.scene==='boss_calm'?[0,6,12]:[0,8,12];
    return slots.map((slot,i)=>{
        const tones=getSharedHarmony(c.absoluteBar,slot).tones;
        return stroke('brass',slot,tones[i%tones.length],c.scene==='boss_calm'?.20:.14,.33,
            phrases[c.scene].brass[i],c);
    });
}

export function applyPhraseDynamics(note,c) {
    let hash=c.scoreSeed ?? 12086;
    for (const ch of note.id) hash=Math.imul(hash^ch.charCodeAt(0),16777619);
    const random=(hash>>>0)/4294967296;
    const u=((c.absoluteBar%4)*16+note.slot)/64;
    const breath=-Math.cos(2*Math.PI*u);
    const accent=ACCENTS[note.slot];
    const {role,slot,articulation}=note;
    const jitter=6*random-3;
    let v=note.velocity;
    if (!note.theme && !note.fill && !note.build) {
        if (role==='perc') {
            const [min,max]=articulation==='snareGhost'?[38,52]:note.accent?[105,122]:[38,122];
            v=Math.min(max,Math.max(min,v+breath*7+jitter+accent*(weights[articulation] ?? 0)));
        } else {
            const [low,high,depth]=note.motifLead ? [48,122,c.section==='Climax'?24:19] :
                note.fixed && role==='strings' ? [54,94,9] : ranges[role];
            v=(note.motifLead ? 88+(v-88)*.72 : v)+depth*breath+jitter+
                (note.fixed ? 0 : accent*(note.motifLead?.45:weights[role] ?? .75));
            v=Math.min(high,Math.max(low,v));
        }
    }
    // Drum hits and short bows reinforce each other in the full ensemble.
    const stackedAttack=c.scene!=='sanctuary' && (role==='perc' || note.action===true) &&
        (c.section==='Drive' || c.section==='Climax' || c.section==='Drop');
    return {...note,stackedAttack,velocity:Math.round(v),performanceOffsetSec:macroOffset(note,c.bpm,random),
        gain:note.gain*10**(c.trimDb/20)};
}
