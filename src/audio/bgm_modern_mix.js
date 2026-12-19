import { resolvePerformanceOffset } from './bgm_groove.js';
import { randomStream } from './bgm_midi_adapter.js';

// Absolute targets, not deltas on top of the Classic EQ. Arrays of filter
// coefficients and lane descriptors are also cloned into the audio thread.
function frozen(value) {
    for (const child of Object.values(value)) if (child && typeof child==='object') frozen(child);
    return Object.freeze(value);
}
// bands is the nominal T15a curve. correction is the measured residual on the
// five post-compressor bands (52/150/body/2100/8500 Hz), in dB. The two earlier
// stages are the low string body at 194 Hz and the dry lane shelf at 5.4 kHz.
export const MODERN_MOTIF_BALANCE = frozen({
    sanctuary: {
        // Move the cut below the viola body instead of boosting the entire
        // 250–1000 Hz band (already near the top of its reference range).
        // Restore the pick's upper partials after the performance envelope.
        // Use the 8.5 kHz shelf, not the 2–6 kHz attack or Combat's level curve.
        bands:[8,-.4,-2,3.6,2], correction:[5.55,-4.25,-1.4,-3.9,8.1], bodyDb:11, airDb:-1.5, attackLift:.220,
        bodyCut:[350,1.2], presence:[5100,1.6,-2.25],
        sum:1.55, side:[165,110,255,.85,.4,2.32,-3.5],
        room:[.36,3.6], er:[32,36,40,45,50,55], glue:[-17.5,1.8,8,.028,.180,1.22],
        lead:[8.5,1850,.85,3.6], box:[310,.85,-2.5], pocket:[1950,.88,-5.2], bass:[3.5,-3.6,0,5,105],
    },
    combat: {
        bands:[4,1.8,-1,-3,8], correction:[6.5,-1.5,-3.6,-1.65,10], bodyDb:5.5, airDb:10, attackLift:-.49,
        sum:3.35, side:[170,110,250,.9,-.4,2.88,-3.2],
        room:[.32,2.95], er:[24,28,32,37,43,50], glue:[-18.5,2,8,.024,.145,1.24],
        lead:[2.25,2300,.90,-.6], box:[340,.95,-1.8], pocket:[2200,.90,-3], bass:[2.2,-2.2,-1.8,5,105],
    },
    boss_calm: {
        bands:[6,2.2,-1.5,0,7], correction:[10,-.45,-3.9,2.7,11.9], bodyDb:2.2, airDb:10, attackLift:-.02,
        sum:3.55, side:[165,110,260,.9,.3,2.15,-3],
        room:[.32,2.15], er:[36,39,43,47,51,55], glue:[-18,1.9,9,.027,.165,1.21],
        lead:[.21,1850,.85,-.45], box:[300,.90,-2], pocket:[1900,.80,-2.8], bass:[1.5,-1.8,-1.5,6,125],
    },
    boss_rage: {
        bands:[6,0,-1.5,-2,7], correction:[10,.4,-2.2,-.6,12.7], bodyDb:3.6, airDb:1, attackLift:-.33,
        // Allow the upper band to narrow independently of the orchestral image.
        presence:[5250,1.4,-2.95], highSideDb:-3.25,
        sum:3.25, side:[180,120,240,.85,-1.6,2.55,-8.2],
        room:[.30,3.25], er:[22,26,30,35,42,49], glue:[-18.5,2,8,.022,.125,1.23],
        lead:[4.05,2500,.95,-1.05], box:[320,.90,-1.5], pocket:[2350,.95,-3.4], bass:[1.5,-2,-2.3,4,95],
    },
});

