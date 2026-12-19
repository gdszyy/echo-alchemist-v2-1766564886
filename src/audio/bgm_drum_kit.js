// MIDI trigger keys are not pitched roots. Several orchestral instruments
// share a key and are distinguished by their articulation.
function drum(midi, category, minSec, maxSec = minSec, hat = false) {
    return Object.freeze({midi, category, minSec, maxSec, chokeGroup:hat ? 'kit.hat' : null,
        chokes:Object.freeze(hat && midi === 54 ? ['hatOpen'] : [])});
}

const orchestral = Object.freeze({
    bassDrum:drum(36,'low',1.65), timpani:drum(36,'low',1.65),
    anvil:drum(58,'metal',.92), rim:drum(58,'rim',.89),
    frameDrum:drum(67,'skin',.64), cymbal:drum(72,'metal',1.75),
    crash:drum(72,'metal',3.05), gong:drum(58,'metal',3.15),
});
const additions = {
    kick:drum(37,'low',.65,.80), snare:drum(50,'skin',.55,.75),
    snareGhost:drum(51,'skin',.25,.36), hatClosed:drum(54,'hat',.10,.16,true),
    hatOpen:drum(55,'hat',.65,.95,true), shaker:drum(56,'shaker',.06,.10),
    tomHigh:drum(49,'tom',.50,.70), tomMid:drum(48,'tom',.65,.85), tomLow:drum(47,'tom',.80,1.05),
    taiko:drum(41,'low',1.15,1.50), crash:drum(72,'metal',2.5,3.2), gong:drum(58,'metal',2.8,3.5),
};
const expanded = Object.freeze({...orchestral,...additions});

export function getDrumKit(packVersion = 2) {
    if (packVersion === 1) return orchestral;
    if (packVersion === 2) return expanded;
    throw new RangeError('Unknown drum kit version');
}

function singleVariant(kind, quality, version) {
    return version === 2 && (quality === 'low' ? Object.hasOwn(additions,kind) :
        quality === 'medium' && ['taiko','crash','gong'].includes(kind));
}

export function selectDrumVariant(note, context = {}) {
    const {articulation,variant} = note;
    if (variant != null && variant !== 1 && variant !== 2) return null;
    if (singleVariant(articulation,context.quality,context.packVersion ?? 2)) return 1;
    if (variant != null) return variant;
    // The two Gong recordings are f and fff, not two equivalent strokes.
    if (context.packVersion!==1 && articulation==='gong')
        return note.landing || note.heavy || note.velocity>=100 ? 2 : 1;
    if (articulation==='kick' && note.downbeat) return 1;
    // Index the score, not completed audio callbacks: a dropped note, a seek
    // or an asynchronous preload must not advance a mutable RR counter.
    const stroke = note.strokeIndex ?? context.strokeIndex;
    const seed = context.scoreSeed ?? context.seed ?? 0;
    const stream = stroke == null ? note.id ?? '' :
        [seed,context.profile?.id,note.formIndex ?? context.formIndex,note.cycle ?? context.cycle,articulation,'rr'].join('/');
    let hash = stroke == null ? seed|0 : 2166136261;
    for (const c of String(stream)) hash = Math.imul(hash ^ c.charCodeAt(0),16777619);
    return 1 + ((hash + (stroke ?? 0)) & 1);
}

export function resolveOneShotLifetime(zone, when, context = {}) {
    const rate = zone.playbackRate ?? 1;
    const startAt = Math.max(context.currentTime ?? 0, when-(zone.leadMs ?? 0)/1000/rate);
    const audibleEnd = startAt + (zone.buffer?.duration ?? zone.frames/zone.sampleRate)/rate;
    // Only explicitly damped strokes within a roll have a shorter gate.
    const stopAt = context.rollStroke && Number.isFinite(context.gateSec) ?
        Math.min(audibleEnd,when+context.gateSec+(context.releaseSec ?? 0)) : audibleEnd;
    return {startAt,audibleEnd,stopAt};
}

export function pcmLayout(zone, quality, rate, frames) {
    const limit = quality==='low' && !['perc','pluck'].includes(zone.role) ? 24000 : 48000;
    const channels = quality==='high' && ['strings','choir','cello'].includes(zone.role) ? zone.channels : 1;
    let stride = 1;
    while (rate/stride > limit) stride *= 2;
    const length = Math.ceil(frames/stride);
    return {channels,stride,length,bytes:length*channels*4};
}

// Both packs use the same melodic keys. Allow preflight before fetching the
// manifest. Once bound, use its exact dimensions instead of these 48 kHz estimates.
const preflightBytes = {
    1:{high:70636208,medium:47222168,low:26616844,lowFull:27857164},
    2:{high:73289648,medium:48339608,low:26753164},
};
function preflightIds(kit) {
    const ids = [];
    function add(role, keys, kinds) {
        for (const key of keys) for (const kind of kinds) ids.push(role+'_'+kind+'_0'+key+'_v1');
    }
    const bowed = ['sustain','spiccato'];
    add('bass',[28,31,34,38,42,45],bowed);
    add('cello',[36,40,43,47,50,53,57,60],bowed);
    add('strings',[48,52,55,59,62,66,69,72,76,79,83],bowed);
    add('brass',[41,46,50,53,57,60,63,67,70],['sustain','staccato']);
    add('pluck',[48,52,56,60,64,68,72,76,80,84,88],['pluck']);
    add('bell',[60,64,68,72,76],['tubular']);
    add('bell',[80,84,88,92,96],['hand']);
    add('choir',[36,39,42,45,48,51,54,57],['vowel']);
    add('choir',[48,51,54,57,60,63,66,69,72,75,78],['organ']);
    for (const [kind,{midi}] of Object.entries(kit)) {
        for (const rr of [1,2]) ids.push('perc_'+kind+'_0'+midi+'_v'+rr);
    }
    return ids;
}

export function getSampleLoadPlan({packVersion = 2,quality = 'high',full = false,zones, sampleRate = 48000} = {}) {
    const kit = getDrumKit(packVersion);
    if (!['high','medium','low'].includes(quality)) throw new RangeError('Unknown sample quality');
    const declaredCount = 108 + 2*Object.keys(kit).length;
    const variantsByArticulation = {};
    const optionalZoneIds = [];
    if (quality==='low' && !(full && packVersion===1)) {
        for (const key of [36,39,42,45]) optionalZoneIds.push('choir_vowel_0'+key+'_v1');
    }
    for (const [kind,{midi}] of Object.entries(kit)) {
        const single = singleVariant(kind,quality,packVersion);
        variantsByArticulation[kind] = single ? [1] : [1,2];
        if (single) optionalZoneIds.push('perc_'+kind+'_0'+midi+'_v2');
    }
    const isRequired = id => !optionalZoneIds.includes(id);
    const required = zones?.filter(z => isRequired(z.id));
    const tier = packVersion===1 && full && quality==='low' ? 'lowFull' : quality;
    const estimatedPcmBytes = required?.reduce((total,z) => total +
        pcmLayout(z,quality,sampleRate,Math.ceil(z.frames*sampleRate/z.sampleRate)).bytes,0)
        ?? preflightBytes[packVersion][tier];
    return {declaredCount,residentTarget:declaredCount-optionalZoneIds.length,
        requiredZoneIds:required?.map(z=>z.id) ?? preflightIds(kit).filter(isRequired),
        optionalZoneIds,variantsByArticulation,estimatedPcmBytes};
}
