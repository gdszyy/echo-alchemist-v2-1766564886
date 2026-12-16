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
        bands:[8,-.4,-2,3.6,2], correction:[5.85,-4.25,-1.4,-3.9,2], bodyDb:11, airDb:-1.5, attackLift:.155,
        bodyCut:[350,1.2], presence:[5100,1.6,-2.25],
        sum:1.55, side:[165,110,255,.85,.4,2.32,-3.5],
        room:[.36,3.6], er:[32,36,40,45,50,55], glue:[-17.5,1.8,8,.028,.180,1.22],
        lead:[8.5,1850,.85,3.6], box:[310,.85,-2.5], pocket:[1950,.88,-5.2], bass:[3.5,-3.6,0,5,105],
    },
    combat: {
        bands:[4,1.8,-1,-3,8], correction:[6.5,-1.5,-3.6,-1.65,10], bodyDb:5.5, airDb:10, attackLift:.17,
        sum:3.35, side:[170,110,250,.9,-.4,1.96,-3.2],
        room:[.32,2.95], er:[24,28,32,37,43,50], glue:[-18.5,2,8,.024,.145,1.24],
        lead:[2.25,2300,.90,-.6], box:[340,.95,-1.8], pocket:[2200,.90,-3], bass:[2.2,-2.2,-1.8,5,105],
    },
    boss_calm: {
        bands:[6,2.2,-1.5,0,7], correction:[10,-.45,-3.9,2.7,11.9], bodyDb:2.2, airDb:10, attackLift:.10,
        sum:3.55, side:[165,110,260,.9,.3,1.91,-3],
        room:[.32,2.15], er:[36,39,43,47,51,55], glue:[-18,1.9,9,.027,.165,1.21],
        lead:[.21,1850,.85,-.45], box:[300,.90,-2], pocket:[1900,.80,-2.8], bass:[1.5,-1.8,-1.5,6,125],
    },
    boss_rage: {
        bands:[6,0,-1.5,-2,7], correction:[10,.4,-2.2,-.6,12.7], bodyDb:3.6, airDb:1, attackLift:.14,
        presence:[5250,1.4,-2.95], highSideDb:-2.4,
        sum:2.85, side:[180,120,240,.85,-1.6,1.91,-6.8],
        room:[.30,3.25], er:[22,26,30,35,42,49], glue:[-18.5,2,8,.022,.125,1.23],
        lead:[4.05,2500,.95,-1.05], box:[320,.90,-1.5], pocket:[2350,.95,-3.4], bass:[1.5,-2,-2.3,4,95],
    },
});

function preset(db,attack,sustain,filters,bedCut=0) { return {db,attack,sustain,filters,bedCut}; }
// Three peaking filters [Hz, Q, dB] and an optional absolute air shelf.
// Relay follows the scene. Named soloists replace, not stack, its shelf.
export const MODERN_LEAD_PRESETS = frozen({
    relay:preset(0,0,0,[[340,.9,-1],[2100,.9,.8],[2643,4,-1.5]]),
    harpsichord_bell:preset(5.05,.002,8500,[[350,1.05,-7.2],[1700,.85,1.8],[2795,9,-10.2],[4950,0,-11]]),
    glass_bell:preset(7.6,.0035,10000,[[720,.8,1.5],[1900,.9,1.8],[3803,8,-7],[5400,0,-5]]),
    organ_choir:preset(5,.028,5200,[[365,.95,-5.5],[1850,.8,4.5],[2619,3.5,-1.5],[7000,0,2]],1.5),
    warm_cello:preset(2.4,.018,4100,[[285,.85,-3.5],[1750,.8,5],[2742,4,-2.5],[5400,0,0]]),
    dark_brass:preset(7.2,.014,6200,[[330,.9,-1.5],[1550,.85,1.2],[2742,7,-7],[5400,0,-3]]),
});
export const MODERN_INTENSITY = Object.freeze([0,1,2,3,4,5]);
export const ORCHESTRAL_STAGE = frozen({
    lead:[-.025,.02], chime:[.04,.01], bass:[0,0], kick:[0,0],
    strings:[-.43,.045], inner:[-.26,.04], lowStrings:[-.14,.035], viola:[-.19,.035],
    cello:[.32,.045], pluck:[-.23,.04], bell:[.26,.045], brass:[.36,.04],
    choirL:[-.48,.04], choirR:[.48,.04], frameDrum:[.15,.035], rim:[-.31,.04],
    anvil:[.39,.045], cymbal:[-.45,.045], gong:[.18,.03],
});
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
    return {scene,mode,level,preset,target,space:target?.room[0] ?? profile.send,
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
        if (note.midi<=45 || ['bassDrum','timpani','kick'].includes(articulation)) return 'kick';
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
        (['frameDrum','rim','anvil','cymbal','gong'].includes(key) ? .15 : 1);
    return outputs.map(out=>({key,out,lead,weight,pan:ORCHESTRAL_STAGE[key][0]}));
}).concat(['brass','strings','pluck','choirL','choirR','cello'].map(key=>({
    key,out:key==='cello'?3:1,weight:.35,pan:ORCHESTRAL_STAGE[key][0],theme:true,
}))));
export function resolveModernVoice(note,recipe,{sampleRate=48000,zone,preset='relay',fixed=note.fixed}={}) {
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
    const openness=Math.min(1.15,Math.max(.82,1+((note.velocity ?? 80)-80)*.003));
    return {key,port:lane<0 ? null : lane+2,pan:resolveStageAnchor(note,{articulation:kind}),
        cutoff:Math.min(ceiling,attack*openness),sustain:Math.min(ceiling,(timbre?.sustain || held)*openness),
        time,q,attack:timbre?.attack || 0, gain:note.leadChime ? .12/.19 : 1};
}

// T15b preserves the phrase and its performance seed. T15c owns articulation changes.
export function applyModernPerformance(note,context) { return {...note}; }
export function planModernExtensions(barPlan,context) { return []; }