function preset(db,attack,sustain,filters,bedCut=0) { return {db,attack,sustain,filters,bedCut}; }
// Three peaking filters [Hz, Q, dB] and an optional absolute air shelf.
// Relay follows the scene. Named soloists replace, not stack, its shelf.
export const MODERN_LEAD_PRESETS = frozen({
    relay:preset(0,0,0,[[340,.9,-1],[2100,.9,.8],[2643,4,-1.5]]),
    harpsichord_bell:preset(-2.05,.0006,12800,[[330,1,-2.4],[1900,.9,.8],[4050,3.6,-3.9],[8200,0,.5]]),
    glass_bell:preset(7.6,.0035,10000,[[720,.8,1.5],[1900,.9,1.8],[3803,8,-7],[5400,0,-5]]),
    organ_choir:preset(5,.028,5200,[[365,.95,-5.5],[1850,.8,4.5],[2619,3.5,-1.5],[7000,0,2]],1.5),
    warm_cello:preset(2.4,.018,4100,[[285,.85,-3.5],[1750,.8,5],[2742,4,-2.5],[5400,0,0]]),
    dark_brass:preset(7.2,.014,6200,[[330,.9,-1.5],[1550,.85,1.2],[2742,7,-7],[5400,0,-3]]),
});
// Combat L3 is the reference. Use the existing presence and air bands, not
// another shelf at 4 kHz. All other scenes keep their own calibrated balance.
export const MODERN_INTENSITY = frozen([
    {trimDb:-1.5, presenceDb:-1.55, airDb:-2.1},
    {trimDb:-1.11, presenceDb:-1.1, airDb:-1.45},
    {trimDb:-.6, presenceDb:-.57, airDb:-.8},
    {trimDb:0, presenceDb:0, airDb:0},
    {trimDb:.28, presenceDb:.55, airDb:.7},
    {trimDb:.74, presenceDb:1.05, airDb:1.45},
]);
export const ORCHESTRAL_STAGE = frozen({
    lead:[-.025,.02], chime:[.04,.01], bass:[0,0], kick:[0,0],
    strings:[-.43,.045], inner:[-.26,.04], lowStrings:[-.14,.035], viola:[-.19,.035],
    cello:[.32,.045], pluck:[-.23,.04], bell:[.26,.045], brass:[.36,.04],
    choirL:[-.48,.04], choirR:[.48,.04], frameDrum:[.15,.035], rim:[-.31,.04],
    anvil:[.39,.045], cymbal:[-.45,.045], gong:[.16,.03],
    snare:[.06,0],snareGhost:[.09,0],hatClosed:[-.32,0],hatOpen:[-.32,0],
    shaker:[.34,0],tomHigh:[-.30,0],tomMid:[-.02,0],tomLow:[.28,0],
    crashL:[-.43,0],crashR:[.39,0],taiko:[0,0],timpani:[0,0],
});
export const PUNCH_GLUE=frozen({
    sanctuary:[-17.5,1.8,8,.030,.150,1.20], combat:[-18,1.85,8,.030,.130,1.175],
    boss_calm:[-18.5,1.9,9,.030,.145,1.19], boss_rage:[-17,1.8,8,.030,.115,1.18],
});

// Attack (ms), pick boost (dB), settling time (ms), opening and held cutoff.
const attacks=frozen({
    kick:[.45,2.5,32,11500,7000],snare:[.40,2.2,26,16500,11500],
    snareGhost:[.80,.5,22,12500,8500],hatClosed:[.25,.6,14,17800,15500],
    hatOpen:[.35,.4,35,17800,14500],shaker:[.30,.3,12,16800,14000],
    tom:[.60,1.8,35,13500,8000],taiko:[.90,2.2,50,11500,6200],
    timpani:[1,1.8,48,9000,5400],crash:[.65,.3,60,17800,14800],gong:[1,.2,90,14500,9500],
    strings:[1.2,1.7,28,11000,6500],bass:[1.6,1.8,32,3100,1900],
    cello:[1.4,1.5,30,7400,4200],brass:[2,2,35,11500,7200],
});
// dB above the held level. Leave a positive rise after the Calm kit's 0.9 dB trim.
const ensembleBoost=frozen({
    kick:.85,snare:1.0,tom:1.15,taiko:1.3,timpani:1.2,strings:.8,bass:.75,cello:.9,brass:1,
});
// Dense action hits already carry the v2 kick transient in the sample itself.
const actionBoost=frozen({...ensembleBoost,kick:0,snare:.30,bass:.15,strings:.20,brass:.30});
const pickLayers=[
    [45,.95,.5,24,10500,7800],[67,.8,1.1,28,13500,9800],
    [90,.65,1.6,32,15500,11500],[114,.5,2.1,36,17500,13000],
];
function pickAttack(velocity) {
    const v=Math.max(45,Math.min(114,velocity));
    const i=Math.max(1,pickLayers.findIndex(layer=>layer[0]>=v));
    const a=pickLayers[i-1], b=pickLayers[i], u=(v-a[0])/(b[0]-a[0]);
    return a.slice(1).map((x,j)=>x+(b[j+1]-x)*u);
}

const cutoff = {
    bass:[1500,950,.085,.60], celloLead:[6100,3800,.11,.62], cello:[4800,2900,.1,.60],
    stringsLead:[10500,7800,.11,.62], strings:[6800,4200,.15,.58], pluck:[13800,8700,.07,.60],
    bell:[14200,10400,.14,.58], brass:[8700,5600,.095,.60], choir:[7400,4300,.15,.58],
    bassDrum:[5200,2700,.055,.60], timpani:[7600,4100,.075,.60], frameDrum:[11500,7100,.06,.58],
    rim:[13700,9000,.065,.55], cymbal:[16800,12500,.19,.55],
};

export function resolveMixProfile({scoreMode,voiceEngine,sampleReady,hybridSafe,stemActive,
    requestedMixProfile,mixProfile}) {
    return scoreMode==='leitmotif' && voiceEngine==='sample' && sampleReady && !hybridSafe && !stemActive &&
        (requestedMixProfile ?? mixProfile)!=='classic' ? 'modern' : 'classic';
}
export function resolveMixTargets({profile,mode,level=0,preset='relay'}) {
    const scene=profile.scene;
    const modern=mode==='modern';
    const target=modern ? MODERN_MOTIF_BALANCE[scene] : null;
    const intensity=MODERN_INTENSITY[modern && scene==='combat' ? level : 3] ?? MODERN_INTENSITY[3];
    return {scene,mode,level,preset,target,intensity,space:target?.room[0] ?? profile.send,
        calibration:target?.room[1] ?? 1,irVersion:modern?'modern-v1':'classic-v1'};
}

function hash(note) {
    let value=note.seed ?? 12086;
    for (const ch of String(note.id ?? note.midi)) value=Math.imul(value^ch.charCodeAt(0),16777619);
    return value>>>0;
}
function seat(note,articulation) {
    if (note.leadChime) return 'chime';
    if (note.motifLead) return 'lead';
    if (note.role==='perc') {
        if (articulation==='crash') return note.variant===2 ? 'crashR' : 'crashL';
        if (articulation==='taiko' || articulation==='timpani') return articulation;
        if (note.midi<=45 || articulation==='bassDrum') return 'kick';
        return Object.hasOwn(ORCHESTRAL_STAGE,articulation) ? articulation : 'cymbal';
    }
    if (note.role==='strings') {
        if (note.textureId==='violaInner') return 'viola';
        return note.midi>=67 ? 'strings' : note.midi>=55 ? 'inner' : 'lowStrings';
    }
    if (note.role==='choir') return ((note.pan ?? note.panCenter) || ((note.absoluteBar ?? Math.floor(note.startBeat/4))%2 ? 1 : -1))<0 ? 'choirL':'choirR';
    return note.role;
}
export function resolveStageAnchor(note,{articulation=note.articulation}={}) {
    const [anchor,jitter]=ORCHESTRAL_STAGE[seat(note,articulation)];
    const offset=note.pan ?? note.panCenter ?? (hash(note)/2147483648-1);
    return anchor+jitter*Math.max(-1,Math.min(1,offset));
}

// Inputs 0/1 carry the existing echo and cathedral sends. Other lanes have
// independent dynamics; the output index preserves the original dry bus.
export const STAGE_LANES = frozen(Object.keys(ORCHESTRAL_STAGE).flatMap(key=>{
    const lead=key==='lead'||key==='chime';
    const outputs=key==='lead' ? [1,3] : key==='viola' ? [4] : key==='cello' ? [3,2] :
        ['strings','inner','lowStrings','bass','choirL','choirR'].includes(key) ? [1,2] : [1];
    const weight={bass:0,kick:0,cello:.7,pluck:.65,bell:.45,brass:.7}[key] ??
        (['frameDrum','rim','anvil','cymbal','gong','snare','snareGhost','hatClosed','hatOpen',
            'shaker','tomHigh','tomMid','tomLow','crashL','crashR','taiko','timpani'].includes(key) ? .15 : 1);
    return outputs.map(out=>({key,out,lead,weight,pan:ORCHESTRAL_STAGE[key][0]}));
}).concat(['brass','strings','pluck','choirL','choirR','cello'].map(key=>({
    key,out:key==='cello'?3:1,weight:.35,pan:ORCHESTRAL_STAGE[key][0],theme:true,
}))));
export function resolveModernVoice(note,recipe,{sampleRate=48000,zone,preset='relay',fixed=note.fixed,packVersion=2,scene}={}) {
    const kind=zone?.articulation ?? note.articulation;
    const key=seat(note,kind);
    const lead=!!(note.motifLead || note.leadChime);
    const out=fixed ? 2 : key==='viola' ? 4 : note.role==='cello' ? 3 : 1;
    const theme=note.theme && !lead && !fixed;
    let lane=STAGE_LANES.findIndex(l=>l.key===key && l.out===out && !!l.theme===!!theme);
    if (lane<0) lane=STAGE_LANES.findIndex(l=>l.key===key && l.out===out);
    const timbre=lead && MODERN_LEAD_PRESETS[preset];
    const name=note.role==='perc' ? kind : lead && ['strings','cello'].includes(note.role) ? note.role+'Lead' : note.role;
    const [attack,held,time,q]=cutoff[name] ?? (kind==='crash'?cutoff.cymbal:cutoff.rim);
    const ceiling=.45*Math.min(sampleRate,(zone?.buffer.sampleRate ?? sampleRate)*(zone?.playbackRate ?? 1));
    const instrument=note.role==='perc' ? (kind?.startsWith('tom')?'tom':kind) : note.role;
    const data=packVersion!==2 || note.theme ? null : note.role==='pluck' ? pickAttack(note.velocity ?? 80) :
        note.role==='perc' || ['spiccato','staccato'].includes(kind) ? attacks[instrument] : null;
    if (data) {
        const [rise,soloBoost,settle,open,body]=data;
        const boosts=scene==='combat' || scene==='boss_rage' ? actionBoost : ensembleBoost;
        const boost=note.stackedAttack ? boosts[instrument] ?? soloBoost : soloBoost;
        return {key,port:lane<0 ? null : lane+2,pan:resolveStageAnchor(note,{articulation:kind}),
            cutoff:Math.min(ceiling,open),sustain:Math.min(ceiling,body),q:.58,time:note.role==='pluck' ? .070 : settle/1000,
            shape:[rise/1000,boost,settle/1000],attack:rise/1000,gain:1};
    }
    const openness=Math.min(1.15,Math.max(.82,1+((note.velocity ?? 80)-80)*.003));
    return {key,port:lane<0 ? null : lane+2,pan:resolveStageAnchor(note,{articulation:kind}),
        cutoff:Math.min(ceiling,attack*openness),sustain:Math.min(ceiling,(timbre?.sustain || held)*openness),
        time,q,attack:timbre?.attack || 0, gain:note.leadChime ? .12/.19 : 1};
}

const velocityBounds = {
    bass:[64,94], choir:[58,86], strings:[60,91], cello:[57,98],
    frameDrum:[54,98], timpani:[68,108], pluck:[48,102],
};
const phraseArc=[-4,1,6,-3];
const contourEnd=[3,3,2,-5];

export function applyModernPerformance(note,context={}) {
    const out={...note};
    const {slot,role,articulation}=note;
    if (note.theme || note.critical || note.transition) {
        out.performanceOffsetSec=0;
        return out;
    }
    if (!Number.isInteger(slot)) return out;
    const bar=context.absoluteBar ?? Math.floor((note.startBeat ?? 0)/4);
    const scene=context.profile?.scene ?? context.scene;
    const stream=role==='perc' ? 'pulse:' : 'performance:';
    const random=randomStream(context.seed ?? 12086,stream+note.id);
    const jitter=Math.round(6*random()-3);
    if (!note.motifLead && !note.leadChime) {
        const i=bar%4;
        const accent=slot===0 ? 7 : slot===8 ? 4 : slot%4===0 ? 1 : slot%2===0 ? -3 : -6;
        const contour=i===3 ? 2-7*slot/15 : contourEnd[i]*slot/15;
        // Centre repeated accents: pedals, the drum pulse and off-beat answers
        // otherwise change their section's mean loudness with each subdivision.
        const bias=note.fixed ? 7 : role==='perc' ? (articulation==='frameDrum' ? 2 : 4)
            : note.textureId==='counterB' ? -6 : role==='cello' ? -3 : 0;
        const [lo,hi]=velocityBounds[role==='perc' ? articulation : role] ?? [1,127];
        const velocity=Math.round(note.velocity+phraseArc[i]+accent+contour+jitter-bias);
        out.baseVelocity=note.velocity;
        out.velocity=Math.max(lo,Math.min(hi,velocity));
        if (articulation==='ghost') out.velocity=Math.min(out.velocity,48);
    }
    const locked=note.sharedVoiceId || note.pivot || note.fill || note.handoffSec ||
        note.textureId==='pickup' || note.bridgeGeneration!=null ||
        ['bassDrum','timpani'].includes(articulation);
    out.performanceOffsetSec=locked ? 0 : resolvePerformanceOffset({
        scene,bpm:context.bpm ?? context.profile?.bpm ?? 120,slot,role,articulation,random,lead:note.motifLead,
    });
    return out;
}

// Build a separate overlay before the bridge filters the bar. The planner,
// its voice-leading state and all existing note identities remain untouched.
export function planModernExtensions(plan,context={}) {
    const {absoluteBar,barInPhrase,phraseIndex,section,chord}=plan;
    const level=context.level ?? plan.level;
    if (!plan.motifId || (context.profile?.scene ?? context.scene)!=='combat') return [];
    const events=[];
    const even=absoluteBar%2===1;
    function add(slot,articulation,midi,gain,velocity,durationBeats,priority) {
        const role=articulation==='staccato' ? 'brass' : 'perc';
        const textureId=role==='brass' ? 'brassCall' : midi===36 ? 'warDrum' : 'metalSync';
        const startBeat=absoluteBar*4+slot/4;
        events.push({id:['modern',absoluteBar,slot,articulation].join(':'),modernExtension:true,
            strictSample:true,role,textureId,articulation,midi,performedMidi:midi,gain,velocity,
            slot,level,durationBeats,priority,startBeat,plannedBeat:startBeat,performanceOffsetSec:0,
            barInPhrase,phraseIndex,section,depth:'mid',fixed:false});
    }
    if (level===2 && !even) add(0,'timpani',36,.26,75,.24,86);
    if (level===3) add(0,'timpani',36,.34,83,.26,90);
    if (level===5) {
        if (even) {
            add(7,'staccato',chord.tones[0],.22,77,.42,72);
            add(12,'bassDrum',36,.30,90,.24,84);
        }
        add(13,'rim',58,.12,55,.15,60);
    }
    return events;
}

// Seconds to peak, dB above body, seconds to settle (relative to the beat).
export const MODERN_ATTACKS=frozen({
    bassDrum:[.001,1.8,.038], timpani:[.0016,1.5,.052], frameDrum:[.0012,1.3,.030],
    rim:[.0018,.8,.024], anvil:[.0018,.8,.024], pluck:[.002,1.4,.042],
    bell:[.0035,.4,.075], spiccato:[.008,.9,.060], strings:[.030,.4,.100],
});
